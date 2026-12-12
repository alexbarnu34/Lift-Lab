"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import type { CampaignDashboard } from "@/lib/contracts";
import { getDashboard } from "@/lib/api";
import { CampaignTabs } from "@/components/CampaignTabs";
import { GeoLiftSection } from "@/components/GeoLiftSection";
import { useGeoLift } from "@/components/useGeoLift";

/** City Geo-Lift and creator attribution (MVP-16, MVP-17) on their own page, so the overview stays short. */
export default function CampaignCitiesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dashboard, setDashboard] = useState<CampaignDashboard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const geoLift = useGeoLift(id);

  useEffect(() => {
    setDashboard(null);
    setLoadError(false);
    getDashboard(id).then(setDashboard).catch(() => setLoadError(true));
  }, [id]);

  if (loadError) {
    return (
      <div className="page">
        <div className="empty">
          <h1>This campaign could not load</h1>
          <p>Refresh the page. If the database was asleep, it wakes up in a few seconds.</p>
        </div>
      </div>
    );
  }

  const campaign = dashboard?.campaign;

  return (
    <div className="dash" data-chat="closed">
      <div className="dash__content">
        <div className="dash__inner">
          <header className="dash-head">
            <div className="dash-head__text">
              {campaign ? (
                <p className="dash-head__eyebrow">
                  <span>{campaign.songTitle} by {campaign.artist}</span>
                  <span className="dot" aria-hidden="true" />
                  <span className="mono">{campaign.hashtag}</span>
                </p>
              ) : <div className="skeleton" style={{ height: 20, width: 260 }} />}
              <h1>{campaign?.title ?? "Cities and creators"}</h1>
            </div>
          </header>
          <CampaignTabs campaignId={id} current="cities" />

          {campaign?.isSeeded && (
            <p className="banner banner--simulated">
              This campaign runs on simulated demo data. Every number shows where it comes from.
            </p>
          )}

          {geoLift.state.kind === "hidden" ? (
            <div className="empty">
              <h2>No city data for this campaign yet</h2>
              <p>The city results show here once the analysis has run. <Link className="link" href={`/campaigns/${id}`}>Back to the overview</Link></p>
            </div>
          ) : (
            <GeoLiftSection key={id} state={geoLift.state} onRetry={geoLift.reload} />
          )}
        </div>
      </div>
    </div>
  );
}
