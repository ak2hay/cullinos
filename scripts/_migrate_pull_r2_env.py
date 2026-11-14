#!/usr/bin/env python3
"""One-shot: pull R2_* lines from old VM .env into .env.r2-migrate.tmp (gitignored)."""
from __future__ import annotations

import re
import sys
from pathlib import Path

import paramiko

ROOT = Path(__file__).resolve().parents[1]
SECRETS = ROOT / "secrets-export.txt"
OUT = ROOT / ".env.r2-migrate.tmp"
OLD_HOST = "95.135.254.46"


def secret(key: str) -> str:
    text = SECRETS.read_text(encoding="utf-8", errors="replace")
    m = re.search(rf"(?m)^{re.escape(key)}\n([^\n]+)", text)
    return m.group(1).strip() if m else ""


def main() -> int:
    user = secret("DEPLOY_USER") or "root"
    pw = secret("DEPLOY_PASSWORD")
    if not pw:
        print("No DEPLOY_PASSWORD in secrets-export.txt", file=sys.stderr)
        return 1

    print(f"Connecting {user}@{OLD_HOST} ...", flush=True)
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        ssh.connect(OLD_HOST, username=user, password=pw, timeout=20, banner_timeout=30)
    except Exception as e:
        print(f"old_ssh FAIL: {type(e).__name__}: {e}", file=sys.stderr)
        return 2

    print("old_ssh ok", flush=True)
    _, stdout, stderr = ssh.exec_command(
        "grep -E '^R2_' /opt/cullinos/.env 2>/dev/null || true"
    )
    r2 = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    ssh.close()

    if err.strip():
        print(f"stderr: {err[:300]}", file=sys.stderr)

    keys = []
    for line in r2.splitlines():
        if "=" in line and not line.strip().startswith("#"):
            keys.append(line.split("=", 1)[0].strip())
    print(f"R2 keys found: {keys}", flush=True)
    OUT.write_text(r2, encoding="utf-8")
    print(f"Wrote {OUT.name} ({len(r2)} bytes, {len(r2.splitlines())} lines)", flush=True)
    return 0 if keys else 3


if __name__ == "__main__":
    raise SystemExit(main())
