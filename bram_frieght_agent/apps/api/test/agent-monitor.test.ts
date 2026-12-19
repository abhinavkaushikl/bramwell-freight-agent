import { once } from "node:events";
import { describe, expect, it } from "vitest";
import express from "express";
import { agentMonitorRouter } from "../src/evals/router.ts";
import { loadConfig } from "../src/config.ts";
import { Store } from "../src/repositories/db.ts";

async function withMonitor(run: (baseUrl: string, store: Store) => Promise<void>) {
  const store = new Store(":memory:");
  const config = loadConfig({ dbPath: ":memory:", anthropicApiKey: undefined });
  const app = express();
  app.use(express.json());
  app.use(agentMonitorRouter(config, store));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Monitor test server failed to start");
  try {
    await run(`http://127.0.0.1:${address.port}`, store);
  } finally {
    server.close();
    await once(server, "close");
  }
}

describe("Agent Monitor API", () => {
  it("exposes semantic judge insights and guards calls without a key", async () => {
    await withMonitor(async (baseUrl) => {
      const insights = await fetch(`${baseUrl}/api/evals/insights`);
      expect(insights.status).toBe(200);
      expect(await insights.json()).toMatchObject({ assessed: 0, pass: 0, concern: 0, inconclusive: 0 });

      const run = await fetch(`${baseUrl}/api/evals/runs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ judge: "llm" }),
      });
      expect(run.status).toBe(409);
      expect(await run.json()).toMatchObject({ error: "LLM judge needs ANTHROPIC_API_KEY in .env" });
    });
  });

  it("returns request, component, and event levels for a trace", async () => {
    await withMonitor(async (baseUrl, store) => {
      store.addEvent({ traceId: "trace-test", batchId: "batch-test", emailId: "email-test", requestId: "email-test#1", type: "intake.received", actor: "system", summary: "Email received", data: { source: "inbox" } });
      store.addEvent({ traceId: "trace-test", batchId: "batch-test", emailId: "email-test", requestId: "email-test#1", type: "reader.completed", actor: "system", summary: "Shipment extracted", data: { fields: 4 } });

      const response = await fetch(`${baseUrl}/api/traces/trace-test`);
      expect(response.status).toBe(200);
      const body = await response.json() as { spans: { component: string; children: { component: string; children: { type: string }[] }[] }[] };
      expect(body.spans).toHaveLength(1);
      expect(body.spans[0]!.component).toBe("Request");
      const reader = body.spans[0]!.children.find((span) => span.component === "Shipment Reader");
      expect(reader?.children.map((span) => span.type)).toEqual(["reader.completed"]);
    });
  });
});
