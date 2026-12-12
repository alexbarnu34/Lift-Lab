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

const CONVERSION_TEXT: Record<InfluencerConversion, { label: string; className: string }> = {
  converted: { label: "Converted", className: "pill pill--done" },
  partly: { label: "Partly converted", className: "pill pill--progress" },
  empty: { label: "Empty views", className: "pill pill--warn" },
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

/** Who drove the city lift (MVP-17): a share of the city lift with a range, never streams per person. */
export function AttributionPanel({ attribution }: { attribution: CampaignAttributionView }) {
  const leader = attribution.influencers.find((i) => i.influencerId === attribution.leaderId);
  const front = attribution.influencers[0];
  const converted = attribution.influencers.filter((i) => i.conversion === "converted").length;

  return (
    <div className="card attr">
      <div className="attr__head">
        <div>
          <h3 className="attr__title">Who drove the city lift</h3>
          {leader ? (
            <p className="attr__lede">
              Most of the city lift lines up with <b>{leader.name}</b>.
            </p>
          ) : (
            <p className="attr__lede">
              Not clear yet who drove the city lift: {front.name} is first in {percent(front.leadProbability)} of resamples,
              and we name someone from {percent(attribution.leadThreshold)}.
            </p>
          )}
        </div>
        <SourceTag source={front.source} />
      </div>

      <dl className="attr-stats">
        <div>
          <dt>Explained by the influencers</dt>
          <dd><span className="num" title="Source: simulated">{percent(attribution.cityLiftExplained)}</span></dd>
          <p className="muted">of the differences in lift between cities follow where their views went</p>
        </div>
        <div>
          <dt>Confidence in the leader</dt>
          <dd><span className="num" title="Source: simulated">{percent(front.leadProbability)}</span></dd>
          <p className="muted">of resamples put {front.name} first</p>
        </div>
        <div>
          <dt>Converted</dt>
          <dd><span className="num">{converted} of {attribution.influencers.length}</span></dd>
          <p className="muted">influencers turned their views into city lift at least in proportion</p>
        </div>
      </dl>

      <div className="attr-list">
        <div className="attr-row attr-row--head" aria-hidden="true">
          <span>Influencer</span>
          <span>Share of the city lift</span>
          <span>Confidence</span>
          <span>Telling city</span>
          <span />
        </div>
        {attribution.influencers.map((person) => (
          <InfluencerRow key={person.influencerId} person={person} isLeader={person.influencerId === attribution.leaderId} />
        ))}
      </div>

      <p className="note muted">
        How we read it: a city that rose where mostly one influencer was seen points to them; a city seen by everyone
        cannot tell them apart. Shares come from all cities at once; ranges and confidence from resampling the cities.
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
          <span className="num attr-row__big" title="Source: simulated">{percent(person.liftShare)}</span>
          <span className="attr-range" aria-hidden="true">
            <i className="attr-range__band" style={{ left: percent(person.low), width: percent(person.high - person.low) }} />
            <i className="attr-range__dot" style={{ left: percent(person.liftShare) }} />
          </span>
          <span className="num muted attr-row__range">{percent(person.low)} to {percent(person.high)}</span>
        </span>
        <span className="attr-row__conf">
          <span className="attr-conf" data-level={person.confidenceLevel}>{CONFIDENCE_TEXT[person.confidenceLevel]}</span>
          <span className="num muted">{percent(person.confidence)}</span>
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
          {isLeader ? "Led the city lift. " : ""}
          {percent(person.confidence)} of resamples {ROLE_CLAIM[person.role]}. {formatCompact(person.totalViews)} views (
          {percent(person.viewsShareOfCampaign)} of the campaign), {percent(person.convertingViewsShare)} of them in cities that converted.
        </p>
        <ul className="attr-cities" aria-label={`Top cities for ${person.name}`}>
          {person.topCities.map((city) => (
            <li key={city.city}>
              <span className="geo-country">{city.country}</span>
              <span className="attr-cities__name">{city.city}</span>
              <span className="num muted">{percent(city.viewsShare)} of their views</span>
              <span className={city.isConverting ? "pill pill--done pill--small" : "pill pill--warn pill--small"}>
                {city.isConverting ? "Converting" : "Empty views"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
