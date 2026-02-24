import { findForbiddenHits } from "./forbiddenTerms.js";

export class ForbiddenTermsError extends Error {
  code: "FORBIDDEN_BRAND_TERMS" | "FORBIDDEN_HEALTH_TERMS";
  hits: string[];

  constructor(code: "FORBIDDEN_BRAND_TERMS" | "FORBIDDEN_HEALTH_TERMS", hits: string[]) {
    super(code);
    this.code = code;
    this.hits = hits;
  }
}

export function assertNoForbiddenTerms(label: string, text: string): void {
  const { brandHits, healthHits } = findForbiddenHits(text);
  if (brandHits.length) {
    throw new ForbiddenTermsError("FORBIDDEN_BRAND_TERMS", brandHits);
  }
  if (healthHits.length) {
    throw new ForbiddenTermsError("FORBIDDEN_HEALTH_TERMS", healthHits);
  }
  void label;
}
