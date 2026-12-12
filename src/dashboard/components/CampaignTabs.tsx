import Link from "next/link";

/** Two views of one campaign: the overview (verdict, targets) and the city and creator detail, kept apart so neither page is crowded. */
export function CampaignTabs({ campaignId, current }: { campaignId: string; current: "overview" | "cities" }) {
  const tabs = [
    { key: "overview", label: "Overview", href: `/campaigns/${campaignId}` },
    { key: "cities", label: "Cities and creators", href: `/campaigns/${campaignId}/cities` },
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
