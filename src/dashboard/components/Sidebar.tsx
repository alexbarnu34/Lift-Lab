"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { CampaignListItem, SessionUser } from "@/lib/contracts";
import { getCampaigns } from "@/lib/api";
import { onCampaignsChanged } from "./campaignEvents";
import { campaignPhase, stripSimulatedMarks } from "./format";

export function Sidebar({ user }: { user: SessionUser }) {
  const router = useRouter();
  const pathname = usePathname();
  const [campaigns, setCampaigns] = useState<CampaignListItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() => {
    getCampaigns()
      .then((list) => { setCampaigns(stripSimulatedMarks(list)); setLoadFailed(false); })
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
        <Link href="/campaigns" className="brand"><span className="logo" aria-hidden="true" /><span className="visually-hidden">Lift Lab</span></Link>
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
            const phase = campaignPhase(campaign.start, campaign.durationDays, now);
            return (
              <li key={campaign.id}>
                <Link href={href} className="campaign-link" aria-current={current ? "page" : undefined}>
                  <span className="campaign-link__title">{campaign.title}</span>
                  <span className="campaign-link__meta">
                    <span className="status-dot" data-phase={phase.kind} aria-hidden="true" />
                    <span className="visually-hidden">{phase.label}, </span>{phase.date}
                  </span>
                </Link>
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
