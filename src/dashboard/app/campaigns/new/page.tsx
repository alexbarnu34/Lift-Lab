"use client";

import { useState, type FormEvent } from "react";
import type { CreateCampaignResponse, TargetMetric } from "@/lib/contracts";
import { createCampaign } from "@/lib/api";

const TARGET_METRICS: { metric: TargetMetric; label: string }[] = [
  { metric: "influencers_joined", label: "Influencers joined" },
  { metric: "campaign_views", label: "Campaign views" },
  { metric: "sound_creates", label: "Sound creates" },
  { metric: "extra_streams", label: "Extra streams" },
];

// TODO(Job1): style and validate.
export default function NewCampaignPage() {
  const [created, setCreated] = useState<CreateCampaignResponse | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await createCampaign({
      title: String(form.get("title")),
      songTitle: String(form.get("songTitle")),
      artist: String(form.get("artist")),
      start: String(form.get("start")),
      durationDays: Number(form.get("durationDays")),
      targets: TARGET_METRICS.map(({ metric }) => ({ metric, goal: Number(form.get(metric)) })),
      influencerEmails: String(form.get("influencerEmails")).split(/[\s,;]+/).filter(Boolean),
    });
    setCreated(response);
  }

  if (created) {
    return (
      <section>
        <h1>Campaign created</h1>
        <p>Hashtag: {created.hashtag}</p>
        <ul>
          {created.inviteLinks.map((link) => (
            <li key={link.email}>{link.email}: <a href={link.url}>{link.url}</a></li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <form onSubmit={submit}>
      <h1>New campaign</h1>
      <label>Title <input name="title" required /></label>
      <label>Song <input name="songTitle" required /></label>
      <label>Artist <input name="artist" required /></label>
      <label>Start date <input name="start" type="date" required /></label>
      <label>Duration (days) <input name="durationDays" type="number" min={1} required /></label>
      <fieldset>
        <legend>Targets</legend>
        {TARGET_METRICS.map(({ metric, label }) => (
          <label key={metric}>{label} goal <input name={metric} type="number" min={0} required /></label>
        ))}
      </fieldset>
      <label>Influencer emails <textarea name="influencerEmails" rows={4} /></label>
      <button type="submit">Create campaign</button>
    </form>
  );
}
