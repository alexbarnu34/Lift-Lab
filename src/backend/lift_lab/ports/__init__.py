"""Ports: the abstractions the analysis depends on (DIP).

Adapters (simulated, chart source, Chartex, TikTok Display API) implement these.
They are chosen ONLY in lift_lab/jobs/* entry points.
Owner: Job 3. Changing a port is a contract change: tell the team.
"""
from lift_lab.ports.sources import (
    DailyStreamRow,
    DailySoundUsageRow,
    VideoSnapshotRow,
    StreamSource,
    SoundUsageSource,
    VideoStatsSource,
)

__all__ = [
    "DailyStreamRow",
    "DailySoundUsageRow",
    "VideoSnapshotRow",
    "StreamSource",
    "SoundUsageSource",
    "VideoStatsSource",
]
