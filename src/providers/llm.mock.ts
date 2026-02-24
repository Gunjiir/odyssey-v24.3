export type StoryAndDirectives = {
  story_pages: Array<{ page: number; text: string }>;
  image_directives: Array<Record<string, unknown>>;
};

export type WorkbookOutput = {
  activities: Array<{ page: number; activity_type: string; instruction: string; expected_output: string }>;
  corrections: Array<{ page: number; activity_type: string; correction: string }>;
};

export function mockStoryResponse(totalPages: number): StoryAndDirectives {
  const story_pages = Array.from({ length: totalPages }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1}: A calm, gentle moment.`
  }));
  const image_directives = Array.from({ length: totalPages }, (_, idx) => ({
    page: idx + 1,
    DESCRIPTION_SCENE_PAGE: "A calm, child-safe scene.",
    ACTION_ENFANT_PRINCIPALE: "moves gently through the scene",
    MANIFESTATION_PEUR: "a shy mist",
    ELEMENTS_PASSION_1: "small playful motif",
    ELEMENTS_PASSION_2: "tiny friendly detail",
    COMPAGNON_INCLUSIF_DESC: "A friendly companion stands nearby.",
    OUTIL_MAGIQUE_DESC: "A gentle magical tool glows softly.",
    TYPE_PLAN_CAMERA: "plan_moyen",
    AMBIANCE_LUMIERE: "lueur_douce",
    COMPOSITION_SPECIFIQUE: "Centered child with negative space on the top-left."
  }));
  return { story_pages, image_directives };
}

export function mockWorkbookResponse(totalPages = 50): WorkbookOutput {
  const activities = Array.from({ length: 45 }, (_, idx) => ({
    page: idx + 1,
    activity_type: "COLORING_PAGE",
    instruction: "Color the scene with calm shapes.",
    expected_output: "Colored illustration"
  }));
  const corrections = Array.from({ length: 5 }, (_, idx) => ({
    page: 46 + idx,
    activity_type: "COLORING_PAGE",
    correction: "Example completed coloring."
  }));
  return { activities, corrections };
}
