"use client";

import { useEffect, useState } from "react";
import { addDays, formatDate } from "./format";

interface TimeBarProps {
  start: string;
  durationDays: number;
  ratio: number; // 0..1, from the API
  isFinished: boolean;
}

/** How much of the campaign's time has passed. The fill grows from the start once, on load. */
export function TimeBar({ start, durationDays, ratio, isFinished }: TimeBarProps) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(ratio));
    return () => cancelAnimationFrame(frame);
  }, [ratio]);

  const percent = Math.round(ratio * 100);
  const day = Math.min(durationDays, Math.max(0, Math.ceil(ratio * durationDays)));
  const status = isFinished ? "Campaign finished" : ratio === 0 ? "Not started yet" : `Day ${day} of ${durationDays}`;

  return (
    <div className="timebar">
      <div
        className="timebar__track" role="progressbar" aria-label="Campaign time passed"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%, ${status}`}
      >
        <div
          className="timebar__fill"
          style={{ transform: `scaleX(${shown})`, transition: "transform 900ms cubic-bezier(.22,1,.36,1)" }}
        />
      </div>
      <div className="timebar__labels">
        <span>{formatDate(start)}</span>
        <span className="timebar__now">{status} · <span className="num">{percent}%</span></span>
        <span>{formatDate(addDays(start, durationDays))}</span>
      </div>
    </div>
  );
}
