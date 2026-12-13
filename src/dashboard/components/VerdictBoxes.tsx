"use client";

import type { CampaignGeoLiftView, LiftRange, Situation, VerdictView } from "@/lib/contracts";
import { VerdictDetails } from "./VerdictDetails";
import { SITUATION_TEXT } from "@/lib/domain/situation";
import { SURPRISING_SITUATIONS, formatDate, formatInteger, formatSigned } from "./format";
import { ReplyButton } from "./ReplyButton";
import { useCountUp } from "./motion";
import { SourceTag } from "./SourceTag";
import { useVerdictAssessment } from "./useVerdictAssessment";

interface VerdictBoxesProps {
  campaignId: string;
  verdict: VerdictView;
  onReply: (quotedText: string) => void;
  /** City and influencer results behind the verdict; null when the campaign has none yet. */
  geo?: CampaignGeoLiftView | null;
  onSeeCities?: () => void;
}

// Same rule as the analysis (src/backend/lift_lab/analysis/verdict.py): social size x converting.
const QUADRANT: { situation: Situation; social: string; streams: string }[] = [
  { situation: "scale", social: "Big social", streams: "streams rose" },
  { situation: "stop_change", social: "Big social", streams: "no clear rise" },
  { situation: "boost", social: "Small social", streams: "streams rose" },
  { situation: "cut", social: "Small social", streams: "no clear rise" },
];

// Box 1's headline follows from the situation the analysis chose (big social = scale or stop_change).
const BIG_SOCIAL: ReadonlySet<Situation> = new Set<Situation>(["scale", "stop_change"]);

function formatConfidence(share: number): string {
  if (share >= 0.995) return ">99%";
  if (share <= 0.005) return "<1%";
  return `${Math.round(share * 100)}%`;
}

function conversionSentence(lift: LiftRange): string {
  const range = `range ${formatSigned(lift.low)} to ${formatSigned(lift.high)} extra streams a day`;
  return lift.noClearEffect
    ? `No clear effect: the ${range} includes zero.`
    : `${formatSigned(lift.extraStreamsPerDay)} extra streams a day (${range}).`;
}

/** Low-high band on an axis that always shows zero, so "includes zero" is visible at a glance. */
function RangeChart({ lift }: { lift: LiftRange }) {
  const min = Math.min(lift.low, 0);
  const max = Math.max(lift.high, 0);
  const pad = (max - min) * 0.15 || 1;
  const from = min - pad;
  const span = max + pad - from;
  const percent = (value: number) => ((value - from) / span) * 100;
  const at = (value: number) => `${percent(value)}%`;
  // The zero label only where it can't collide with the low and high labels.
  const showZeroLabel = Math.min(Math.abs(percent(0) - percent(lift.low)), Math.abs(percent(0) - percent(lift.high))) > 14;
  return (
    <div className="range" aria-hidden="true">
      <div className="range__track">
        <div className="range__axis" />
        <div className="range__zero" style={{ left: at(0) }} />
        <div className="range__band" style={{ left: at(lift.low), width: `calc(${at(lift.high)} - ${at(lift.low)})` }} />
        {!lift.noClearEffect && <div className="range__point" style={{ left: at(lift.extraStreamsPerDay) }} />}
      </div>
      <div className="range__labels">
        <span className="num" style={{ left: at(lift.low) }}>{formatSigned(lift.low)}</span>
        {showZeroLabel && <span style={{ left: at(0) }}>0</span>}
        <span className="num" style={{ left: at(lift.high) }}>{formatSigned(lift.high)}</span>
      </div>
    </div>
  );
}


export function VerdictBoxes({ campaignId, verdict, onReply, geo = null, onSeeCities }: VerdictBoxesProps) {
  const lift = verdict.conversion;
  const situation = SITUATION_TEXT[verdict.situation];
  const isFinal = verdict.kind === "final";
  const conversionText = conversionSentence(lift);
  const countedLift = useCountUp(lift.noClearEffect ? null : lift.extraStreamsPerDay);
  // Box 3's text: the analyst's own read of the evidence once it is written; the rule's sentence until then.
  const assessment = useVerdictAssessment(campaignId, verdict);
  const recommendationText = assessment.kind === "ready" ? assessment.text : verdict.recommendation;

  const viewBringers = (geo?.attribution?.influencers ?? [])
    .slice()
    .sort((a, b) => b.viewsShareOfCampaign - a.viewsShareOfCampaign)
    .slice(0, 3);
  const convertingCountries = geo ? geo.countries.filter((c) => c.isConverting).length : 0;

  const quotes = {
    social: `Social size: ${verdict.socialSize}`,
    conversion: `Conversion: ${conversionText}`,
    recommendation: `Recommendation (${situation.label}): ${recommendationText}`,
  };

  return (
    <section className="section verdict" aria-labelledby="verdict-heading">
      <div className="verdict-head">
        <h2 id="verdict-heading">{isFinal ? "Final verdict" : "Intermediate verdict"}</h2>
        <p className="section__meta">
          {isFinal ? "The campaign is over" : "From the data collected so far"} · computed {formatDate(verdict.computedAt)}
          <SourceTag source={lift.source} />
        </p>
      </div>

      <div className="boxes">
        <article className="card box" style={{ animationDelay: "0ms" }}>
          <ReplyButton boxName="social size" quote={quotes.social} onReply={onReply} />
          <h3 className="box__label"><span className="box__index">1</span>Social size</h3>
          <p className="box__big">{BIG_SOCIAL.has(verdict.situation) ? "Big reach" : "Small reach"}</p>
          <p className="box__text">{verdict.socialSize}</p>
          {viewBringers.length > 0 && (
            <div className="box__bars">
              <p className="box__minihead">Who brought the views</p>
              {viewBringers.map((person) => (
                <div key={person.influencerId} className="minibar">
                  <span className="minibar__name">{person.name}</span>
                  <span className="minibar__track" aria-hidden="true"><i style={{ width: `${person.viewsShareOfCampaign * 100}%` }} /></span>
                  <span className="num">{Math.round(person.viewsShareOfCampaign * 100)}%</span>
                </div>
              ))}
            </div>
          )}
          <p className="box__note">Measured on the views of the campaign’s hashtag videos, not on streams.</p>
        </article>

        <article className="card box" style={{ animationDelay: "60ms" }}>
          <ReplyButton boxName="conversion" quote={quotes.conversion} onReply={onReply} />
          <h3 className="box__label"><span className="box__index">2</span>Conversion<SourceTag source={lift.source} /></h3>
          {lift.noClearEffect ? (
            <p className="box__big">No clear effect</p>
          ) : (
            <p className="box__big">
              <span className="num" aria-hidden="true">{formatSigned(countedLift ?? 0)}</span>
              <span className="visually-hidden">{formatSigned(lift.extraStreamsPerDay)}</span>
              <span className="box__unit"> streams a day</span>
            </p>
          )}
          <RangeChart lift={lift} />
          <p className="box__note">
            {lift.noClearEffect
              ? `The range ${formatSigned(lift.low)} to ${formatSigned(lift.high)} includes zero, so we can’t say the campaign moved streams.`
              : `Likely between ${formatInteger(lift.low)} and ${formatInteger(lift.high)} extra streams a day, compared with similar songs without a campaign.`}
          </p>
          {lift.confidence != null && (
            <p className="box__confidence">
              <b>Confidence {formatConfidence(lift.confidence)}</b>
              <span className="muted"> · share of 1,000 resamples where the song gained streams</span>
            </p>
          )}
          {geo && (
            <p className="box__confidence">
              <b><span className="num">{convertingCountries} of {geo.countries.length}</span> countries converted</b>
              <span className="muted"> · from the Country Geo-Lift model</span>
            </p>
          )}
        </article>

        <article className="card box" style={{ animationDelay: "120ms" }}>
          <ReplyButton boxName="the recommendation" quote={quotes.recommendation} onReply={onReply} />
          <h3 className="box__label"><span className="box__index">3</span>Recommendation</h3>
          <p className="box__big box__big--accent">{situation.label}</p>
          <p className="box__text">{recommendationText}</p>
          {assessment.kind === "ready" && (
            <p className="box__note">Written by the AI analyst after reading the daily streams, control songs and posts. Rule: {verdict.recommendation}</p>
          )}
          {assessment.kind === "loading" && <p className="box__note" aria-live="polite">The AI analyst is checking the evidence…</p>}
          <div className="quadrant" role="img" aria-label={`${situation.label} is one of four situations: social size against conversion.`}>
            {QUADRANT.map((cell) => (
              <span key={cell.situation} className="quadrant__cell" aria-current={cell.situation === verdict.situation ? "true" : undefined}>
                <strong>{SITUATION_TEXT[cell.situation].label}</strong>
                <span className="quadrant__hint">{cell.social}, {cell.streams}</span>
              </span>
            ))}
          </div>
          {SURPRISING_SITUATIONS.has(verdict.situation) && (
            <p className="box__note box__note--flag">This is where gut feeling usually misreads the result.</p>
          )}
        </article>
      </div>

      {geo && <VerdictDetails geo={geo} situation={verdict.situation} onReply={onReply} onSeeCities={onSeeCities} />}
    </section>
  );
}
