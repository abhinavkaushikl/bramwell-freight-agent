import type { RgBooking } from "../../services/referenceData.ts";
import type { CreateBookingBody, CreateResult, FindResult, RouteGridClient } from "./routeGrid.ts";

/**
 * HTTP adapter written against docs/routegrid-api.md. Only used when ROUTEGRID_MODE=http
 * (sandbox not reachable yet – DEP-03). Never used by evals, tests or replays.
 */
export class HttpRouteGrid implements RouteGridClient {
  readonly mode = "http" as const;
  constructor(private baseUrl: string, private token: string, private timeoutMs = 30_000) {}

  private headers() {
    return { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" };
  }

  async findBookings(accountId: string, pickupDate: string): Promise<FindResult> {
    try {
      const url = `${this.baseUrl}/bookings?account_id=${encodeURIComponent(accountId)}&pickup_date=${encodeURIComponent(pickupDate)}`;
      const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(this.timeoutMs) });
      if (!res.ok) return { kind: "error", status: res.status, message: res.statusText, retryAfterSeconds: Number(res.headers.get("retry-after")) || undefined };
      return { kind: "ok", bookings: (await res.json()) as RgBooking[] };
    } catch (e) {
      return { kind: "error", status: 0, message: (e as Error).message };
    }
  }

  async createBooking(body: CreateBookingBody): Promise<CreateResult> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/bookings`, { method: "POST", headers: this.headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      return { kind: "uncertain", status: 0, message: `No response: ${(e as Error).message}` }; // may have been saved
    }
    if (res.status === 201) {
      const j = (await res.json().catch(() => ({}))) as { booking_id?: string };
      if (j.booking_id) return { kind: "created", status: 201, bookingId: j.booking_id };
      return { kind: "uncertain", status: 0, message: "201 without booking_id" };
    }
    if (res.status === 400) {
      const j = (await res.json().catch(() => ({}))) as { field?: string; message?: string };
      return { kind: "rejected", status: 400, field: j.field ?? "unknown", message: j.message ?? "Bad Request" };
    }
    if (res.status === 429) return { kind: "rate_limited", status: 429, retryAfterSeconds: Number(res.headers.get("retry-after")) || 60 };
    return { kind: "uncertain", status: 503, message: `HTTP ${res.status}` }; // 503 and anything unexpected: never assume
  }
}
