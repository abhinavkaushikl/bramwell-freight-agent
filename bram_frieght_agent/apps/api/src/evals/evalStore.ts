import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

export type Verdict = "pass" | "fail" | "partial" | "inconclusive";
export type Severity = "critical" | "high" | "medium" | "low";
export interface Diff { check: string; expected: unknown; actual: unknown; ok: boolean }
export interface SemanticAssessment { verdict: "pass" | "concern" | "inconclusive"; score: number | null; reason: string }
export interface CaseResult {
  runId: string; evalId: string; dataset: string; category: string; severity: Severity; description: string;
  verdict: Verdict; score: number; judge: "deterministic" | "llm"; semanticAssessment: SemanticAssessment | null; failureCategory: string | null; reason: string;
  diffs: Diff[]; input: unknown; expected: unknown; actual: unknown; traceRef: string | null; durationMs: number;
}
export interface RunRecord {
  id: string; status: "running" | "completed" | "failed"; startedAt: string; finishedAt: string | null;
  datasets: string[]; reader: string; datasetVersion: string; total: number; passed: number; failed: number; critical: number; error: string | null;
}

/** Evaluation persistence in the same SQLite file as the app (separate tables). */
export class EvalStore {
  private db: InstanceType<typeof DatabaseSync>;
  constructor(dbPath: string) {
    if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS eval_runs (id TEXT PRIMARY KEY, status TEXT, started_at TEXT, finished_at TEXT, data TEXT);
      CREATE TABLE IF NOT EXISTS eval_case_results (run_id TEXT REFERENCES eval_runs(id), eval_id TEXT, dataset TEXT, category TEXT, severity TEXT,
        verdict TEXT, data TEXT, PRIMARY KEY (run_id, eval_id));
      CREATE INDEX IF NOT EXISTS eval_case_results_verdict ON eval_case_results(run_id, verdict);
    `);
  }
  saveRun(r: RunRecord) {
    this.db.prepare("INSERT OR REPLACE INTO eval_runs (id, status, started_at, finished_at, data) VALUES (?, ?, ?, ?, ?)").run(r.id, r.status, r.startedAt, r.finishedAt, JSON.stringify(r));
  }
  runs(): RunRecord[] {
    return (this.db.prepare("SELECT data FROM eval_runs ORDER BY started_at DESC").all() as { data: string }[]).map((x) => JSON.parse(x.data));
  }
  run(id: string): RunRecord | null {
    const r = this.db.prepare("SELECT data FROM eval_runs WHERE id = ?").get(id) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : null;
  }
  saveResult(c: CaseResult) {
    this.db.prepare("INSERT OR REPLACE INTO eval_case_results (run_id, eval_id, dataset, category, severity, verdict, data) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(c.runId, c.evalId, c.dataset, c.category, c.severity, c.verdict, JSON.stringify(c));
  }
  results(runId: string): CaseResult[] {
    return (this.db.prepare("SELECT data FROM eval_case_results WHERE run_id = ? ORDER BY dataset, eval_id").all(runId) as { data: string }[]).map((x) => JSON.parse(x.data));
  }
  /** A run left "running" by a crash is marked failed on startup, keeping the cases it finished. */
  recoverInterrupted() {
    for (const r of this.runs().filter((x) => x.status === "running")) this.saveRun({ ...r, status: "failed", finishedAt: new Date().toISOString(), error: "Interrupted (server restarted) – partial results kept" });
  }
}
