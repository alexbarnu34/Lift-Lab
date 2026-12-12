"""Ports: the abstractions the analysis depends on (DIP).

Adapters (simulated, chart source, Chartex, TikTok Display API, Spotify for Artists city export) implement these.
They are chosen ONLY in lift_lab/jobs/* entry points.
Owner: Job 3. Changing a port is a contract change: tell the team.
"""
from lift_lab.ports.sources import (
    CityPanelSource,
    DailyCityInputRow,
    DailySoundUsageRow,
    DailyStreamRow,
    SoundUsageSource,
    StreamSource,
    VideoCityViewRow,
    VideoCityViewsSource,
    VideoSnapshotRow,
    VideoStatsSource,
)

__all__ = [
    "CityPanelSource",
    "DailyCityInputRow",
    "DailyStreamRow",
    "DailySoundUsageRow",
    "VideoSnapshotRow",
    "StreamSource",
    "SoundUsageSource",
    "VideoStatsSource",
    "VideoCityViewRow",
    "VideoCityViewsSource",
]
