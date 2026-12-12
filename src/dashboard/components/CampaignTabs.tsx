import Link from "next/link";

export type CampaignTab = "overview" | "cities" | "chats";

/** The views of one campaign, kept apart so no page is crowded: overview, country and creator detail, saved chats. */
export function CampaignTabs({ campaignId, current }: { campaignId: string; current: CampaignTab }) {
  const tabs = [
    { key: "overview", label: "Overview", href: `/campaigns/${campaignId}` },
    { key: "cities", label: "Countries and creators", href: `/campaigns/${campaignId}/cities` },
    { key: "chats", label: "Chats", href: `/campaigns/${campaignId}/chats` },
  ] as const;
  return (
    <nav className="tabs" aria-label="Campaign views">
      {tabs.map((tab) => (
        <Link key={tab.key} href={tab.href} className="tabs__link" aria-current={tab.key === current ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
