"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import type { CreateCampaignResponse, TargetMetric } from "@/lib/contracts";
import { createCampaign } from "@/lib/api";
import { announceCampaignsChanged } from "@/components/campaignEvents";
import { addDays, formatDate } from "@/components/format";
import { CheckIcon, CopyIcon, PeopleGlyph, SoundGlyph, StreamsGlyph, ViewsGlyph } from "@/components/icons";

// Default effect: sensible values already filled in, so the marketer only changes what differs.
const DEFAULT_DURATION_DAYS = 14;
const TARGETS: { metric: TargetMetric; label: string; unit: string; glyph: () => ReactElement; defaultGoal: number }[] = [
  { metric: "influencers_joined", label: "Influencers joined", unit: "influencers", glyph: PeopleGlyph, defaultGoal: 5 },
  { metric: "campaign_views", label: "Campaign views", unit: "views", glyph: ViewsGlyph, defaultGoal: 100_000 },
  { metric: "sound_creates", label: "Sound creates", unit: "creates", glyph: SoundGlyph, defaultGoal: 1_000 },
  { metric: "extra_streams", label: "Extra streams", unit: "streams", glyph: StreamsGlyph, defaultGoal: 20_000 },
];

type FieldName = "title" | "songTitle" | "artist" | "start" | "durationDays" | "influencerEmails" | TargetMetric;
type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Postel's law: accept emails separated by commas, semicolons, spaces or new lines; drop repeats. */
function parseEmails(raw: string): { valid: string[]; invalid: string[] } {
  const unique = [...new Set(raw.split(/[\s,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean))];
  return {
    valid: unique.filter((item) => EMAIL_PATTERN.test(item)),
    invalid: unique.filter((item) => !EMAIL_PATTERN.test(item)),
  };
}

/** "100,000" and "100 000" both read as 100000. */
function parseWholeNumber(raw: string): number {
  const cleaned = raw.replace(/[\s,._]/g, "");
  return /^\d+$/.test(cleaned) ? Number(cleaned) : NaN;
}

function absoluteUrl(url: string): string {
  return url.startsWith("http") ? url : `${window.location.origin}${url}`;
}

function CopyButton({ text, label, idleText = "Copy" }: { text: string; label: string; idleText?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }
  return (
    <button type="button" className="btn btn--secondary btn--small copy-btn" onClick={copy} aria-label={label}>
      {copied ? <CheckIcon /> : <CopyIcon />}{copied ? "Copied" : idleText}
    </button>
  );
}

function CreatedCampaign({ created, title }: { created: CreateCampaignResponse; title: string }) {
  const links = created.inviteLinks.map((link) => ({ ...link, url: absoluteUrl(link.url) }));
  const allLinks = links.map((link) => `${link.email}: ${link.url}`).join("\n");
  return (
    <div className="page">
      <div className="create">
        <div className="stack stack--tight">
          <h1>Campaign created</h1>
          <p className="muted">
            <strong className="created-title">{title}</strong> is ready. Influencers post with the hashtag <span className="mono created-hashtag">{created.hashtag}</span>.
            Send each one their invite link. It opens the TikTok login and the consent screen.
          </p>
        </div>

        <section className="card form-section" aria-labelledby="invites-heading">
          <div className="section__head">
            <h2 id="invites-heading">Invite links</h2>
            {links.length > 1 && <CopyButton text={allLinks} label="Copy all invite links" idleText="Copy all" />}
          </div>
          {links.length === 0 ? (
            <p className="muted">No influencers were added. You can invite them later.</p>
          ) : (
            <>
            {links.some((link) => !link.emailSent) && (
              <p className="muted">Some invites were not emailed. Copy those links and send them yourself.</p>
            )}
            <ul className="invite-list">
              {links.map((link) => (
                <li key={link.email} className="invite-row">
                  <span className="invite-row__email">{link.email}</span>
                  <span className="invite-row__url" title={link.url}>{link.url}</span>
                  {link.emailSent ? (
                    <span className="pill pill--good pill--small">Emailed</span>
                  ) : (
                    <span className="pill pill--warn pill--small">Not emailed</span>
                  )}
                  <CopyButton text={link.url} label={`Copy the invite link for ${link.email}`} />
                </li>
              ))}
            </ul>
            </>
          )}
        </section>

        <div className="btn-row">
          <Link href={`/campaigns/${created.campaignId}`} className="btn btn--primary">Open the dashboard</Link>
          <a href="/campaigns/new" className="btn btn--secondary">Create another</a>
        </div>
      </div>
    </div>
  );
}

export default function NewCampaignPage() {
  const [created, setCreated] = useState<{ response: CreateCampaignResponse; title: string } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [start, setStart] = useState(todayIso);
  const [duration, setDuration] = useState(String(DEFAULT_DURATION_DAYS));
  const [emailsRaw, setEmailsRaw] = useState("");

  const emails = useMemo(() => parseEmails(emailsRaw), [emailsRaw]);
  const durationDays = parseWholeNumber(duration);
  const endsOn = start && durationDays > 0 ? formatDate(addDays(start, durationDays)) : null;

  function fieldProps(name: FieldName) {
    return {
      id: name, name,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
    };
  }

  function fieldError(name: FieldName) {
    return errors[name] ? <p className="field__error" id={`${name}-error`}>{errors[name]}</p> : null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const found: FieldErrors = {};
    if (!text("title")) found.title = "Write a campaign title.";
    if (!text("songTitle")) found.songTitle = "Write the song title.";
    if (!text("artist")) found.artist = "Write the artist’s name.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) found.start = "Pick the day the campaign starts.";
    if (!(durationDays >= 1 && durationDays <= 365)) found.durationDays = "Write a duration between 1 and 365 days.";
    const goals = TARGETS.map(({ metric, label }) => {
      const goal = parseWholeNumber(text(metric));
      if (!(goal > 0)) found[metric] = `Write a goal for ${label.toLowerCase()}, a whole number above 0.`;
      return { metric, goal };
    });
    if (emails.invalid.length > 0) found.influencerEmails = `Fix ${emails.invalid.length === 1 ? "this address" : "these addresses"}: ${emails.invalid.join(", ")}.`;
    else if (emails.valid.length === 0) found.influencerEmails = "Add at least one influencer email.";

    setErrors(found);
    const failed = Object.keys(found) as FieldName[];
    if (failed.length > 0) {
      setStatus(`${failed.length} ${failed.length === 1 ? "field needs" : "fields need"} a fix.`);
      document.getElementById(failed[0])?.focus();
      return;
    }

    setSending(true);
    setStatus("Creating the campaign");
    try {
      const response = await createCampaign({
        title: text("title"),
        songTitle: text("songTitle"),
        artist: text("artist"),
        start,
        durationDays,
        targets: goals,
        influencerEmails: emails.valid,
      });
      announceCampaignsChanged();
      setCreated({ response, title: text("title") });
    } catch {
      setStatus("The campaign could not be created. Everything you typed is kept: try again.");
      setSending(false);
    }
  }

  if (created) return <CreatedCampaign created={created.response} title={created.title} />;

  return (
    <div className="page">
      <form className="create" onSubmit={submit} noValidate>
        <div className="stack stack--tight">
          <h1>New campaign</h1>
          <p className="muted">Four parts: the song, the dates, what success looks like, and who posts.</p>
        </div>

        <section className="card form-section" aria-labelledby="song-heading">
          <div className="form-section__head">
            <h2 id="song-heading">Song and dates</h2>
          </div>
          <div className="form-grid">
            <div className="field span-2">
              <label className="field__label" htmlFor="title">Campaign title</label>
              <input className="input" {...fieldProps("title")} placeholder="Summer push" autoComplete="off" />
              {fieldError("title")}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="songTitle">Song</label>
              <input className="input" {...fieldProps("songTitle")} autoComplete="off" />
              {fieldError("songTitle")}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="artist">Artist</label>
              <input className="input" {...fieldProps("artist")} autoComplete="off" />
              {fieldError("artist")}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="start">Start date</label>
              <input className="input" type="date" {...fieldProps("start")} value={start} onChange={(event) => setStart(event.target.value)} />
              {fieldError("start")}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="durationDays">Duration in days</label>
              <input className="input" inputMode="numeric" {...fieldProps("durationDays")} value={duration} onChange={(event) => setDuration(event.target.value)} />
              {errors.durationDays ? fieldError("durationDays") : <p className="field__hint">{endsOn ? `Ends on ${endsOn}` : " "}</p>}
            </div>
          </div>
        </section>

        <section className="card form-section" aria-labelledby="targets-heading">
          <div className="form-section__head">
            <h2 id="targets-heading">Targets</h2>
            <p className="muted note">The dashboard compares each one with the real numbers as the campaign runs.</p>
          </div>
          <div className="target-inputs">
            {TARGETS.map(({ metric, label, unit, glyph: Glyph, defaultGoal }) => (
              <div key={metric} className="field target-input">
                <span className="target-input__glyph" aria-hidden="true"><Glyph /></span>
                <label className="field__label" htmlFor={metric}>{label}</label>
                <input className="input" inputMode="numeric" {...fieldProps(metric)} defaultValue={defaultGoal.toLocaleString("en-GB")} />
                {errors[metric] ? fieldError(metric) : <p className="field__hint">Goal in {unit}</p>}
              </div>
            ))}
          </div>
        </section>

        <section className="card form-section" aria-labelledby="influencers-heading">
          <div className="form-section__head">
            <h2 id="influencers-heading">Influencers</h2>
            <p className="muted note">Paste their emails in any form. Each one gets a personal invite link.</p>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="influencerEmails">Influencer emails</label>
            <textarea
              className="textarea" {...fieldProps("influencerEmails")} rows={3} value={emailsRaw}
              onChange={(event) => setEmailsRaw(event.target.value)} placeholder="ana@example.com, bogdan@example.com"
            />
            {fieldError("influencerEmails")}
          </div>
          {(emails.valid.length > 0 || emails.invalid.length > 0) && (
            <div className="chips" aria-live="polite">
              <span className="field__hint">{emails.valid.length} {emails.valid.length === 1 ? "invite" : "invites"} ready</span>
              {emails.valid.map((email) => <span key={email} className="chip">{email}</span>)}
              {emails.invalid.map((email) => <span key={email} className="chip chip--invalid" title="Not an email address">{email}</span>)}
            </div>
          )}
        </section>

        <div className="create__actions">
          <button type="submit" className="btn btn--primary" disabled={sending}>Create campaign and invites</button>
          <Link href="/campaigns" className="btn btn--secondary">Cancel</Link>
          <p className={status && !sending ? "form__status form__status--error" : "form__status"} role="status">{status}</p>
        </div>
      </form>
    </div>
  );
}
