"""Chartex adapter."""
from datetime import date

from lift_lab.ports import DailySoundUsageRow, SoundUsageSource


class ChartexSoundUsageSource(SoundUsageSource):
    """Real source: the Chartex API, sound-level creates per day. Rows carry source="chartex".

    Sound-level data only: no usernames, no profiles.
    """

    def fetch_daily_sound_usage(self, song_key: str, start: date, end: date) -> list[DailySoundUsageRow]:
        # TODO(Job3/Job4): read the official Chartex docs for endpoints, auth and rate limits. Never guess them.
        raise NotImplementedError("TODO(Job3/Job4): call the Chartex API for sound-level creates behind SoundUsageSource")
