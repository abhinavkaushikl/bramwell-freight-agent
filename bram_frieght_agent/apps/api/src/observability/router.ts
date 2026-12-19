import { Router } from "express";
import type { MonitorEvent, MonitorEventsResponse } from "@bf/shared";
import { z } from "zod";
import type { AppConfig } from "../config.ts";
import type { Store } from "../repositories/db.ts";
import { usageRows } from "../ai/usage.ts";
import { COMPONENTS, componentOf, computeMonitoring, isFailureEvent } from "./monitoring.ts";

const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "must be an ISO date-time");
const overviewQuery = z.object({
  range: z.enum(["1h", "6h", "24h", "7d", "all"]).default("24h"),
  bucket: z.enum(["auto", "5m", "15m", "1h", "1d"]).default("auto"),
  tz: z.coerce.number().int().min(-840).max(840).default(0), // viewer's offset east of UTC, in minutes
});
const eventsQuery = z.object({
  from: iso, to: iso,
  component: z.enum(COMPONENTS.map((c) => c.id) as [string, ...string[]]).optional(),
  failures: z.enum(["0", "1"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

/** Operations Monitor: read-only aggregates over the audit log and the reader call log (behind sign-in). */
export function monitoringRouter(_config: AppConfig, store: Store) {
  const r = Router();
  r.get("/api/monitoring", (req, res) => {
    const q = overviewQuery.safeParse(req.query);
    if (!q.success) return void res.status(400).json({ error: "Invalid monitoring query", issues: q.error.issues.map((i) => i.path.join(".")) });
    res.json(computeMonitoring({ events: store.events(), usage: usageRows(), requests: store.requests(), range: q.data.range, bucket: q.data.bucket, tzOffsetMin: q.data.tz, now: Date.now() }));
  });
  // The activity behind a chart selection: events in [from, to), optionally one component or failures only, newest first.
  r.get("/api/monitoring/events", (req, res) => {
    const q = eventsQuery.safeParse(req.query);
    if (!q.success) return void res.status(400).json({ error: "Invalid events query", issues: q.error.issues.map((i) => i.path.join(".")) });
    const a = Date.parse(q.data.from), b = Date.parse(q.data.to);
    const rows = store.events().filter((e) => {
      const t = Date.parse(e.ts);
      if (t < a || t >= b) return false;
      if (q.data.component && componentOf(e.type) !== q.data.component) return false;
      return q.data.failures !== "1" || isFailureEvent(e);
    });
    const events: MonitorEvent[] = rows.reverse().slice(0, q.data.limit).map((e) => ({ ...e, component: componentOf(e.type), failure: isFailureEvent(e) }));
    res.json({ total: rows.length, events } satisfies MonitorEventsResponse);
  });
  return r;
}
