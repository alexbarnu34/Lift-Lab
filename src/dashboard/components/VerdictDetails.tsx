"use client";

import { useState } from "react";
import type { CampaignGeoLiftView, Situation } from "@/lib/contracts";
import { buildNextEuroActions, type NextEuroKind } from "@/lib/domain/nextEuro";
import { ChevronIcon } from "./icons";
import { ReplyButton } from "./ReplyButton";
import { SourceTag } from "./SourceTag";
import { formatSigned } from "./format";

const percent = (share: number) => `${Math.round(share * 100)}%`;
// Resampling can only say "every time", never "certainly": the ends read >99% and <1%.
const confidencePercent = (value: number) => (value >= 0.995 ? ">99%" : value > 0 && value <= 0.005 ? "<1%" : `${Math.round(value * 100)}%`);
const signedPercent = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
const TOP_CITIES = 3;

const CONVERSION_PILL = {
  very_high: { label: "Very high", className: "pill pill--done pill--small" },
  high: { label: "High", className: "pill pill--good pill--small" },
  medium: { label: "Medium", className: "pill pill--progress pill--small" },
  low: { label: "Low", className: "pill pill--low pill--small" },
  very_low: { label: "Very low", className: "pill pill--warn pill--small" },
} as const;

const ACTION_LABEL: Record<NextEuroKind, { label: string; className: string }> = {
  hold: { label: "Hold", className: "pill pill--quiet pill--small" },
  invest: { label: "Invest", className: "pill pill--done pill--small" },
  target: { label: "Target", className: "pill pill--progress pill--small" },
  cut: { label: "Cut", className: "pill pill--warn pill--small" },
};

interface VerdictDetailsProps {
  geo: CampaignGeoLiftView;
  situation: Situation;
  onReply: (quotedText: string) => void;
  onSeeCities?: () => void;
}

/** Behind the verdict: where it converted, who drove it, and where the next euro goes. */
export function VerdictDetails({ geo, situation, onReply, onSeeCities }: VerdictDetailsProps) {
  const [showMore, setShowMore] = useState(false);
  const source = geo.countries[0]?.source ?? "simulated";
  const best = geo.countries.filter((c) => c.isConverting).sort((a, b) => b.extraStreamsPerDay - a.extraStreamsPerDay).slice(0, TOP_CITIES);
  const empty = geo.countries.filter((c) => !c.isConverting);
  const attribution = geo.attribution;
  const leader = attribution?.influencers.find((i) => i.influencerId === attribution.leaderId);
  const front = attribution?.influencers[0];
  const actions = buildNextEuroActions(situation, geo.countries, attribution);

  const quotes = {
    cities: `Where it worked: ${best.map((c) => `${c.country} ${formatSigned(c.extraStreamsPerDay)} a day (${signedPercent(c.liftPercent)})`).join(", ")}; empty views in ${empty.map((c) => c.country).join(", ") || "no country"}.`,
    influencers: attribution
      ? `Who drove it: ${attribution.influencers.map((i) => `${i.name} ${percent(i.liftShare)} of the country lift (${CONVERSION_PILL[i.conversion].label.toLowerCase()} conversion)`).join(", ")}.`
      : "Who drove it: no influencer attribution yet.",
    nextEuro: `Where to put the next euro: ${actions.map((a) => a.text).join(" ")}`,
  };

  return (
    <div className="details">
        <article className="card box detail detail--accent next-euro">
        <ReplyButton boxName="where to put the next euro" quote={quotes.nextEuro} onReply={onReply} />
        <p className="box__label">Where to put the next euro</p>
        <ol className="actions actions--row">
          {actions.map((action) => (
            <li key={action.kind}>
              <span className={ACTION_LABEL[action.kind].className}>{ACTION_LABEL[action.kind].label}</span>
              <span>{action.text}</span>
            </li>
          ))}
        </ol>
        <p className="box__note">Built from the stored verdict, country lift and influencer shares; nothing here is a new estimate.</p>
      </article>

      <button
        type="button" className="btn btn--secondary btn--small details__toggle"
        aria-expanded={showMore} aria-controls="verdict-more" onClick={() => setShowMore((open) => !open)}
      >
        {showMore ? "Show less" : "See more: where it worked and who drove it"}
        <span className="chevron" aria-hidden="true"><ChevronIcon /></span>
      </button>

      <div id="verdict-more" className="details__grid" hidden={!showMore}>
        <article className="card box detail">
          <ReplyButton boxName="where it worked" quote={quotes.cities} onReply={onReply} />
          <p className="box__label">Where it worked<SourceTag source={source} /></p>
          <ul className="detail-rows">
            {best.map((c) => (
              <li key={c.countryCode}>
                <span className="geo-country">{c.countryCode}</span>
                <span className="detail-rows__name">{c.country}</span>
                <span className="num">{formatSigned(c.extraStreamsPerDay)}/day</span>
                <span className="num muted">{signedPercent(c.liftPercent)}</span>
              </li>
            ))}
          </ul>
          {empty.length > 0 && (
            <p className="box__note">
              <b className="detail__flag">Empty views:</b>{" "}
              {empty.map((c) => (c.tiktokViewsShare == null ? c.country : `${c.country} (${percent(c.tiktokViewsShare)} of views)`)).join(", ")}. Views there did not turn into streams.
            </p>
          )}
          {onSeeCities && (
            <button type="button" className="link detail__more" onClick={onSeeCities}>See the {geo.countries.length} countries and creators</button>
          )}
        </article>

        <article className="card box detail">
          <ReplyButton boxName="who drove it" quote={quotes.influencers} onReply={onReply} />
          <p className="box__label">Who drove it<SourceTag source={source} /></p>
          {attribution && front ? (
            <>
              <p className="detail__lede">
                {attribution.basis === "small_gains"
                  ? <>No country rose clearly, so this splits only the small daily gains: weak evidence.</>
                  : leader ? <><b>{leader.name}</b> led the country lift.</> : <>Not clear yet who led: {front.name} is first in {confidencePercent(front.leadProbability)} of resamples.</>}
              </p>
              <p className="box__note">
                Confidence {confidencePercent(front.leadProbability)} · their views explain {percent(attribution.cityLiftExplained)} of the daily rises in country streams
              </p>
              <ul className="detail-rows">
                {attribution.influencers.map((i) => (
                  <li key={i.influencerId}>
                    <span className="detail-rows__name">{i.name}</span>
                    <span className="num">{percent(i.liftShare)}</span>
                    <span className={CONVERSION_PILL[i.conversion].className}>{CONVERSION_PILL[i.conversion].label}</span>
                  </li>
                ))}
              </ul>
              <p className="box__note">{attribution.basis === "small_gains" ? "Share of the small daily gains" : "Share of the country lift"} each influencer’s reach explains.</p>
            </>
          ) : (
            <p className="box__note">{geo.countries.some((c) => c.isConverting)
              ? "No per-influencer country data yet, so we can’t split the lift between influencers."
              : "No country gained streams, so there is no lift to split between influencers."}</p>
          )}
        </article>

      </div>
    </div>
  );
}
