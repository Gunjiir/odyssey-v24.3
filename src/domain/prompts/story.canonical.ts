export type CanonicalPromptMode = "dev" | "prod";
export type CanonicalPromptStage = "outline" | "draft" | "refine" | "title" | "back_blurb";

type PromptSection = {
  id: string;
  header: string;
  lines: string[];
};

export type CanonicalPromptBuild = {
  prompt: string;
  sectionIds: string[];
  charLength: number;
  hash: string;
  mode: CanonicalPromptMode;
  stage: CanonicalPromptStage;
};

type CanonicalPromptContext = {
  mode?: CanonicalPromptMode;
  promptVersion?: string;
  locale?: string;
  universeCategory?: string | null;
  season?: string;
  seasonAddon?: string;
  continuityBlock?: string;
  inputVarsJson?: string;
  variationPackBlock?: string;
  outlineLines?: string[];
  directives?: string[];
  pagesPayloadJson?: string;
  localIssuesJson?: string;
  auditHintsJson?: string;
  childName?: string;
  fear?: string;
  badge?: string;
  storySummaryLines?: string;
  constraints?: string[];
};

function normalizeLine(value: string): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeUniverseSetPieces(line: string, universeCategory: string | null | undefined): string {
  const universe = String(universeCategory ?? "").trim().toUpperCase();
  if (universe !== "SPACE") return line;
  return line
    .replace(/\bgrotte\b/gi, "dome")
    .replace(/\brivage\b/gi, "observation deck")
    .replace(/\bjardin\b/gi, "orbital station");
}

function dedupeLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const key = normalizeLine(line).toLowerCase();
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line.trim());
  }
  return out;
}

function simpleHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function ensureSectionsValid(sections: PromptSection[]) {
  const seenIds = new Set<string>();
  const seenHeaders = new Set<string>();
  let roleBlocks = 0;
  for (const section of sections) {
    if (seenIds.has(section.id)) {
      throw new Error(`CANONICAL_PROMPT_DUPLICATE_SECTION_ID:${section.id}`);
    }
    seenIds.add(section.id);
    const headerKey = normalizeLine(section.header).toLowerCase();
    if (seenHeaders.has(headerKey)) {
      throw new Error(`CANONICAL_PROMPT_DUPLICATE_SECTION_HEADER:${section.header}`);
    }
    seenHeaders.add(headerKey);
    if (/\brole\b/i.test(section.header)) roleBlocks += 1;
  }
  if (roleBlocks > 1) {
    throw new Error("CANONICAL_PROMPT_DUPLICATE_ROLE_BLOCK");
  }
}

function renderSections(sections: PromptSection[], universeCategory: string | null | undefined): string {
  const normalizedSections = sections.map((section) => {
    const lines = dedupeLines(
      section.lines.map((line) => normalizeUniverseSetPieces(line, universeCategory))
    );
    return { ...section, lines };
  });
  ensureSectionsValid(normalizedSections);
  return normalizedSections.map((section) => [section.header, ...section.lines].join("\n")).join("\n\n");
}

function resolveMode(mode?: CanonicalPromptMode): CanonicalPromptMode {
  if (mode === "dev" || mode === "prod") return mode;
  return String(process.env.PROMPT_MODE ?? "dev").toLowerCase() === "prod" ? "prod" : "dev";
}

export function buildCanonicalPrompt(
  stage: CanonicalPromptStage,
  context: CanonicalPromptContext
): CanonicalPromptBuild {
  const mode = resolveMode(context.mode);
  const locale = String(context.locale ?? "fr").toLowerCase();
  const promptVersion = context.promptVersion ?? "v2.0";
  const commonCompactRules = [
    "- No titles inside pages[].text; title only allowed in top-level \"title\" field.",
    "- pages[].text must contain in-world narrative prose only.",
    "- Each page: 2-3 short paragraphs separated by double line breaks.",
    "- Use age-aware word targets per page: ages 3-6 => 110-150 words; ages 7-9 => 160-220 words; HEROIQUE (10-12) => 250-300 words.",
    "- No explicit moral lesson sentence.",
    "- Express physical progression using varied concrete actions; avoid repeating identical phrasing.",
    "- Keep one central tangible symbol thread; keep placement guidance subtle; do not force repeated wording.",
    "- Anti-meta/template/reassurance/reward leak rule (single source): no prompt/meta/control text, no formulaic template prose, no reassurance loops, no badge/reward framing in narrative text.",
    "- Keep universe integrity strict: set pieces, physics, atmosphere, and obstacle logic must stay native to universe.",
    "- If UNIVERSE_CATEGORY=SPACE, normalize terrestrial set pieces into space-compatible equivalents (dome, orbital station, observation deck).",
    "- Preserve archetype behavior identity through concrete actions and decisions, never labels."
  ];

  const sectionOrder: PromptSection[] = [];

  if (stage === "outline") {
    sectionOrder.push(
      {
        id: "role",
        header: "STORY ENGINE V2 OUTLINE MODE",
        lines: [
          "- Return constraints only; no narrative output.",
          "- Deterministic ordering required."
        ]
      },
      {
        id: "outline_map",
        header: "OUTLINE MAP 12 PAGES (CANONICAL)",
        lines: context.outlineLines?.length ? context.outlineLines : ["- Outline map unavailable."]
      },
      {
        id: "outline_defaults",
        header: "DEFAULTS",
        lines: [
          "- Default external challenge pattern = tunnel_wind_rhythm unless overridden.",
          "- Keep structural 12-page map; avoid repeating identical per-page internal_challenge rows."
        ]
      }
    );
  } else if (stage === "draft") {
    sectionOrder.push(
      {
        id: "role",
        header: `STORY MASTER PROMPT ${promptVersion}`,
        lines: [
          "Write a children-safe standalone story for a 6-volume saga.",
          "- Current volume must remain standalone."
        ]
      },
      {
        id: "core_rules",
        header: "CORE RULES",
        lines: [
          ...commonCompactRules,
          "- Keep emotional depth, safeguards, and narrative systems (archetype, universe integrity, motif rules, safety rules).",
          "- Output JSON only; no prose outside JSON."
        ]
      },
      {
        id: "title_rules",
        header: "TITLE RULES",
        lines: [
          "- Top-level \"title\" is mandatory.",
          "- FR: 3-9 words, <=60 chars, poetic voyage/cosmos tone, no \"peur\", no cliches, avoid generic \"L'aventure de X\"."
        ]
      },
      {
        id: "challenge_rules",
        header: "CHALLENGE RULES",
        lines: [
          "- Each page summary must include both externalChallenge and internalChallenge in plain text.",
          "- Keep at least one ally and one symbolic challenge across the story.",
          "- Internal challenge must stay non-traumatic."
        ]
      },
      {
        id: "locale_rules",
        header: "LOCALE RULES",
        lines: locale.startsWith("fr")
          ? [
              "- French-only narrative output.",
              "- Forbid leakage tokens: Nearby, The rhythm, softens, steadily."
            ]
          : ["- Keep narrative strictly in requested locale."]
      },
      {
        id: "season_continuity",
        header: "SEASON AND CONTINUITY",
        lines: [
          `- season = ${context.season ?? "NONE"}.`,
          `- season addon: ${context.seasonAddon?.trim() ? context.seasonAddon.trim() : "(none)"}.`,
          `- continuity block: ${context.continuityBlock?.trim() ? context.continuityBlock.trim() : "(none)"}.`
        ]
      },
      {
        id: "variation_pack",
        header: "VARIATION PACK",
        lines: [context.variationPackBlock?.trim() ? context.variationPackBlock.trim() : "(none)"]
      },
      {
        id: "input_vars",
        header: "INPUT_VARS_JSON",
        lines: [context.inputVarsJson?.trim() ? context.inputVarsJson.trim() : "{}"]
      },
      {
        id: "directives",
        header: "DIRECTIVES",
        lines: context.directives?.length ? context.directives : ["- No extra directives."]
      }
    );
  } else if (stage === "refine") {
    sectionOrder.push(
      {
        id: "role",
        header: "STORY REFINE MODE",
        lines: [
          "Return JSON only.",
          "- Edit only provided pages; keep page numbers unchanged.",
          "- No full-book rewrite."
        ]
      },
      {
        id: "refine_rules",
        header: "REFINE RULES",
        lines: [
          ...commonCompactRules,
          "- Keep nuanced ending (fear transformed, not erased).",
          "- Do not include beat labels or control fields in prose."
        ]
      },
      {
        id: "refine_payload",
        header: "REFINE PAYLOAD",
        lines: [
          `- pages_to_refine: ${context.pagesPayloadJson ?? "[]"}`,
          `- local_issues: ${context.localIssuesJson ?? "[]"}`,
          `- audit_hints: ${context.auditHintsJson ?? "[]"}`
        ]
      }
    );
  } else if (stage === "title") {
    sectionOrder.push(
      {
        id: "role",
        header: "TITLE MODE",
        lines: ["Return only one title string."]
      },
      {
        id: "title_rules",
        header: "TITLE CONSTRAINTS",
        lines: [
          "- Title appears only in top-level title field.",
          "- 3-9 words, <=60 chars, poetic and concrete, no cliches, no reward framing."
        ]
      }
    );
  } else if (stage === "back_blurb") {
    sectionOrder.push(
      {
        id: "role",
        header: "BACK BLURB MODE",
        lines: [
          "Return JSON only: {\"s2\":\"...\",\"s4\":\"...\"}.",
          "- No marketing language, no brand naming."
        ]
      },
      {
        id: "back_blurb_rules",
        header: "BACK BLURB RULES",
        lines: [
          "- Keep calm, emotionally intelligent tone.",
          "- s2 includes child name exactly once; s4 does not include child name.",
          "- 25-40 words per sentence."
        ]
      },
      {
        id: "back_blurb_context",
        header: "BACK BLURB CONTEXT",
        lines: [
          `- Child: ${context.childName ?? ""}`,
          `- Fear: ${context.fear ?? ""}`,
          `- Final badge: ${context.badge ?? ""}`,
          `- Summaries: ${context.storySummaryLines ?? "(none)"}`
        ]
      }
    );
  }

  if (context.constraints?.length) {
    sectionOrder.push({
      id: "extra_constraints",
      header: "EXTRA CONSTRAINTS",
      lines: context.constraints
    });
  }

  if (mode === "prod") {
    for (const section of sectionOrder) {
      section.lines = section.lines
        .map((line) => line.replace(/\(single source\)/gi, "").trim())
        .filter(Boolean);
    }
  } else {
    sectionOrder.push({
      id: "dev_guard",
      header: "DEV GUARD",
      lines: ["- Deterministic ordering enabled.", "- Keep all constraints active."]
    });
  }

  const basePrompt = renderSections(sectionOrder, context.universeCategory);
  const sectionIds = sectionOrder.map((section) => section.id);
  const baseHash = simpleHash([stage, mode, basePrompt].join("|"));
  const metaBlock = [
    "PROMPT_BUILD_META (INTERNAL, DO NOT OUTPUT)",
    `- stage: ${stage}`,
    `- mode: ${mode}`,
    `- section_ids: ${sectionIds.join(",")}`,
    `- char_length: ${basePrompt.length}`,
    `- hash: ${baseHash}`
  ].join("\n");
  const prompt = `${basePrompt}\n\n${metaBlock}`;
  const charLength = prompt.length;
  const hash = simpleHash([stage, mode, prompt].join("|"));

  return {
    prompt,
    sectionIds,
    charLength,
    hash,
    mode,
    stage
  };
}
