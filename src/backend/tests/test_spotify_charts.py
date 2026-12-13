from datetime import date

import pytest

from lift_lab.jobs.import_spotify_charts import collect, read_export


DAY = date(2026, 12, 10)
SPOTIFY_ID = "2FRnf9qhLbvw8fu4IBXx78"


def test_official_and_legacy_exports_share_recording_id(tmp_path):
    (tmp_path / "regional-ro-daily-2026-12-10.csv").write_text(
        'rank,uri,artist_names,track_name,streams\n'
        f'1,spotify:track:{SPOTIFY_ID},Wham!,Last Christmas,"12,000"\n',
        encoding="utf-8-sig",
    )
    (tmp_path / "gb-daily-2026-12-10.csv").write_text(
        f'Note: chart export\nPosition,Track Name,Artist,Streams,URL\n'
        f'1,Last Christmas,Wham!,21000,https://open.spotify.com/track/{SPOTIFY_ID}?si=test\n',
        encoding="utf-8",
    )
    songs, observations, coverage = collect(tmp_path, DAY, DAY)
    assert len(songs) == 1
    assert {row[1:] for row in observations} == {("RO", DAY, 1, 12000), ("GB", DAY, 1, 21000)}
    assert coverage == {"RO": {DAY: 1}, "GB": {DAY: 1}}


def test_rejects_mislabeled_or_truncated_export(tmp_path):
    path = tmp_path / "regional-de-daily-2026-12-10.csv"
    header = "rank,uri,artist_names,track_name,streams,date\n"
    path.write_text(header + f"1,spotify:track:{SPOTIFY_ID},Wham!,Track,12000,2026-12-09\n", encoding="utf-8")
    with pytest.raises(ValueError, match="date differs"):
        read_export(path, "DE", DAY)
    path.write_text(header + f"2,spotify:track:{SPOTIFY_ID},Wham!,Track,12000,2026-12-10\n", encoding="utf-8")
    with pytest.raises(ValueError, match="nonconsecutive ranks"):
        read_export(path, "DE", DAY)
