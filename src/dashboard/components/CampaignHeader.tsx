import type { ReactNode } from "react";
import type { CampaignDashboard } from "@/lib/contracts";
import { CampaignTabs, type CampaignTab } from "./CampaignTabs";

/** The campaign's name (its phase shows only in the sidebar), its song, and the tabs between its pages. */
export function CampaignHeader({ campaign, current, actions }: {
  campaign: CampaignDashboard["campaign"] | undefined;
  current: CampaignTab;
  actions?: ReactNode;
}) {
  return (
    <>
      <header className="dash-head">
        <div className="dash-head__text">
          {campaign ? (
            <p className="dash-head__eyebrow">
              <span>{campaign.songTitle} by {campaign.artist}</span>
              <span className="dot" aria-hidden="true" />
              <span className="mono">{campaign.hashtag}</span>
            </p>
          ) : <div className="skeleton" style={{ height: 20, width: 260 }} />}
          <h1>{campaign?.title ?? "Campaign"}</h1>
        </div>
        {actions && <div className="dash-head__actions">{actions}</div>}
      </header>
      {campaign && <CampaignTabs campaignId={campaign.id} current={current} />}
    </>
  );
}
