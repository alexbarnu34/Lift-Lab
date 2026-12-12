"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CampaignDashboard, VerdictKind, VerdictView } from "@/lib/contracts";
import { getDashboard, getVerdict } from "@/lib/api";
import { ChatPanel } from "@/components/ChatPanel";
import { CampaignHeader } from "@/components/CampaignHeader";
import { RowsSkeleton, TargetsSkeleton } from "@/components/Skeletons";
import { cachedDashboard, cachedVerdict, rememberDashboard, rememberVerdict } from "@/components/campaignCache";
import { stripSimulatedMarks } from "@/components/format";
import { useGeoLift } from "@/components/useGeoLift";
import { InfluencerList } from "@/components/InfluencerList";
import { TargetCard } from "@/components/TargetCard";
import { TimeBar } from "@/components/TimeBar";
import { VerdictBoxes } from "@/components/VerdictBoxes";

type VerdictState =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "shown"; verdict: VerdictView };

// HACKATHON SHORTCUT: lib/api.ts throws a plain Error whose message ends in the HTTP status.
// Proper fix (Job 2): an ApiError with a status field, so pages can tell "none yet" from "failed".
function isNotFound(error: unknown): boolean {
  return error instanceof Error && /: 404$/.test(error.message);
}

const NO_VERDICT_YET: Record<VerdictKind, string> = {
  intermediate: "No verdict yet: the analysis has not run for this campaign.",
  final: "The final verdict is not ready yet. It appears once the analysis runs after the campaign ends.",
};

function DashboardSkeleton() {
  // Same sections as the loaded page: target cards, then the influencer table.
  return (
    <>
      <section className="section" aria-busy="true" aria-label="Loading the campaign">
        <span className="skeleton skeleton--line" style={{ width: 120, height: 20 }} />
        <TargetsSkeleton />
      </section>
      <section className="section" aria-hidden="true">
        <span className="skeleton skeleton--line" style={{ width: 140, height: 20 }} />
        <RowsSkeleton rows={5} />
      </section>
    </>
  );
}

export default function CampaignDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dashboard, setDashboard] = useState<CampaignDashboard | null>(() => cachedDashboard(id) ?? null);
  const [loadError, setLoadError] = useState(false);
  const [verdict, setVerdict] = useState<VerdictState>({ kind: "none" });
  const [chatOpen, setChatOpen] = useState(false);
  const [chatStarted, setChatStarted] = useState(false);
  const [quoted, setQuoted] = useState<string | undefined>();
  const verdictRef = useRef<HTMLDivElement>(null);
  const scrollToVerdict = useRef(false);
  const geoLift = useGeoLift(id);
  const router = useRouter();
  const chatParam = useSearchParams().get("chat");
  // The chat the panel shows; a new key remounts the panel only when a chat is picked, not when one is saved.
  const [chatThread, setChatThread] = useState<{ id?: string; key: number }>({ key: 0 });
  const handledChatParam = useRef<string | null>(null);

  // Picking a chat in the sidebar (?chat=<id> or ?chat=new) opens it in the panel.
  useEffect(() => {
    if (!chatParam || chatParam === handledChatParam.current) return;
    handledChatParam.current = chatParam;
    setChatThread((previous) => ({ id: chatParam === "new" ? undefined : chatParam, key: previous.key + 1 }));
    setChatStarted(true);
    setChatOpen(true);
  }, [chatParam]);

  function rememberChat(threadId: string) {
    if (handledChatParam.current === threadId) return;
    handledChatParam.current = threadId;
    router.replace(`/campaigns/${id}?chat=${threadId}`, { scroll: false });
  }

  function startNewChat() {
    router.replace(`/campaigns/${id}?chat=new`, { scroll: false });
  }

  useEffect(() => {
    // Shown at once from this tab's cache when the campaign was opened before, then refreshed.
    setDashboard(cachedDashboard(id) ?? null);
    setLoadError(false);
    setVerdict({ kind: "none" });
    getDashboard(id)
      .then((found) => {
        const clean = stripSimulatedMarks(found);
        rememberDashboard(id, clean);
        setDashboard(clean);
      })
      .catch(() => { if (!cachedDashboard(id)) setLoadError(true); });
  }, [id]);

  function loadVerdict(kind: VerdictKind) {
    // Staging: a verdict asked for with the button is brought into view; the automatic final one is not.
    scrollToVerdict.current = kind === "intermediate";
    const seen = cachedVerdict(id, kind);
    setVerdict(seen ? { kind: "shown", verdict: seen } : { kind: "loading" });
    getVerdict(id, kind)
      .then((found) => {
        const clean = stripSimulatedMarks(found);
        rememberVerdict(id, kind, clean);
        setVerdict({ kind: "shown", verdict: clean });
      })
      .catch((error) =>
        seen ? undefined : setVerdict({
          kind: "error",
          message: isNotFound(error) ? NO_VERDICT_YET[kind] : "The verdict could not load. Try again in a few seconds.",
        }),
      );
  }

  // When the campaign's time is over, the final verdict shows without a click.
  useEffect(() => {
    if (dashboard?.isFinished) loadVerdict("final");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard?.isFinished, id]);

  useEffect(() => {
    if (verdict.kind !== "shown" || !scrollToVerdict.current) return;
    scrollToVerdict.current = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    verdictRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [verdict]);

  function openCities() {
    router.push(`/campaigns/${id}/cities`);
  }

  function openChat() {
    setChatStarted(true);
    setChatOpen(true);
  }

  function reply(quotedText: string) {
    setQuoted(quotedText);
    openChat();
  }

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
  const joined = dashboard?.influencers.filter((row) => row.status === "joined").length ?? 0;
  const pending = (dashboard?.influencers.length ?? 0) - joined;

  return (
    <div className="dash" data-chat={chatOpen ? "open" : "closed"}>
      {!dashboard || !campaign ? (
        <div className="dash__content">
          <div className="dash__inner">
            <CampaignHeader campaignId={id} campaign={undefined} current="overview" />
            <DashboardSkeleton />
          </div>
        </div>
      ) : (
        <div className="dash__content">
          <div className="dash__inner">
            <CampaignHeader
              campaignId={id} campaign={campaign} current="overview"
              actions={
                <button
                  type="button" className="btn btn--secondary" aria-expanded={chatOpen} aria-controls="campaign-chat"
                  onClick={() => (chatOpen ? setChatOpen(false) : openChat())}
                >
                  {chatOpen ? "Close chat" : "Ask about this campaign"}
                </button>
              }
            />

            <section className="section" aria-labelledby="targets-heading">
              <div className="section__head">
                <h2 id="targets-heading">Targets</h2>
                <p className="section__meta">Status is worked out from each goal and today’s numbers</p>
              </div>
              <div className="targets">
                {dashboard.targets.map((target) => <TargetCard key={target.metric} target={target} />)}
              </div>
            </section>

            <section className="section" aria-labelledby="influencers-heading">
              <div className="section__head">
                <h2 id="influencers-heading">Influencers</h2>
                <p className="section__meta"><span className="num">{joined}</span> joined · <span className="num">{pending}</span> pending</p>
              </div>
              <InfluencerList influencers={dashboard.influencers} hashtag={campaign.hashtag} />
            </section>

            <section className="section" aria-labelledby="time-heading">
              <div className="section__head">
                <h2 id="time-heading">Campaign time</h2>
                <p className="section__meta"><span className="num">{campaign.durationDays}</span> days</p>
              </div>
              <TimeBar
                start={campaign.start} durationDays={campaign.durationDays}
                ratio={dashboard.timeElapsedRatio} isFinished={dashboard.isFinished}
              />
              {!dashboard.isFinished && (
                <div className="verdict-action">
                  <button
                    type="button" className="btn btn--primary" disabled={verdict.kind === "loading"}
                    onClick={() => loadVerdict("intermediate")}
                  >
                    {verdict.kind === "shown" ? "Refresh intermediate verdict" : "See intermediate verdict"}
                  </button>
                  <p className="section__meta">Based on the data collected so far. The final verdict shows by itself when the campaign ends.</p>
                </div>
              )}
            </section>

            <div ref={verdictRef} style={{ scrollMarginTop: 24 }}>
              {verdict.kind === "loading" && <div className="skeleton" style={{ height: 320 }} aria-busy="true" />}
              {verdict.kind === "error" && <p className="banner" role="alert">{verdict.message}</p>}
              {verdict.kind === "shown" && (
                <VerdictBoxes
                  verdict={verdict.verdict} onReply={reply}
                  geo={geoLift.state.kind === "ready" ? geoLift.state.geo : null}
                  onSeeCities={openCities}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {/* Mounted on first open and kept while closed, so the conversation survives closing the panel. */}
      {chatStarted && (
        <div id="campaign-chat" className="chat-slot" hidden={!chatOpen}>
          <ChatPanel
            key={`${id}:${chatThread.key}`} campaignId={id} campaignTitle={campaign?.title ?? "This campaign"}
            threadId={chatThread.id} onThreadSaved={rememberChat} onNewChat={startNewChat}
            quotedVerdictBox={quoted} onClearQuote={() => setQuoted(undefined)} onClose={() => setChatOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
