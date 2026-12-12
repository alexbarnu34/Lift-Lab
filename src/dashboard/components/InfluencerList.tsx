import type { InfluencerRow, VideoSummary } from "@/lib/contracts";
import { INVITE_STATUS_TEXT, formatCompact, formatDate, formatInteger } from "./format";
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

/** Views of the influencer's campaign videos added up; null when none of them has a view count yet. */
function totalViews(row: InfluencerRow): number | null {
  const counted = row.videos.map((video) => video.views.value).filter((value): value is number => value !== null);
  return counted.length ? counted.reduce((sum, value) => sum + value, 0) : null;
}

function InfluencerItem({ row, hashtag }: { row: InfluencerRow; hashtag: string }) {
  const joined = row.status === "joined";
  const name = row.displayName ?? row.email;
  const views = totalViews(row);
  return (
    <details className="influencer">
      <summary className="influencer__summary">
        <span className={joined ? "avatar" : "avatar avatar--pending"} aria-hidden="true">{initials(row)}</span>
        <span className="influencer__who" title={row.email}>
          <span className="influencer__name">{name}</span>
          <span className="influencer__sub">
            {joined ? row.email : "Invite sent, waiting for the TikTok login"}
          </span>
        </span>
        <span className="influencer__num num">{row.videos.length}</span>
        <span className="influencer__num num">{views === null ? "–" : formatInteger(views)}</span>
        <span className="influencer__status">
          <span className={joined ? "pill pill--done" : "pill pill--pending"}>{INVITE_STATUS_TEXT[row.status]}</span>
        </span>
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
    <div className="influencers" role="table" aria-label="Influencers">
      <div className="influencers__head" role="row">
        <span role="columnheader" className="influencers__first">Influencer</span>
        <span role="columnheader" className="influencer__num">Videos</span>
        <span role="columnheader" className="influencer__num">Views</span>
        <span role="columnheader">Status</span>
        <span aria-hidden="true" />
      </div>
      {influencers.map((row) => <InfluencerItem key={row.influencerId} row={row} hashtag={hashtag} />)}
    </div>
  );
}

