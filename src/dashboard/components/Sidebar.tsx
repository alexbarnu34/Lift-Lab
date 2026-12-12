"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CampaignListItem } from "@/lib/contracts";
import { getCampaigns } from "@/lib/api";

// TODO(Job1): style.
export function Sidebar() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<CampaignListItem[]>([]);

  useEffect(() => {
    getCampaigns().then(setCampaigns);
  }, []);

  async function logOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <aside>
      <Link href="/campaigns/new">New campaign</Link>
      <ul>
        {campaigns.map((campaign) => (
          <li key={campaign.id}>
            <Link href={`/campaigns/${campaign.id}`}>{campaign.title}</Link>
          </li>
        ))}
      </ul>
      <button onClick={logOut}>Log out</button>
    </aside>
  );
}
