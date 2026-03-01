import type { StoryOutput } from "../generation/storyOutput.schema.js";
import {
  createImageDirectiveContextFromGenerationContext,
  getSpreadDirective
} from "../generation/imageDirectives.js";
import type { GenerationContext } from "../types/generationContext.js";
import type { LightMood, PageCamera, PagePlan } from "../types/pagePlan.js";

const DEFAULT_COMPOSITION = "Characters centered with empty space on the top-left for text";

const VIOLENCE_REPLACEMENTS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(kill|dead|death)\b/gi, replacement: "calm" },
  { pattern: /\b(blood|bleed|gore)\b/gi, replacement: "soft" },
  { pattern: /\b(weapon|knife|gun|sword)\b/gi, replacement: "gentle object" },
  { pattern: /\b(attack|fight|war)\b/gi, replacement: "challenge" }
];

function sanitizeChildSafe(text: string): string {
  let next = text.trim();
  for (const rule of VIOLENCE_REPLACEMENTS) {
    next = next.replace(rule.pattern, rule.replacement);
  }
  return next.trim();
}

function safeNonEmpty(value: string | null | undefined, fallback: string): string {
  const cleaned = typeof value === "string" ? value.trim() : "";
  return cleaned.length > 0 ? cleaned : fallback;
}

function summarizeScene(summary: string, fallback: string): string {
  const base = safeNonEmpty(summary, fallback);
  const sanitized = sanitizeChildSafe(base);
  if (sanitized.length <= 120) {
    return `Illustration of ${sanitized}.`;
  }
  return `Illustration of ${sanitized.slice(0, 117).trim()}...`;
}

function summarizeDirectiveScene(setting: string, subject: string): string {
  const settingText = sanitizeChildSafe(safeNonEmpty(setting, ""));
  const subjectText = sanitizeChildSafe(safeNonEmpty(subject, ""));
  const combined = [settingText, subjectText ? `focal subject ${subjectText}` : ""]
    .filter(Boolean)
    .join("; ");
  return safeNonEmpty(combined, "Illustration of a calm, child-safe scene.");
}

function actionFromBeat(beat: string): string {
  switch (beat) {
    case "intro":
      return "Child explores the safe surroundings";
    case "explore":
      return "Child observes and discovers the scene";
    case "bond":
      return "Child connects with a friendly companion";
    case "challenge":
      return "Child faces a gentle challenge with courage";
    case "climax":
      return "Child overcomes the gentle challenge calmly";
    case "resolution":
      return "Child celebrates with calm confidence";
    default:
      return "Child moves through the scene";
  }
}

function cameraAndLightFromBeat(beat: string): { camera: PageCamera; light: LightMood } {
  switch (beat) {
    case "intro":
      return { camera: "WIDE_SHOT", light: "SOFT_DIFFUSED" };
    case "explore":
      return { camera: "WIDE_SHOT", light: "WARM_MAGICAL" };
    case "bond":
      return { camera: "FULL_BODY", light: "WARM_MAGICAL" };
    case "challenge":
      return { camera: "MEDIUM_SHOT", light: "MYSTERIOUS_BUT_SAFE" };
    case "climax":
      return { camera: "MEDIUM_SHOT", light: "MYSTERIOUS_BUT_SAFE" };
    case "resolution":
      return { camera: "FULL_BODY", light: "BRIGHT_JOYFUL" };
    default:
      return { camera: "FULL_BODY", light: "SOFT_DIFFUSED" };
  }
}

function gentleFearByIndex(index: number): string {
  const options = [
    "soft mist drifting between trees",
    "a gentle shadow behind the leaves",
    "rustling leaves suggesting a quiet presence"
  ];
  return options[index % options.length];
}

function shouldIncludePassion(pageNumber: number, offset: number): boolean {
  const mod = 3 + offset;
  return pageNumber % mod === 0;
}

function shouldIncludeCompanionOnPage(params: {
  pageNumber: number;
  totalPages: number;
  beat: string;
  ctx: GenerationContext;
}): boolean {
  const hasNamedCompanion = safeNonEmpty(params.ctx.INCLUSIVE_COMPANION_NAME, "").length > 0;
  const hasCarryableCompanion =
    safeNonEmpty(params.ctx.COMFORT_OBJECT_NAME, "").length > 0 ||
    safeNonEmpty(params.ctx.PET_NAME, "").length > 0;
  if (!hasNamedCompanion && !hasCarryableCompanion) return false;

  const beat = String(params.beat ?? "").toLowerCase();
  if (params.pageNumber === 1 || params.pageNumber === params.totalPages) return true;
  if (beat === "intro" || beat === "bond" || beat === "challenge" || beat === "climax" || beat === "resolution") {
    return true;
  }

  // Prefer stronger continuity for doudou/pet so the child is not repeatedly framed alone.
  if (hasCarryableCompanion) {
    return params.pageNumber % 2 === 1;
  }

  // Human companions can appear slightly less often to avoid overcrowding each spread.
  return params.pageNumber % 3 === 0;
}

export function planPagesFromStory(story: StoryOutput, ctx: GenerationContext): PagePlan[] {
  const totalPages = story.pages.length;
  const summariesByPage = new Map(
    story.page_summaries.map((summary) => [summary.page, summary])
  );
  const directiveContext = createImageDirectiveContextFromGenerationContext(ctx);

  const plans: PagePlan[] = [];
  for (const page of story.pages) {
    const summary = summariesByPage.get(page.page);
    const beat = summary?.beat_tag ?? page.beat_tag ?? "intro";
    const resolvedDirective =
      page.page >= 1 && page.page <= 12
        ? getSpreadDirective({
            story,
            spreadIndex: page.page,
            context: directiveContext
          })
        : null;
    const { camera, light } = cameraAndLightFromBeat(beat);
    const descriptionScenePage =
      resolvedDirective?.source === "directive"
        ? summarizeDirectiveScene(
            resolvedDirective.directive.setting,
            resolvedDirective.directive.subject
          )
        : summarizeScene(summary?.short_summary ?? "", page.text);
    const actionChildMain =
      resolvedDirective?.source === "directive"
        ? sanitizeChildSafe(resolvedDirective.directive.visible_action)
        : sanitizeChildSafe(actionFromBeat(beat));

    const includeCompanion = shouldIncludeCompanionOnPage({
      pageNumber: page.page,
      totalPages,
      beat,
      ctx
    });
    const includeTool =
      !!ctx.MAGICAL_TOOL && (beat === "challenge" || beat === "climax");

    const passionElements: string[] = [];
    if (ctx.PASSION_1 && shouldIncludePassion(page.page, 0)) passionElements.push(ctx.PASSION_1);
    if (ctx.PASSION_2 && shouldIncludePassion(page.page, 1)) passionElements.push(ctx.PASSION_2);

    const fearManifestation =
      beat === "challenge" || beat === "climax"
        ? gentleFearByIndex(page.page)
        : null;

    const plan: PagePlan = {
      pageNumber: page.page,
      descriptionScenePage: safeNonEmpty(descriptionScenePage, "A calm, child-safe scene"),
      actionChildMain: safeNonEmpty(actionChildMain, "Child moves through the scene"),
      camera,
      light,
      composition: DEFAULT_COMPOSITION,
      fearManifestation: fearManifestation ? sanitizeChildSafe(fearManifestation) : null,
      includeCompanion,
      includeTool,
      passionElements: passionElements.length ? passionElements : undefined,
      imageDirective: resolvedDirective?.directive,
      imageDirectiveSource: resolvedDirective?.source ?? "legacy_reconstruction"
    };

    plans.push(plan);
  }

  if (plans.length !== totalPages) {
    return Array.from({ length: totalPages }, (_, index) =>
      plans[index] ?? {
        pageNumber: index + 1,
        descriptionScenePage: "A calm, child-safe scene",
        actionChildMain: "Child moves through the scene",
        camera: "FULL_BODY",
        light: "SOFT_DIFFUSED",
        composition: DEFAULT_COMPOSITION,
        fearManifestation: null,
        includeCompanion: false,
        includeTool: false,
        passionElements: undefined
      }
    );
  }

  return plans;
}
