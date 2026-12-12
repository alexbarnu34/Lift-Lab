from lift_lab.jobs.import_kaggle_daily import read_kaggle_daily

HEADER = '"spotify_id","name","artists","daily_rank","daily_movement","weekly_movement","country","snapshot_date","popularity"\n'


def test_keeps_lift_lab_markets_best_rank_and_no_streams(tmp_path):
    csv = tmp_path / "universal_top_spotify_songs.csv"
    csv.write_text(
        HEADER
        + '"A1","Song A","Artist","7","0","0","RO","2025-01-02","80"\n'
        + '"A1","Song A","Artist","3","0","0","RO","2025-01-02","80"\n'  # listed twice: keep the best rank
        + '"A1","Song A","Artist","9","0","0","JP","2025-01-02","80"\n'  # market Lift Lab does not cover
        + '"B2","Song B","Other","1","0","0","","2025-01-02","90"\n',  # global chart has no country
        encoding="utf-8",
    )
    data = read_kaggle_daily(csv)
    assert data.songs.to_dict("records") == [{"id": "sp_A1", "title": "Song A", "artist": "Artist", "spotify_id": "A1"}]
    assert data.ranks[["song_id", "country_code", "spotify_rank"]].to_dict("records") == [
        {"song_id": "sp_A1", "country_code": "RO", "spotify_rank": 3}
    ]
    assert "spotify_streams" not in data.ranks.columns  # ranks only: never invent a stream count
