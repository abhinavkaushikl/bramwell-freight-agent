import type { AppConfigView, BookingRequest, EmailRecord, EventRecord, ActionInput, MonitorBucket, MonitorComponent, MonitorEventsResponse, MonitorRange, MonitoringResponse,
  AiDraftResult, MailConversationDetail, MailConversationSummary, MailDraft, MailDraftInput, MailFilter, MailFolder, MailListResponse, MailMeta, MailSendResult, MailSort } from "@bf/shared";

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
  /** Operations Monitor. `tz` is the viewer's offset east of UTC in minutes, so buckets align to local clock time. */
  monitoring: (q: { range: MonitorRange; bucket: MonitorBucket }) =>
    call<MonitoringResponse>(`/api/monitoring?${new URLSearchParams({ ...q, tz: String(-new Date().getTimezoneOffset()) })}`),
  monitoringEvents: (q: { from: string; to: string; component?: MonitorComponent | null; failures?: boolean; limit?: number }) => {
    const p = new URLSearchParams({ from: q.from, to: q.to, limit: String(q.limit ?? 200) });
    if (q.component) p.set("component", q.component);
    if (q.failures) p.set("failures", "1");
    return call<MonitorEventsResponse>(`/api/monitoring/events?${p}`);
  },
};

/** Communication Centre. Nothing here delivers email: "send" adds the message to the outbox (see MailMeta.deliveryNote). */
export const mailApi = {
  meta: () => call<MailMeta>("/api/mail/meta"),
  list: (q: { folder: MailFolder; filter: MailFilter; sort: MailSort; q: string }) => call<MailListResponse>(`/api/mail/conversations?${new URLSearchParams(q)}`),
  conversation: (id: string) => call<MailConversationDetail>(`/api/mail/conversations/${encodeURIComponent(id)}`),
  flag: (id: string, f: { read?: boolean; starred?: boolean; archived?: boolean }) =>
    call<MailConversationSummary>(`/api/mail/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(f) }),
  createDraft: (d: MailDraftInput) => call<MailDraft>("/api/mail/drafts", { method: "POST", body: JSON.stringify(d) }),
  updateDraft: (id: string, d: Partial<Pick<MailDraft, "to" | "cc" | "subject" | "body" | "aiAssisted">>) =>
    call<MailDraft>(`/api/mail/drafts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(d) }),
  discardDraft: async (id: string) => {
    const res = await fetch(`/api/mail/drafts/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
    if (!res.ok && res.status !== 404) throw new ApiError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`, res.status);
  },
  send: (id: string) => call<MailSendResult>(`/api/mail/drafts/${encodeURIComponent(id)}/send`, { method: "POST", body: "{}" }),
  aiDraft: (q: { conversationId: string | null; instruction: string; currentText: string }) => call<AiDraftResult>("/api/mail/ai/draft", { method: "POST", body: JSON.stringify(q) }),
};
