"""Chart source adapter."""
from datetime import date

from lift_lab.ports import DailyStreamRow, StreamSource


class ChartStreamSource(StreamSource):
    """Real source: the Spotify Romania daily chart (e.g. kworb). Rows carry source="kworb".

    A day the song is off the chart yields no row (missing, never zero).
    """

    def fetch_daily_streams(self, song_key: str, start: date, end: date) -> list[DailyStreamRow]:
        # TODO(Job3/Job4): check the chart site's terms of use and robots rules first; cache responses
        # under data/cache/. Do not invent endpoints: if access is not allowed, keep this mocked.
        raise NotImplementedError("TODO(Job3/Job4): fetch the Spotify RO daily chart (kworb) behind StreamSource")
