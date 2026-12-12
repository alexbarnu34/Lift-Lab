import type { CampaignAttributionView, InfluencerAttribution } from "@/lib/contracts";
import { SourceTag } from "./SourceTag";
import { formatCompact } from "./format";

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Who drove the city lift (MVP-17): a share of the city lift with a range, never streams per person. */
export function AttributionPanel({ attribution }: { attribution: CampaignAttributionView }) {
  const leader = attribution.influencers.find((i) => i.influencerId === attribution.leaderId);
  const front = attribution.influencers[0];

  return (
    <div className="card attr">
      <div className="attr__head">
        <div>
          <h3 className="attr__title">Who drove the city lift</h3>
          {leader ? (
            <p className="attr__lede">
              Most of the city lift lines up with <b>{leader.name}</b>. They explain the most in{" "}
              {percent(leader.leadProbability)} of resamples across cities.
            </p>
          ) : (
            <p className="attr__lede">
              Not clear yet who drove the city lift. {front.name} leads in {percent(front.leadProbability)} of resamples,
              and we name someone from {percent(attribution.leadThreshold)}.
            </p>
          )}
        </div>
        <SourceTag source={front.source} />
      </div>

      <div className="attr__grid">
        {attribution.influencers.map((person) => (
          <InfluencerCard key={person.influencerId} person={person} isLeader={person.influencerId === attribution.leaderId} />
        ))}
      </div>

      <p className="note muted">
        How we read it: a city that rose where mostly one influencer was seen points to them; a city seen by everyone
        cannot tell them apart. Shares come from all cities at once, with the range from resampling the cities.
      </p>
    </div>
  );
}

function InfluencerCard({ person, isLeader }: { person: InfluencerAttribution; isLeader: boolean }) {
  return (
    <div className="attr-card" data-leader={isLeader || undefined}>
      <div className="attr-card__top">
        <span className="attr-card__name">{person.name}</span>
        {isLeader && <span className="pill pill--done">Led the city lift</span>}
      </div>

      <p className="attr-card__share">
        <span className="num attr-card__big" title="Source: simulated">{percent(person.liftShare)}</span>
        <span className="muted"> of the city lift</span>
      </p>
      <div className="attr-range" aria-hidden="true">
        <i className="attr-range__band" style={{ left: percent(person.low), width: percent(person.high - person.low) }} />
        <i className="attr-range__dot" style={{ left: percent(person.liftShare) }} />
      </div>
      <p className="attr-card__meta muted">
        Likely {percent(person.low)} to {percent(person.high)} · {formatCompact(person.totalViews)} views,{" "}
        {percent(person.convertingViewsShare)} of them in cities that converted
      </p>

      <ul className="attr-cities" aria-label={`Top cities for ${person.name}`}>
        {person.topCities.map((city) => (
          <li key={city.city}>
            <span className="geo-country">{city.country}</span>
            <span className="attr-cities__name">{city.city}</span>
            <span className="num muted">{percent(city.viewsShare)} of views</span>
            <span className={city.isConverting ? "pill pill--done pill--small" : "pill pill--warn pill--small"}>
              {city.isConverting ? "Converting" : "Empty views"}
            </span>
          </li>
        ))}
      </ul>

      {(person.roseWhereMostlyThem.length > 0 || person.flatWhereMostlyThem.length > 0) && (
        <dl className="attr-evidence">
          {person.roseWhereMostlyThem.length > 0 && (
            <div>
              <dt>Rose where mostly theirs</dt>
              <dd>{person.roseWhereMostlyThem.join(", ")}</dd>
            </div>
          )}
          {person.flatWhereMostlyThem.length > 0 && (
            <div>
              <dt>Flat where mostly theirs</dt>
              <dd>{person.flatWhereMostlyThem.join(", ")}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
