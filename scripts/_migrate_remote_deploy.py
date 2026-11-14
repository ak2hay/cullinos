#!/usr/bin/env python3
"""Run remote-deploy against new VM using password from env or secrets-export."""
from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Prefer release worktree on main if present
RELEASE = Path("A:/cullinos-release")
DEPLOY_ROOT = RELEASE if (RELEASE / "scripts" / "remote-deploy.py").exists() else ROOT
SECRETS = ROOT / "secrets-export.txt"
NEW_HOST = "103.216.169.172"


def secret(key: str) -> str:
    if not SECRETS.exists():
        return ""
    text = SECRETS.read_text(encoding="utf-8", errors="replace")
    m = re.search(rf"(?m)^{re.escape(key)}\n([^\n]+)", text)
    return m.group(1).strip() if m else ""


def main() -> int:
    pw = os.environ.get("DEPLOY_PASSWORD") or ""
    if not pw:
        # user-provided new VM password from migration chat — prefer env
        print("DEPLOY_PASSWORD not set; refusing to hardcode. Set env and re-run.", file=sys.stderr)
        return 1

    env = os.environ.copy()
    env["DEPLOY_HOST"] = NEW_HOST
    env["DEPLOY_USER"] = "root"
    env["DEPLOY_PASSWORD"] = pw

    # Ensure secrets-export is available in deploy root for JWT seeding
    src = SECRETS
    dst = DEPLOY_ROOT / "secrets-export.txt"
    if src.exists() and src.resolve() != dst.resolve():
        dst.write_bytes(src.read_bytes())

    print(f"Deploy root: {DEPLOY_ROOT}", flush=True)
    print(f"Target: root@{NEW_HOST}", flush=True)
    return subprocess.call(
        [sys.executable, str(DEPLOY_ROOT / "scripts" / "remote-deploy.py")],
        cwd=str(DEPLOY_ROOT),
        env=env,
    )


if __name__ == "__main__":
    raise SystemExit(main())
