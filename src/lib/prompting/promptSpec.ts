export type PromptSectionTier = "core" | "helpful" | "examples";

export type PromptSection = {
  id: string;
  tier: PromptSectionTier;
  priority: number;
  text: string;
  prodKeep?: boolean;
  prodCompress?: boolean;
};

export type PromptSpec = {
  version: string;
  system: string;
  sections: PromptSection[];
  outputSchemaText: string;
  bannedPatterns: RegExp[];
};

export type PromptContext = {
  promptVersion?: string | null;
  locale?: string;
  universeCategory?: string | null;
  childAge?: number | null;
  agingMode?: "COCON" | "ACTION" | "HEROIQUE" | string | null;
  season?: string | null;
  seasonAddon?: string | null;
  continuityBlock?: string | null;
  variationBlock?: string | null;
  inputVarsJson?: string | null;
  outlineText?: string | null;
  stagePayloadJson?: string | null;
  stageIssuesJson?: string | null;
  stageAuditJson?: string | null;
  titleRulesText?: string | null;
  outputSchemaText?: string | null;
  extraConstraints?: string[] | null;
};

const MUST_INCLUDE_ENUM_TOKENS = [
  "HERO",
  "COMFORT_OBJECT",
  "PET",
  "INCLUSIVE_COMPANION",
  "MAGICAL_TOOL",
  "AURA_GLOW",
  "MAGIC_SYMBOL",
  "FEAR_CUE",
  "FINAL_BADGE",
  "UNIVERSE_FEATURE",
  "PASSION_1_CUE",
  "PASSION_2_CUE",
  "PARENT_PHRASE_REFUGE_MOMENT"
] as const;

function safe(value: string | null | undefined, fallback = "(none)"): string {
  const trimmed = String(value ?? "").trim();
  return trimmed.length ? trimmed : fallback;
}

function normalizeForSpace(text: string, universeCategory?: string | null): string {
  if (String(universeCategory ?? "").trim().toUpperCase() !== "SPACE") return text;
  return text
    .replace(/\bgrotte\b/gi, "dome")
    .replace(/\brivage\b/gi, "observation deck")
    .replace(/\bjardin\b/gi, "orbital station");
}

type PromptAgingMode = "COCON" | "ACTION" | "HEROIQUE";

function parseAge(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseAgingMode(value: unknown): PromptAgingMode | null {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase();
  if (raw === "COCON" || raw === "ACTION" || raw === "HEROIQUE") return raw;
  return null;
}

function parsePromptInputVars(
  inputVarsJson: string | null | undefined
): { childAge: number | null; agingMode: PromptAgingMode | null } {
  if (!inputVarsJson) return { childAge: null, agingMode: null };
  try {
    const parsed = JSON.parse(inputVarsJson) as any;
    return {
      childAge: parseAge(parsed?.CHILD_AGE ?? parsed?.child?.age),
      agingMode: parseAgingMode(parsed?.AGING_MODE ?? parsed?.aging?.mode)
    };
  } catch {
    return { childAge: null, agingMode: null };
  }
}

function resolvePageWordTarget(context: PromptContext): {
  min: number;
  max: number;
  source: string;
} {
  const parsed = parsePromptInputVars(context.inputVarsJson);
  const childAge = parseAge(context.childAge) ?? parsed.childAge;
  const agingMode = parseAgingMode(context.agingMode) ?? parsed.agingMode;

  if (agingMode === "HEROIQUE" || (childAge !== null && childAge >= 10)) {
    return { min: 250, max: 300, source: "HEROIQUE/10-12" };
  }
  if (childAge !== null) {
    if (childAge <= 6) return { min: 110, max: 150, source: "age<=6" };
    if (childAge <= 9) return { min: 160, max: 220, source: "age7-9" };
  }
  if (agingMode === "COCON") return { min: 110, max: 150, source: "COCON" };
  if (agingMode === "ACTION") return { min: 160, max: 220, source: "ACTION" };
  return { min: 160, max: 220, source: "default" };
}

function buildPageShapeRule(context: PromptContext): string {
  const target = resolvePageWordTarget(context);
  return [
    "scenes[].blocks must contain 3-6 short narrative blocks.",
    "Each block must contain 1-2 sentences of in-world prose only.",
    "Age-aware target word counts per spread: ages 3-6 => 110-150 words; ages 7-9 => 160-220 words; HEROIQUE (typically 10-12) => 250-300 words.",
    `For this request, target ${target.min}-${target.max} words per spread.`
  ].join(" ");
}

function buildMustIncludeEnumRule(): string {
  return [
    "For scene_summaries[].must_include, use ONLY enum tags from this allowlist:",
    MUST_INCLUDE_ENUM_TOKENS.join(", "),
    "Do not output free-text nouns or objects in must_include (bad examples: lanterne, grotte, tempete, tresor).",
    "Translate concrete objects/ideas into the closest enum tag."
  ].join(" ");
}

function section(
  id: string,
  tier: PromptSectionTier,
  priority: number,
  text: string,
  options?: { prodKeep?: boolean; prodCompress?: boolean }
): PromptSection {
  return {
    id,
    tier,
    priority,
    text,
    prodKeep: options?.prodKeep,
    prodCompress: options?.prodCompress
  };
}

export function buildBaseSpec(context: PromptContext): PromptSpec {
  const locale = String(context.locale ?? "fr").toLowerCase();
  const season = safe(context.season, "NONE");
  const sections: PromptSection[] = [
    section(
      "json_only",
      "core",
      10,
      "Return strict JSON only. No markdown. No prose outside JSON.",
      { prodKeep: true }
    ),
    section(
      "title_field_rule",
      "core",
      20,
      "No titles inside scenes[].blocks; title only in top-level `title` field.",
      { prodKeep: true }
    ),
    section(
      "page_shape_rule",
      "core",
      30,
      buildPageShapeRule(context),
      { prodKeep: true }
    ),
    section(
      "narrative_v4_core",
      "core",
      40,
      [
        "Narrative V4 (respirante): organic progression first.",
        "If a sentence feels structural, instructional, or template-like, rewrite it organically.",
        "Tone: gentle epic with luminous melancholy.",
        "Avoid moralizing, reassurance loops, and repeated emotional adjectives.",
        "Vary sentence rhythm; occasional short dialogue is allowed.",
        "Story structure must be felt, never visibly announced."
      ].join(" "),
      { prodKeep: true }
    ),
    section(
      "narrative_guardrails",
      "core",
      50,
      "Keep in-world prose only. No anti-user/meta/system/template leakage. No badge/reward framing. No placeholders.",
      { prodKeep: true }
    ),
    section(
      "arc_determinism",
      "core",
      60,
      "Exactly 12 spreads, deterministic progression, stable ordering. Keep structured arc intact while prose remains natural.",
      { prodKeep: true }
    ),
    section(
      "climax_decision_rule",
      "core",
      70,
      "Climax must result from protagonist decision/action. No magical rescue, no external deus ex machina.",
      { prodKeep: true }
    ),
    section(
      "universe_integrity",
      "core",
      80,
      normalizeForSpace(
        "Universe integrity is mandatory and fail-closed: if physics/world constraints break, output is invalid. Keep native world logic. If UNIVERSE_CATEGORY=SPACE, normalize terrestrial set pieces (grotte/rivage/jardin) into dome/orbital station/observation deck equivalents.",
        context.universeCategory
      ),
      { prodKeep: true }
    ),
    section(
      "archetype_integrity",
      "core",
      90,
      "Archetype behavior integrity is mandatory: protagonist must act physically at least once in archetype-aligned form.",
      { prodKeep: true }
    ),
    section(
      "micro_action_variety",
      "core",
      100,
      "Show physical progression through varied concrete gestures reflecting the archetype.",
      { prodKeep: true }
    ),
    section(
      "motif_symbol_rules",
      "core",
      110,
      "Keep one central tangible symbol thread, subtle and non-mechanical. The central symbol may reappear naturally at emotional turning points; do not force page-number placement.",
      { prodKeep: true }
    ),
    section(
      "challenge_rules",
      "core",
      120,
      "Each scene summary must mention the emotional and external pressure plainly. Keep at least one ally and one symbolic challenge. Internal challenge remains non-traumatic. Default pattern applies unless explicitly overridden.",
      { prodKeep: true }
    ),
    section(
      "repetition_guard",
      "core",
      130,
      "Avoid repeated sentence skeletons, repeated emotional adjective loops, and mechanical recurrence across adjacent pages.",
      { prodKeep: true }
    ),
    section(
      "locale_rules",
      "core",
      140,
      locale.startsWith("fr")
        ? "French-only narrative output. Forbid leakage tokens: Nearby, The rhythm, softens, steadily."
        : "Output must stay strictly in the requested locale.",
      { prodKeep: true }
    ),
    section(
      "must_include_enum_rule",
      "core",
      145,
      buildMustIncludeEnumRule(),
      { prodKeep: true }
    ),
    section(
      "structured_output_validation",
      "core",
      150,
      "Respect output schema exactly. JSON-only response. Structured validation must pass.",
      { prodKeep: true }
    ),
    section(
      "season_continuity",
      "helpful",
      160,
      `season=${season}; season_addon=${safe(context.seasonAddon)}; continuity=${safe(context.continuityBlock)}.`,
      { prodCompress: true }
    ),
    section(
      "variation_pattern_default",
      "helpful",
      170,
      "Default external/internal challenge pattern applies unless explicitly overridden.",
      { prodCompress: true }
    ),
    section(
      "variation_pack",
      "examples",
      180,
      normalizeForSpace(safe(context.variationBlock), context.universeCategory),
      { prodCompress: true }
    ),
    section(
      "outline_payload",
      "examples",
      190,
      normalizeForSpace(safe(context.outlineText), context.universeCategory),
      { prodCompress: true }
    ),
    section(
      "input_vars",
      "helpful",
      200,
      `INPUT_VARS_JSON:\n${safe(context.inputVarsJson, "{}")}\nSTORY RULES`,
      { prodCompress: true }
    ),
    section(
      "stage_payload",
      "helpful",
      210,
      `payload=${safe(context.stagePayloadJson, "[]")}\nissues=${safe(context.stageIssuesJson, "[]")}\naudit=${safe(context.stageAuditJson, "[]")}`,
      { prodCompress: true }
    ),
    section(
      "title_rules",
      "helpful",
      220,
      safe(
        context.titleRulesText,
        "FR title rules: 3-9 words, <=60 chars, poetic voyage/cosmos tone, no \"peur\", no cliches, avoid generic \"L'aventure de X\"."
      ),
      { prodCompress: true }
    )
  ];

  if (Array.isArray(context.extraConstraints) && context.extraConstraints.length) {
    sections.push(
      section(
        "extra_constraints",
        "helpful",
        230,
        context.extraConstraints.filter(Boolean).join("\n"),
        { prodCompress: true }
      )
    );
  }

  return {
    version: "V4",
    system: "You are ODYSSEY_ENGINE.",
    sections,
    outputSchemaText: safe(context.outputSchemaText, "{\"type\":\"STORY_JSON_V3\"}"),
    bannedPatterns: [/\bROLE:/i, /\bGLOBAL CONSTRAINTS\b/i, /\bSTORY ENGINE\b/i, /{{.*}}/]
  };
}
