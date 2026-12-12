"use client";

import type { ReactElement } from "react";
import type { TargetCard as TargetCardView, TargetMetric, TargetStatus } from "@/lib/contracts";
import { METRIC_TEXT, SOURCE_TEXT, TARGET_STATUS_TEXT, formatInteger } from "./format";
import { PeopleGlyph, SoundGlyph, StreamsGlyph, ViewsGlyph } from "./icons";
import { useCountUp, useEntered } from "./motion";
import { SourceTag } from "./SourceTag";

const METRIC_ICON: Record<TargetMetric, () => ReactElement> = {
  influencers_joined: PeopleGlyph,
  campaign_views: ViewsGlyph,
  sound_creates: SoundGlyph,
  extra_streams: StreamsGlyph,
};

const STATUS_PILL: Record<TargetStatus, string> = {
  not_started: "pill pill--quiet",
  in_progress: "pill pill--progress",
  completed: "pill pill--done",
};

const RADIUS = 32;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Share of the goal reached, 0..1. No data counts as nothing reached, never as a guess. */
function progressOf(target: TargetCardView): number {
  if (target.current.value === null || target.goal <= 0) return 0;
  return Math.min(1, target.current.value / target.goal);
}

/** Goal-gradient: say how close the goal is, so the last stretch reads as reachable. */
function distanceToGoal(target: TargetCardView, unit: string): string {
  const value = target.current.value;
  if (value === null) return "Waiting for the first data";
  if (value >= target.goal) return "Goal reached";
  const left = target.goal - value;
  // "1 influencer to go", never "1 influencers": the units are all regular plurals.
  return `${formatInteger(left)} ${left === 1 ? unit.replace(/s$/, "") : unit} to go`;
}

function ProgressRing({ target }: { target: TargetCardView }) {
  const Icon = METRIC_ICON[target.metric];
  // Line draw: the ring starts empty and draws to its share of the goal once, on load.
  const progress = useEntered() ? progressOf(target) : 0;
  return (
    <div className="target__visual" aria-hidden="true">
      <svg viewBox="0 0 72 72">
        <circle className="ring-track" cx="36" cy="36" r={RADIUS} fill="none" strokeWidth="6"
          strokeDasharray={target.current.value === null ? "3 5" : undefined} />
        <circle className="ring-fill" cx="36" cy="36" r={RADIUS} fill="none" strokeWidth="6" strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE} strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
          transform="rotate(-90 36 36)" opacity={progress > 0 ? 1 : 0} />
      </svg>
      <span className="target__icon"><Icon /></span>
    </div>
  );
}

export function TargetCard({ target }: { target: TargetCardView }) {
  const text = METRIC_TEXT[target.metric];
  const value = target.current.value;
  const counted = useCountUp(value);
  return (
    <article className="card target" aria-label={text.label}>
      <div className="target__top">
        <ProgressRing target={target} />
        <span className={STATUS_PILL[target.status]}>{TARGET_STATUS_TEXT[target.status]}</span>
      </div>
      <div className="stack stack--tight">
        <h3 className="target__label">{text.label}<SourceTag source={target.current.source} /></h3>
        <p className="target__value" title={target.current.source === "simulated" ? undefined : `Source: ${SOURCE_TEXT[target.current.source]}`}>
          <span aria-hidden="true">{counted === null ? "No data" : formatInteger(counted)}</span>
          <span className="visually-hidden">{value === null ? "No data" : formatInteger(value)}</span>
        </p>
        <p className="target__goal">
          of <span className="num">{formatInteger(target.goal)}</span> {text.unit} goal
        </p>
        <p className={target.status === "completed" ? "target__to-go target__to-go--done" : "target__to-go"}>
          {distanceToGoal(target, text.unit)}
        </p>
      </div>
    </article>
  );
}
