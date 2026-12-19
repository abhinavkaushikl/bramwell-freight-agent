import type { RgBooking } from "../../services/referenceData.ts";

// Contract from docs/routegrid-api.md (RouteGrid TMS REST API v1).

export interface CreateBookingBody {
  account_id: string;
  pickup: { address: string; date: string; time_window?: string };
  delivery: { address: string; date: string };
  cargo: { description: string; pallets: number; weight_kg: number };
  notes: string;
}

export type CreateResult =
  | { kind: "created"; status: 201; bookingId: string }
  | { kind: "rejected"; status: 400; field: string; message: string }
  | { kind: "rate_limited"; status: 429; retryAfterSeconds: number }
  | { kind: "uncertain"; status: 503 | 0; message: string }; // 503, timeout, connection lost: MAY have been saved

export type FindResult = { kind: "ok"; bookings: RgBooking[] } | { kind: "error"; status: number; message: string; retryAfterSeconds?: number };

export interface RouteGridClient {
  readonly mode: "fake" | "http";
  findBookings(accountId: string, pickupDate: string): Promise<FindResult>;
  createBooking(body: CreateBookingBody): Promise<CreateResult>;
}
