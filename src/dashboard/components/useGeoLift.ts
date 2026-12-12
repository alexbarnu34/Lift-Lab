"use client";

import { stripSimulatedMarks } from "./format";
import { useCallback, useEffect, useState } from "react";
import type { CampaignGeoLiftView } from "@/lib/contracts";
import { getGeoLift } from "@/lib/api";

export type GeoLiftState =
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "error" }
  | { kind: "ready"; geo: CampaignGeoLiftView };

// HACKATHON SHORTCUT: lib/api.ts reports the HTTP status only inside the error message.
// Proper fix (Job 2): an ApiError with a status field.
function isNotFound(error: unknown): boolean {
  return error instanceof Error && /: 404$/.test(error.message);
}

/** Loaded once per campaign page: the verdict and the Geo-Lift section read the same city data. */
export function useGeoLift(campaignId: string): { state: GeoLiftState; reload: () => void } {
  const [state, setState] = useState<GeoLiftState>({ kind: "loading" });

  const reload = useCallback(() => {
    setState({ kind: "loading" });
    getGeoLift(campaignId)
      .then((found) => {
        const geo = stripSimulatedMarks(found);
        setState(geo.cities.length ? { kind: "ready", geo } : { kind: "hidden" });
      })
      .catch((error) => setState(isNotFound(error) ? { kind: "hidden" } : { kind: "error" }));
  }, [campaignId]);

  useEffect(reload, [reload]);
  return { state, reload };
}
