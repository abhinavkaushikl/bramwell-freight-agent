import crypto from "node:crypto";
import type { MailDraft, MailDraftInput } from "@bf/shared";
import type { Store } from "../repositories/db.ts";

/** Outbound mail written in the portal (drafts and the outbox) and per-conversation flags. Same SQLite file as the rest. */
export type OutboundRow = MailDraft;
export interface FlagsRow { conversationId: string; readCount: number; starred: boolean; archived: boolean }

export class MailStore {
  constructor(private store: Store) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS mail_outbound (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL,
        created_at TEXT, updated_at TEXT);
      CREATE INDEX IF NOT EXISTS mail_outbound_conv ON mail_outbound(conversation_id);
      CREATE TABLE IF NOT EXISTS mail_flags (conversation_id TEXT PRIMARY KEY, read_count INTEGER NOT NULL DEFAULT 0,
        starred INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, updated_at TEXT);
    `);
  }

  outbound(): OutboundRow[] {
    return (this.store.db.prepare("SELECT data FROM mail_outbound ORDER BY created_at").all() as { data: string }[]).map((r) => JSON.parse(r.data) as OutboundRow);
  }
  get(id: string): OutboundRow | null {
    const r = this.store.db.prepare("SELECT data FROM mail_outbound WHERE id = ?").get(id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as OutboundRow) : null;
  }
  private put(row: OutboundRow) {
    this.store.db.prepare(`INSERT INTO mail_outbound (id, conversation_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data, updated_at = excluded.updated_at`)
      .run(row.id, row.conversationId, row.status, JSON.stringify(row), row.createdAt, row.updatedAt);
  }
  createDraft(input: MailDraftInput & { conversationId: string; from: string; author: string }): OutboundRow {
    const now = this.store.now();
    const row: OutboundRow = {
      id: `m-${crypto.randomUUID()}`, conversationId: input.conversationId, status: "draft", mode: input.mode, inReplyTo: input.inReplyTo ?? null,
      from: input.from, to: input.to, cc: input.cc, subject: input.subject, body: input.body, aiAssisted: !!input.aiAssisted,
      author: input.author, createdAt: now, updatedAt: now, sentAt: null,
    };
    this.put(row);
    return row;
  }
  /** Drafts only: a message in the outbox is never edited again. */
  updateDraft(id: string, patch: Partial<Pick<OutboundRow, "to" | "cc" | "subject" | "body" | "aiAssisted">>): OutboundRow | null {
    const row = this.get(id);
    if (!row || row.status !== "draft") return null;
    const next = { ...row, ...patch, aiAssisted: row.aiAssisted || !!patch.aiAssisted, updatedAt: this.store.now() };
    this.put(next);
    return next;
  }
  deleteDraft(id: string): boolean {
    const row = this.get(id);
    if (!row || row.status !== "draft") return false;
    this.store.db.prepare("DELETE FROM mail_outbound WHERE id = ?").run(id);
    return true;
  }
  moveToOutbox(id: string): OutboundRow | null {
    const row = this.get(id);
    if (!row || row.status !== "draft") return null;
    const now = this.store.now();
    const next: OutboundRow = { ...row, status: "outbox", sentAt: now, updatedAt: now };
    this.put(next);
    return next;
  }

  flags(): Map<string, FlagsRow> {
    const rows = this.store.db.prepare("SELECT conversation_id, read_count, starred, archived FROM mail_flags").all() as Array<{ conversation_id: string; read_count: number; starred: number; archived: number }>;
    return new Map(rows.map((r) => [r.conversation_id, { conversationId: r.conversation_id, readCount: Number(r.read_count), starred: !!r.starred, archived: !!r.archived }]));
  }
  setFlags(conversationId: string, f: Partial<Omit<FlagsRow, "conversationId">>) {
    const cur = this.flags().get(conversationId) ?? { conversationId, readCount: 0, starred: false, archived: false };
    const next = { ...cur, ...f };
    this.store.db.prepare(`INSERT INTO mail_flags (conversation_id, read_count, starred, archived, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(conversation_id) DO UPDATE SET read_count = excluded.read_count, starred = excluded.starred, archived = excluded.archived, updated_at = excluded.updated_at`)
      .run(conversationId, next.readCount, next.starred ? 1 : 0, next.archived ? 1 : 0, this.store.now());
  }
}
