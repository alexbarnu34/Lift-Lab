"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getCampaigns } from "@/lib/api";
import { PlusIcon } from "@/components/icons";

// With campaigns: open the first one. Without: the empty state points to "New campaign".
export default function CampaignsIndexPage() {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "empty" | "error">("loading");

  useEffect(() => {
    getCampaigns()
      .then((campaigns) => {
        if (campaigns.length > 0) router.replace(`/campaigns/${campaigns[0].id}`);
        else setState("empty");
      })
      .catch(() => setState("error"));
  }, [router]);

  if (state === "loading") return <div className="page"><div className="skeleton" style={{ height: 240 }} /></div>;

  return (
    <div className="page">
      <div className="empty">
        {state === "error" ? (
          <>
            <h1>Campaigns could not load</h1>
            <p>Refresh the page. If it keeps failing, the database may be waking up: wait a few seconds.</p>
          </>
        ) : (
          <>
            <h1>Create your first campaign</h1>
            <p>Add the song, the dates, four targets and the influencers you work with. We send each one an invite link.</p>
            <Link href="/campaigns/new" className="btn btn--primary"><PlusIcon />New campaign</Link>
          </>
        )}
      </div>
    </div>
  );
}
