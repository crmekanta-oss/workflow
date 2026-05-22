import type { PodType } from "./orderStatus";

const TN_STATES = ["tamil nadu", "tamilnadu", "tn", "pondicherry", "puducherry"];

const INDIA_KEYWORDS = ["india", " in ", ",in"];

/**
 * Resolve POD from a free-form customer address.
 * UPS countries are passed in (from System Settings).
 */
export function resolvePod(address: string | null | undefined, upsCountries: string[]): PodType {
  if (!address) return "UNRESOLVED";
  const a = ` ${address.toLowerCase().replace(/[\n,]/g, " ")} `;

  // TN check first
  if (TN_STATES.some((s) => a.includes(` ${s} `))) return "TN";

  // India check
  const isIndia = INDIA_KEYWORDS.some((k) => a.includes(k.toLowerCase()));
  if (isIndia) return "IND";

  // UPS country check
  const ups = upsCountries.map((c) => c.toLowerCase().trim());
  if (ups.some((c) => c && a.includes(` ${c} `))) return "INTL_UPS";

  // Anything else with a recognisable country word → INTL_ARAMEX
  // Heuristic: if address has at least one non-numeric word > 2 chars at the end, treat as intl
  const tail = address.trim().split(/[\n,]/).pop()?.trim();
  if (tail && tail.length > 1) return "INTL_ARAMEX";

  return "UNRESOLVED";
}
