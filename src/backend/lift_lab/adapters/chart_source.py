"""Chart source adapter with offline cache support (NFR-01, DR-05)."""
from __future__ import annotations

import csv
import json
from datetime import date
from pathlib import Path

from lift_lab.ports import DailyStreamRow, StreamSource


class ChartStreamSource(StreamSource):
    """Real source: the Spotify Romania daily chart (kworb / cached CSV or JSON). Rows carry source="kworb".

    A day the song is off the chart yields no row (missing, never zero).
    Live scraping is intentionally disabled until terms of use and robots rules are verified.
    """

    def __init__(self, cache_dir: Path | None = None) -> None:
        self._cache_dir = cache_dir

    def fetch_daily_streams(self, song_key: str, start: date, end: date) -> list[DailyStreamRow]:
        if self._cache_dir is not None:
            cached = self._read_from_cache(song_key, start, end)
            if cached is not None:
                return cached
        raise NotImplementedError(
            "Live chart fetching is disabled until the chart source's terms of use are confirmed; "
            "place cached chart files in cache_dir or use SimulatedStreamSource (MVP-14)."
        )

    def _read_from_cache(self, song_key: str, start: date, end: date) -> list[DailyStreamRow] | None:
        assert self._cache_dir is not None
        json_path = self._cache_dir / f"{song_key}.json"
        if json_path.exists():
            raw_items = json.loads(json_path.read_text(encoding="utf-8"))
            return self._filter_rows(song_key, raw_items, start, end)
        csv_path = self._cache_dir / f"{song_key}.csv"
        if csv_path.exists():
            with csv_path.open("r", encoding="utf-8", newline="") as handle:
                return self._filter_rows(song_key, list(csv.DictReader(handle)), start, end)
        return None

    @staticmethod
    def _filter_rows(
        song_key: str, raw_items: list[dict[str, object]], start: date, end: date
    ) -> list[DailyStreamRow]:
        rows: list[DailyStreamRow] = []
        for item in raw_items:
            day = date.fromisoformat(str(item["date"]))
            streams = int(str(item["streams"]))
            if streams <= 0 or not (start <= day <= end):
                continue
            rank_raw = item.get("rank")
            rank = int(str(rank_raw)) if rank_raw not in (None, "") else None
            rows.append(DailyStreamRow(song_key, day, streams, rank, "kworb"))
        return sorted(rows, key=lambda r: r.day)
