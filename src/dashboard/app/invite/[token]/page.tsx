"use client";

import Link from "next/link";
import { use, useState } from "react";
import { TIKTOK_FIELD_TEXT, useInvite } from "@/components/useInvite";
import { InviteProblem, InviteSkeleton } from "@/components/InviteStates";
import type { InviteInfo } from "@/lib/contracts";

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { state, retry } = useInvite(token);

  return (
    <main className="centered">
      <div className="centered__card centered__card--wide">
        <span className="brand centered__brand"><span className="logo" aria-hidden="true" /><span className="visually-hidden">Lift Lab</span></span>
        {state.kind === "loading" && <InviteSkeleton />}
        {state.kind === "unknown" && <InviteProblem kind="unknown" />}
        {state.kind === "error" && <InviteProblem kind="error" onRetry={retry} />}
        {state.kind === "ready" && state.info.status === "joined" && <AlreadyJoined token={token} info={state.info} />}
        {state.kind === "ready" && state.info.status === "invited" && <Consent token={token} info={state.info} />}
      </div>
    </main>
  );
}

function Consent({ token, info }: { token: string; info: InviteInfo }) {
  const [agreed, setAgreed] = useState(false);

  // The login route redirects to TikTok; a full navigation, not client routing.
  function logIn() {
    window.location.assign(`/api/tiktok/login?token=${encodeURIComponent(token)}`);
  }

  return (
    <>
      <div className="stack stack--tight">
        <p className="eyebrow">{info.labelName} invites you to join a campaign</p>
        <h1>{info.campaignTitle}</h1>
        <p className="muted">
          For <strong className="ink">{info.songTitle}</strong> by {info.artist}. Connect your TikTok once, then keep posting in the
          TikTok app with the campaign hashtag. We follow the reach of your public posts.
        </p>
      </div>

      <section className="stack stack--tight" aria-labelledby="read-heading">
        <h2 id="read-heading" className="invite__h2">What we read from your public videos</h2>
        <ul className="consent-list">
          {info.dataWeRead.map((field) => {
            const text = TIKTOK_FIELD_TEXT[field];
            return (
              <li key={field}>
                <span>{text?.label ?? field}</span>
                <span className="muted">{text?.why ?? ""}</span>
              </li>
            );
          })}
        </ul>
        <p className="muted note">
          Read-only access (TikTok scope <span className="mono">video.list</span>). We never read your name, profile photo, followers,
          messages or private videos, and we never post for you. Remove Lift Lab from your TikTok connected apps at any time and we
          delete what we read.
        </p>
      </section>

      <div className="card stack">
        <label className="checkbox">
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} aria-describedby="consent-hint" />
          <span>I agree that Lift Lab reads the fields above from my public TikTok videos for this campaign.</span>
        </label>
        <button className="btn btn--tiktok btn--block" type="button" disabled={!agreed} onClick={logIn} aria-describedby="consent-hint">
          Log in with TikTok
        </button>
        <p className="muted note" id="consent-hint">
          {agreed ? "You will go to TikTok to confirm, then come back here." : "Tick the box to continue."}
        </p>
      </div>
    </>
  );
}

function AlreadyJoined({ token, info }: { token: string; info: InviteInfo }) {
  return (
    <div className="stack stack--tight">
      <p className="eyebrow">{info.labelName}</p>
      <h1>You already joined {info.campaignTitle}</h1>
      <p className="muted">Your TikTok is connected. Keep posting in the TikTok app with the campaign hashtag.</p>
      <p><Link className="link" href={`/invite/${encodeURIComponent(token)}/joined`}>See what happens next</Link></p>
    </div>
  );
}
