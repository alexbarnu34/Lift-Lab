import type { DataSource, SourcedNumber } from "@/lib/contracts";
import { SOURCE_TEXT, formatInteger } from "./format";

/** Every number on screen carries its source; simulated data is visibly labelled (MVP-14). */
export function SourceTag({ source }: { source: DataSource }) {
  const simulated = source === "simulated";
  return (
    <span
      className={simulated ? "source-tag source-tag--simulated" : "source-tag"}
      title={`Source: ${SOURCE_TEXT[source]}`}
    >
      {simulated ? "simulated" : source}
    </span>
  );
}

/** A number whose source is tagged once for its whole row; the number itself names it on hover. */
export function SourcedFigure({ value, format = formatInteger }: { value: SourcedNumber; format?: (n: number) => string }) {
  return (
    <span className="num" title={`Source: ${SOURCE_TEXT[value.source]}`}>
      {value.value === null ? "no data" : format(value.value)}
    </span>
  );
}

/** A number with its source. null means no data yet: shown as "no data", never as 0. */
export function SourcedValue({ value, format = formatInteger }: { value: SourcedNumber; format?: (n: number) => string }) {
  return (
    <span className="sourced" title={`Source: ${SOURCE_TEXT[value.source]}`}>
      <span className="num">{value.value === null ? "no data" : format(value.value)}</span>
      <SourceTag source={value.source} />
    </span>
  );
}
