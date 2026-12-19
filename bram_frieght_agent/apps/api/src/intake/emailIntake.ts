import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { EmailRecord } from "@bf/shared";

// File-based intake for R1 (AD-15): data/inbox/email-*.txt with RFC-822-like headers.

export interface ParsedEmail {
  from: string;
  to: string;
  date: string;
  subject: string;
  attachmentRefs: string[];
  body: string;
}

export function parseEmail(text: string): ParsedEmail {
  const normalized = text.replace(/\r\n/g, "\n");
  const split = normalized.indexOf("\n\n");
  const headerBlock = split >= 0 ? normalized.slice(0, split) : normalized;
  const body = split >= 0 ? normalized.slice(split + 2) : "";
  const headers: Record<string, string[]> = {};
  for (const line of headerBlock.split("\n")) {
    const m = line.match(/^([A-Za-z-]+):\s*(.*)$/);
    if (m) (headers[m[1]!.toLowerCase()] ??= []).push(m[2]!.trim());
  }
  const extractAddress = (v: string | undefined) => (v?.match(/[\w.+-]+@[\w.-]+/)?.[0] ?? v ?? "").toLowerCase();
  return {
    from: extractAddress(headers.from?.[0]),
    to: extractAddress(headers.to?.[0]),
    date: headers.date?.[0] ?? "",
    subject: headers.subject?.[0] ?? "",
    attachmentRefs: (headers.attachment ?? []).flatMap((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
    body: body.trim(),
  };
}

/** Detect type from content bytes, not the file extension (Agent_architecture.md §6.4 step 1). */
export function sniffMediaType(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  return null;
}
export const SUPPORTED_MEDIA = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);

export interface LoadedEmail { record: Omit<EmailRecord, "batchId">; attachmentPaths: Record<string, string> }

export function loadInbox(dataDir: string): LoadedEmail[] {
  const inbox = path.join(dataDir, "inbox");
  const files = fs.readdirSync(inbox).filter((f) => /^email-.*\.txt$/.test(f)).sort();
  return files.map((file) => {
    const raw = fs.readFileSync(path.join(inbox, file), "utf8");
    const parsed = parseEmail(raw);
    const attachmentPaths: Record<string, string> = {};
    const attachments = parsed.attachmentRefs.map((ref) => {
      const p = path.resolve(inbox, ref);
      const name = path.basename(ref);
      if (!p.startsWith(inbox) || !fs.existsSync(p)) return { name, mediaType: null, supported: false, missing: true };
      const mediaType = sniffMediaType(fs.readFileSync(p));
      attachmentPaths[name] = p;
      return { name, mediaType, supported: mediaType != null && SUPPORTED_MEDIA.has(mediaType), missing: false };
    });
    return {
      record: {
        id: file.replace(/\.txt$/, ""),
        file,
        checksum: crypto.createHash("sha256").update(raw).digest("hex"),
        from: parsed.from,
        to: parsed.to,
        subject: parsed.subject,
        date: parsed.date,
        body: parsed.body,
        attachments,
      },
      attachmentPaths,
    };
  });
}
