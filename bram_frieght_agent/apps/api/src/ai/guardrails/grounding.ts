import { normalizeText } from "../../services/normalize.ts";

/**
 * Grounding check (Agent_architecture.md §6.4 step 5): the model's verbatim evidence must
 * appear in the source text (email body, or the attachment transcript). Protects against
 * values the model made up. For vision fields this is weaker (the transcript is also model
 * output), which is why attachment values always carry a "check" flag.
 */
export function isGrounded(evidence: string | null | undefined, source: string): boolean {
  if (!evidence || evidence.trim().length === 0) return false;
  const e = normalizeText(evidence);
  const s = normalizeText(source);
  if (s.includes(e)) return true;
  // tolerate small punctuation differences: compare alphanumerics only
  const strip = (x: string) => x.replace(/[^a-z0-9]+/g, "");
  return strip(s).includes(strip(e));
}
