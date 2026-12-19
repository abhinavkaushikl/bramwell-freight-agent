import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

/** One Shipment Reader API call, as reported by the Anthropic API (`usage`). Never contains email content or keys. */
export interface UsageRecord {
  ts: string; model: string; kind: "email" | "attachment" | "judge" | "draft"; emailId: string; attempt: number; ok: boolean; error: string | null;
  inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; latencyMs: number; promptVersion: string;
  /** Who made the call: the morning pipeline, an evaluation run or the fixture recorder. Absent on rows written before it was recorded. */
  origin?: UsageOrigin;
}
export type UsageOrigin = "pipeline" | "eval" | "record" | "portal"; // portal: started by a person in the UI (AI reply drafting)
let db: InstanceType<typeof DatabaseSync> | null = null;

export function initUsage(dbPath: string) {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE IF NOT EXISTS llm_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, model TEXT, kind TEXT, email_id TEXT, ok INTEGER, data TEXT); CREATE INDEX IF NOT EXISTS llm_usage_ts ON llm_usage(ts);");
}
export function recordUsage(u: UsageRecord) {
  if (!db) return; // tests / scripts without a usage sink
  db.prepare("INSERT INTO llm_usage (ts, model, kind, email_id, ok, data) VALUES (?, ?, ?, ?, ?, ?)").run(u.ts, u.model, u.kind, u.emailId, u.ok ? 1 : 0, JSON.stringify(u));
}
export function usageRows(): UsageRecord[] {
  if (!db) return [];
  return (db.prepare("SELECT data FROM llm_usage ORDER BY ts").all() as { data: string }[]).map((r) => JSON.parse(r.data));
}
