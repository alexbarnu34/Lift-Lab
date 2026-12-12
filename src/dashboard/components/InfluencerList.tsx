import type { InfluencerRow, VideoSummary } from "@/lib/contracts";
import { INVITE_STATUS_TEXT, formatCompact, formatDate } from "./format";
import { ChevronIcon } from "./icons";
import { SourcedFigure, SourceTag } from "./SourceTag";

// Videos arrive already filtered by the campaign hashtag. Each influencer opens to show them (progressive disclosure).

function initials(row: InfluencerRow): string {
  const name = row.displayName ?? row.email;
  return name.replace(/\(.*?\)/g, "").trim().slice(0, 1) || "?";
}

function VideoLine({ video }: { video: VideoSummary }) {
  const stats = [
    { label: "Views", value: video.views, extra: false },
    { label: "Likes", value: video.likes, extra: false },
    { label: "Comments", value: video.comments, extra: true },
    { label: "Shares", value: video.shares, extra: true },
  ];
  return (
    <li className="video">
      <div className="video__title">
        <a className="link video__desc" href={video.shareUrl} target="_blank" rel="noreferrer">
          {video.description}
          <span className="visually-hidden"> (opens TikTok)</span>
        </a>
        <span className="video__date">
          Posted {formatDate(video.postedAt)}
          <SourceTag source={video.views.source} />
        </span>
      </div>
      {stats.map((stat) => (
        <div key={stat.label} className={stat.extra ? "video__stat video__stat--extra" : "video__stat"}>
          <span className="video__stat-label">{stat.label}</span>
          <SourcedFigure value={stat.value} format={formatCompact} />
        </div>
      ))}
    </li>
  );
}

function InfluencerItem({ row, hashtag }: { row: InfluencerRow; hashtag: string }) {
  const joined = row.status === "joined";
  const name = row.displayName ?? row.email;
  return (
    <details className="influencer">
      <summary className="influencer__summary">
        <span className={joined ? "avatar" : "avatar avatar--pending"} aria-hidden="true">{initials(row)}</span>
        <span style={{ minWidth: 0 }}>
          <span className="influencer__name" style={{ display: "block" }}>{name}</span>
          <span className="influencer__sub" style={{ display: "block" }}>
            {joined ? row.email : "Invite sent, waiting for the TikTok login"}
          </span>
        </span>
        <span className="influencer__count">
          {row.videos.length} {row.videos.length === 1 ? "video" : "videos"}
        </span>
        <span className={joined ? "pill pill--done" : "pill pill--quiet"}>{INVITE_STATUS_TEXT[row.status]}</span>
        <span className="chevron" aria-hidden="true"><ChevronIcon /></span>
      </summary>
      {row.videos.length > 0 ? (
        <ul className="videos">
          {row.videos.map((video) => <VideoLine key={video.id} video={video} />)}
        </ul>
      ) : (
        <div className="videos">
          <p className="videos__empty">
            {joined
              ? <>No videos with <span className="mono">{hashtag}</span> yet. They show up here once posted.</>
              : "Videos show up here after the influencer logs in with TikTok."}
          </p>
        </div>
      )}
    </details>
  );
}

export function InfluencerList({ influencers, hashtag }: { influencers: InfluencerRow[]; hashtag: string }) {
  if (influencers.length === 0) {
    return <div className="empty"><p>No influencers invited to this campaign.</p></div>;
  }
  return (
    <div className="influencers">
      {influencers.map((row) => <InfluencerItem key={row.influencerId} row={row} hashtag={hashtag} />)}
    </div>
  );
}

