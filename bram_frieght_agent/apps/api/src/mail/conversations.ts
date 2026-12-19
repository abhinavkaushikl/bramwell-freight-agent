import crypto from "node:crypto";
import type {
  BookingRequest, EmailRecord, MailConversationDetail, MailConversationSummary, MailFilter, MailFolder, MailListResponse, MailMessage, MailSort, RequestState,
} from "@bf/shared";
import type { FlagsRow, OutboundRow } from "./mailStore.ts";
import { suggestReplies } from "./suggestions.ts";
import { addressOf, normalizeSubject, splitThread } from "./thread.ts";

/**
 * Builds conversations from what is stored: inbound emails (grouped by sender + subject without Re:/Fw:), the
 * earlier messages quoted inside them, and replies written in the portal. Pure: no I/O, easy to test.
 */
export const MAIL_FOLDERS: MailFolder[] = ["inbox", "unread", "sent", "drafts", "starred", "archived"];
const URGENCY: RequestState[] = [
  "ESCALATED", "UNCERTAIN_NEEDS_DECISION", "OUTCOME_UNCERTAIN", "NEEDS_INFORMATION", "DISPATCHER_REVIEW", "REJECTED", "AWAITING_APPROVAL",
  "READY_TO_SUBMIT", "SUBMITTING", "PROCESSING", "RECEIVED", "ALREADY_BOOKED", "CONFIRMED", "CLOSED", "NOT_A_BOOKING",
];

export interface MailWorld { emails: EmailRecord[]; requests: BookingRequest[]; outbound: OutboundRow[]; flags: Map<string, FlagsRow>; deskAddress: string | null }
interface Conv { id: string; inbound: EmailRecord[]; outbound: OutboundRow[] }
interface Built { c: Conv; msgs: MailMessage[]; reqs: BookingRequest[]; s: MailConversationSummary }

export const conversationIdFor = (e: Pick<EmailRecord, "subject" | "from">) =>
  `c-${crypto.createHash("sha1").update(`${normalizeSubject(e.subject)}|${addressOf(e.from)}`).digest("hex").slice(0, 12)}`;
export const newConversationId = () => `n-${crypto.randomUUID()}`;

/** The desk's own address: configured, else the most common To: of the inbound mail. */
export function deskAddressOf(emails: EmailRecord[], configured?: string): string | null {
  if (configured) return configured.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const e of emails) if (e.to) counts.set(addressOf(e.to), (counts.get(addressOf(e.to)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const ms = (s: string | null | undefined) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null; };
const iso = (s: string | null | undefined) => { const t = ms(s); return t === null ? null : new Date(t).toISOString(); };
const addresses = (s: string | null | undefined) => (s ?? "").split(/[,;]/).map(addressOf).filter(Boolean);
const minuteKey = (from: string, date: string | null | undefined, subject: string) => `${addressOf(from)}|${ms(date) === null ? date ?? "" : Math.floor(ms(date)! / 60_000)}|${normalizeSubject(subject)}`;

function group(w: MailWorld): Conv[] {
  const m = new Map<string, Conv>();
  const at = (id: string) => { const c = m.get(id) ?? { id, inbound: [], outbound: [] }; m.set(id, c); return c; };
  for (const e of w.emails) at(conversationIdFor(e)).inbound.push(e);
  for (const o of w.outbound) at(o.conversationId).outbound.push(o);
  return [...m.values()];
}

function messagesOf(c: Conv, desk: string | null): MailMessage[] {
  const inbound = [...c.inbound].sort((a, b) => (ms(a.date) ?? 0) - (ms(b.date) ?? 0));
  const received = new Set(inbound.map((e) => minuteKey(e.from, e.date, e.subject)));
  const seen = new Set<string>();
  const rows: { m: MailMessage; order: number }[] = [];
  inbound.forEach((e, n) => {
    const { top, earlier } = splitThread(e.body);
    const base = ms(e.date) ?? n;
    earlier.forEach((q, k) => {
      const key = minuteKey(q.from ?? "", q.date, q.subject ?? e.subject);
      if (received.has(key) || seen.has(key)) return; // already in the thread as a received email or an earlier quote
      seen.add(key);
      const from = addressOf(q.from);
      const ours = !!from && (from === desk || from === addressOf(e.to));
      rows.push({
        order: ms(q.date) ?? base - (earlier.length - k),
        m: { id: `${e.batchId}:${e.id}:q${k}`, direction: ours ? "out" : "in", kind: "quoted", from: q.from ?? "Unknown sender", to: addresses(q.to), cc: addresses(q.cc),
          subject: q.subject ?? e.subject, date: iso(q.date), dateText: q.date ?? "", body: q.body, attachments: [], aiAssisted: false, mode: null, emailId: e.id, author: null },
      });
    });
    rows.push({
      order: base,
      m: { id: `${e.batchId}:${e.id}`, direction: "in", kind: "received", from: e.from, to: addresses(e.to), cc: [], subject: e.subject, date: iso(e.date), dateText: e.date,
        body: top, aiAssisted: false, mode: null, emailId: e.id, author: null,
        attachments: e.attachments.map((a) => ({ name: a.name, url: a.missing ? null : `/api/attachments/${encodeURIComponent(a.name)}`, mediaType: a.mediaType, available: !a.missing })) },
    });
  });
  for (const o of c.outbound) {
    rows.push({
      order: o.status === "draft" ? Number.MAX_SAFE_INTEGER : ms(o.sentAt) ?? Number.MAX_SAFE_INTEGER - 1,
      m: { id: o.id, direction: "out", kind: o.status, from: o.from, to: o.to, cc: o.cc, subject: o.subject, date: o.sentAt ?? o.updatedAt, dateText: o.sentAt ?? o.updatedAt,
        body: o.body, attachments: [], aiAssisted: o.aiAssisted, mode: o.mode, emailId: o.inReplyTo, author: o.author },
    });
  }
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => a.order - b.order || a.i - b.i).map((r) => r.m);
}

const requestsFor = (c: Conv, all: BookingRequest[]) => all.filter((r) => c.inbound.some((e) => e.id === r.emailId && e.batchId === r.batchId));

function build(w: MailWorld, c: Conv): Built {
  const msgs = messagesOf(c, w.deskAddress);
  const reqs = requestsFor(c, w.requests).sort((a, b) => a.emailId.localeCompare(b.emailId) || a.index - b.index);
  const f = w.flags.get(c.id);
  const real = msgs.filter((m) => m.kind !== "draft");
  const last = real.at(-1) ?? msgs.at(-1);
  const lastIn = [...c.inbound].sort((a, b) => (ms(a.date) ?? 0) - (ms(b.date) ?? 0)).at(-1);
  const counterparty = lastIn ? addressOf(lastIn.from) : c.outbound[0]?.to[0] ?? "";
  const states = reqs.map((r) => r.state);
  return {
    c, msgs, reqs,
    s: {
      id: c.id,
      company: reqs.find((r) => r.account?.companyName)?.account?.companyName ?? (counterparty || "New message"),
      counterparty,
      subject: lastIn?.subject ?? c.outbound.at(-1)?.subject ?? "(no subject)",
      preview: (last?.body ?? "").replace(/\s+/g, " ").trim().slice(0, 180),
      lastAt: last?.date ?? null,
      unread: c.inbound.length > (f?.readCount ?? 0),
      starred: f?.starred ?? false,
      archived: f?.archived ?? false,
      hasAttachments: c.inbound.some((e) => e.attachments.length > 0),
      messageCount: real.length,
      bookings: reqs.map((r) => ({ requestId: r.id, state: r.state, index: r.index, total: r.totalInEmail, routegridBookingId: r.routegrid.bookingId })),
      status: URGENCY.find((s) => states.includes(s)) ?? null,
      replied: c.outbound.some((o) => o.status === "outbox"),
      hasDraft: c.outbound.some((o) => o.status === "draft"),
    },
  };
}

function inFolder(b: Built, f: MailFolder): boolean {
  const inInbox = b.c.inbound.length > 0 && !b.s.archived;
  switch (f) {
    case "inbox": return inInbox;
    case "unread": return inInbox && b.s.unread;
    case "sent": return b.s.replied;
    case "drafts": return b.s.hasDraft;
    case "starred": return b.s.starred;
    case "archived": return b.s.archived;
  }
}

export function listConversations(w: MailWorld, q: { folder: MailFolder; filter: MailFilter; sort: MailSort; query: string }): MailListResponse {
  const all = group(w).map((c) => build(w, c));
  const counts = Object.fromEntries(MAIL_FOLDERS.map((f) => [f, all.filter((b) => inFolder(b, f)).length])) as Record<MailFolder, number>;
  const tokens = q.query.toLowerCase().split(/\s+/).filter(Boolean);
  const items = all.filter((b) => {
    if (!inFolder(b, q.folder)) return false;
    if (q.filter === "unread" && !b.s.unread) return false;
    if (q.filter === "booking" && !b.s.bookings.some((x) => x.state !== "NOT_A_BOOKING")) return false; // every email gets a request record; "not a booking" ones do not count
    if (q.filter === "attachments" && !b.s.hasAttachments) return false;
    if (!tokens.length) return true;
    const hay = [b.s.subject, b.s.company, b.s.counterparty, ...b.msgs.flatMap((m) => [m.from, m.body, ...m.attachments.map((a) => a.name)]),
      ...b.s.bookings.flatMap((x) => [x.requestId, x.routegridBookingId ?? ""])].join("\n").toLowerCase();
    return tokens.every((t) => hay.includes(t));
  }).map((b) => b.s);
  const t = (s: MailConversationSummary) => ms(s.lastAt) ?? 0;
  items.sort(q.sort === "oldest" ? (a, b) => t(a) - t(b) : q.sort === "company" ? (a, b) => a.company.localeCompare(b.company) || t(b) - t(a) : (a, b) => t(b) - t(a));
  return { counts, items };
}

export function conversationDetail(w: MailWorld, id: string): (MailConversationDetail & { requests: BookingRequest[]; inboundCount: number }) | null {
  const c = group(w).find((x) => x.id === id);
  if (!c) return null;
  const b = build(w, c);
  return { summary: b.s, messages: b.msgs, suggestions: suggestReplies(b.reqs), deskAddress: w.deskAddress, requests: b.reqs, inboundCount: c.inbound.length };
}
