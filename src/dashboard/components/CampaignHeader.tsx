import type { ReactNode } from "react";
import type { CampaignDashboard } from "@/lib/contracts";
import { CampaignTabs, type CampaignTab } from "./CampaignTabs";

/** The campaign's name (its phase shows only in the sidebar), its song, and the tabs between its pages. */
export function CampaignHeader({ campaignId, campaign, current, actions }: {
  campaignId: string;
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
          ) : <span className="skeleton skeleton--line" style={{ width: 260 }} />}
          {campaign ? <h1>{campaign.title}</h1> : (
            <h1 className="skeleton skeleton--title" aria-busy="true"><span className="visually-hidden">Loading the campaign</span></h1>
          )}
        </div>
        {actions && <div className="dash-head__actions">{actions}</div>}
      </header>
      <CampaignTabs campaignId={campaignId} current={current} />
    </>
  );
}
