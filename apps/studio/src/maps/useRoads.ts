import { useEffect, useMemo, useRef, useState } from "react";
import type { PlanData } from "../app/plan.js";
import { daySignature, getRoads, sampleWalk, type Profile, type Travel } from "./roads.js";
import { useWorldEnabled } from "./preference.js";

interface Choice {
  signature: string;
  travel?: Travel;
  loading?: Profile;
  error?: string;
}
export type Roads = ReturnType<typeof useRoads>;

export function useRoads(plan: PlanData, demo: boolean) {
  const id = plan.day?.id ?? "";
  const trip = plan.trip.id;
  const day = plan.overview.find((d) => d.id === id);
  const signature = day ? daySignature(day) : "";
  const enabled = useWorldEnabled(trip);
  const request = useRef<AbortController | undefined>(undefined);
  const cache = useRef(new Map<string, Travel>());
  const [choices, set] = useState<Map<string, Choice>>(new Map());
  const key = JSON.stringify([trip, id]);
  const samples = useMemo(
    () => new Map(demo ? plan.overview.map((d) => [d.id, sampleWalk(d)]) : []),
    [demo, plan.overview]
  );
  const active = new Map<string, Travel>();
  for (const d of plan.overview) {
    const entry = choices.get(JSON.stringify([trip, d.id]));
    const travel = entry
      ? entry.signature === daySignature(d)
        ? entry.travel
        : undefined
      : samples.get(d.id);
    if (travel) active.set(d.id, travel);
  }
  const choice = choices.get(key);
  useEffect(
    () => () => {
      request.current?.abort();
      set((prev) => {
        if (!prev.get(key)?.loading) return prev;
        const next = new Map(prev);
        next.delete(key);
        return next;
      });
    },
    [key, signature, enabled]
  );
  const stale = !!choice && choice.signature !== signature && !!(choice.travel || choice.loading);
  async function select(profile?: Profile) {
    request.current?.abort();
    const control = new AbortController();
    request.current = control;
    const update = (state: Omit<Choice, "signature">) => {
      if (!control.signal.aborted) set((prev) => new Map(prev).set(key, { signature, ...state }));
    };
    if (!profile || !day || !enabled) {
      update({});
      return;
    }
    const cacheKey = JSON.stringify([key, signature, profile]);
    const hit = cache.current.get(cacheKey) ?? (profile === "walk" ? samples.get(id) : undefined);
    if (hit) {
      update({ travel: hit });
      return;
    }
    update({ loading: profile });
    try {
      const result = await getRoads(day, profile, control.signal);
      if (control.signal.aborted) return;
      if (cache.current.size >= 20) cache.current.delete(cache.current.keys().next().value!);
      cache.current.set(cacheKey, result);
      update({ travel: result });
    } catch (error) {
      update({
        error:
          error instanceof Error && error.message === "busy"
            ? "路网服务繁忙，请稍后重试。"
            : "未能获取这条路线。请检查网络和站点位置，或换一种方式。"
      });
    }
  }
  return {
    active,
    select,
    stale,
    error: !stale ? choice?.error : undefined,
    loading: !stale ? choice?.loading : undefined
  };
}
