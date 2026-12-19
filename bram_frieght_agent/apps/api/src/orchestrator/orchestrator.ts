import crypto from "node:crypto";
import type { ActionInput, BookingRequest, EmailRecord, EmailExtraction, AttachmentExtraction, RequestState, ReviewReason, FieldName } from "@bf/shared";
import { FIELD_NAMES } from "@bf/shared";
import type { AppConfig } from "../config.ts";
import type { Store } from "../repositories/db.ts";
import type { ShipmentReader } from "../ai/shipment-reader/reader.ts";
import { loadInbox } from "../intake/emailIntake.ts";
import { matchAccount } from "../services/accountMatcher.ts";
import { evaluateRules, ESCALATION_USER } from "../services/rulesEngine.ts";
import { reconcile, fieldValue } from "../services/reconciler.ts";
import { classifyDuplicate, type Comparable, type ShipmentKey } from "../services/duplicateService.ts";
import { buildNotes, draftQuestions } from "../services/notesBuilder.ts";
import type { Account, RgBooking } from "../services/referenceData.ts";
import { SubmissionWorker, keyFromBody } from "../integrations/routegrid/submissionWorker.ts";
import type { CreateBookingBody } from "../integrations/routegrid/routeGrid.ts";
import { assertActionAllowed, assertTransition, TransitionError } from "./stateMachine.ts";
import type { RequestWork } from "./work.ts";

export interface OrchestratorDeps {
  config: AppConfig;
  store: Store;
  reader: ShipmentReader;
  accounts: Account[];
  snapshotBookings: RgBooking[]; // existing-bookings.json (R1 snapshot)
  worker: SubmissionWorker;
}

export interface BatchSummary { batchId: string; processed: number; skipped: number; requests: number; byState: Record<string, number> }

/** Deterministic orchestrator: owns state, transitions, gates and the batch phases (Agent_architecture.md §8). */
export class Orchestrator {
  constructor(private d: OrchestratorDeps) {}

  private event(w: { traceId: string; request?: BookingRequest } | null, batchId: string | null, emailId: string | null, type: string, summary: string, data: unknown = null, actor = "system") {
    this.d.store.addEvent({ traceId: w?.traceId ?? "batch", batchId, emailId, requestId: w?.request?.id ?? null, type, actor, summary, data });
  }

  private setState(w: RequestWork, to: RequestState, why: string, actor = "system") {
    const from = w.request.state;
    if (from !== to) assertTransition(from, to);
    w.request.state = to;
    this.d.store.saveWork(w);
    this.event(w, w.request.batchId, w.request.emailId, "state", `${from} → ${to}: ${why}`, null, actor);
  }

  // ------------------------------------------------------------------ batch
  async runBatch(opts: { force?: boolean } = {}): Promise<BatchSummary> {
    const { store, config, reader } = this.d;
    const batchId = `B-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${crypto.randomBytes(2).toString("hex")}`;
    store.saveBatch(batchId, { reader: reader.description, batchDate: config.batchDate, snapshot: config.snapshotNote });
    this.event(null, batchId, null, "batch.register", `Batch registered (${reader.description})`);

    const inbox = loadInbox(config.dataDir);
    const toProcess: Array<{ email: EmailRecord; paths: Record<string, string> }> = [];
    let skipped = 0;
    for (const { record, attachmentPaths } of inbox) {
      const seen = store.emailByChecksum(record.checksum);
      if (seen && !opts.force) {
        skipped++;
        this.event(null, batchId, record.id, "intake.skip", `Already processed in ${seen.batchId} (same content) – not processed again`);
        continue;
      }
      const email: EmailRecord = { ...record, batchId };
      if (!seen) store.saveEmail(email);
      toProcess.push({ email, paths: attachmentPaths });
    }

    // Phase A – read (concurrent, small limit). The LLM never sees other emails or any reference data.
    const reads = await mapLimit(toProcess, 3, async ({ email, paths }) => this.readEmail(email, paths));

    // Phase B – decide (sequential, deterministic; needs every request for in-batch duplicate checks)
    const works = reads.flat();
    for (const w of works) this.evaluate(w, works);

    // Phase C – submission (straight-through mode only; approval mode waits for a dispatcher)
    for (const w of works) if (w.request.state === "READY_TO_SUBMIT") await this.d.worker.enqueue(w.request.id);

    const byState: Record<string, number> = {};
    for (const w of works) {
      const s = store.work(w.request.id)!.request.state;
      byState[s] = (byState[s] ?? 0) + 1;
    }
    this.event(null, batchId, null, "batch.done", `Processed ${toProcess.length} email(s), skipped ${skipped}, ${works.length} request(s)`, byState);
    return { batchId, processed: toProcess.length, skipped, requests: works.length, byState };
  }

  private async readEmail(email: EmailRecord, paths: Record<string, string>): Promise<RequestWork[]> {
    const traceId = crypto.randomUUID();
    const { reader, store } = this.d;
    const emailText = `From: ${email.from}\nDate: ${email.date}\nSubject: ${email.subject}\n\n${email.body}`;
    this.event({ traceId }, email.batchId, email.id, "intake", `Email received from ${email.from}: "${email.subject}"`, { attachments: email.attachments.map((a) => a.name) });

    let ex: EmailExtraction | null = null;
    let readError: string | null = null;
    try {
      ex = await reader.readEmail(email.id, emailText);
      this.event({ traceId }, email.batchId, email.id, "reader.email", `Read email: ${ex.is_booking_request ? `${ex.requests.length} booking request(s)` : `not a booking (${ex.non_booking_type ?? "other"})`}`, { reader: reader.description, threadNote: ex.thread_note });
    } catch (e) {
      readError = (e as Error).message;
      this.event({ traceId }, email.batchId, email.id, "reader.error", `Could not read email: ${readError}`);
    }

    const attachments: RequestWork["attachments"] = [];
    const unreadableAttachments: string[] = [];
    for (const a of email.attachments) {
      if (a.missing || !a.supported || !a.mediaType || !paths[a.name]) {
        unreadableAttachments.push(a.name);
        this.event({ traceId }, email.batchId, email.id, "attachment.flag", `Attachment ${a.name} ${a.missing ? "is missing" : "has an unsupported type"} – flagged for a person`);
        continue;
      }
      try {
        const att: AttachmentExtraction = await reader.readAttachment(email.id, a.name, paths[a.name]!, a.mediaType);
        attachments.push({ name: a.name, extraction: att });
        this.event({ traceId }, email.batchId, email.id, "reader.attachment", `Read ${a.name} with vision: ${att.document_type}`, { unreadable: att.unreadable_regions });
      } catch (e) {
        unreadableAttachments.push(a.name);
        this.event({ traceId }, email.batchId, email.id, "reader.error", `Could not read ${a.name}: ${(e as Error).message}`);
      }
    }

    const base = (index: number, total: number, isBooking: boolean): RequestWork => ({
      request: emptyRequest(`${email.batchId}:${email.id}#${index}`, email, index, total, isBooking, ex?.non_booking_type ?? null),
      traceId,
      senderEmail: email.from,
      senderEntity: ex?.sender_entity ?? null,
      threadNote: ex?.thread_note ?? null,
      bodyText: email.body,
      bodyFields: null,
      attachments: [],
      llmHazardMentions: [...(ex?.hazard_mentions ?? []), ...attachments.flatMap((a) => a.extraction.hazard_mentions)].map((m) => ({ text: m.text, is_negated: Boolean(m.is_negated) })),
      corrections: {},
      confirmations: {},
      accountOverride: null,
      readerInfo: reader.description,
    });

    const works: RequestWork[] = [];
    if (!ex || readError) {
      const w = base(1, 1, true);
      w.request.reviewReasons = ["could_not_read"];
      works.push(w);
    } else if (!ex.is_booking_request) {
      works.push(base(1, 1, false));
    } else {
      const reqs = ex.requests.length > 0 ? ex.requests : [{ label: "", fields: {} }];
      reqs.forEach((r, i) => {
        const w = base(i + 1, reqs.length, true);
        w.bodyFields = r.fields;
        // Attachments are linked automatically only when the email holds exactly one shipment (AD-16).
        if (reqs.length === 1) w.attachments = attachments;
        else if (attachments.length > 0) w.request.reviewReasons.push("attachment_mapping");
        if (unreadableAttachments.length > 0) w.request.reviewReasons.push("could_not_read");
        w.request.urgencyMentions = ex!.urgency_mentions;
        works.push(w);
      });
    }
    for (const w of works) {
      w.request.state = "PROCESSING";
      store.saveWork(w);
    }
    return works;
  }

  // ------------------------------------------------------------------ evaluate (Phase B)
  evaluate(w: RequestWork, batch: RequestWork[] = []): void {
    const r = w.request;
    const cfg = this.d.config;
    const persistentReasons = r.reviewReasons.filter((x) => x === "could_not_read" || x === "attachment_mapping");
    r.reviewReasons = [...persistentReasons];

    if (!r.isBooking) {
      r.nextStep = `Not a booking request (${r.nonBookingType ?? "other"}). Pass it to the right person (e.g. finance) – nothing will be booked.`;
      r.owner = "dispatcher";
      this.setState(w, "NOT_A_BOOKING", "classified as not a booking");
      return;
    }

    r.fields = reconcile({ bodyText: w.bodyText, bodyFields: w.bodyFields, attachments: w.attachments, corrections: w.corrections, confirmations: w.confirmations });

    // Account
    const match = matchAccount(w.senderEmail, w.senderEntity, this.d.accounts);
    if (w.accountOverride) {
      const a = this.d.accounts.find((x) => x.account_id === w.accountOverride!.accountId);
      r.account = a
        ? { accountId: a.account_id, companyName: a.company_name, status: a.status, confidence: "high", evidence: [`Confirmed by ${w.accountOverride.user}`, ...match.evidence] }
        : match;
    } else r.account = match;

    const rules = evaluateRules({
      fields: r.fields,
      account: r.account,
      dgTexts: [w.bodyText, ...w.attachments.map((a) => a.extraction.transcript)],
      llmHazardMentions: w.llmHazardMentions,
      grossWeightPolicy: cfg.grossWeightPolicy,
      dgNegativeMentions: cfg.dgNegativeMentions,
      batchDate: cfg.batchDate,
      pieterReleased: r.pieterReleased,
    });
    r.missing = rules.missing;
    r.hazardMentions = w.llmHazardMentions.map((m) => (m.is_negated ? `${m.text} (negated)` : m.text));
    r.notesPreview = buildNotes(r.fields, cfg.notesRequestRef ? r.id : undefined);
    r.questions = draftQuestions(rules.missing, rules.unclear, rules.conflicts);

    // Duplicates (SOP §6): snapshot + ledger + other requests in this batch
    const key = shipmentKey(r);
    if (key) {
      const others: Comparable[] = [
        ...this.d.snapshotBookings.map((b) => ({ ref: b.booking_id, source: "routegrid" as const, key: bookingKey(b) })),
        ...this.d.store.ledgerActive().map((e) => ({ ref: e.bookingId ?? `ledger #${e.id} (${e.state})`, source: "ledger" as const, key: keyFromBody(e.body as CreateBookingBody) })),
        ...batch
          .filter((o) => o !== w && o.request.emailId !== r.emailId)
          .flatMap((o): Comparable[] => {
            const k = shipmentKey(o.request);
            return k ? [{ ref: o.request.id, source: "batch", key: k }] : [];
          }),
      ];
      r.duplicate = classifyDuplicate(key, others);
    } else r.duplicate = { classification: "none", candidates: [] };
    const dupCheck = r.duplicate.classification === "exact"
      ? { id: "SOP-6", label: "Not already booked", status: "fail" as const, reason: `Identical to ${r.duplicate.candidates.find((c) => c.source !== "batch")?.ref}: ${r.duplicate.candidates[0]?.matchedFields.join(", ")}.` }
      : r.duplicate.classification === "possible"
        ? { id: "SOP-6", label: "Not already booked", status: "needs_clarification" as const, reason: `Similar to ${r.duplicate.candidates.map((c) => c.ref).join(", ")} – compare before booking.` }
        : { id: "SOP-6", label: "Not already booked", status: key ? ("pass" as const) : ("warning" as const), reason: key ? "No matching existing or in-flight booking." : "Not checked yet – details incomplete." };
    r.checks = [...rules.checks, dupCheck, { id: "SOP-7", label: "Notes include driver notes, handling, PO", status: "pass", reason: r.notesPreview ? `Notes: ${r.notesPreview}` : "No driver notes, handling requirements or PO found." }];

    // Review reasons
    if (r.account.confidence !== "high" && !(r.account.status && r.account.status !== "active")) r.reviewReasons.push("account_unclear");
    if (rules.conflicts.length > 0 || r.fields.some((f) => f.status === "conflict")) r.reviewReasons.push("source_conflict");
    if (r.fields.some((f) => f.needsCheck && f.status !== "conflict" && f.checkReasons.some((c) => c.startsWith("Read from an attachment")))) r.reviewReasons.push("check_attachment_values");
    if (r.fields.some((f) => f.needsCheck && f.checkReasons.some((c) => c.startsWith("Taken from an earlier message")))) r.reviewReasons.push("carried_over_value");
    if (r.duplicate.classification === "possible") r.reviewReasons.push("possible_duplicate");
    r.reviewReasons = [...new Set(r.reviewReasons)];

    // Outcome priority: escalate > needs info > review > duplicate > ready
    let to: RequestState;
    if (rules.escalate) {
      to = "ESCALATED";
      r.owner = "pieter";
      r.nextStep = `Pieter Vermeer (${ESCALATION_USER}) decides. Never booked automatically. Reasons: ${r.checks.filter((c) => c.escalate).map((c) => c.id).join(", ")}${r.urgencyMentions.length ? ` – customer marked it urgent (${r.urgencyMentions.join(", ")})` : ""}.`;
    } else if (rules.missing.length > 0 || rules.unclear.length > 0) {
      to = "NEEDS_INFORMATION";
      r.owner = "dispatcher";
      r.nextStep = "Ask the customer the questions below. Do not guess. Enter the answers with 'Correct' when they reply.";
    } else if (r.reviewReasons.length > 0) {
      to = "DISPATCHER_REVIEW";
      r.owner = "dispatcher";
      r.nextStep = "Review the flagged items, then confirm or correct them.";
    } else if (r.duplicate.classification === "exact") {
      to = "ALREADY_BOOKED";
      r.owner = "none";
      const ref = r.duplicate.candidates.find((c) => c.source !== "batch")?.ref;
      r.routegrid.bookingId = ref ?? null;
      r.nextStep = `Already booked as ${ref}. Nothing will be sent. Tell the customer the existing reference if they ask.`;
    } else if (cfg.approvalMode === "approval" || r.pieterReleased) {
      to = "AWAITING_APPROVAL";
      r.owner = "dispatcher";
      r.nextStep = "All checks passed. Check the summary and approve to send it to RouteGrid.";
    } else {
      to = "READY_TO_SUBMIT";
      r.owner = "none";
      r.nextStep = "All checks passed – queued for RouteGrid (straight-through mode).";
    }
    if (w.request.state !== "PROCESSING") this.setState(w, "PROCESSING", "re-checking");
    this.event(w, r.batchId, r.emailId, "checks", `Account ${r.account.confidence}; ${r.checks.map((c) => `${c.id} ${c.status}`).join(", ")}; duplicate ${r.duplicate.classification}`, { checks: r.checks, account: r.account, duplicate: r.duplicate });
    this.setState(w, to, r.nextStep);
  }

  // ------------------------------------------------------------------ Review API actions
  async act(requestId: string, input: ActionInput): Promise<BookingRequest> {
    const { store } = this.d;
    const w = store.work(requestId);
    if (!w) throw new TransitionError("Unknown request");
    assertActionAllowed(input.action, w.request.state, input.role);
    const actor = `${input.user} (${input.role})`;
    const log = (summary: string, data: unknown = input.payload ?? null) => this.event(w, w.request.batchId, w.request.emailId, `human.${input.action}`, summary, { ...((data as object) ?? {}), reason: input.reason ?? null }, actor);

    switch (input.action) {
      case "approve": {
        log("Approved for submission");
        this.setState(w, "READY_TO_SUBMIT", "approved by dispatcher", actor);
        await this.d.worker.enqueue(w.request.id);
        break;
      }
      case "correct": {
        const field = input.payload?.field;
        const value = input.payload?.value;
        if (!field || value === undefined) throw new TransitionError("correct needs payload.field and payload.value");
        if (field === "account_id") {
          if (!this.d.accounts.some((a) => a.account_id === value)) throw new TransitionError("Unknown account");
          w.accountOverride = { accountId: value, user: input.user };
        } else {
          if (!(FIELD_NAMES as readonly string[]).includes(field)) throw new TransitionError(`Unknown field ${field}`);
          const before = fieldValue(w.request.fields, field as FieldName);
          w.corrections[field as FieldName] = { value, user: input.user };
          log(`Corrected ${field}: "${before ?? "—"}" → "${value}"`, { field, before, after: value });
        }
        this.setState(w, "PROCESSING", "re-checking after correction", actor);
        this.evaluate(w, []);
        break;
      }
      case "confirmFields": {
        const names = w.request.fields.filter((f) => f.needsCheck && f.status !== "conflict").map((f) => f.name);
        for (const n of names) w.confirmations[n] = input.user;
        log(`Confirmed ${names.length} flagged value(s) against the source: ${names.join(", ")}`, { fields: names });
        this.setState(w, "PROCESSING", "re-checking after confirmation", actor);
        this.evaluate(w, []);
        break;
      }
      case "requestInfo": {
        log(`Customer asked: ${w.request.questions.join(" / ") || "(free text)"}`);
        this.setState(w, "NEEDS_INFORMATION", "waiting for the customer", actor);
        w.request.nextStep = "Waiting for the customer. Enter their answers with 'Correct'.";
        store.saveWork(w);
        break;
      }
      case "escalate": {
        log("Escalated to Pieter by dispatcher");
        w.request.owner = "pieter";
        w.request.nextStep = `Escalated to Pieter (${ESCALATION_USER}) by ${input.user}${input.reason ? `: ${input.reason}` : ""}.`;
        this.setState(w, "ESCALATED", "manual escalation", actor);
        break;
      }
      case "reject": {
        log(`Closed without booking${input.reason ? `: ${input.reason}` : ""}`);
        w.request.nextStep = `Closed by ${input.user} – nothing booked.`;
        w.request.owner = "none";
        this.setState(w, "CLOSED", "rejected by a person", actor);
        break;
      }
      case "pieterRelease": {
        if (!this.d.config.pieterCanRelease) throw new TransitionError("Releasing escalations is disabled (OD-02)");
        w.request.pieterReleased = true;
        log(`Pieter released the escalation for booking${input.reason ? `: ${input.reason}` : ""}`);
        this.setState(w, "PROCESSING", "released by Pieter – re-checking", actor);
        this.evaluate(w, []);
        break;
      }
      case "approveResubmit": {
        const entry = store.ledgerForRequest(w.request.id);
        if (entry) store.ledgerUpdate(entry.id, "abandoned");
        log(`Approved a resubmission after checking RouteGrid manually${input.reason ? `: ${input.reason}` : ""}`);
        this.setState(w, "READY_TO_SUBMIT", "resubmit approved by a person", actor);
        await this.d.worker.enqueue(w.request.id);
        break;
      }
      case "markConfirmed": {
        const id = input.payload?.bookingId;
        if (!id) throw new TransitionError("markConfirmed needs payload.bookingId");
        const entry = store.ledgerForRequest(w.request.id);
        if (entry) store.ledgerUpdate(entry.id, "confirmed", id);
        w.request.routegrid = { ...w.request.routegrid, bookingId: id, confirmedBy: "manual" };
        w.request.nextStep = `Confirmed manually as ${id} by ${input.user}.`;
        log(`Marked confirmed with booking ${id} (found in RouteGrid manually)`);
        this.setState(w, "CONFIRMED", "manual confirmation", actor);
        break;
      }
      case "recheck": {
        log("Re-check of RouteGrid requested");
        await this.d.worker.reconcile(w.request.id);
        break;
      }
      case "closeNotBooking": {
        log(`Not-a-booking email handled${input.reason ? `: ${input.reason}` : ""}`);
        this.setState(w, "CLOSED", "non-booking email routed", actor);
        break;
      }
    }
    return store.work(requestId)!.request;
  }
}

function emptyRequest(id: string, email: EmailRecord, index: number, total: number, isBooking: boolean, nonBookingType: string | null): BookingRequest {
  return {
    id, batchId: email.batchId, emailId: email.id, index, totalInEmail: total, state: "RECEIVED", isBooking, nonBookingType,
    fields: [], account: null, checks: [], duplicate: null, reviewReasons: [], missing: [], questions: [], notesPreview: "",
    hazardMentions: [], urgencyMentions: [], nextStep: "", owner: "none",
    routegrid: { bookingId: null, lastHttpStatus: null, message: null, confirmedBy: null, attempts: 0 }, pieterReleased: false, updatedAt: "",
  };
}

function shipmentKey(r: BookingRequest): ShipmentKey | null {
  const f = r.fields;
  const v = (n: FieldName) => fieldValue(f, n);
  if (!r.account?.accountId || !v("pickup_date") || !v("pickup_address") || !v("delivery_address") || !v("delivery_date") || !v("pallets") || !v("gross_weight")) return null;
  return { accountId: r.account.accountId, pickupDate: v("pickup_date")!, pickupAddress: v("pickup_address")!, deliveryAddress: v("delivery_address")!, deliveryDate: v("delivery_date")!, pallets: Number(v("pallets")), grossKg: Number(v("gross_weight")) };
}

function bookingKey(b: RgBooking): ShipmentKey {
  return { accountId: b.account_id, pickupDate: b.pickup.date, pickupAddress: b.pickup.address, deliveryAddress: b.delivery.address, deliveryDate: b.delivery.date, pallets: b.cargo.pallets, grossKg: b.cargo.weight_kg };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx]!); }
  }));
  return out;
}

export type { ReviewReason };
