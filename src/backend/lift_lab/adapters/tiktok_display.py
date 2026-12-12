"""TikTok Display API adapter."""
from datetime import datetime

from lift_lab.ports import VideoSnapshotRow, VideoStatsSource


class TikTokDisplayVideoStatsSource(VideoStatsSource):
    """Real source: TikTok Display API `video.list` (sandbox, scope video.list), with the influencer's consent.

    It returns lifetime totals (views, likes, comments, shares) per video; the history is built by
    storing a snapshot at every import. Rows carry source="tiktok".
    """

    def fetch_snapshots(self, tiktok_video_ids: list[str], start: datetime, end: datetime) -> list[VideoSnapshotRow]:
        # TODO(Job3/Job4): call video.list with the stored access token; never download video or audio.
        raise NotImplementedError("TODO(Job3/Job4): read TikTok Display API video.list behind VideoStatsSource")
