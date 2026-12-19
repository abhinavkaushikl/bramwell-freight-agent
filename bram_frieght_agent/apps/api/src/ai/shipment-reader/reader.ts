import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { recordUsage, type UsageOrigin } from "../usage.ts";
import {
  attachmentExtractionSchema,
  emailExtractionSchema,
  recordedEmailSchema,
  type AttachmentExtraction,
  type EmailExtraction,
  type RecordedEmail,
} from "@bf/shared";
import {
  ATTACHMENT_PROMPT_VERSION,
  ATTACHMENT_SYSTEM_PROMPT,
  ATTACHMENT_TOOL,
  EMAIL_PROMPT_VERSION,
  EMAIL_SYSTEM_PROMPT,
  EMAIL_TOOL,
} from "./prompts.ts";

/**
 * The Shipment Reader – the only LLM agent. It has NO access to accounts, bookings, RouteGrid
 * or workflow state. It returns proposals that code validates (zod + grounding) before use.
 */
export interface ShipmentReader {
  readEmail(emailId: string, emailText: string): Promise<EmailExtraction>;
  readAttachment(emailId: string, name: string, filePath: string, mediaType: string): Promise<AttachmentExtraction>;
  readonly description: string;
}

export class ReaderError extends Error {}

export class ClaudeShipmentReader implements ShipmentReader {
  private client: Anthropic;
  readonly description: string;
  constructor(apiKey: string, private model: string, private maxAttempts = 2, private origin: UsageOrigin = "pipeline") {
    this.client = new Anthropic({ apiKey, maxRetries: 2 }); // API-level retries are safe: no side effects
    this.description = `live ${model} (${EMAIL_PROMPT_VERSION}, ${ATTACHMENT_PROMPT_VERSION})`;
  }

  async readEmail(emailId: string, emailText: string): Promise<EmailExtraction> {
    return this.call({ kind: "email", emailId, promptVersion: EMAIL_PROMPT_VERSION }, EMAIL_SYSTEM_PROMPT, EMAIL_TOOL, [{ type: "text", text: `<email>\n${emailText}\n</email>` }], (x) =>
      emailExtractionSchema.parse(x),
    );
  }

  async readAttachment(emailId: string, name: string, filePath: string, mediaType: string): Promise<AttachmentExtraction> {
    const data = fs.readFileSync(filePath).toString("base64");
    const block =
      mediaType === "application/pdf"
        ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data } } as const)
        : ({ type: "image", source: { type: "base64", media_type: mediaType as "image/png" | "image/jpeg" | "image/webp", data } } as const);
    // Image/document first, then the instruction (recommended ordering in the Claude vision docs).
    return this.call({ kind: "attachment", emailId, promptVersion: ATTACHMENT_PROMPT_VERSION }, ATTACHMENT_SYSTEM_PROMPT, ATTACHMENT_TOOL, [block, { type: "text", text: `Attachment file name: ${path.basename(name)}` }], (x) =>
      attachmentExtractionSchema.parse(x),
    );
  }

  private async call<T>(meta: { kind: "email" | "attachment"; emailId: string; promptVersion: string }, system: string, tool: typeof EMAIL_TOOL | typeof ATTACHMENT_TOOL, content: Anthropic.ContentBlockParam[], parse: (x: unknown) => T): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const t0 = Date.now();
      const base = { ts: new Date().toISOString(), model: this.model, kind: meta.kind, emailId: meta.emailId, attempt, promptVersion: meta.promptVersion, origin: this.origin };
      try {
        const res = await this.client.messages.create({
          model: this.model,
          max_tokens: 4096,
          system,
          tools: [tool as unknown as Anthropic.Tool],
          tool_choice: { type: "tool", name: tool.name },
          messages: [{ role: "user", content }],
        });
        const u = res.usage;
        recordUsage({ ...base, ok: true, error: null, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0, latencyMs: Date.now() - t0 });
        const use = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
        if (!use) throw new ReaderError("Model returned no structured output");
        return parse(use.input);
      } catch (e) {
        lastErr = e;
        if (!(e instanceof ReaderError) && !(e instanceof Error && e.name === "ZodError"))
          recordUsage({ ...base, ok: false, error: (e as Error).message.replace(/\s*\(request_id[^)]*\)/, "").slice(0, 160), inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, latencyMs: Date.now() - t0 });
      }
    }
    throw new ReaderError(`Shipment Reader failed: ${(lastErr as Error)?.message ?? lastErr}`);
  }
}

/** Replays recorded Shipment Reader outputs from evals/fixtures (offline runs, tests, evals). */
export class RecordedShipmentReader implements ShipmentReader {
  readonly description: string;
  constructor(private fixturesDir: string) {
    this.description = `recorded fixtures (${fixturesDir.split(path.sep).slice(-2).join("/")})`;
  }
  load(emailId: string): RecordedEmail {
    const p = path.join(this.fixturesDir, `${emailId}.json`);
    if (!fs.existsSync(p)) throw new ReaderError(`No recorded extraction for ${emailId}`);
    return recordedEmailSchema.parse(JSON.parse(fs.readFileSync(p, "utf8")));
  }
  async readEmail(emailId: string): Promise<EmailExtraction> {
    return this.load(emailId).email;
  }
  async readAttachment(emailId: string, name: string): Promise<AttachmentExtraction> {
    const a = this.load(emailId).attachments[name];
    if (!a) throw new ReaderError(`No recorded extraction for attachment ${name}`);
    return a;
  }
}
