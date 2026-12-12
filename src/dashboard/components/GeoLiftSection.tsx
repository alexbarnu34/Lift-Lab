"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CountryDailyPoint, CountryLiftSummary, CountryWeeklyPoint } from "@/lib/contracts";
import { AttributionPanel } from "./AttributionPanel";
import { GeoSkeleton } from "./Skeletons";
import { SourceTag } from "./SourceTag";
import { formatCompact, formatInteger, formatShortDate, formatSigned } from "./format";
import type { GeoLiftState } from "./useGeoLift";

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
// A true minus sign for ranges that dip below zero ("−8 to 17"), never a hyphen.
const plain = (value: number) => (Math.round(value) < 0 ? formatSigned(value) : formatInteger(value));
const signedPercent = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

/** Country Geo-Lift: which countries turned TikTok views into streams. Hidden when the campaign has no country data. */
export function GeoLiftSection({ state, onRetry }: { state: GeoLiftState; onRetry: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);

  if (state.kind === "hidden") return null;
  // The first (best converting) city until the reader picks another.
  const selected = state.kind === "ready" ? (picked ?? state.geo.countries[0]?.countryCode ?? null) : null;
  const setSelected = setPicked;

  return (
    <section className="section" aria-labelledby="geo-heading">
      <div className="section__head">
        <h2 id="geo-heading">Country Geo-Lift</h2>
        {state.kind === "ready" && (
          <p className="section__meta">
            Extra streams per country, from a model trained on {formatInteger(state.geo.totalPanelObservations)} chart days{" "}
            <SourceTag source={state.geo.countries[0].source} />
          </p>
        )}
      </div>

      {state.kind === "loading" && <GeoSkeleton />}

      {state.kind === "error" && (
        <div className="card geo-error">
          <p>The country data could not load.</p>
          <button className="btn btn--secondary btn--small" type="button" onClick={onRetry}>Try again</button>
        </div>
      )}

      {state.kind === "ready" && selected && (
        <>
          <div className="geo">
            <CountryTable countries={state.geo.countries} selected={selected} onSelect={setSelected} />
            <CountryChart
              country={state.geo.countries.find((row) => row.countryCode === selected)!}
              days={state.geo.dailyByCountry[selected] ?? []}
              campaignStart={state.geo.campaignStart}
            />
            {(state.geo.weeklyByCountry?.[selected]?.filter((w) => w.spotifyStreams !== null).length ?? 0) >= MIN_WEEKS && (
              <WeeklyHistory
                country={state.geo.countries.find((row) => row.countryCode === selected)!.country}
                weeks={state.geo.weeklyByCountry![selected]}
                campaignStart={state.geo.campaignStart}
              />
            )}
            {state.geo.attribution && <AttributionPanel attribution={state.geo.attribution} />}
          </div>
        </>
      )}
    </section>
  );
}

// The five countries with the most extra streams; the rest one click away, so a flat country is never hidden for good.
const FIRST_COUNTRIES = 5;

function CountryTable({ countries, selected, onSelect }: { countries: CountryLiftSummary[]; selected: string; onSelect: (code: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const maxShare = Math.max(Number.EPSILON, ...countries.map((row) => row.tiktokViewsShare ?? 0));
  const shown = showAll ? countries : countries.slice(0, FIRST_COUNTRIES);
  return (
    <div className="card geo-table">
      <div className="geo-row geo-row--head" aria-hidden="true">
        <span>Country</span>
        <span>TikTok views</span>
        <span>Extra streams a day</span>
        <span className="geo-col--lift">Lift</span>
        <span>Status</span>
      </div>
      {shown.map((row) => (
        <button
          key={row.countryCode}
          type="button"
          className="geo-row"
          aria-pressed={row.countryCode === selected}
          onClick={() => onSelect(row.countryCode)}
        >
          <span className="geo-city">
            <span className="geo-country" title={row.country}>{row.countryCode}</span>
            <span className="geo-city__name">{row.country}</span>
          </span>
          <span className="geo-share">
            <span className="num">{row.tiktokViewsShare == null ? "No data" : percent.format(row.tiktokViewsShare)}</span>
            <span className="geo-share__bar" aria-hidden="true"><i style={{ width: `${((row.tiktokViewsShare ?? 0) / maxShare) * 100}%` }} /></span>
          </span>
          <span className="geo-extra">
            <span className="num">{formatSigned(row.extraStreamsPerDay)}</span>
            <span className="muted geo-range">{plain(row.low)} to {plain(row.high)}</span>
            <SourceTag source={row.source} />
          </span>
          <span className="num geo-col--lift">{signedPercent(row.liftPercent)}</span>
          <span className="geo-status">
            <span className={row.isConverting ? "pill pill--done" : "pill pill--warn"}>{row.isConverting ? "Converting" : "Empty views"}</span>
          </span>
        </button>
      ))}
      {countries.length > FIRST_COUNTRIES && (
        <button type="button" className="geo-more" aria-expanded={showAll} onClick={() => setShowAll((all) => !all)}>
          {showAll ? `Show the first ${FIRST_COUNTRIES} countries` : `Show all ${countries.length} countries`}
        </button>
      )}
    </div>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Rounds a domain out to steps a reader can say aloud (50, 100, 250, 500...). */
function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 0.001; value += step) ticks.push(value);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

const PAD = { left: 48, right: 16 };
const LINES_H = 220;
const BARS_H = 72;
const GAP = 28;

/** Real streams on a day: Spotify plus YouTube where the charts have them; a day with neither stays missing (null), never zero. */
const realStreams = (day: CountryDailyPoint): number | null =>
  day.spotifyStreams == null && day.youtubeViews == null ? null : (day.spotifyStreams ?? 0) + (day.youtubeViews ?? 0);
const isNumber = (value: number | null): value is number => value != null;

function CountryChart({ country, days, campaignStart }: { country: CountryLiftSummary; days: CountryDailyPoint[]; campaignStart: string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const geometry = useMemo(() => {
    if (!days.length || width === 0) return null;
    const values = days.flatMap((day) => [realStreams(day), day.counterfactualStreams]).filter(isNumber);
    if (!values.length) return null;
    const yTicks = niceTicks(Math.min(...values), Math.max(...values), 4);
    const yMin = yTicks[0];
    const yMax = yTicks[yTicks.length - 1];
    const maxViews = Math.max(1, ...days.map((day) => day.tiktokViews ?? 0));
    const plotW = width - PAD.left - PAD.right;
    const step = plotW / days.length;
    const x = (i: number) => PAD.left + step * (i + 0.5);
    const y = (value: number) => 12 + (1 - (value - yMin) / (yMax - yMin)) * (LINES_H - 24);
    const barTop = LINES_H + GAP;
    const barH = (views: number) => (views / maxViews) * (BARS_H - 8);
    // A missing day breaks the line: the next known day starts a new segment instead of bridging the gap.
    const path = (pick: (day: CountryDailyPoint) => number | null) => {
      let pen = "M";
      return days.map((day, i) => {
        const value = pick(day);
        if (value == null) { pen = "M"; return ""; }
        const point = `${pen}${x(i).toFixed(1)},${y(value).toFixed(1)}`;
        pen = "L";
        return point;
      }).join("");
    };
    const startIndex = days.findIndex((day) => day.date >= campaignStart);
    return { yTicks, y, x, step, barTop, barH, maxViews, startIndex, real: path(realStreams), without: path((d) => d.counterfactualStreams) };
  }, [days, width, campaignStart]);

  const height = LINES_H + GAP + BARS_H + 24;
  const active = hover === null ? null : days[hover];

  function pointAt(clientX: number, svg: SVGSVGElement) {
    if (!geometry) return;
    const left = svg.getBoundingClientRect().left;
    const index = Math.floor((clientX - left - PAD.left) / geometry.step);
    setHover(index >= 0 && index < days.length ? index : null);
  }

  return (
    <div className="card geo-chart">
      <div className="geo-chart__head">
        <div>
          <h3 className="geo-chart__city">{country.country}</h3>
          <p className="geo-chart__fig">
            <span className="num">{formatSigned(country.extraStreamsPerDay)}</span> streams a day
            <span className="muted"> · likely {plain(country.low)} to {plain(country.high)} · {signedPercent(country.liftPercent)}</span>{" "}
            <SourceTag source={country.source} />
          </p>
        </div>
        <ul className="geo-legend" aria-label="Legend">
          <li><i className="geo-key geo-key--real" />Spotify + YouTube (real)</li>
          <li><i className="geo-key geo-key--without" />Without the campaign (ML)</li>
          <li><i className="geo-key geo-key--spike" />TikTok spike</li>
        </ul>
      </div>

      <div className="geo-chart__plot" ref={ref}>
        {geometry && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${country.country}: daily Spotify and YouTube streams against the model's estimate without the campaign, and daily TikTok views`}
            onPointerMove={(event) => pointAt(event.clientX, event.currentTarget)}
            onPointerLeave={() => setHover(null)}
          >
            {geometry.yTicks.map((tick) => (
              <g key={tick}>
                <line className="geo-grid" x1={PAD.left} x2={width - PAD.right} y1={geometry.y(tick)} y2={geometry.y(tick)} />
                <text className="geo-axis" x={PAD.left - 8} y={geometry.y(tick)} dy="0.32em" textAnchor="end">{formatCompact(tick)}</text>
              </g>
            ))}

            {geometry.startIndex >= 0 && (
              <g>
                <line className="geo-start" x1={geometry.x(geometry.startIndex) - geometry.step / 2} x2={geometry.x(geometry.startIndex) - geometry.step / 2} y1={4} y2={geometry.barTop + BARS_H} />
                <text className="geo-axis geo-axis--start" x={geometry.x(geometry.startIndex) - geometry.step / 2 + 6} y={14}>Campaign start</text>
              </g>
            )}

            <path className="geo-line geo-line--without" d={geometry.without} />
            <path className="geo-line geo-line--real" d={geometry.real} />
            {days.map((day, i) =>
              day.isAnomaly && realStreams(day) != null ? <circle key={day.date} className="geo-spike" cx={geometry.x(i)} cy={geometry.y(realStreams(day)!)} r={5} /> : null,
            )}

            <text className="geo-axis" x={PAD.left - 8} y={geometry.barTop + 8} textAnchor="end">{formatCompact(geometry.maxViews)}</text>
            <text className="geo-axis geo-axis--label" x={PAD.left} y={geometry.barTop - 8}>TikTok views a day</text>
            {days.map((day, i) => {
              const h = geometry.barH(day.tiktokViews ?? 0);
              return h > 0 ? (
                <rect
                  key={day.date}
                  className={day.isAnomaly ? "geo-bar geo-bar--spike" : "geo-bar"}
                  x={geometry.x(i) - geometry.step / 2 + 1}
                  width={Math.max(1, geometry.step - 2)}
                  y={geometry.barTop + BARS_H - h}
                  height={h}
                  rx={Math.min(2, (geometry.step - 2) / 2)}
                />
              ) : null;
            })}
            <line className="geo-baseline" x1={PAD.left} x2={width - PAD.right} y1={geometry.barTop + BARS_H} y2={geometry.barTop + BARS_H} />

            <text className="geo-axis" x={PAD.left} y={height - 4}>{formatShortDate(days[0].date)}</text>
            <text className="geo-axis" x={width - PAD.right} y={height - 4} textAnchor="end">{formatShortDate(days[days.length - 1].date)}</text>

            {active && hover !== null && (
              <line className="geo-cross" x1={geometry.x(hover)} x2={geometry.x(hover)} y1={4} y2={geometry.barTop + BARS_H} />
            )}
          </svg>
        )}
        {active && hover !== null && geometry && (
          <div
            className="geo-tip"
            role="status"
            style={{ left: Math.min(Math.max(geometry.x(hover) - 100, 0), width - 200) }}
          >
            <b>{formatShortDate(active.date)}</b>
            <span>Spotify <span className="num">{active.spotifyStreams == null ? "no chart" : formatInteger(active.spotifyStreams)}</span></span>
            <span>YouTube <span className="num">{active.youtubeViews == null ? "no chart" : formatInteger(active.youtubeViews)}</span></span>
            <span>Without the campaign <span className="num">{active.counterfactualStreams == null ? "no data" : formatInteger(Math.round(active.counterfactualStreams))}</span></span>
            <span>TikTok views <span className="num">{active.tiktokViews == null ? "no data" : formatInteger(active.tiktokViews)}</span></span>
            {active.isAnomaly && <span className="geo-tip__spike">TikTok spike</span>}
            <SourceTag source={active.source} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Fewer charted weeks than this tell no story about the year: the chart stays hidden. */
const MIN_WEEKS = 6;
const WEEK_H = 160;
const WEEK_PAD = { left: 48, right: 16, top: 12, bottom: 22 };

/** The song's past year in one country: real weekly chart streams, so the campaign sits in its longer story. */
function WeeklyHistory({ country, weeks, campaignStart }: { country: string; weeks: CountryWeeklyPoint[]; campaignStart: string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const charted = useMemo(() => weeks.filter((w) => w.spotifyStreams !== null), [weeks]);

  const geometry = useMemo(() => {
    if (charted.length < 2 || width === 0) return null;
    const times = charted.map((w) => Date.parse(w.week));
    const t0 = times[0], t1 = Math.max(times[times.length - 1], Date.parse(campaignStart));
    const yTicks = niceTicks(0, Math.max(...charted.map((w) => w.spotifyStreams!)), 3);
    const yMax = yTicks[yTicks.length - 1];
    const plotW = width - WEEK_PAD.left - WEEK_PAD.right;
    const x = (t: number) => WEEK_PAD.left + ((t - t0) / Math.max(1, t1 - t0)) * plotW;
    const y = (v: number) => WEEK_PAD.top + (1 - v / yMax) * (WEEK_H - WEEK_PAD.top - WEEK_PAD.bottom);
    // A week outside the chart breaks the line: no bridge over weeks we have no number for.
    let pen = "M";
    let previous = -Infinity;
    const line = charted.map((w, i) => {
      if (times[i] - previous > 8 * 86_400_000) pen = "M";
      const point = `${pen}${x(times[i]).toFixed(1)},${y(w.spotifyStreams!).toFixed(1)}`;
      pen = "L";
      previous = times[i];
      return point;
    }).join("");
    return { x, y, yTicks, times, line, start: x(Date.parse(campaignStart)) };
  }, [charted, width, campaignStart]);

  const active = hover === null ? null : charted[hover];

  function pointAt(clientX: number, svg: SVGSVGElement) {
    if (!geometry) return;
    const at = clientX - svg.getBoundingClientRect().left;
    let best = 0;
    geometry.times.forEach((t, i) => { if (Math.abs(geometry.x(t) - at) < Math.abs(geometry.x(geometry.times[best]) - at)) best = i; });
    setHover(best);
  }

  return (
    <div className="card geo-chart">
      <div className="geo-chart__head">
        <div>
          <h3 className="geo-chart__city">{country}: the past year</h3>
          <p className="geo-chart__fig muted">
            Weekly Spotify chart streams, {charted.length} charted weeks <SourceTag source={charted[0]?.source ?? "kworb"} />
          </p>
        </div>
      </div>
      <div className="geo-chart__plot geo-chart__plot--weekly" ref={ref}>
        {geometry && (
          <svg
            width={width}
            height={WEEK_H}
            role="img"
            aria-label={`${country}: weekly Spotify chart streams over the past year`}
            onPointerMove={(event) => pointAt(event.clientX, event.currentTarget)}
            onPointerLeave={() => setHover(null)}
          >
            {geometry.yTicks.map((tick) => (
              <g key={tick}>
                <line className="geo-grid" x1={WEEK_PAD.left} x2={width - WEEK_PAD.right} y1={geometry.y(tick)} y2={geometry.y(tick)} />
                <text className="geo-axis" x={WEEK_PAD.left - 8} y={geometry.y(tick)} dy="0.32em" textAnchor="end">{formatCompact(tick)}</text>
              </g>
            ))}
            <line className="geo-start" x1={geometry.start} x2={geometry.start} y1={WEEK_PAD.top - 6} y2={WEEK_H - WEEK_PAD.bottom} />
            <text className="geo-axis geo-axis--start" x={geometry.start - 6} y={WEEK_PAD.top + 4} textAnchor="end">Campaign</text>
            <path className="geo-line geo-line--real" d={geometry.line} />
            {active && hover !== null && (
              <circle className="geo-dot" cx={geometry.x(geometry.times[hover])} cy={geometry.y(active.spotifyStreams!)} r={4} />
            )}
            <text className="geo-axis" x={WEEK_PAD.left} y={WEEK_H - 4}>{formatShortDate(charted[0].week)}</text>
            <text className="geo-axis" x={width - WEEK_PAD.right} y={WEEK_H - 4} textAnchor="end">{formatShortDate(charted[charted.length - 1].week)}</text>
          </svg>
        )}
        {active && hover !== null && geometry && (
          <div className="geo-tip" role="status" style={{ left: Math.min(Math.max(geometry.x(geometry.times[hover]) - 100, 0), width - 200) }}>
            <b>Week of {formatShortDate(active.week)}</b>
            <span>Streams <span className="num">{formatInteger(active.spotifyStreams!)}</span></span>
            {active.spotifyRank !== null && <span>Chart rank <span className="num">#{active.spotifyRank}</span></span>}
            <SourceTag source={active.source} />
          </div>
        )}
      </div>
    </div>
  );
}
