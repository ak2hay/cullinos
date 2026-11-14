#!/usr/bin/env python3
"""Pull R2_* assignments from local agent transcripts into .env.r2-migrate.tmp."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".env.r2-migrate.tmp"
TRANSCRIPTS = Path(r"C:\Users\Admin\.cursor\projects\a-cullinos\agent-transcripts")

PAT = re.compile(
    r"(R2_(?:ACCOUNT_ID|ACCESS_KEY_ID|SECRET_ACCESS_KEY|BACKUP_BUCKET|ENDPOINT|BACKUP_ENDPOINT))"
    r"\s*[=:]\s*[\"']?([^\s\"'\\,<>]+)"
)


def main() -> int:
    found: dict[str, str] = {}
    sources: dict[str, str] = {}
    for p in TRANSCRIPTS.rglob("*.jsonl"):
        text = p.read_text(encoding="utf-8", errors="replace")
        for m in PAT.finditer(text):
            k, v = m.group(1), m.group(2).strip()
            if v in {"...", "SET", "set", "MISSING", "null", "undefined"}:
                continue
            if len(v) < 8:
                continue
            if k not in found:
                found[k] = v
                sources[k] = p.name
                print(f"{k}: found len={len(v)} from {p.name}", flush=True)

    # Known account id from repo scripts if missing
    if "R2_ACCOUNT_ID" not in found:
        found["R2_ACCOUNT_ID"] = "b8ca0cf70da5a81d986dd7727d3ceaf7"
        print("R2_ACCOUNT_ID: fallback from repo scripts", flush=True)

    if "R2_ACCESS_KEY_ID" not in found or "R2_SECRET_ACCESS_KEY" not in found:
        print(
            "Missing access key and/or secret in transcripts.",
            flush=True,
        )
        print(f"Have: {sorted(found)}", flush=True)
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
        "R2_BACKUP_ENDPOINT",
    ]
    lines = [f"{k}={found[k]}" for k in order if k in found]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.name} ({len(lines)} lines)", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
