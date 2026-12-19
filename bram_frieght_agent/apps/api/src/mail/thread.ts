/**
 * Splits an email body into the newest message and the earlier messages quoted under it
 * ("-----Original Message-----" blocks, optionally prefixed with ">"). Only headers that are actually
 * present are returned; when nothing can be parsed the whole body stays the top message.
 */
export interface QuotedMessage { from: string | null; to: string | null; cc: string | null; date: string | null; subject: string | null; body: string }

const SEP = /^-{2,}\s*Original Message\s*-{2,}\s*$/i;
const HEADER = /^(From|Sent|Date|To|Cc|Subject):\s*(.*)$/i;
const unquote = (l: string) => l.replace(/^\s?>\s?/, "");

function parseQuoted(lines: string[]): QuotedMessage[] {
  // lines[0] is the separator line, already at quote level 0
  const h: Record<string, string> = {};
  let i = 1;
  for (; i < lines.length; i++) {
    const m = HEADER.exec(lines[i]!.trim());
    if (!m) break;
    const key = m[1]!.toLowerCase() === "sent" ? "date" : m[1]!.toLowerCase();
    h[key] ??= m[2]!.trim();
  }
  const body: string[] = [];
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\s?>/.test(l) && SEP.test(unquote(l).trim())) {
      const nested = lines.slice(i).map(unquote);
      return [{ from: h.from ?? null, to: h.to ?? null, cc: h.cc ?? null, date: h.date ?? null, subject: h.subject ?? null, body: body.join("\n").trim() }, ...parseQuoted(nested)];
    }
    body.push(l);
  }
  return [{ from: h.from ?? null, to: h.to ?? null, cc: h.cc ?? null, date: h.date ?? null, subject: h.subject ?? null, body: body.join("\n").trim() }];
}

/** `earlier` is ordered oldest first. */
export function splitThread(body: string): { top: string; earlier: QuotedMessage[] } {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const at = lines.findIndex((l) => SEP.test(unquote(l).trim()));
  if (at < 0) return { top: body.trim(), earlier: [] };
  const quoted = /^\s?>/.test(lines[at]!);
  const rest = lines.slice(at).map((l) => (quoted ? unquote(l) : l));
  return { top: lines.slice(0, at).join("\n").trim(), earlier: parseQuoted(rest).reverse() };
}

/** "Name <a@b.c>" → "a@b.c"; returns the input lower-cased when there is no address in it. */
export function addressOf(v: string | null | undefined): string {
  if (!v) return "";
  return (v.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] ?? v).trim().toLowerCase();
}

/** "RE: FW: Week 51 transport" → "week 51 transport" (used to group a conversation's messages). */
export function normalizeSubject(s: string): string {
  return s.replace(/^\s*((re|fw|fwd|aw|wg|sv|antw|tr)\s*(\[\d+\])?\s*:\s*)+/i, "").replace(/\s+/g, " ").trim().toLowerCase();
}
