"use client";

import { stripSimulatedMarks } from "./format";
import { useCallback, useEffect, useState } from "react";
import type { CampaignGeoLiftView } from "@/lib/contracts";
import { getGeoLift } from "@/lib/api";
import { cachedGeoLift, rememberGeoLift } from "./campaignCache";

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
  const fromCache = (): GeoLiftState => {
    const geo = cachedGeoLift(campaignId);
    if (!geo) return { kind: "loading" };
    return geo.countries.length ? { kind: "ready", geo } : { kind: "hidden" };
  };
  const [state, setState] = useState<GeoLiftState>(fromCache);

  const reload = useCallback(() => {
    // Already loaded in this tab: keep showing it while the fresh copy comes in.
    setState(fromCache());
    getGeoLift(campaignId)
      .then((found) => {
        const geo = stripSimulatedMarks(found);
        rememberGeoLift(campaignId, geo);
        setState(geo.countries.length ? { kind: "ready", geo } : { kind: "hidden" });
      })
      .catch((error) => {
        if (cachedGeoLift(campaignId)) return;
        setState(isNotFound(error) ? { kind: "hidden" } : { kind: "error" });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  useEffect(reload, [reload]);
  return { state, reload };
}
