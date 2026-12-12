"use client";

import { use } from "react";
import { useInvite } from "@/components/useInvite";
import { InviteProblem, InviteSkeleton } from "@/components/InviteStates";
import { CheckIcon } from "@/components/icons";

const NEXT_STEPS = [
  "Post in the TikTok app as usual and add the campaign hashtag to each video.",
  "Once a day we read the views, likes, comments and shares of those public videos.",
  "The label sees the campaign's reach. To stop, remove Lift Lab from your TikTok connected apps and we delete what we read.",
];

export default function InviteJoinedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { state, retry } = useInvite(token);

  return (
    <main className="centered">
      <div className="centered__card">
        <span className="brand centered__brand"><span className="logo" aria-hidden="true" /><span className="visually-hidden">Lift Lab</span></span>
        {state.kind === "loading" && <InviteSkeleton />}
        {state.kind === "unknown" && <InviteProblem kind="unknown" />}
        {state.kind === "error" && <InviteProblem kind="error" onRetry={retry} />}
        {state.kind === "ready" && (
          <>
            <div className="stack stack--tight">
              <span className="joined__check" aria-hidden="true"><CheckIcon /></span>
              <h1>You joined {state.info.campaignTitle}</h1>
              <p className="muted">
                Your TikTok is connected to the {state.info.labelName} campaign for <strong className="ink">{state.info.songTitle}</strong> by {state.info.artist}.
              </p>
            </div>
            <section className="card stack" aria-labelledby="next-heading">
              <h2 id="next-heading" className="invite__h2">What happens next</h2>
              <ol className="steps">
                {NEXT_STEPS.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </section>
            <p className="muted note">You can close this page.</p>
          </>
        )}
      </div>
    </main>
  );
}
