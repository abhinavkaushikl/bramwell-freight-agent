import type { RgBooking } from "../../services/referenceData.ts";
import type { CreateBookingBody, CreateResult, FindResult, RouteGridClient } from "./routeGrid.ts";

export type FakeScenario = "201" | "400" | "429" | "503_saved" | "503_lost" | "timeout_saved" | "timeout_lost" | "get_503";

/**
 * Local stand-in for RouteGrid (sandbox not reachable, kickoff). Behaves like the documented contract:
 * no idempotency key, 400 validation (required fields, date order, >24,000 kg), scriptable 429/503/timeouts,
 * including the dangerous case "503 but the booking WAS saved".
 */
export class FakeRouteGrid implements RouteGridClient {
  readonly mode = "fake" as const;
  private bookings: RgBooking[];
  private queue: FakeScenario[] = [];
  private seq = 412;
  private failNextGets = 0;
  postCount = 0;

  constructor(seed: RgBooking[], private persist?: (b: RgBooking[]) => void) {
    this.bookings = seed.map((b) => structuredClone(b));
    const max = Math.max(0, ...this.bookings.map((b) => Number(b.booking_id.split("-").pop()) || 0));
    this.seq = Math.max(this.seq, max + 1);
  }

  /** Script the next POST responses (consumed in order; then normal 201 behaviour). */
  script(...s: FakeScenario[]): void {
    for (const x of s) {
      if (x === "get_503") this.failNextGets++;
      else this.queue.push(x);
    }
  }

  all(): RgBooking[] { return this.bookings.map((b) => structuredClone(b)); }

  async findBookings(accountId: string, pickupDate: string): Promise<FindResult> {
    if (this.failNextGets > 0) { this.failNextGets--; return { kind: "error", status: 503, message: "Service Unavailable (morning sync)" }; }
    return { kind: "ok", bookings: this.bookings.filter((b) => b.account_id === accountId && b.pickup.date === pickupDate && b.status === "confirmed").map((b) => structuredClone(b)) };
  }

  async createBooking(body: CreateBookingBody): Promise<CreateResult> {
    this.postCount++;
    const scenario = this.queue.shift() ?? "201";
    const invalid = this.validate(body);
    if (scenario === "400" || invalid) return { kind: "rejected", status: 400, ...(invalid ?? { field: "cargo.description", message: "Rejected by scripted scenario" }) };
    if (scenario === "429") return { kind: "rate_limited", status: 429, retryAfterSeconds: 1 };
    if (scenario === "503_lost") return { kind: "uncertain", status: 503, message: "Service Unavailable" };
    if (scenario === "timeout_lost") return { kind: "uncertain", status: 0, message: "Request timed out" };
    const id = this.save(body);
    if (scenario === "503_saved") return { kind: "uncertain", status: 503, message: "Service Unavailable" };
    if (scenario === "timeout_saved") return { kind: "uncertain", status: 0, message: "Request timed out" };
    return { kind: "created", status: 201, bookingId: id };
  }

  private save(body: CreateBookingBody): string {
    const id = `RG-BK-2026-${String(this.seq++).padStart(4, "0")}`;
    this.bookings.push({ booking_id: id, account_id: body.account_id, status: "confirmed", pickup: body.pickup, delivery: body.delivery, cargo: body.cargo, notes: body.notes });
    this.persist?.(this.bookings);
    return id;
  }

  private validate(b: CreateBookingBody): { field: string; message: string } | null {
    const req: Array<[string, unknown]> = [
      ["account_id", b.account_id], ["pickup.address", b.pickup?.address], ["pickup.date", b.pickup?.date],
      ["delivery.address", b.delivery?.address], ["delivery.date", b.delivery?.date], ["cargo.description", b.cargo?.description],
      ["cargo.pallets", b.cargo?.pallets], ["cargo.weight_kg", b.cargo?.weight_kg],
    ];
    for (const [f, v] of req) if (v === undefined || v === null || v === "") return { field: f, message: `${f} is required` };
    if (b.delivery.date < b.pickup.date) return { field: "delivery.date", message: "delivery.date must not be before pickup.date" };
    if (b.cargo.weight_kg > 24000) return { field: "cargo.weight_kg", message: "cargo.weight_kg exceeds 24000" };
    return null;
  }
}
