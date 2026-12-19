import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { actionSchema } from "@bf/shared";
import { loadConfig, publicConfig } from "../config.ts";
import { createApp } from "../app.ts";
import { TransitionError, allowedActions } from "../orchestrator/stateMachine.ts";
import { createAuth, loadAuthConfig } from "../auth/auth.ts";
import { agentMonitorRouter } from "../evals/router.ts";
import { monitoringRouter } from "../observability/router.ts";
import { mailRouter } from "../mail/router.ts";

const config = loadConfig();
const app = createApp(config);
const { store, orchestrator, worker } = app;

const server = express();
server.use(express.json({ limit: "200kb" }));

// Sign-in first; every other /api route needs a session (see auth/auth.ts for the modes).
const auth = createAuth(loadAuthConfig());
server.use(auth.router);
server.use("/api", auth.requireSession);
server.use(agentMonitorRouter(config, store)); // Agent Monitor: evaluations + traces (behind sign-in)
server.use(monitoringRouter(config, store)); // Operations Monitor: time series over the audit log (behind sign-in)
server.use(mailRouter(config, store)); // Communication Centre: conversations, drafts, outbox (behind sign-in)

server.get("/api/config", (_req, res) => {
  res.json({ ...publicConfig(config), reader: app.reader.description, latestBatch: store.latestBatch() });
});

server.post("/api/batch/run", async (req, res, next) => {
  try {
    res.json(await orchestrator.runBatch({ force: req.body?.force === true }));
  } catch (e) { next(e); }
});

server.get("/api/requests", (_req, res) => {
  res.json(store.requests());
});

server.get("/api/requests/:id", (req, res) => {
  const w = store.work(req.params.id);
  if (!w) return void res.status(404).json({ error: "Not found" });
  const email = store.email(w.request.batchId, w.request.emailId) ?? store.emails().find((e) => e.id === w.request.emailId) ?? null;
  res.json({
    request: w.request,
    email,
    threadNote: w.threadNote,
    attachments: w.attachments.map((a) => ({ name: a.name, documentType: a.extraction.document_type, unreadable: a.extraction.unreadable_regions })),
    reader: w.readerInfo,
    events: store.events({ requestId: w.request.id, emailId: w.request.emailId }),
    allowedActions: { dispatcher: allowedActions(w.request.state, "dispatcher"), pieter: allowedActions(w.request.state, "pieter") },
  });
});

server.post("/api/requests/:id/actions", async (req, res, next) => {
  const parsed = actionSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: "Invalid action", details: parsed.error.issues });
  try {
    res.json(await orchestrator.act(req.params.id, parsed.data));
  } catch (e) { next(e); }
});

server.get("/api/events", (_req, res) => {
  res.json(store.events().slice(-500));
});

// Serve only attachments that belong to an email in the inbox (no path traversal).
server.get("/api/attachments/:name", (req, res) => {
  const name = path.basename(req.params.name);
  const known = store.emails().some((e) => e.attachments.some((a) => a.name === name && !a.missing));
  const file = path.join(config.dataDir, "inbox", "attachments", name);
  if (!known || !fs.existsSync(file)) return void res.status(404).end();
  res.sendFile(file);
});

server.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof TransitionError) return void res.status(409).json({ error: err.message });
  console.error("[api] error:", (err as Error).message); // no customer content / secrets in logs
  res.status(500).json({ error: (err as Error).message });
});

server.listen(config.port, async () => {
  console.log(`[api] Bramwell booking agent API on http://localhost:${config.port} – reader: ${app.reader.description}, RouteGrid: ${app.routegrid.mode}, auth: ${auth.config.mode}`);
  await worker.recoverInFlight(); // crash recovery: never re-post, always check
});
