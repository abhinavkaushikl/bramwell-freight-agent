import type { ComposeMode, MailFolder, MailMessage } from "@bf/shared";

export const FOLDERS: { id: MailFolder; label: string; icon: string; empty: string }[] = [
  { id: "inbox", label: "Inbox", icon: "inbox", empty: "No conversations in the inbox. Run the morning batch to read new emails." },
  { id: "unread", label: "Unread", icon: "unread", empty: "You're all caught up." },
  { id: "sent", label: "Sent", icon: "send", empty: "Replies you add to the outbox appear here." },
  { id: "drafts", label: "Drafts", icon: "doc", empty: "Drafts are saved here while you write." },
  { id: "starred", label: "Starred", icon: "star", empty: "Star a conversation to keep it here." },
  { id: "archived", label: "Archived", icon: "archive", empty: "Archived conversations appear here." },
];
export const MODE_LABEL: Record<ComposeMode, string> = { reply: "Reply", replyAll: "Reply to all", forward: "Forward", new: "New message" };

/** Today: 14:05 · this year: 14 Dec · older: 14 Dec 2025. */
export function fmtWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toLocaleDateString([], d.getFullYear() === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
export function fmtFull(m: Pick<MailMessage, "date" | "dateText">): string {
  if (!m.date) return m.dateText || "Date unknown";
  return new Date(m.date).toLocaleString([], { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
export const emailOf = (from: string) => (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
export const nameOf = (from: string) => (from.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] ?? from).trim();
export const initial = (from: string) => (nameOf(from).match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
export const parseAddresses = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
export const validAddress = (a: string) => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(a);
export const reSubject = (s: string) => (/^\s*re\s*:/i.test(s) ? s : `Re: ${s}`);
export const fwSubject = (s: string) => (/^\s*(fw|fwd)\s*:/i.test(s) ? s : `Fwd: ${s}`);

export function forwardBlock(m: MailMessage): string {
  return [
    "", "", "---------- Forwarded message ----------", `From: ${m.from}`, `Date: ${fmtFull(m)}`, `Subject: ${m.subject}`,
    m.to.length ? `To: ${m.to.join(", ")}` : null, m.attachments.length ? `Attachments (not included): ${m.attachments.map((a) => a.name).join(", ")}` : null, "", m.body,
  ].filter((l) => l !== null).join("\n");
}
