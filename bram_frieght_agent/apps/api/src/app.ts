import type { AppConfig } from "./config.ts";
import { Store } from "./repositories/db.ts";
import { ClaudeShipmentReader, RecordedShipmentReader, type ShipmentReader } from "./ai/shipment-reader/reader.ts";
import { loadAccounts, loadExistingBookings, type RgBooking } from "./services/referenceData.ts";
import { FakeRouteGrid, type FakeScenario } from "./integrations/routegrid/fakeRouteGrid.ts";
import { HttpRouteGrid } from "./integrations/routegrid/httpRouteGrid.ts";
import type { RouteGridClient } from "./integrations/routegrid/routeGrid.ts";
import { RateLimiter, SubmissionWorker, realSleep, type Sleep } from "./integrations/routegrid/submissionWorker.ts";
import { Orchestrator } from "./orchestrator/orchestrator.ts";

export interface App {
  config: AppConfig;
  store: Store;
  reader: ShipmentReader;
  routegrid: RouteGridClient;
  worker: SubmissionWorker;
  orchestrator: Orchestrator;
}

/** Composition root. `evalMode` hard-disables the live RouteGrid adapter (evals, tests, replays). */
export function createApp(config: AppConfig, opts: { reader?: ShipmentReader; sleep?: Sleep; evalMode?: boolean; routegrid?: RouteGridClient } = {}): App {
  const store = new Store(config.dbPath);
  const accounts = loadAccounts(config.dataDir);
  const snapshot = loadExistingBookings(config.dataDir);

  const reader =
    opts.reader ??
    (config.readerMode === "live" && config.anthropicApiKey
      ? new ClaudeShipmentReader(config.anthropicApiKey, config.model)
      : new RecordedShipmentReader(config.fixturesDir));

  let routegrid: RouteGridClient;
  if (opts.routegrid) routegrid = opts.routegrid;
  else if (config.routegridMode === "http" && !opts.evalMode) {
    if (!config.routegridBaseUrl || !config.routegridToken) throw new Error("ROUTEGRID_MODE=http needs ROUTEGRID_BASE_URL and ROUTEGRID_TOKEN");
    routegrid = new HttpRouteGrid(config.routegridBaseUrl, config.routegridToken);
  } else {
    const persisted = store.loadFake() as RgBooking[] | null;
    const fake = new FakeRouteGrid(persisted ?? snapshot, (b) => store.saveFake(b));
    if (!persisted) store.saveFake(fake.all());
    if (config.fakeScenario) fake.script(...(config.fakeScenario.split(",") as FakeScenario[]));
    routegrid = fake;
  }

  const sleep = opts.sleep ?? realSleep;
  const worker = new SubmissionWorker({
    store,
    client: routegrid,
    limiter: new RateLimiter(config.rateLimitPerMinute, sleep),
    sleep,
    reconcileAttempts: config.reconcileAttempts,
    reconcileDelayMs: config.reconcileDelayMs,
    notesRequestRef: config.notesRequestRef,
  });
  const orchestrator = new Orchestrator({ config, store, reader, accounts, snapshotBookings: snapshot, worker });
  return { config, store, reader, routegrid, worker, orchestrator };
}
