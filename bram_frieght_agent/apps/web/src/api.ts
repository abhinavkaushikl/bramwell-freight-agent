import type { AppConfigView, BookingRequest, EmailRecord, EventRecord, ActionInput } from "@bf/shared";

export interface RequestDetail {
  request: BookingRequest;
  email: EmailRecord | null;
  threadNote: string | null;
  attachments: { name: string; documentType: string; unreadable: string[] }[];
  reader: string;
  events: EventRecord[];
  allowedActions: Record<"dispatcher" | "pieter", ActionInput["action"][]>;
}
export type ConfigView = AppConfigView & { reader: string; latestBatch: { id: string; createdAt: string } | null };

/** Fired when the server says the session is gone, so the app can return to sign-in. */
export const UNAUTHORIZED_EVENT = "bf:unauthorized";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly retryAfterSeconds?: number) { super(message); }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, credentials: "same-origin", ...init });
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string; retryAfterSeconds?: number };
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith("/api/auth/")) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(body.error ?? `HTTP ${res.status}`, res.status, body.code, body.retryAfterSeconds);
  }
  return body as T;
}

export interface AuthSession { authenticated: boolean; user: string | null; mode: "demo" | "unconfigured" | "off" }
export const authApi = {
  session: () => call<AuthSession>("/api/auth/session"),
  login: (username: string, password: string, remember: boolean) =>
    call<{ user: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password, remember }) }),
  logout: () => fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }),
};
export const api = {
  config: () => call<ConfigView>("/api/config"),
  requests: () => call<BookingRequest[]>("/api/requests"),
  detail: (id: string) => call<RequestDetail>(`/api/requests/${encodeURIComponent(id)}`),
  runBatch: () => call<{ processed: number; skipped: number; requests: number }>("/api/batch/run", { method: "POST", body: "{}" }),
  events: () => call<EventRecord[]>("/api/events"),
  act: (id: string, input: ActionInput) => call<BookingRequest>(`/api/requests/${encodeURIComponent(id)}/actions`, { method: "POST", body: JSON.stringify(input) }),
};
