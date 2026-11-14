#!/usr/bin/env python3
"""Patch R2_* into new VM .env, install AWS CLI v2, list daily packs, restore latest.

Reads credentials from A:/cullinos/.env.r2-migrate.tmp (KEY=value lines).
Optional: RESTORE_DAY=YYYY-MM-DD to pin a day; otherwise picks newest with postgres.sql.gz.
"""
from __future__ import annotations

import os
import re
import sys
import time
from pathlib import Path

import paramiko

ROOT = Path(__file__).resolve().parents[1]
CREDS = ROOT / ".env.r2-migrate.tmp"
HOST = os.environ.get("DEPLOY_HOST", "103.216.169.172")
USER = os.environ.get("DEPLOY_USER", "root")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")
APP = "/opt/cullinos"


def load_creds() -> dict[str, str]:
    if not CREDS.exists():
        raise SystemExit(f"Missing {CREDS.name}. Write R2_* KEY=value lines there first.")
    vals: dict[str, str] = {}
    for line in CREDS.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        vals[k.strip()] = v.strip().strip('"').strip("'")
    need = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]
    missing = [k for k in need if not vals.get(k) or vals[k].startswith("<") or len(vals[k]) < 16]
    if missing:
        raise SystemExit(f"Incomplete/placeholder creds: {missing}")
    vals.setdefault("R2_BACKUP_BUCKET", "cullinos-backups")
    vals.setdefault(
        "R2_ENDPOINT",
        f"https://{vals['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
    )
    return vals


def run(ssh: paramiko.SSHClient, cmd: str, timeout: int = 1800) -> tuple[int, str, str]:
    print(f"$ {cmd[:240]}", flush=True)
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out[-4000:], flush=True)
    if err.strip() and code != 0:
        print("STDERR:", err[-2000:], flush=True)
    return code, out, err


def upsert_env(ssh: paramiko.SSHClient, updates: dict[str, str]) -> None:
    # Build a remote python upsert to avoid shell-escaping secrets
    payload = "\n".join(f"{k}={v}" for k, v in updates.items())
    sftp = ssh.open_sftp()
    with sftp.file("/tmp/r2.env.patch", "w") as f:
        f.write(payload + "\n")
    sftp.close()
    script = r"""
python3 - <<'PY'
from pathlib import Path
env_path = Path("/opt/cullinos/.env")
text = env_path.read_text(encoding="utf-8", errors="replace") if env_path.exists() else ""
updates = {}
for line in Path("/tmp/r2.env.patch").read_text(encoding="utf-8").splitlines():
    if "=" in line:
        k, v = line.split("=", 1)
        updates[k.strip()] = v.strip()
lines = text.splitlines()
seen = set()
out = []
for line in lines:
    if "=" in line and not line.strip().startswith("#"):
        k = line.split("=", 1)[0].strip()
        if k in updates:
            out.append(f"{k}={updates[k]}")
            seen.add(k)
            continue
    out.append(line)
for k, v in updates.items():
    if k not in seen:
        out.append(f"{k}={v}")
env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
env_path.chmod(0o600)
print("patched", sorted(updates))
PY
rm -f /tmp/r2.env.patch
"""
    run(ssh, script, timeout=60)


def ensure_aws_cli(ssh: paramiko.SSHClient) -> None:
    code, out, _ = run(ssh, "test -x /usr/local/bin/aws && /usr/local/bin/aws --version || echo MISSING")
    if "MISSING" not in out and code == 0 and "aws-cli/2" in out:
        return
    run(
        ssh,
        "cd /tmp && curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o awscliv2.zip "
        "&& apt-get install -y -qq unzip >/dev/null "
        "&& rm -rf aws && unzip -q awscliv2.zip "
        "&& ./aws/install --update "
        "&& /usr/local/bin/aws --version "
        "&& rm -rf /tmp/aws /tmp/awscliv2.zip",
        timeout=600,
    )


def pick_day(ssh: paramiko.SSHClient) -> str:
    pinned = os.environ.get("RESTORE_DAY", "").strip()
    if pinned:
        return pinned
    code, out, _ = run(
        ssh,
        r"""
set -a; source /opt/cullinos/.env; set +a
export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
EP="${R2_BACKUP_ENDPOINT:-$R2_ENDPOINT}"
/usr/local/bin/aws s3 ls "s3://${R2_BACKUP_BUCKET}/cullinos/daily/" --endpoint-url "$EP"
""",
        timeout=120,
    )
    if code != 0:
        raise SystemExit("Failed to list R2 daily packs")
    days = re.findall(r"PRE\s+(\d{4}-\d{2}-\d{2})/", out)
    if not days:
        days = re.findall(r"(\d{4}-\d{2}-\d{2})", out)
    days = sorted(set(days))
    if not days:
        raise SystemExit("No daily packs found in R2")
    # Prefer newest that has postgres.sql.gz
    for day in reversed(days):
        c, o, _ = run(
            ssh,
            rf"""
set -a; source /opt/cullinos/.env; set +a
export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
EP="${{R2_BACKUP_ENDPOINT:-$R2_ENDPOINT}}"
/usr/local/bin/aws s3 ls "s3://${{R2_BACKUP_BUCKET}}/cullinos/daily/{day}/" --endpoint-url "$EP"
""",
            timeout=120,
        )
        if "postgres.sql.gz" in o and "manifest.json" in o:
            print(f"Selected day {day}", flush=True)
            return day
    raise SystemExit(f"No day with postgres.sql.gz+manifest among {days}")


def restore(ssh: paramiko.SSHClient, day: str) -> None:
    # Non-interactive RESTORE confirm via printf
    code, out, _ = run(
        ssh,
        f"printf 'RESTORE\\n' | bash {APP}/scripts/prod/restore-backup.sh {day} --from-r2",
        timeout=3600,
    )
    if code != 0:
        raise SystemExit(f"restore-backup.sh failed for {day}")
    print("Restore script finished", flush=True)


def realign_postgres(ssh: paramiko.SSHClient, day: str) -> None:
    """Wipe PG volume and re-apply dump using restored .env password."""
    print("Realigning Postgres volume to restored POSTGRES_PASSWORD...", flush=True)
    run(
        ssh,
        f"""
set -e
cd {APP}
docker compose -f docker-compose.prod.yml stop api web || true
docker compose -f docker-compose.prod.yml down || true
for vol in $(docker volume ls -q | grep -E 'cullinos.*pg_data|cullinos_pg_data' || true); do
  docker volume rm "$vol" || true
done
docker compose -f docker-compose.prod.yml up -d postgres redis
sleep 8
for i in $(seq 1 30); do
  docker exec cullinos-postgres pg_isready -U cullinos -d cullinos && break
  sleep 2
done
SRC=/var/backups/cullinos/daily/{day}
test -f "$SRC/postgres.sql.gz"
gunzip -c "$SRC/postgres.sql.gz" | docker exec -i cullinos-postgres psql -U cullinos -d cullinos -v ON_ERROR_STOP=1
docker compose -f docker-compose.prod.yml up -d --build api web
""",
        timeout=2400,
    )
    for _ in range(36):
        c, out, _ = run(ssh, "curl -sf http://127.0.0.1:3000/api/v1/health || true", timeout=30)
        if '"status":"ok"' in out or '"status": "ok"' in out:
            print("API healthy after PG realign", flush=True)
            return
        time.sleep(5)
    raise SystemExit("API not healthy after PG realign")


def main() -> int:
    if not PASSWORD:
        print("Set DEPLOY_PASSWORD", file=sys.stderr)
        return 1
    creds = load_creds()
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASSWORD, timeout=30, banner_timeout=60)
    t = ssh.get_transport()
    if t:
        t.set_keepalive(30)

    upsert_env(ssh, creds)
    ensure_aws_cli(ssh)
    day = pick_day(ssh)
    restore(ssh, day)
    # Always realign — remote-deploy password almost certainly differs from restored .env
    realign_postgres(ssh, day)
    ssh.close()
    print(f"DONE restore day={day}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
