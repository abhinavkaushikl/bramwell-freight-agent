import Anthropic from "@anthropic-ai/sdk";
import { loadConfig } from "../src/config.ts";

const config = loadConfig();
const apiKey = config.anthropicApiKey;

if (!apiKey) {
  console.error("Anthropic connection test failed: ANTHROPIC_API_KEY is not set in .env.");
  process.exit(1);
}

const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 20_000 });

try {
  const response = await client.messages.create({
    model: config.model,
    max_tokens: 32,
    messages: [{ role: "user", content: "Reply with exactly: Anthropic connection OK." }],
  });
  const reply = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

  console.log(`Anthropic connection succeeded (model: ${response.model}).`);
  if (reply) console.log(`Reply: ${reply}`);
  console.log(`Tokens: ${response.usage.input_tokens} in, ${response.usage.output_tokens} out.`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  const safeMessage = message.replaceAll(apiKey, "[redacted]").slice(0, 400);
  console.error(`Anthropic connection test failed: ${safeMessage}`);
  process.exitCode = 1;
}
