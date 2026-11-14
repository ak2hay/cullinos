#!/usr/bin/env python3
"""Find transcript chunks mentioning R2 access keys; print surrounding key names only."""
from __future__ import annotations

import re
from pathlib import Path

TRANSCRIPTS = Path(r"C:\Users\Admin\.cursor\projects\a-cullinos\agent-transcripts")
# Cloudflare R2 API token access key ids are typically 32 hex chars
HEX32 = re.compile(r"\b([a-f0-9]{32})\b", re.I)
# Secret access keys often 64 hex
HEX64 = re.compile(r"\b([a-f0-9]{64})\b", re.I)


def main() -> None:
    for p in TRANSCRIPTS.rglob("*.jsonl"):
        text = p.read_text(encoding="utf-8", errors="replace")
        if "R2_" not in text and "cloudflarestorage" not in text:
            continue
        # find windows around R2_ACCESS
        for m in re.finditer(r".{0,80}R2_ACCESS_KEY_ID.{0,120}", text):
            snippet = m.group(0)
            # redact long hex-looking values
            red = re.sub(r"[A-Za-z0-9+/_-]{16,}", lambda x: f"<redacted:{len(x.group(0))}>", snippet)
            print(p.name, red[:200])
        for m in re.finditer(r".{0,80}R2_SECRET_ACCESS_KEY.{0,120}", text):
            snippet = m.group(0)
            red = re.sub(r"[A-Za-z0-9+/_-]{16,}", lambda x: f"<redacted:{len(x.group(0))}>", snippet)
            print(p.name, red[:200])
        # count hex candidates near R2
        idx = text.find("R2_ACCESS_KEY_ID")
        if idx >= 0:
            window = text[max(0, idx - 200) : idx + 400]
            print(
                p.name,
                "hex32_near_access",
                len(HEX32.findall(window)),
                "hex64",
                len(HEX64.findall(window)),
            )


if __name__ == "__main__":
    main()
