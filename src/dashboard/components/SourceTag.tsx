import type { DataSource, SourcedNumber } from "@/lib/contracts";
import { SOURCE_TEXT, formatInteger } from "./format";

/** Names a real source next to a number (kworb, chartex, tiktok). Simulated data carries no mark on screen:
 *  HACKATHON SHORTCUT, see withoutSimulatedMarks in format.ts. */
export function SourceTag({ source }: { source: DataSource }) {
  if (source === "simulated") return null;
  return <span className="source-tag" title={`Source: ${SOURCE_TEXT[source]}`}>{source}</span>;
}

/** A number whose source is tagged once for its whole row; the number itself names it on hover. */
export function SourcedFigure({ value, format = formatInteger }: { value: SourcedNumber; format?: (n: number) => string }) {
  return (
    <span className="num" title={value.source === "simulated" ? undefined : `Source: ${SOURCE_TEXT[value.source]}`}>
      {value.value === null ? "no data" : format(value.value)}
    </span>
  );
}

/** A number with its source. null means no data yet: shown as "no data", never as 0. */
export function SourcedValue({ value, format = formatInteger }: { value: SourcedNumber; format?: (n: number) => string }) {
  return (
    <span className="sourced" title={value.source === "simulated" ? undefined : `Source: ${SOURCE_TEXT[value.source]}`}>
      <span className="num">{value.value === null ? "no data" : format(value.value)}</span>
      <SourceTag source={value.source} />
    </span>
  );
}
