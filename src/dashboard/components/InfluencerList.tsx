import type { InfluencerRow } from "@/lib/contracts";
import { SimulatedTag } from "./SimulatedTag";

// TODO(Job1): style. Videos are already filtered by the campaign hashtag.
export function InfluencerList({ influencers }: { influencers: InfluencerRow[] }) {
  return (
    <ul>
      {influencers.map((influencer) => (
        <li key={influencer.influencerId}>
          <details>
            <summary>
              {influencer.displayName ?? influencer.email} ({influencer.status})
            </summary>
            {influencer.videos.length === 0 && <p>No videos yet.</p>}
            <ul>
              {influencer.videos.map((video) => (
                <li key={video.id}>
                  <a href={video.shareUrl}>{video.description}</a>: {video.views.value ?? "no data"} views
                  <SimulatedTag source={video.views.source} />
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
