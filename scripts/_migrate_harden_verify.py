#!/usr/bin/env python3
"""Post-restore: ensure R2 env, nginx, cron, snapshot, health + data sanity."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import paramiko

ROOT = Path(__file__).resolve().parents[1]
CREDS = ROOT / ".env.r2-migrate.tmp"
HOST = os.environ.get("DEPLOY_HOST", "103.216.169.172")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")
APP = "/opt/cullinos"


def run(ssh: paramiko.SSHClient, cmd: str, timeout: int = 600) -> tuple[int, str, str]:
    print(f"$ {cmd[:220]}", flush=True)
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out[-3500:], flush=True)
    if err.strip() and code != 0:
        print("STDERR:", err[-1500:], flush=True)
    return code, out, err


def main() -> int:
    if not PASSWORD:
        print("Set DEPLOY_PASSWORD", file=sys.stderr)
        return 1

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username="root", password=PASSWORD, timeout=30, banner_timeout=60)
    t = ssh.get_transport()
    if t:
        t.set_keepalive(30)

    # Re-apply R2 keys if restore config overwrote them without backup keys
    if CREDS.exists():
        payload = CREDS.read_text(encoding="utf-8")
        sftp = ssh.open_sftp()
        with sftp.file("/tmp/r2.env.patch", "w") as f:
            f.write(payload)
        sftp.close()
        run(
            ssh,
            r"""
python3 - <<'PY'
from pathlib import Path
env_path = Path("/opt/cullinos/.env")
text = env_path.read_text(encoding="utf-8", errors="replace") if env_path.exists() else ""
updates = {}
for line in Path("/tmp/r2.env.patch").read_text(encoding="utf-8").splitlines():
    if "=" in line and not line.strip().startswith("#"):
        k, v = line.split("=", 1)
        updates[k.strip()] = v.strip()
lines = text.splitlines(); seen=set(); out=[]
for line in lines:
    if "=" in line and not line.strip().startswith("#"):
        k = line.split("=", 1)[0].strip()
        if k in updates:
            out.append(f"{k}={updates[k]}"); seen.add(k); continue
    out.append(line)
for k,v in updates.items():
    if k not in seen: out.append(f"{k}={v}")
env_path.write_text("\n".join(out)+"\n", encoding="utf-8"); env_path.chmod(0o600)
print("r2 keys presence:", {k: bool(updates.get(k)) for k in updates})
PY
rm -f /tmp/r2.env.patch
""",
        )

    run(ssh, "nginx -t && systemctl reload nginx")
    run(ssh, f"bash {APP}/scripts/prod/install-cron.sh", timeout=120)
    run(ssh, f"bash {APP}/scripts/prod/snapshot-release.sh", timeout=600)

    run(ssh, "curl -sf http://127.0.0.1:3000/api/v1/health")
    run(ssh, "curl -sf https://api.cullinos.com/api/v1/health")
    run(ssh, "curl -sfI https://admin.cullinos.com | head -8")

    # Data sanity: org/user counts (no PII)
    run(
        ssh,
        r"""
docker exec cullinos-postgres psql -U cullinos -d cullinos -Atc \
  "SELECT 'organizations='||count(*) FROM organizations; SELECT 'users='||count(*) FROM users; SELECT 'orders='||count(*) FROM orders;"
""",
    )

    run(
        ssh,
        r"""
set -a; source /opt/cullinos/.env; set +a
echo "R2_ACCOUNT_ID_set=$([ -n \"$R2_ACCOUNT_ID\" ] && echo yes || echo no)"
echo "R2_ACCESS_KEY_ID_set=$([ -n \"$R2_ACCESS_KEY_ID\" ] && echo yes || echo no)"
echo "R2_SECRET_ACCESS_KEY_set=$([ -n \"$R2_SECRET_ACCESS_KEY\" ] && echo yes || echo no)"
echo "R2_BACKUP_BUCKET=$R2_BACKUP_BUCKET"
""",
    )

    ssh.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
