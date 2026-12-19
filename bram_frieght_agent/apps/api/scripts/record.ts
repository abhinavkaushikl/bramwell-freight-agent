// Records live Shipment Reader output (Claude text + vision) for every inbox email into evals/fixtures/.
// Usage: ANTHROPIC_API_KEY in .env, then `npm run record`. Output contains customer email content: keep it local.
import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../src/config.ts";
import { loadInbox } from "../src/intake/emailIntake.ts";
import { ClaudeShipmentReader } from "../src/ai/shipment-reader/reader.ts";
import { ATTACHMENT_PROMPT_VERSION, EMAIL_PROMPT_VERSION } from "../src/ai/shipment-reader/prompts.ts";

const config = loadConfig();
if (!config.anthropicApiKey) { console.error("ANTHROPIC_API_KEY is not set (.env)"); process.exit(1); }
const reader = new ClaudeShipmentReader(config.anthropicApiKey, config.model, 2, "record");
fs.mkdirSync(config.fixturesDir, { recursive: true });
for (const { record, attachmentPaths } of loadInbox(config.dataDir)) {
  const text = `From: ${record.from}\nDate: ${record.date}\nSubject: ${record.subject}\n\n${record.body}`;
  const email = await reader.readEmail(record.id, text);
  const attachments: Record<string, unknown> = {};
  for (const a of record.attachments) {
    if (a.supported && a.mediaType && attachmentPaths[a.name]) attachments[a.name] = await reader.readAttachment(record.id, a.name, attachmentPaths[a.name]!, a.mediaType);
  }
  const out = { meta: { model: config.model, promptVersion: `${EMAIL_PROMPT_VERSION}/${ATTACHMENT_PROMPT_VERSION}`, recordedAt: new Date().toISOString(), mode: "live-recorded" }, email, attachments };
  fs.writeFileSync(path.join(config.fixturesDir, `${record.id}.json`), JSON.stringify(out, null, 2));
  console.log(`recorded ${record.id}: ${email.is_booking_request ? `${email.requests.length} request(s)` : "not a booking"}, ${Object.keys(attachments).length} attachment(s)`);
}
