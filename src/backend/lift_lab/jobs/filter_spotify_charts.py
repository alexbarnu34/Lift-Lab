"""Stream-filter spotify/charts_songs_daily.csv (10.7 GB) into a compact 1-year, 11-country CSV."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
SRC = ROOT / "spotify" / "charts_songs_daily.csv"
OUT = Path(__file__).resolve().parents[2] / "data" / "cache" / "spotify_1y_11countries.csv"

MIN_DATE = "2025-12-12"
COUNTRIES = {"ro", "at", "de", "es", "it", "gb", "fr", "us", "nl", "be", "ie"}


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    kept = 0
    total = 0
    with SRC.open("r", encoding="utf-8", errors="ignore", buffering=8 * 1024 * 1024) as fin, OUT.open(
        "w", encoding="utf-8", newline="", buffering=4 * 1024 * 1024
    ) as fout:
        header = fin.readline()
        fout.write(header)
        for line in fin:
            total += 1
            if len(line) > 14 and line[10] == "," and line[13] == ",":
                if line[:10] >= MIN_DATE and line[11:13] in COUNTRIES:
                    fout.write(line)
                    kept += 1
    size_mb = OUT.stat().st_size / (1024 * 1024)
    print(f"Done: scanned {total:,} rows -> kept {kept:,} rows in {OUT} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
