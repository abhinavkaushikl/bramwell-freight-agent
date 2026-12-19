import { Router, type Response } from "express";
import { z } from "zod";
import type { MailFolder, MailMeta, MailSendResult } from "@bf/shared";
import type { AppConfig } from "../config.ts";
import type { Store } from "../repositories/db.ts";
import { MAIL_FOLDERS, conversationDetail, deskAddressOf, listConversations, newConversationId, type MailWorld } from "./conversations.ts";
import { REPLY_DRAFT_PROMPT_VERSION, ReplyDrafter } from "./drafting.ts";
import { MailStore } from "./mailStore.ts";

/** Communication Centre API (behind sign-in). Nothing here sends email: the only transport is the outbox. */
export const DELIVERY_NOTE = "Email delivery is not connected in this pilot. Messages added to the outbox are kept here and are not sent to the customer.";
const MODE_LABEL = { reply: "Reply", replyAll: "Reply to all", forward: "Forward", new: "New message" } as const;

const address = z.string().trim().toLowerCase().max(254).regex(/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i, "Use a plain email address such as name@company.com");
const listQuery = z.object({
  folder: z.enum(MAIL_FOLDERS as [MailFolder, ...MailFolder[]]).default("inbox"),
  filter: z.enum(["all", "unread", "booking", "attachments"]).default("all"),
  sort: z.enum(["newest", "oldest", "company"]).default("newest"),
  q: z.string().max(200).default(""),
});
const flagsBody = z.object({ read: z.boolean().optional(), starred: z.boolean().optional(), archived: z.boolean().optional() }).strict();
const draftBody = z.object({
  conversationId: z.string().max(80).nullish(),
  mode: z.enum(["reply", "replyAll", "forward", "new"]),
  inReplyTo: z.string().max(80).nullish(),
  to: z.array(address).max(20),
  cc: z.array(address).max(20).default([]),
  subject: z.string().max(300),
  body: z.string().max(20_000),
  aiAssisted: z.boolean().optional(),
}).strict();
const draftPatch = z.object({ to: z.array(address).max(20), cc: z.array(address).max(20), subject: z.string().max(300), body: z.string().max(20_000), aiAssisted: z.boolean() }).partial().strict();
const aiBody = z.object({ conversationId: z.string().max(80).nullish(), instruction: z.string().max(1000).default(""), currentText: z.string().max(20_000).default("") }).strict();

const invalid = (res: Response, e: z.ZodError) =>
  void res.status(400).json({ error: e.issues[0] ? `${e.issues[0].path.join(".") || "request"}: ${e.issues[0].message}` : "Invalid request", code: "invalid_input" });

export function mailRouter(config: AppConfig, store: Store, opts: { drafter?: ReplyDrafter | null } = {}) {
  const mail = new MailStore(store);
  const r = Router();
  const user = (res: Response) => String(res.locals.user ?? "unknown");
  const world = (): MailWorld => {
    const emails = store.emails();
    return { emails, requests: store.requests(), outbound: mail.outbound(), flags: mail.flags(), deskAddress: deskAddressOf(emails, config.mailFromAddress) };
  };
  const drafter = opts.drafter !== undefined ? opts.drafter
    : config.aiDrafting === "live" && config.anthropicApiKey ? ReplyDrafter.live(config.anthropicApiKey, config.model) : null;
  const ai = (): MailMeta["aiDrafting"] => {
    const available = config.aiDrafting === "live" && !!drafter;
    return {
      mode: config.aiDrafting, available, promptVersion: REPLY_DRAFT_PROMPT_VERSION,
      reason: available ? null : config.aiDrafting === "off"
        ? "AI drafting is switched off (AI_DRAFTING=off): it is a second AI use that needs approval. Suggested replies from the booking checks still work."
        : "AI drafting needs ANTHROPIC_API_KEY.",
    };
  };

  r.get("/api/mail/meta", (_req, res) => {
    res.json({ transport: config.mailTransport, deliveryNote: DELIVERY_NOTE, deskAddress: world().deskAddress, aiDrafting: ai() } satisfies MailMeta);
  });

  r.get("/api/mail/conversations", (req, res) => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) return invalid(res, q.error);
    res.json(listConversations(world(), { folder: q.data.folder, filter: q.data.filter, sort: q.data.sort, query: q.data.q }));
  });

  r.get("/api/mail/conversations/:id", (req, res) => {
    const d = conversationDetail(world(), req.params.id);
    if (!d) return void res.status(404).json({ error: "Conversation not found" });
    const { requests: _requests, inboundCount: _count, ...view } = d;
    res.json(view);
  });

  // Read / unread, star, archive. Reading is explicit (the client calls this when a conversation is opened).
  r.patch("/api/mail/conversations/:id", (req, res) => {
    const b = flagsBody.safeParse(req.body);
    if (!b.success) return invalid(res, b.error);
    const d = conversationDetail(world(), req.params.id);
    if (!d) return void res.status(404).json({ error: "Conversation not found" });
    mail.setFlags(d.summary.id, {
      ...(b.data.read !== undefined ? { readCount: b.data.read ? d.inboundCount : 0 } : {}),
      ...(b.data.starred !== undefined ? { starred: b.data.starred } : {}),
      ...(b.data.archived !== undefined ? { archived: b.data.archived } : {}),
    });
    res.json(conversationDetail(world(), d.summary.id)!.summary);
  });

  r.post("/api/mail/drafts", (req, res) => {
    const b = draftBody.safeParse(req.body);
    if (!b.success) return invalid(res, b.error);
    const w = world();
    let conversationId: string;
    if (b.data.mode === "new") conversationId = newConversationId();
    else {
      const d = b.data.conversationId ? conversationDetail(w, b.data.conversationId) : null;
      if (!d) return void res.status(400).json({ error: "Reply, reply to all and forward need an existing conversation.", code: "invalid_input" });
      conversationId = d.summary.id;
    }
    const row = mail.createDraft({ ...b.data, conversationId, from: w.deskAddress ?? "Dispatch desk", author: user(res) });
    res.status(201).json(row);
  });

  r.put("/api/mail/drafts/:id", (req, res) => {
    const b = draftPatch.safeParse(req.body);
    if (!b.success) return invalid(res, b.error);
    const cur = mail.get(req.params.id);
    if (!cur) return void res.status(404).json({ error: "Draft not found" });
    const row = mail.updateDraft(req.params.id, b.data);
    if (!row) return void res.status(409).json({ error: "This message is already in the outbox and can no longer be edited.", code: "not_a_draft" });
    res.json(row);
  });

  r.delete("/api/mail/drafts/:id", (req, res) => {
    const cur = mail.get(req.params.id);
    if (!cur) return void res.status(404).json({ error: "Draft not found" });
    if (!mail.deleteDraft(req.params.id)) return void res.status(409).json({ error: "Only drafts can be discarded.", code: "not_a_draft" });
    res.status(204).end();
  });

  // "Send": with the outbox transport the message is stored and logged, never delivered. The person is told so.
  r.post("/api/mail/drafts/:id/send", (req, res) => {
    const cur = mail.get(req.params.id);
    if (!cur) return void res.status(404).json({ error: "Draft not found" });
    if (cur.status !== "draft") return void res.status(409).json({ error: "This message is already in the outbox.", code: "not_a_draft" });
    if (cur.to.length === 0) return void res.status(400).json({ error: "Add at least one recipient.", code: "invalid_input" });
    if (!cur.body.trim()) return void res.status(400).json({ error: "Write a message first.", code: "invalid_input" });
    const sent = mail.moveToOutbox(cur.id)!;
    const linked = conversationDetail(world(), sent.conversationId)?.requests[0] ?? null;
    store.addEvent({
      traceId: `mail:${sent.conversationId}`, batchId: linked?.batchId ?? null, emailId: sent.inReplyTo ?? linked?.emailId ?? null, requestId: linked?.id ?? null,
      type: "mail.outbox", actor: user(res),
      summary: `${MODE_LABEL[sent.mode]} added to the outbox – not delivered (email delivery is not connected)${sent.aiAssisted ? " · AI-assisted" : ""}`,
      data: { messageId: sent.id, conversationId: sent.conversationId, mode: sent.mode, aiAssisted: sent.aiAssisted, recipients: sent.to.length + sent.cc.length, delivered: false },
    });
    res.json({ message: sent, delivered: false, note: DELIVERY_NOTE } satisfies MailSendResult);
  });

  r.post("/api/mail/ai/draft", async (req, res) => {
    const b = aiBody.safeParse(req.body);
    if (!b.success) return invalid(res, b.error);
    const state = ai();
    if (!state.available || !drafter) return void res.status(409).json({ error: state.reason, code: "ai_unavailable" });
    const d = b.data.conversationId ? conversationDetail(world(), b.data.conversationId) : null;
    if (b.data.conversationId && !d) return void res.status(404).json({ error: "Conversation not found" });
    if (!d && !b.data.instruction.trim() && !b.data.currentText.trim()) return void res.status(400).json({ error: "Say what the email should be about.", code: "invalid_input" });
    try {
      const out = await drafter.draft({ conversationId: d?.summary.id ?? "new", messages: d?.messages ?? [], requests: d?.requests ?? [], instruction: b.data.instruction, currentText: b.data.currentText });
      store.addEvent({
        traceId: `mail:${d?.summary.id ?? "new"}`, batchId: d?.requests[0]?.batchId ?? null, emailId: d?.requests[0]?.emailId ?? null, requestId: d?.requests[0]?.id ?? null,
        type: "mail.ai_draft", actor: user(res), summary: `AI reply draft generated (${out.promptVersion}${out.warnings.length ? `, ${out.warnings.length} warning(s)` : ""})`,
        data: { model: out.model, promptVersion: out.promptVersion, warnings: out.warnings.length },
      });
      res.json(out);
    } catch (e) {
      res.status(502).json({ error: `AI drafting failed: ${(e as Error).message.replace(/\s*\(request_id[^)]*\)/, "").slice(0, 200)}`, code: "ai_failed" });
    }
  });

  return r;
}
