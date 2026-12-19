import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { BookingRequest, EventRecord } from "@bf/shared";
import { api, type ConfigView } from "../api.ts";
import { useToast } from "../components/Toast.tsx";

interface DataState {
  config: ConfigView | null;
  requests: BookingRequest[];
  events: EventRecord[];
  loading: boolean;
  error: string | null;
  batchRunning: boolean;
  refresh: () => Promise<void>;
  runBatch: () => Promise<void>;
}
const Ctx = createContext<DataState | null>(null);

/** Single source of server data for all pages. Pages never call fetch directly. */
export function DataProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [config, setConfig] = useState<ConfigView | null>(null);
  const [requests, setRequests] = useState<BookingRequest[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [c, r, e] = await Promise.all([api.config(), api.requests(), api.events()]);
      setConfig(c); setRequests(r); setEvents(e); setError(null);
    } catch (err) {
      setError(`Can't reach the booking API (${(err as Error).message}). Is the API running on :3001?`);
    } finally { setLoading(false); }
  }, []);

  const runBatch = useCallback(async () => {
    setBatchRunning(true);
    try {
      const s = await api.runBatch();
      await refresh();
      toast.push(s.processed === 0 ? "info" : "ok", s.processed === 0 ? `No new emails – ${s.skipped} already processed` : `Read ${s.processed} emails → ${s.requests} booking requests`);
    } catch (err) {
      toast.push("bad", `Batch failed: ${(err as Error).message}`);
    } finally { setBatchRunning(false); }
  }, [refresh, toast]);

  useEffect(() => { void refresh(); }, [refresh]);
  const value = useMemo(() => ({ config, requests, events, loading, error, batchRunning, refresh, runBatch }), [config, requests, events, loading, error, batchRunning, refresh, runBatch]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData outside DataProvider");
  return v;
}
