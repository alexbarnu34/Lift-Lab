const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A range that includes 0 means the analysis cannot tell the campaign apart from no effect. */
export function isNoClearEffect(low: number, high: number): boolean {
  return low <= 0 && high >= 0;
}

/** Whole campaign days that have passed by `now`, between 0 and the campaign duration. */
export function countElapsedDays(start: Date, durationDays: number, now: Date): number {
  const days = Math.floor((now.getTime() - start.getTime()) / MS_PER_DAY);
  return Math.min(durationDays, Math.max(0, days));
}

/**
 * Progress for the "extra streams" target card: the stored lift per day times the campaign days so far.
 * HACKATHON SHORTCUT: uses the central estimate only; proper fix: show the range on the card too.
 */
export function calculateExtraStreamsSoFar(extraStreamsPerDay: number, elapsedDays: number): number {
  return Math.round(extraStreamsPerDay * elapsedDays);
}
