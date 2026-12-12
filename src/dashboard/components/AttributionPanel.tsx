import type {
  AttributionRole,
  CampaignAttributionView,
  ConfidenceLevel,
  InfluencerAttribution,
  InfluencerConversion,
} from "@/lib/contracts";
import { ChevronIcon } from "./icons";
import { SourceTag } from "./SourceTag";
import { formatCompact } from "./format";

const percent = (value: number) => `${Math.round(value * 100)}%`;
// Resampling can only say "every time", never "certainly": the ends read >99% and <1%.
const confidencePercent = (value: number) => (value >= 0.995 ? ">99%" : value > 0 && value <= 0.005 ? "<1%" : `${Math.round(value * 100)}%`);

const CONVERSION_TEXT: Record<InfluencerConversion, { label: string; className: string }> = {
  very_high: { label: "Very high conversion", className: "pill pill--done" },
  high: { label: "High conversion", className: "pill pill--good" },
  medium: { label: "Medium conversion", className: "pill pill--progress" },
  low: { label: "Low conversion", className: "pill pill--low" },
  very_low: { label: "Very low conversion", className: "pill pill--warn" },
};

const CONFIDENCE_TEXT: Record<ConfidenceLevel, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

// What the confidence percentage agrees on: the role we state for this person.
const ROLE_CLAIM: Record<AttributionRole, string> = {
  led: "put them first",
  helped: "give them 10% or more",
  little: "give them under 10%",
};

/** Who drove the country lift (MVP-17): a share of the country lift with a range, never streams per person. */
export function AttributionPanel({ attribution }: { attribution: CampaignAttributionView }) {
  const leader = attribution.influencers.find((i) => i.influencerId === attribution.leaderId);
  const front = attribution.influencers[0];
  const converted = attribution.influencers.filter((i) => i.conversion === "very_high" || i.conversion === "high").length;
  const small = attribution.basis === "small_gains";
  const what = small ? "the small gains" : "the country lift";

  return (
    <div className="card attr">
      <div className="attr__head">
        <div>
          <h3 className="attr__title">Who drove {what}</h3>
          {small ? (
            <p className="attr__lede">
              No country rose clearly above similar songs, so this splits only the small daily gains. Read it as weak
              evidence: nobody is named as the leader.
            </p>
          ) : leader ? (
            <p className="attr__lede">
              Most of the country lift lines up with <b>{leader.name}</b>.
            </p>
          ) : (
            <p className="attr__lede">
              Not clear yet who drove the country lift: {front.name} is first in {confidencePercent(front.leadProbability)} of resamples,
              and we name someone from {percent(attribution.leadThreshold)}.
            </p>
          )}
        </div>
        <SourceTag source={front.source} />
      </div>

      <dl className="attr-stats">
        <div>
          <dt>Explained by their views</dt>
          <dd><span className="num">{percent(attribution.cityLiftExplained)}</span></dd>
          <p className="muted">of the day-to-day rises in country streams follow where and when their views came</p>
        </div>
        <div>
          <dt>Confidence in the leader</dt>
          <dd><span className="num">{confidencePercent(front.leadProbability)}</span></dd>
          <p className="muted">of resamples put {front.name} first</p>
        </div>
        <div>
          <dt>High conversion</dt>
          <dd><span className="num">{converted} of {attribution.influencers.length}</span></dd>
          <p className="muted">influencers carry most of {what}</p>
        </div>
      </dl>

      <div className="attr-list">
        <div className="attr-row attr-row--head" aria-hidden="true">
          <span>Influencer</span>
          <span>Share of {what}</span>
          <span>Confidence</span>
          <span>Telling country</span>
          <span />
        </div>
        {attribution.influencers.map((person) => (
          <InfluencerRow key={person.influencerId} person={person} isLeader={person.influencerId === attribution.leaderId} />
        ))}
      </div>

      <p className="note muted">
        How we read it: every day, each country’s extra streams are credited to the influencers whose views were there in the
        2 days before; a country that did not rise credits nobody. {small ? "With no clear rise anywhere, the small daily gains of the charted countries are split the same way. " : ""}Ranges and confidence come from resampling the campaign days.
      </p>
    </div>
  );
}

function tellingCity(person: InfluencerAttribution): { city: string; rose: boolean } | null {
  if (person.roseWhereMostlyThem[0]) return { city: person.roseWhereMostlyThem[0], rose: true };
  if (person.flatWhereMostlyThem[0]) return { city: person.flatWhereMostlyThem[0], rose: false };
  return null;
}

/** One ranked row; opens to the person's top cities and the evidence behind their share. */
function InfluencerRow({ person, isLeader }: { person: InfluencerAttribution; isLeader: boolean }) {
  const conversion = CONVERSION_TEXT[person.conversion];
  const telling = tellingCity(person);
  return (
    <details className="attr-item" data-leader={isLeader || undefined}>
      <summary className="attr-row">
        <span className="attr-row__who">
          <span className="attr-card__name">{person.name}</span>
          <span className={`${conversion.className} pill--small`}>{conversion.label}</span>
        </span>
        <span className="attr-row__share">
          <span className="num attr-row__big">{percent(person.liftShare)}</span>
          <span className="attr-range" aria-hidden="true">
            <i className="attr-range__band" style={{ left: percent(person.low), width: percent(person.high - person.low) }} />
            <i className="attr-range__dot" style={{ left: percent(person.liftShare) }} />
          </span>
          <span className="num muted attr-row__range">{percent(person.low)} to {percent(person.high)}</span>
        </span>
        <span className="attr-row__conf">
          <span className="attr-conf" data-level={person.confidenceLevel}>{CONFIDENCE_TEXT[person.confidenceLevel]}</span>
          <span className="num muted">{confidencePercent(person.confidence)}</span>
        </span>
        <span className="attr-row__city">
          {telling ? (
            <>
              <span>{telling.city}</span>
              <span className="muted">{telling.rose ? "rose, mostly theirs" : "flat, mostly theirs"}</span>
            </>
          ) : <span className="muted">Shared with others</span>}
        </span>
        <span className="chevron" aria-hidden="true"><ChevronIcon /></span>
      </summary>

      <div className="attr-item__body">
        <p className="attr-card__meta muted">
          {isLeader ? "Led the country lift. " : ""}
          {confidencePercent(person.confidence)} of resamples {ROLE_CLAIM[person.role]}. {formatCompact(person.totalViews)} views (
          {percent(person.viewsShareOfCampaign)} of the campaign), {percent(person.convertingViewsShare)} of them in countries that converted.
        </p>
        <ul className="attr-cities" aria-label={`Top countries for ${person.name}`}>
          {person.topCities.map((city) => (
            <li key={city.city}>
              <span className="geo-country">{city.country}</span>
              <span className="attr-cities__name">{city.city}</span>
              <span className="num muted">{percent(city.viewsShare)} of their views</span>
              {city.isMeasured === false ? (
                <span className="pill pill--small">No chart data</span>
              ) : (
                <span className={city.isConverting ? "pill pill--done pill--small" : "pill pill--warn pill--small"}>
                  {city.isConverting ? "Converting" : "Empty views"}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
