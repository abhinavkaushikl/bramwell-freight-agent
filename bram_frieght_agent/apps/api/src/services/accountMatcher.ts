import type { AccountMatch } from "@bf/shared";
import type { Account } from "./referenceData.ts";
import { emailDomain, normalizeEntity } from "./normalize.ts";

/**
 * Evidence-based account matching (FR-010–013, BR-013). Never matches on company name alone.
 * - High: sender address equals exactly one account contact_email and the signature entity does not contradict it.
 * - Medium: sender domain matches exactly one account AND the signature entity equals that account's name.
 * - Unclear: anything else (no match, several candidates, contradicting entity).
 */
export function matchAccount(senderEmail: string, signatureEntity: string | null, accounts: Account[]): AccountMatch {
  const sender = senderEmail.toLowerCase().trim();
  const entity = normalizeEntity(signatureEntity);
  const evidence: string[] = [];

  const exact = accounts.filter((a) => a.contact_email === sender);
  if (exact.length === 1) {
    const a = exact[0]!;
    evidence.push("Sender address matches the account's registered contact email");
    if (entity && entity === normalizeEntity(a.company_name)) {
      evidence.push("Company named in the signature matches the account's legal entity");
      return result(a, "high", evidence);
    }
    if (!entity) {
      evidence.push("No company named in the signature to cross-check");
      return result(a, "high", evidence);
    }
    evidence.push("Company named in the signature does NOT match the account name – needs confirmation");
    return result(a, "medium", evidence);
  }
  if (exact.length > 1) {
    return { accountId: null, companyName: null, status: null, confidence: "unclear", evidence: ["Sender address is registered on several accounts"] };
  }

  const domain = emailDomain(sender);
  const sameDomain = accounts.filter((a) => emailDomain(a.contact_email) === domain);
  if (sameDomain.length === 0) {
    return { accountId: null, companyName: null, status: null, confidence: "unclear", evidence: ["Sender address and domain are not linked to any account"] };
  }
  evidence.push(`Sender domain is used by ${sameDomain.length} account(s); sender address itself is not a registered contact`);
  const byEntity = sameDomain.filter((a) => entity && normalizeEntity(a.company_name) === entity);
  if (sameDomain.length >= 1 && byEntity.length === 1) {
    evidence.push("Company named in the signature matches exactly one of those accounts");
    return result(byEntity[0]!, "medium", evidence);
  }
  evidence.push("Cannot tell which account – company name alone is never enough");
  return { accountId: null, companyName: null, status: null, confidence: "unclear", evidence };
}

function result(a: Account, confidence: AccountMatch["confidence"], evidence: string[]): AccountMatch {
  return { accountId: a.account_id, companyName: a.company_name, status: a.status, confidence, evidence };
}
