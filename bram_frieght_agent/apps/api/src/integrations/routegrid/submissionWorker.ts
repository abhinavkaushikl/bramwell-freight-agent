import type { RequestState } from "@bf/shared";
import type { Store } from "../../repositories/db.ts";
import type { RequestWork } from "../../orchestrator/work.ts";
import { assertTransition } from "../../orchestrator/stateMachine.ts";
import { fieldValue } from "../../services/reconciler.ts";
import { fingerprint, type ShipmentKey } from "../../services/duplicateService.ts";
import { normalizeAddress } from "../../services/normalize.ts";
import type { RgBooking } from "../../services/referenceData.ts";
import type { CreateBookingBody, RouteGridClient } from "./routeGrid.ts";

export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One shared budget for every RouteGrid call (contract: 20 requests/minute). */
export class RateLimiter {
  private stamps: number[] = [];
  constructor(private perMinute: number, private sleep: Sleep = realSleep, private now: () => number = Date.now) {}
  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      this.stamps = this.stamps.filter((s) => t - s < 60_000);
      if (this.stamps.length < this.perMinute) { this.stamps.push(t); return; }
      await this.sleep(60_000 - (t - this.stamps[0]!) + 5);
    }
  }
}

export interface WorkerDeps {
  store: Store;
  client: RouteGridClient;
  limiter: RateLimiter;
  sleep: Sleep;
  reconcileAttempts: number;
  reconcileDelayMs: number;
  notesRequestRef: boolean;
}

export function bookingBody(w: RequestWork): CreateBookingBody {
  const f = w.request.fields;
  const tw = fieldValue(f, "pickup_time_window");
  return {
    account_id: w.request.account!.accountId!,
    pickup: { address: fieldValue(f, "pickup_address")!, date: fieldValue(f, "pickup_date")!, ...(tw ? { time_window: tw } : {}) },
    delivery: { address: fieldValue(f, "delivery_address")!, date: fieldValue(f, "delivery_date")! },
    cargo: { description: fieldValue(f, "cargo_description")!, pallets: Number(fieldValue(f, "pallets")), weight_kg: Number(fieldValue(f, "gross_weight")) },
    notes: w.request.notesPreview,
  };
}

export function keyFromBody(b: CreateBookingBody): ShipmentKey {
  return { accountId: b.account_id, pickupDate: b.pickup.date, pickupAddress: b.pickup.address, deliveryAddress: b.delivery.address, deliveryDate: b.delivery.date, pallets: b.cargo.pallets, grossKg: b.cargo.weight_kg };
}

function sameBooking(b: RgBooking, body: CreateBookingBody): boolean {
  return (
    b.account_id === body.account_id && b.pickup.date === body.pickup.date && b.delivery.date === body.delivery.date &&
    normalizeAddress(b.pickup.address) === normalizeAddress(body.pickup.address) && normalizeAddress(b.delivery.address) === normalizeAddress(body.delivery.address) &&
    b.cargo.pallets === body.cargo.pallets && b.cargo.weight_kg === body.cargo.weight_kg && (b.notes ?? "") === (body.notes ?? "")
  );
}

/**
 * Safe submission (Agent_architecture.md §9.2–9.4). Never re-POSTs after an uncertain outcome
 * without first checking RouteGrid; a resubmit after "not found" always needs a human.
 */
export class SubmissionWorker {
  private running = Promise.resolve();
  constructor(private d: WorkerDeps) {}

  /** Serialises all submissions: exactly one in flight at a time. */
  enqueue(requestId: string): Promise<void> {
    this.running = this.running.then(() => this.submit(requestId)).catch(() => undefined);
    return this.running;
  }

  private move(w: RequestWork, to: RequestState, summary: string, data: unknown = null) {
    assertTransition(w.request.state, to);
    const from = w.request.state;
    w.request.state = to;
    this.d.store.saveWork(w);
    this.d.store.addEvent({ traceId: w.traceId, batchId: w.request.batchId, emailId: w.request.emailId, requestId: w.request.id, type: "state", actor: "system", summary: `${from} → ${to}: ${summary}`, data });
  }
  private log(w: RequestWork, type: string, summary: string, data: unknown = null) {
    this.d.store.addEvent({ traceId: w.traceId, batchId: w.request.batchId, emailId: w.request.emailId, requestId: w.request.id, type, actor: "system", summary, data });
  }

  async submit(requestId: string): Promise<void> {
    const { store, client, limiter } = this.d;
    const w = store.work(requestId);
    if (!w || w.request.state !== "READY_TO_SUBMIT") return;
    const body = bookingBody(w);
    const fp = fingerprint(keyFromBody(body));

    // 1. Pre-submit snapshot (also catches a booking made meanwhile by someone else).
    await limiter.acquire();
    const snap = await client.findBookings(body.account_id, body.pickup.date);
    if (snap.kind === "error") {
      this.log(w, "routegrid.find", `Pre-submit check failed (HTTP ${snap.status}) – not submitting yet`, snap);
      this.move(w, "DISPATCHER_REVIEW", "RouteGrid could not be checked before submitting; nothing was sent");
      w.request.reviewReasons = ["routegrid_rejected"];
      w.request.nextStep = "RouteGrid was unavailable for the pre-submit check. Nothing was sent. Approve again later.";
      store.saveWork(w);
      return;
    }
    const existing = snap.bookings.find((b) => sameBooking(b, body));
    this.log(w, "routegrid.find", `Pre-submit snapshot: ${snap.bookings.length} booking(s) for this account and pickup date`, { ids: snap.bookings.map((b) => b.booking_id) });
    if (existing) {
      this.move(w, "ALREADY_BOOKED", `Identical booking ${existing.booking_id} already exists in RouteGrid`);
      w.request.routegrid.bookingId = existing.booking_id;
      w.request.nextStep = `Already in RouteGrid as ${existing.booking_id}. Nothing was sent.`;
      store.saveWork(w);
      return;
    }

    // 2. Write-ahead ledger entry (UNIQUE fingerprint ⇒ no second active submission).
    const entry = store.ledgerBegin(w.request.id, fp, snap.bookings.map((b) => b.booking_id), body);
    if (!entry) {
      this.move(w, "ALREADY_BOOKED", "Another submission of the same shipment is already active or confirmed");
      w.request.nextStep = "Same shipment already submitted by this system – see the duplicate evidence.";
      store.saveWork(w);
      return;
    }
    this.move(w, "SUBMITTING", "Ledger entry written; sending POST /bookings");

    // 3. POST (429 handled with check-before-retry)
    for (let attempt = 1; attempt <= 5; attempt++) {
      await limiter.acquire();
      w.request.routegrid.attempts++;
      const res = await client.createBooking(body);
      this.log(w, "routegrid.create", `POST /bookings → ${res.status === 0 ? "no response" : res.status}`, res);
      if (res.kind === "created") {
        store.ledgerUpdate(entry.id, "confirmed", res.bookingId);
        w.request.routegrid = { ...w.request.routegrid, bookingId: res.bookingId, lastHttpStatus: 201, message: "Created", confirmedBy: "response" };
        w.request.nextStep = `Booked in RouteGrid as ${res.bookingId}.`;
        this.move(w, "CONFIRMED", `RouteGrid confirmed ${res.bookingId}`);
        return;
      }
      if (res.kind === "rejected") {
        store.ledgerUpdate(entry.id, "rejected");
        w.request.routegrid = { ...w.request.routegrid, lastHttpStatus: 400, message: `${res.field}: ${res.message}` };
        w.request.reviewReasons = ["routegrid_rejected"];
        w.request.nextStep = `RouteGrid rejected the booking (${res.field}: ${res.message}). Nothing was booked – correct and approve again.`;
        this.move(w, "REJECTED", `400 ${res.field}: ${res.message}`);
        return;
      }
      if (res.kind === "rate_limited") {
        w.request.routegrid = { ...w.request.routegrid, lastHttpStatus: 429, message: `Rate limited, retry after ${res.retryAfterSeconds}s` };
        w.request.nextStep = "RouteGrid is busy – waiting, then checking before retrying.";
        this.move(w, "SUBMITTING", `429 – waiting ${res.retryAfterSeconds}s (Retry-After)`);
        await this.d.sleep(res.retryAfterSeconds * 1000);
        // OD-04 unresolved: check before re-POST instead of assuming 429 saved nothing.
        await limiter.acquire();
        const check = await client.findBookings(body.account_id, body.pickup.date);
        if (check.kind === "error") break; // cannot verify → treat as uncertain below
        const created = check.bookings.find((b) => !entry.preSnapshot.includes(b.booking_id) && sameBooking(b, body));
        if (created) {
          store.ledgerUpdate(entry.id, "confirmed", created.booking_id);
          w.request.routegrid = { ...w.request.routegrid, bookingId: created.booking_id, confirmedBy: "reconciliation" };
          w.request.nextStep = `Booked in RouteGrid as ${created.booking_id} (found by check after 429).`;
          this.move(w, "CONFIRMED", `Found ${created.booking_id} after 429`);
          return;
        }
        continue;
      }
      // uncertain: 503 / timeout / no booking_id
      store.ledgerUpdate(entry.id, "uncertain");
      w.request.routegrid = { ...w.request.routegrid, lastHttpStatus: res.status, message: res.message };
      w.request.nextStep = "RouteGrid didn't answer clearly. The booking may or may not exist. Do NOT rebook – checking RouteGrid…";
      this.move(w, "OUTCOME_UNCERTAIN", `${res.status === 0 ? "Timeout / no response" : "503"} – outcome unknown, never retried blindly`);
      await this.reconcile(w.request.id);
      return;
    }
    // Ran out of 429 attempts or could not verify: uncertain, human decides.
    store.ledgerUpdate(entry.id, "uncertain");
    this.move(w, "OUTCOME_UNCERTAIN", "Could not complete or verify submission");
    await this.reconcile(w.request.id);
  }

  /** Check RouteGrid after an uncertain outcome: one new identical booking ⇒ confirmed; otherwise a human decides. */
  async reconcile(requestId: string): Promise<void> {
    const { store, client, limiter } = this.d;
    const w = store.work(requestId);
    const entry = store.ledgerForRequest(requestId);
    if (!w || !entry || !["OUTCOME_UNCERTAIN", "UNCERTAIN_NEEDS_DECISION"].includes(w.request.state)) return;
    if (w.request.state === "UNCERTAIN_NEEDS_DECISION") this.move(w, "OUTCOME_UNCERTAIN", "Re-check requested");
    const body = entry.body as CreateBookingBody;
    let lastFound: RgBooking[] = [];
    for (let i = 1; i <= this.d.reconcileAttempts; i++) {
      await this.d.sleep(this.d.reconcileDelayMs * i);
      await limiter.acquire();
      const res = await client.findBookings(body.account_id, body.pickup.date);
      if (res.kind === "error") { this.log(w, "reconcile.check", `Check #${i}: RouteGrid unavailable (HTTP ${res.status}) – still uncertain`); continue; }
      lastFound = res.bookings.filter((b) => !entry.preSnapshot.includes(b.booking_id) && sameBooking(b, body));
      this.log(w, "reconcile.check", `Check #${i}: ${lastFound.length} new matching booking(s)`, { ids: lastFound.map((b) => b.booking_id) });
      if (lastFound.length === 1) {
        const id = lastFound[0]!.booking_id;
        store.ledgerUpdate(entry.id, "confirmed", id);
        w.request.routegrid = { ...w.request.routegrid, bookingId: id, confirmedBy: "reconciliation" };
        w.request.nextStep = `Booked in RouteGrid as ${id} (confirmed by check after the uncertain response).`;
        this.move(w, "CONFIRMED", `Check found exactly one new matching booking ${id}`);
        return;
      }
      if (lastFound.length > 1) break;
    }
    w.request.nextStep =
      lastFound.length > 1
        ? `Several matching new bookings found (${lastFound.map((b) => b.booking_id).join(", ")}) – investigate in RouteGrid. Do not rebook.`
        : "Not found in RouteGrid after several checks. Check RouteGrid yourself, then either enter the booking ID or approve a resubmit.";
    this.move(w, "UNCERTAIN_NEEDS_DECISION", lastFound.length > 1 ? "Multiple candidates" : "Not found after checks – human decision required");
  }

  /** Crash recovery: ledger rows left in 'submitting' become uncertain and are checked (never re-posted). */
  async recoverInFlight(): Promise<void> {
    for (const e of this.d.store.ledgerInState("submitting")) {
      const w = this.d.store.work(e.requestId);
      this.d.store.ledgerUpdate(e.id, "uncertain");
      if (w && w.request.state === "SUBMITTING") {
        w.request.nextStep = "The system stopped while sending this booking. Checking RouteGrid – do not rebook.";
        this.move(w, "OUTCOME_UNCERTAIN", "Recovered after restart during submission");
        await this.reconcile(w.request.id);
      }
    }
  }
}
