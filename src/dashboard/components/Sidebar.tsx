"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import type { CampaignListItem, SessionUser } from "@/lib/contracts";
import { getCampaigns } from "@/lib/api";
import { onCampaignsChanged } from "./campaignEvents";
import { ChatHistoryList } from "./ChatHistoryList";
import { addDays, formatShortDate } from "./format";
import { SourceTag } from "./SourceTag";

function campaignPhase(campaign: CampaignListItem, now: Date): string {
  const start = new Date(campaign.start);
  const end = new Date(addDays(campaign.start, campaign.durationDays));
  if (now < start) return `Starts ${formatShortDate(campaign.start)}`;
  if (now >= end) return "Finished";
  return `Running, ends ${formatShortDate(end.toISOString())}`;
}

export function Sidebar({ user }: { user: SessionUser }) {
  const router = useRouter();
  const pathname = usePathname();
  const [campaigns, setCampaigns] = useState<CampaignListItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() => {
    getCampaigns()
      .then((list) => { setCampaigns(list); setLoadFailed(false); })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    load();
    return onCampaignsChanged(load);
  }, [load]);

  async function logOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const now = new Date();

  return (
    <aside className="sidebar" aria-label="Campaigns">
      <div className="sidebar__top">
        <Link href="/campaigns" className="brand"><span className="mark" data-mark="ring" aria-hidden="true" />Lift Lab</Link>
        <span className="sidebar__label">{user.labelName}</span>
      </div>

      <Link href="/campaigns/new" className="btn btn--primary btn--block">New campaign</Link>

      <nav className="sidebar__nav" aria-labelledby="campaigns-heading">
        <h2 className="sidebar__heading" id="campaigns-heading">Campaigns</h2>
        {campaigns === null && !loadFailed && <div className="skeleton" style={{ height: 120 }} />}
        {loadFailed && <p className="sidebar__label sidebar__note">Campaigns could not load. Refresh the page.</p>}
        {campaigns?.length === 0 && <p className="sidebar__label sidebar__note">No campaigns yet.</p>}
        <ul className="campaign-list">
          {campaigns?.map((campaign) => {
            const href = `/campaigns/${campaign.id}`;
            const current = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={campaign.id}>
                <Link href={href} className="campaign-link" aria-current={current ? "page" : undefined}>
                  <span className="campaign-link__title">{campaign.title}</span>
                  <span className="campaign-link__meta">
                    {campaignPhase(campaign, now)}
                    {campaign.isSeeded && <SourceTag source="simulated" />}
                  </span>
                </Link>
                {current && (
                  <Suspense fallback={null}>
                    <ChatHistoryList campaignId={campaign.id} />
                  </Suspense>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="sidebar__foot">
        <span className="sidebar__user" title={user.email}>{user.email}</span>
        <button type="button" className="btn btn--secondary btn--block" onClick={logOut}>Log out</button>
      </div>
    </aside>
  );
}
