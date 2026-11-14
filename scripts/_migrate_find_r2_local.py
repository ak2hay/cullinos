#!/usr/bin/env python3
"""Search local disks for R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY assignments."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".env.r2-migrate.tmp"

SEARCH_ROOTS = [
    Path(r"C:\Users\Admin\Documents"),
    Path(r"C:\Users\Admin\Downloads"),
    Path(r"C:\Users\Admin\Desktop"),
    ROOT,
]

PAT = re.compile(
    r"(R2_(?:ACCOUNT_ID|ACCESS_KEY_ID|SECRET_ACCESS_KEY|BACKUP_BUCKET|ENDPOINT|BACKUP_ENDPOINT))"
    r"\s*=\s*[\"']?([^\s\"'#]+)"
)
EXTS = {".env", ".txt", ".md", ".sh", ".yml", ".yaml", ".json", ".local", ".bak", ".old"}


def iter_files(base: Path):
    if not base.exists():
        return
    for p in base.rglob("*"):
        if not p.is_file():
            continue
        if p.suffix.lower() not in EXTS and not p.name.startswith(".env"):
            continue
        if p.stat().st_size > 2_000_000:
            continue
        yield p


def main() -> int:
    found: dict[str, str] = {}
    for base in SEARCH_ROOTS:
        for p in iter_files(base):
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            if "R2_ACCESS_KEY_ID" not in text and "R2_SECRET_ACCESS_KEY" not in text:
                continue
            for m in PAT.finditer(text):
                k, v = m.group(1), m.group(2).strip()
                if len(v) < 10 or v.startswith("<") or v in {"...", "SET"}:
                    continue
                if k not in found:
                    found[k] = v
                    print(f"{k}: len={len(v)} from {p}", flush=True)

    if "R2_ACCOUNT_ID" not in found:
        found["R2_ACCOUNT_ID"] = "b8ca0cf70da5a81d986dd7727d3ceaf7"
    if "R2_ACCESS_KEY_ID" not in found or "R2_SECRET_ACCESS_KEY" not in found:
        print(f"Incomplete. Have: {sorted(found)}", flush=True)
        return 2
    if "R2_BACKUP_BUCKET" not in found:
        found["R2_BACKUP_BUCKET"] = "cullinos-backups"
    if "R2_ENDPOINT" not in found:
        found["R2_ENDPOINT"] = f"https://{found['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"

    order = [
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BACKUP_BUCKET",
        "R2_ENDPOINT",
    ]
    lines = [f"{k}={found[k]}" for k in order]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.name}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
