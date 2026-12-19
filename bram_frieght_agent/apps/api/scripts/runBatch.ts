// Runs the morning batch from the command line and prints one line per request (no customer data rows).
import { loadConfig } from "../src/config.ts";
import { createApp } from "../src/app.ts";
const app = createApp(loadConfig());
const summary = await app.orchestrator.runBatch({ force: process.argv.includes("--force") });
console.log(summary);
for (const r of app.store.requests()) console.log(`${r.emailId}#${r.index}\t${r.state}\t${r.nextStep}`);
