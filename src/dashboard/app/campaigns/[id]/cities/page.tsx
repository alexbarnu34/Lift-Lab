"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import type { CampaignDashboard } from "@/lib/contracts";
import { getDashboard } from "@/lib/api";
import { CampaignHeader } from "@/components/CampaignHeader";
import { useCampaignChat } from "@/components/useCampaignChat";
import { GeoLiftSection } from "@/components/GeoLiftSection";
import { stripSimulatedMarks } from "@/components/format";
import { cachedDashboard, rememberDashboard } from "@/components/campaignCache";
import { useGeoLift } from "@/components/useGeoLift";

/** Country Geo-Lift and creator attribution (MVP-16, MVP-17) on their own page, so the overview stays short. */
export default function CampaignCitiesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dashboard, setDashboard] = useState<CampaignDashboard | null>(() => cachedDashboard(id) ?? null);
  const chat = useCampaignChat(id, dashboard?.campaign.title);
  const [loadError, setLoadError] = useState(false);
  const geoLift = useGeoLift(id);

  useEffect(() => {
    setDashboard(cachedDashboard(id) ?? null);
    setLoadError(false);
    getDashboard(id)
      .then((found) => {
        const clean = stripSimulatedMarks(found);
        rememberDashboard(id, clean);
        setDashboard(clean);
      })
      .catch(() => { if (!cachedDashboard(id)) setLoadError(true); });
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
    <div className="dash" data-chat={chat.open ? "open" : "closed"}>
      <div className="dash__content">
        <div className="dash__inner">
          <CampaignHeader campaignId={id} campaign={campaign} current="cities" actions={chat.button} />

          {geoLift.state.kind === "hidden" ? (
            <div className="empty">
              <h2>No country data for this campaign yet</h2>
              <p>The country results show here once the analysis has run. <Link className="link" href={`/campaigns/${id}`}>Back to the overview</Link></p>
            </div>
          ) : (
            <GeoLiftSection key={id} state={geoLift.state} onRetry={geoLift.reload} />
          )}
        </div>
      </div>
      {chat.panel}
    </div>
  );
}
