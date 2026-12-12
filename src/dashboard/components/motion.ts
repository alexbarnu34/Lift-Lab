"use client";

import { useEffect, useState } from "react";

// Entrance motion for figures: runs once when a value first shows, rests at once under reduced motion.

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** Counts from 0 up to the target (count-up). null stays null: no data is never animated into a number. */
export function useCountUp(target: number | null, durationMs = 900): number | null {
  const [shown, setShown] = useState<number | null>(target === null ? null : 0);

  useEffect(() => {
    if (target === null) {
      setShown(null);
      return;
    }
    if (prefersReducedMotion()) {
      setShown(target);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / durationMs);
      setShown(target * easeOutCubic(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return shown;
}

/** false on the first paint, true one frame later: lets a CSS transition draw from its resting start (line draw). */
export function useEntered(): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return entered;
}
