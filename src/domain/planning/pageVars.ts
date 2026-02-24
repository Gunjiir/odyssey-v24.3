import type { GenerationContext } from "../types/generationContext.js";
import type { PagePlan, PageCamera, LightMood } from "../types/pagePlan.js";

const CAMERA_MAP: Record<PageCamera, string> = {
  WIDE_SHOT: "Wide shot",
  FULL_BODY: "Full body shot",
  MEDIUM_SHOT: "Medium shot",
  CLOSE_UP: "Close-up"
};

const LIGHT_MAP: Record<LightMood, string> = {
  SOFT_DIFFUSED: "Soft diffused light",
  WARM_MAGICAL: "Warm magical light",
  BRIGHT_JOYFUL: "Bright joyful light",
  MYSTERIOUS_BUT_SAFE: "Mysterious but safe light"
};

function companionDescription(ctx?: GenerationContext): string {
  if (!ctx?.INCLUSIVE_COMPANION_NAME) return "";
  const pieces = [ctx.INCLUSIVE_COMPANION_NAME, ctx.INCLUSION_THEME, ctx.INCLUSION_POWER]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
  return pieces.join(" - ");
}

function toolDescription(ctx?: GenerationContext): string {
  if (!ctx?.MAGICAL_TOOL) return "";
  const pieces = [ctx.MAGICAL_TOOL, ctx.INCLUSION_POWER]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
  return pieces.join(" - ");
}

export function toPromptVars(plan: PagePlan, ctx?: GenerationContext): Record<string, string> {
  const passion1 = plan.passionElements?.[0] ?? "";
  const passion2 = plan.passionElements?.[1] ?? "";
  return {
    DESCRIPTION_SCENE_PAGE: plan.descriptionScenePage,
    ACTION_ENFANT_PRINCIPALE: plan.actionChildMain,
    TYPE_PLAN_CAMERA: CAMERA_MAP[plan.camera],
    AMBIANCE_LUMIERE: LIGHT_MAP[plan.light],
    COMPOSITION_SPECIFIQUE: plan.composition,
    MANIFESTATION_PEUR: plan.fearManifestation ?? "",
    ELEMENTS_PASSION_1: passion1,
    ELEMENTS_PASSION_2: passion2,
    COMPAGNON_INCLUSIF_DESC: plan.includeCompanion ? companionDescription(ctx) : "",
    OUTIL_MAGIQUE_DESC: plan.includeTool ? toolDescription(ctx) : ""
  };
}


