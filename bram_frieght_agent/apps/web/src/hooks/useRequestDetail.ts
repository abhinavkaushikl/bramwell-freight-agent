import { useCallback, useEffect, useState } from "react";
import { api, type RequestDetail } from "../api.ts";

const IN_FLIGHT = ["SUBMITTING", "OUTCOME_UNCERTAIN", "READY_TO_SUBMIT"];

/** Loads one request's full detail from the API and polls while RouteGrid work is in flight. */
export function useRequestDetail(id: string | null) {
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!id) return;
    try { setDetail(await api.detail(id)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { setDetail(null); setError(null); void load(); }, [load]);
  useEffect(() => {
    if (!detail || !IN_FLIGHT.includes(detail.request.state)) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [detail, load]);
  return { detail, error, reload: load };
}
