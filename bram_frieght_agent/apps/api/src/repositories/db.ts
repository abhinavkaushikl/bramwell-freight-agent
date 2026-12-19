import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import type { BookingRequest, EmailRecord, EventRecord } from "@bf/shared";
import type { RequestWork } from "../orchestrator/work.ts";

// Embedded SQLite via node:sqlite (built into Node 24; no external DB – ASSIGNMENT.md).
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
type DB = InstanceType<typeof DatabaseSync>;

export type LedgerState = "submitting" | "confirmed" | "uncertain" | "rejected" | "abandoned";
export interface LedgerEntry {
  id: number;
  requestId: string;
  fingerprint: string;
  state: LedgerState;
  preSnapshot: string[];
  bookingId: string | null;
  body: unknown;
  createdAt: string;
  updatedAt: string;
}

export class Store {
  readonly db: DB;
  constructor(dbPath: string) {
    if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, created_at TEXT, data TEXT);
      CREATE TABLE IF NOT EXISTS emails (id TEXT, batch_id TEXT, checksum TEXT UNIQUE, data TEXT, PRIMARY KEY (batch_id, id));
      CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, batch_id TEXT, email_id TEXT, state TEXT, data TEXT, updated_at TEXT);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, trace_id TEXT, batch_id TEXT, email_id TEXT,
        request_id TEXT, type TEXT, actor TEXT, summary TEXT, data TEXT);
      CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, fingerprint TEXT, state TEXT,
        pre_snapshot TEXT, booking_id TEXT, body TEXT, created_at TEXT, updated_at TEXT);
      CREATE UNIQUE INDEX IF NOT EXISTS ledger_one_active ON ledger(fingerprint) WHERE state IN ('submitting','confirmed','uncertain');
      CREATE TABLE IF NOT EXISTS fake_routegrid (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT);
    `);
  }

  now(): string { return new Date().toISOString(); }

  // ---- batches / emails
  saveBatch(id: string, data: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO batches (id, created_at, data) VALUES (?, ?, ?)").run(id, this.now(), JSON.stringify(data));
  }
  latestBatch(): { id: string; createdAt: string; data: unknown } | null {
    const r = this.db.prepare("SELECT * FROM batches ORDER BY created_at DESC LIMIT 1").get() as { id: string; created_at: string; data: string } | undefined;
    return r ? { id: r.id, createdAt: r.created_at, data: JSON.parse(r.data) } : null;
  }
  emailByChecksum(checksum: string): EmailRecord | null {
    const r = this.db.prepare("SELECT data FROM emails WHERE checksum = ?").get(checksum) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as EmailRecord) : null;
  }
  saveEmail(e: EmailRecord) {
    this.db.prepare("INSERT INTO emails (id, batch_id, checksum, data) VALUES (?, ?, ?, ?)").run(e.id, e.batchId, e.checksum, JSON.stringify(e));
  }
  emails(): EmailRecord[] {
    return (this.db.prepare("SELECT data FROM emails ORDER BY id").all() as Array<{ data: string }>).map((r) => JSON.parse(r.data) as EmailRecord);
  }
  email(batchId: string, id: string): EmailRecord | null {
    const r = this.db.prepare("SELECT data FROM emails WHERE batch_id = ? AND id = ?").get(batchId, id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as EmailRecord) : null;
  }

  // ---- requests
  saveWork(w: RequestWork) {
    w.request.updatedAt = this.now();
    this.db
      .prepare("INSERT INTO requests (id, batch_id, email_id, state, data, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state, data=excluded.data, updated_at=excluded.updated_at")
      .run(w.request.id, w.request.batchId, w.request.emailId, w.request.state, JSON.stringify(w), w.request.updatedAt);
  }
  work(id: string): RequestWork | null {
    const r = this.db.prepare("SELECT data FROM requests WHERE id = ?").get(id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as RequestWork) : null;
  }
  allWork(): RequestWork[] {
    return (this.db.prepare("SELECT data FROM requests ORDER BY id").all() as Array<{ data: string }>).map((r) => JSON.parse(r.data) as RequestWork);
  }
  requests(): BookingRequest[] { return this.allWork().map((w) => w.request); }

  // ---- append-only event log (audit + trace)
  addEvent(e: Omit<EventRecord, "id" | "ts">): void {
    this.db
      .prepare("INSERT INTO events (ts, trace_id, batch_id, email_id, request_id, type, actor, summary, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(this.now(), e.traceId, e.batchId, e.emailId, e.requestId, e.type, e.actor, e.summary, JSON.stringify(e.data ?? null));
  }
  events(filter: { requestId?: string; emailId?: string } = {}): EventRecord[] {
    const rows = (filter.requestId
      ? this.db.prepare("SELECT * FROM events WHERE request_id = ? OR (request_id IS NULL AND email_id = ?) ORDER BY id").all(filter.requestId, filter.emailId ?? "")
      : this.db.prepare("SELECT * FROM events ORDER BY id").all()) as Array<Record<string, string | number | null>>;
    return rows.map((r) => ({
      id: Number(r.id), ts: String(r.ts), traceId: String(r.trace_id), batchId: (r.batch_id as string) ?? null, emailId: (r.email_id as string) ?? null,
      requestId: (r.request_id as string) ?? null, type: String(r.type), actor: String(r.actor), summary: String(r.summary), data: JSON.parse(String(r.data ?? "null")),
    }));
  }

  // ---- submission ledger (write-ahead; UNIQUE active fingerprint prevents double submission)
  /** Returns the new entry, or null if another active entry already holds this fingerprint. */
  ledgerBegin(requestId: string, fingerprint: string, preSnapshot: string[], body: unknown): LedgerEntry | null {
    try {
      const now = this.now();
      const res = this.db
        .prepare("INSERT INTO ledger (request_id, fingerprint, state, pre_snapshot, booking_id, body, created_at, updated_at) VALUES (?, ?, 'submitting', ?, NULL, ?, ?, ?)")
        .run(requestId, fingerprint, JSON.stringify(preSnapshot), JSON.stringify(body), now, now);
      return this.ledgerById(Number(res.lastInsertRowid));
    } catch (e) {
      if (String((e as Error).message).includes("UNIQUE")) return null;
      throw e;
    }
  }
  ledgerUpdate(id: number, state: LedgerState, bookingId: string | null = null) {
    this.db.prepare("UPDATE ledger SET state = ?, booking_id = COALESCE(?, booking_id), updated_at = ? WHERE id = ?").run(state, bookingId, this.now(), id);
  }
  ledgerById(id: number): LedgerEntry | null {
    const r = this.db.prepare("SELECT * FROM ledger WHERE id = ?").get(id) as Record<string, string | number | null> | undefined;
    return r ? toLedger(r) : null;
  }
  ledgerForRequest(requestId: string): LedgerEntry | null {
    const r = this.db.prepare("SELECT * FROM ledger WHERE request_id = ? ORDER BY id DESC LIMIT 1").get(requestId) as Record<string, string | number | null> | undefined;
    return r ? toLedger(r) : null;
  }
  ledgerActive(): LedgerEntry[] {
    return (this.db.prepare("SELECT * FROM ledger WHERE state IN ('submitting','confirmed','uncertain')").all() as Array<Record<string, string | number | null>>).map(toLedger);
  }
  ledgerInState(state: LedgerState): LedgerEntry[] {
    return (this.db.prepare("SELECT * FROM ledger WHERE state = ?").all(state) as Array<Record<string, string | number | null>>).map(toLedger);
  }

  // ---- fake RouteGrid persistence (so restarts keep the fake's bookings)
  loadFake(): unknown[] | null {
    const r = this.db.prepare("SELECT data FROM fake_routegrid WHERE id = 1").get() as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as unknown[]) : null;
  }
  saveFake(data: unknown[]) {
    this.db.prepare("INSERT INTO fake_routegrid (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(JSON.stringify(data));
  }
}

function toLedger(r: Record<string, string | number | null>): LedgerEntry {
  return {
    id: Number(r.id), requestId: String(r.request_id), fingerprint: String(r.fingerprint), state: r.state as LedgerState,
    preSnapshot: JSON.parse(String(r.pre_snapshot ?? "[]")) as string[], bookingId: (r.booking_id as string) ?? null,
    body: JSON.parse(String(r.body ?? "null")), createdAt: String(r.created_at), updatedAt: String(r.updated_at),
  };
}
