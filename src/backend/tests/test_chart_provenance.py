from datetime import date

import pytest

from lift_lab.jobs import fetch_real_history as history
from lift_lab.jobs.seed_real_history import prepare_catalog


def test_youtube_keeps_chart_date_and_two_day_window(monkeypatch):
    monkeypatch.setattr(history, "HISTORY_START", date(2026, 1, 1))
    monkeypatch.setattr(history, "HISTORY_END", date(2026, 12, 12))
    page = """YouTube Romania Daily Chart - 2026/11/03
        Showing streams in the past two days.
        <td class="np">1</td><td>NEW</td>
        <td class="text mp"><div>Artist - Song</div></td><td>626,991</td>"""
    assert history.parse_youtube_chart(page) == {"artist song": ("2026-11-03", 1, 626991, 2)}
    assert history.parse_youtube_chart(page.replace("two days", "unspecified")) == {}
    assert history.parse_youtube_chart(page.replace("2026/11/03", "undated")) == {}


def test_offline_keywords_never_synthesize_and_strip_legacy_templates(tmp_path, monkeypatch):
    monkeypatch.setattr(history, "CACHE_ROOT", tmp_path)
    monkeypatch.setattr(history, "OFFLINE", True)
    assert history.fetch_youtube_autocomplete_keywords("Artist", "Song") == []
    folder = tmp_path / "yt_keywords"
    folder.mkdir()
    (folder / "RO_Artist_Song.json").write_text(
        '["artist song remix", "Song lyrics", "Song tiktok", "Artist - Song"]', encoding="utf-8"
    )
    assert history.fetch_youtube_autocomplete_keywords("Artist", "Song") == ["artist song remix"]


def test_import_requires_provenance_and_preserves_nulls():
    with pytest.raises(ValueError, match="Legacy"):
        prepare_catalog({"daily_rows": []})
    bundle = {
        "version": 2,
        "songs": [{"spotify_id": "abc", "title": "Song", "artist": "Artist"}],
        "keywords_by_song": {}, "youtube_windows": {},
        "daily_rows": [["abc", "RO", "2026-11-03", None, None, 626991, 1]],
    }
    with pytest.raises(ValueError, match="Unverified"):
        prepare_catalog(bundle)
    bundle["youtube_windows"]["abc:RO:2026-11-03"] = 2
    _, keywords, rows = prepare_catalog(bundle)
    assert not keywords and rows[0]["sp"] is None and rows[0]["days"] == 2
    bundle["daily_rows"] *= 2
    with pytest.raises(ValueError, match="identity"):
        prepare_catalog(bundle)
