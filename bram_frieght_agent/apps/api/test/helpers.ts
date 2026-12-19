import { loadConfig } from "../src/config.ts";
import { createApp } from "../src/app.ts";
import { RecordedShipmentReader } from "../src/ai/shipment-reader/reader.ts";
import { FakeRouteGrid } from "../src/integrations/routegrid/fakeRouteGrid.ts";
import { loadExistingBookings } from "../src/services/referenceData.ts";

/** Offline app: recorded Shipment Reader output, in-memory DB, FakeRouteGrid, no real waiting. */
export function testApp(overrides: Parameters<typeof loadConfig>[0] = {}) {
  const config = loadConfig({ dbPath: ":memory:", readerMode: "recorded", routegridMode: "fake", reconcileDelayMs: 0, reconcileAttempts: 2, ...overrides });
  const fake = new FakeRouteGrid(loadExistingBookings(config.dataDir));
  const app = createApp(config, { reader: new RecordedShipmentReader(config.fixturesDir), sleep: async () => {}, evalMode: true, routegrid: fake });
  return { ...app, fake };
}

export const byEmail = (app: ReturnType<typeof testApp>, emailId: string) => app.store.requests().filter((r) => r.emailId === emailId);
export const D = { user: "test-dispatcher", role: "dispatcher" as const };
export const P = { user: "pieter", role: "pieter" as const };
