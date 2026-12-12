const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Share of the campaign time that has passed, clamped to 0..1. */
export function calculateTimeElapsedRatio(start: Date, durationDays: number, now: Date): number {
  if (durationDays <= 0) return 1;
  const ratio = (now.getTime() - start.getTime()) / (durationDays * MS_PER_DAY);
  return Math.min(1, Math.max(0, ratio));
}
