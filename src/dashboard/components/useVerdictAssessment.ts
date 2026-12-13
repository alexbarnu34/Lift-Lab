"use client";

import { useEffect, useState } from "react";
import type { VerdictView } from "@/lib/contracts";
import { getVerdictAssessment } from "@/lib/api";

/** Owner: Job 4. The analyst's box 3 text: "rule" keeps the fixed sentence (no LLM, error, or still loading). */
export type VerdictAssessmentState = { kind: "loading" } | { kind: "rule" } | { kind: "ready"; text: string };

// One request per verdict per tab: the server stores the text too, so a reload reads it back instead of re-running.
const loaded = new Map<string, Promise<string | null>>();

export function useVerdictAssessment(campaignId: string, verdict: VerdictView): VerdictAssessmentState {
  const key = `${campaignId}|${verdict.kind}|${verdict.computedAt}`;
  const [state, setState] = useState<{ key: string; value: VerdictAssessmentState }>({ key, value: { kind: "loading" } });

  useEffect(() => {
    let current = true;
    if (!loaded.has(key)) {
      loaded.set(key, getVerdictAssessment(campaignId, verdict.kind).then((found) => found.text).catch(() => {
        loaded.delete(key); // let a later render retry
        return null;
      }));
    }
    loaded.get(key)!.then((text) => {
      if (current) setState({ key, value: text ? { kind: "ready", text } : { kind: "rule" } });
    });
    return () => {
      current = false;
    };
  }, [campaignId, key, verdict.kind]);

  return state.key === key ? state.value : { kind: "loading" };
}
