"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CampaignGeoLiftView, CityDailyPoint, CityLiftSummary } from "@/lib/contracts";
import { getGeoLift } from "@/lib/api";
import { AttributionPanel } from "./AttributionPanel";
import { SourceTag } from "./SourceTag";
import { formatCompact, formatInteger, formatShortDate, formatSigned } from "./format";

type GeoState = { kind: "loading" } | { kind: "hidden" } | { kind: "error" } | { kind: "ready"; geo: CampaignGeoLiftView };

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
// A true minus sign for ranges that dip below zero ("−8 to 17"), never a hyphen.
const plain = (value: number) => (Math.round(value) < 0 ? formatSigned(value) : formatInteger(value));
const signedPercent = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

// HACKATHON SHORTCUT: lib/api.ts reports the HTTP status only inside the error message.
// Proper fix (Job 2): an ApiError with a status field.
function isNotFound(error: unknown): boolean {
  return error instanceof Error && /: 404$/.test(error.message);
}

/** City Geo-Lift (MVP-16): which cities turned TikTok views into streams. Hidden when the campaign has no city data. */
export function GeoLiftSection({ campaignId }: { campaignId: string }) {
  const [state, setState] = useState<GeoState>({ kind: "loading" });
  const [selected, setSelected] = useState<string | null>(null);

  function load() {
    setState({ kind: "loading" });
    getGeoLift(campaignId)
      .then((geo) => {
        setState(geo.cities.length ? { kind: "ready", geo } : { kind: "hidden" });
        setSelected(geo.cities[0]?.city ?? null);
      })
      .catch((error) => setState(isNotFound(error) ? { kind: "hidden" } : { kind: "error" }));
  }

  useEffect(load, [campaignId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state.kind === "hidden") return null;

  return (
    <section className="section" aria-labelledby="geo-heading">
      <div className="section__head">
        <h2 id="geo-heading">City Geo-Lift</h2>
        {state.kind === "ready" && (
          <p className="section__meta">
            Extra streams per city, from a model trained on {formatInteger(state.geo.totalPanelObservations)} city-days{" "}
            <SourceTag source={state.geo.cities[0].source} />
          </p>
        )}
      </div>

      {state.kind === "loading" && <div className="skeleton geo-skeleton" aria-busy="true" aria-label="Loading the city data" />}

      {state.kind === "error" && (
        <div className="card geo-error">
          <p>The city data could not load.</p>
          <button className="btn btn--secondary btn--small" type="button" onClick={load}>Try again</button>
        </div>
      )}

      {state.kind === "ready" && selected && (
        <>
          <div className="geo">
            <CityTable cities={state.geo.cities} selected={selected} onSelect={setSelected} />
            <CityChart
              city={state.geo.cities.find((row) => row.city === selected)!}
              days={state.geo.dailyByCity[selected] ?? []}
              campaignStart={state.geo.campaignStart}
            />
            {state.geo.attribution && <AttributionPanel attribution={state.geo.attribution} />}
          </div>
          <p className="note muted geo-note">{state.geo.productionSourcesNote}</p>
        </>
      )}
    </section>
  );
}

function CityTable({ cities, selected, onSelect }: { cities: CityLiftSummary[]; selected: string; onSelect: (city: string) => void }) {
  const maxShare = Math.max(...cities.map((row) => row.tiktokViewsShare));
  return (
    <div className="card geo-table">
      <div className="geo-row geo-row--head" aria-hidden="true">
        <span>City</span>
        <span>TikTok views</span>
        <span>Extra streams a day</span>
        <span className="geo-col--lift">Lift</span>
        <span>Status</span>
      </div>
      {cities.map((row) => (
        <button
          key={row.city}
          type="button"
          className="geo-row"
          aria-pressed={row.city === selected}
          onClick={() => onSelect(row.city)}
        >
          <span className="geo-city">
            <span className="geo-country" title={`Country: ${row.country}`}>{row.country}</span>
            <span className="geo-city__name">{row.city}</span>
          </span>
          <span className="geo-share" title="Source: simulated">
            <span className="num">{percent.format(row.tiktokViewsShare)}</span>
            <span className="geo-share__bar" aria-hidden="true"><i style={{ width: `${(row.tiktokViewsShare / maxShare) * 100}%` }} /></span>
          </span>
          <span className="geo-extra">
            <span className="num">{formatSigned(row.extraStreamsPerDay)}</span>
            <span className="muted geo-range">{plain(row.low)} to {plain(row.high)}</span>
            <SourceTag source={row.source} />
          </span>
          <span className="num geo-col--lift" title="Source: simulated">{signedPercent(row.liftPercent)}</span>
          <span className="geo-status">
            <span className={row.isConverting ? "pill pill--done" : "pill pill--warn"}>{row.isConverting ? "Converting" : "Empty views"}</span>
            <span className="muted geo-spikes">{row.anomalyDays} spike {row.anomalyDays === 1 ? "day" : "days"}</span>
          </span>
        </button>
      ))}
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

function CityChart({ city, days, campaignStart }: { city: CityLiftSummary; days: CityDailyPoint[]; campaignStart: string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const geometry = useMemo(() => {
    if (!days.length || width === 0) return null;
    const values = days.flatMap((day) => [day.spotifyStreams, day.counterfactualStreams]);
    const yTicks = niceTicks(Math.min(...values), Math.max(...values), 4);
    const yMin = yTicks[0];
    const yMax = yTicks[yTicks.length - 1];
    const maxViews = Math.max(1, ...days.map((day) => day.tiktokViews));
    const plotW = width - PAD.left - PAD.right;
    const step = plotW / days.length;
    const x = (i: number) => PAD.left + step * (i + 0.5);
    const y = (value: number) => 12 + (1 - (value - yMin) / (yMax - yMin)) * (LINES_H - 24);
    const barTop = LINES_H + GAP;
    const barH = (views: number) => (views / maxViews) * (BARS_H - 8);
    const path = (pick: (day: CityDailyPoint) => number) =>
      days.map((day, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(pick(day)).toFixed(1)}`).join("");
    const startIndex = days.findIndex((day) => day.date >= campaignStart);
    return { yTicks, y, x, step, barTop, barH, maxViews, startIndex, real: path((d) => d.spotifyStreams), without: path((d) => d.counterfactualStreams) };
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
          <h3 className="geo-chart__city">{city.city}</h3>
          <p className="geo-chart__fig">
            <span className="num">{formatSigned(city.extraStreamsPerDay)}</span> streams a day
            <span className="muted"> · likely {plain(city.low)} to {plain(city.high)} · {signedPercent(city.liftPercent)}</span>{" "}
            <SourceTag source={city.source} />
          </p>
        </div>
        <ul className="geo-legend" aria-label="Legend">
          <li><i className="geo-key geo-key--real" />Spotify streams (real)</li>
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
            aria-label={`${city.city}: daily Spotify streams against the model's estimate without the campaign, and daily TikTok views, simulated data`}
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
              day.isAnomaly ? <circle key={day.date} className="geo-spike" cx={geometry.x(i)} cy={geometry.y(day.spotifyStreams)} r={5} /> : null,
            )}

            <text className="geo-axis" x={PAD.left - 8} y={geometry.barTop + 8} textAnchor="end">{formatCompact(geometry.maxViews)}</text>
            <text className="geo-axis geo-axis--label" x={PAD.left} y={geometry.barTop - 8}>TikTok views a day</text>
            {days.map((day, i) => {
              const h = geometry.barH(day.tiktokViews);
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
            <span>Streams <span className="num">{formatInteger(active.spotifyStreams)}</span></span>
            <span>Without the campaign <span className="num">{formatInteger(Math.round(active.counterfactualStreams))}</span></span>
            <span>TikTok views <span className="num">{formatInteger(active.tiktokViews)}</span></span>
            {active.isAnomaly && <span className="geo-tip__spike">TikTok spike</span>}
            <SourceTag source={active.source} />
          </div>
        )}
      </div>
    </div>
  );
}
