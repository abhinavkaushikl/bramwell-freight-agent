// Runs every evaluation dataset (recorded reader, fake RouteGrid, isolated in-memory pipeline) and prints the result.
import path from "node:path";
import { APP_ROOT, loadConfig } from "../src/config.ts";
import { EvalStore } from "../src/evals/evalStore.ts";
import { EvalRunner } from "../src/evals/runner.ts";
import { initUsage } from "../src/ai/usage.ts";
const config = loadConfig();
initUsage(config.dbPath);
const store = new EvalStore(config.dbPath);
const runner = new EvalRunner(store, config, path.join(APP_ROOT, "evals", "datasets"));
const reader = process.argv.includes("--live") ? "live" : "recorded";
const only = process.argv.find((a) => a.startsWith("--datasets="))?.slice(11).split(",");
const run = runner.start({ reader, datasets: only });
for (;;) {
  await new Promise((r) => setTimeout(r, 300));
  const r = store.run(run.id)!;
  if (r.status !== "running") {
    console.log(`${r.id} ${r.status}: ${r.passed}/${r.total} passed, ${r.critical} critical${r.error ? ` – ${r.error}` : ""}`);
    for (const c of store.results(r.id).filter((x) => x.verdict !== "pass")) console.log(`  ${c.verdict.toUpperCase()} ${c.evalId} [${c.severity}/${c.failureCategory}] ${c.reason}`);
    process.exit(r.critical > 0 ? 1 : 0);
  }
}
