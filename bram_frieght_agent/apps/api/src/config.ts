import { config as loadEnv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppConfigView } from "@bf/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = path.resolve(here, "../../.."); // bram_frieght_agent/
export const REPO_ROOT = path.resolve(APP_ROOT, ".."); // assessment folder

// .env may live in the assessment root (git-ignored there) or in bram_frieght_agent/.
loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });
loadEnv({ path: path.join(APP_ROOT, ".env"), quiet: true });

function pick<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const v = process.env[name];
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export interface AppConfig extends AppConfigView {
  anthropicApiKey: string | undefined;
  dataDir: string;
  dbPath: string;
  fixturesDir: string;
  batchDate: string; // business date of the inbox export
  routegridBaseUrl: string | undefined;
  routegridToken: string | undefined;
  fakeScenario: string | undefined;
  reconcileAttempts: number;
  reconcileDelayMs: number;
  rateLimitPerMinute: number;
  port: number;
  /** Communication Centre. AI reply drafting is a second LLM use, so it is off until someone turns it on (interim default). */
  aiDrafting: "off" | "live";
  /** Only "outbox" exists: replies are stored, never delivered, until an email transport is connected. */
  mailTransport: "outbox";
  mailFromAddress: string | undefined;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const apiKey = process.env.ANTHROPIC_API_KEY || undefined;
  const base: AppConfig = {
    // ---- Interim defaults: NOT stakeholder decisions (see docs/engineering/implementation-roadmap.md) ----
    approvalMode: pick("APPROVAL_MODE", ["approval", "straight_through"] as const, "approval"), // OD-01
    pieterCanRelease: (process.env.PIETER_CAN_RELEASE ?? "true") === "true", // OD-02
    grossWeightPolicy: pick("GROSS_WEIGHT_POLICY", ["lenient_with_warning", "strict"] as const, "lenient_with_warning"), // OD-07
    dgNegativeMentions: pick("DG_NEGATIVE_MENTIONS", ["escalate", "ignore"] as const, "escalate"), // OD-09
    notesRequestRef: process.env.NOTES_REQUEST_REF === "true", // AD-12
    routegridMode: pick("ROUTEGRID_MODE", ["fake", "http"] as const, "fake"),
    readerMode: pick("READER_MODE", ["live", "recorded"] as const, apiKey ? "live" : "recorded"),
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    snapshotNote: "Accounts and existing bookings come from the RouteGrid export of 2026-12-14 (AD-14).",
    interimNotice:
      "Approval-first, lenient 'gross' wording and conservative DG handling are interim implementation defaults, not stakeholder decisions (OD-01, OD-07, OD-09).",
    anthropicApiKey: apiKey,
    dataDir: process.env.DATA_DIR || path.join(REPO_ROOT, "data"),
    dbPath: process.env.DB_PATH || path.join(APP_ROOT, ".data", "bramwell.sqlite"),
    fixturesDir: process.env.FIXTURES_DIR ? path.resolve(APP_ROOT, process.env.FIXTURES_DIR) : path.join(APP_ROOT, "evals", "fixtures"),
    batchDate: process.env.BATCH_DATE || "2026-12-14",
    routegridBaseUrl: process.env.ROUTEGRID_BASE_URL,
    routegridToken: process.env.ROUTEGRID_TOKEN,
    fakeScenario: process.env.FAKE_ROUTEGRID_SCENARIO,
    reconcileAttempts: Number(process.env.RECONCILE_ATTEMPTS ?? 3),
    reconcileDelayMs: Number(process.env.RECONCILE_DELAY_MS ?? 1500),
    rateLimitPerMinute: Number(process.env.ROUTEGRID_RATE_LIMIT ?? 18), // contract: 20/min, keep margin
    port: Number(process.env.PORT ?? 3001),
    aiDrafting: pick("AI_DRAFTING", ["off", "live"] as const, "off"),
    mailTransport: "outbox",
    mailFromAddress: process.env.MAIL_FROM_ADDRESS || undefined,
  };
  return { ...base, ...overrides };
}

export function publicConfig(c: AppConfig): AppConfigView {
  return {
    approvalMode: c.approvalMode,
    pieterCanRelease: c.pieterCanRelease,
    grossWeightPolicy: c.grossWeightPolicy,
    dgNegativeMentions: c.dgNegativeMentions,
    notesRequestRef: c.notesRequestRef,
    routegridMode: c.routegridMode,
    readerMode: c.readerMode,
    model: c.model,
    snapshotNote: c.snapshotNote,
    interimNotice: c.interimNotice,
  };
}
