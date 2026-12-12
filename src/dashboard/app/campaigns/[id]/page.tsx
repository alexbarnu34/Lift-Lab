"use client";

import { use, useEffect, useState } from "react";
import type { CampaignDashboard, VerdictView } from "@/lib/contracts";
import { getDashboard, getVerdict } from "@/lib/api";
import { ChatPanel } from "@/components/ChatPanel";
import { InfluencerList } from "@/components/InfluencerList";
import { TargetCard } from "@/components/TargetCard";
import { TimeBar } from "@/components/TimeBar";
import { VerdictBoxes } from "@/components/VerdictBoxes";

// TODO(Job1): style the whole dashboard. TODO(Job2): show the final verdict automatically when isFinished.
export default function CampaignDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dashboard, setDashboard] = useState<CampaignDashboard | null>(null);
  const [verdict, setVerdict] = useState<VerdictView | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [quoted, setQuoted] = useState<string | undefined>();

  useEffect(() => {
    getDashboard(id).then(setDashboard);
    setVerdict(null);
  }, [id]);

  function reply(quotedText: string) {
    setQuoted(quotedText);
    setChatOpen(true);
  }

  if (!dashboard) return <p>Loading...</p>;

  return (
    <div className="dashboard">
      <section>
        <h1>{dashboard.campaign.title}</h1>
        <p>{dashboard.campaign.songTitle} by {dashboard.campaign.artist} ({dashboard.campaign.hashtag})</p>
        <TimeBar ratio={dashboard.timeElapsedRatio} />
        <h2>Influencers</h2>
        <InfluencerList influencers={dashboard.influencers} />
        <h2>Targets</h2>
        <div className="cards">
          {dashboard.targets.map((target) => <TargetCard key={target.metric} target={target} />)}
        </div>
        <button onClick={() => getVerdict(id, "intermediate").then(setVerdict)}>Intermediate verdict</button>
        {verdict && <VerdictBoxes verdict={verdict} onReply={reply} />}
        <button onClick={() => setChatOpen(!chatOpen)}>{chatOpen ? "Close chat" : "Open chat"}</button>
      </section>
      {chatOpen && <ChatPanel campaignId={id} quotedVerdictBox={quoted} />}
    </div>
  );
}
