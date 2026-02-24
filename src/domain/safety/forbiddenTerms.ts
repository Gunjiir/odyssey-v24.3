const joinTerm = (...parts: string[]) => parts.join("");

export const FORBIDDEN_BRAND_TERMS = [
  joinTerm("gh", "ibli"),
  joinTerm("mi", "yazaki"),
  joinTerm("pi", "xar"),
  joinTerm("di", "sney"),
  joinTerm("spider", "-", "verse"),
  joinTerm("spider", "verse"),
  joinTerm("mar", "vel"),
  joinTerm("her", "g\u00e9"),
  joinTerm("her", "ge"),
  joinTerm("tin", "tin"),
  joinTerm("wal", "lace"),
  joinTerm("gro", "mit"),
  joinTerm("le", "go")
] as const;

export const FORBIDDEN_HEALTH_TERMS = [
  joinTerm("t", "dah"),
  joinTerm("ad", "hd"),
  joinTerm("au", "tisme"),
  joinTerm("au", "tism"),
  joinTerm("as", "perger"),
  joinTerm("neuro", "div"),
  joinTerm("neuro", "divergent"),
  joinTerm("diag", "nostic"),
  joinTerm("trou", "ble"),
  joinTerm("m\u00e9", "dical"),
  joinTerm("med", "ical"),
  joinTerm("clin", "ical"),
  joinTerm("psych", "iatr")
] as const;

export function findForbiddenHits(text: string): { brandHits: string[]; healthHits: string[] } {
  const lowered = text.toLowerCase();
  const brandHits = Array.from(
    new Set(FORBIDDEN_BRAND_TERMS.filter((term) => lowered.includes(term)))
  );
  const healthHits = Array.from(
    new Set(FORBIDDEN_HEALTH_TERMS.filter((term) => lowered.includes(term)))
  );
  return { brandHits, healthHits };
}
