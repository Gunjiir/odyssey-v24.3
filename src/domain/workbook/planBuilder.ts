import { workbookPlanSchema, type AgingMode, type TypeActivite, type WorkbookPlan } from "./planTypes.js";

const deriveAgingMode = (age: number) => {
  if (age <= 5) return "COCON" as const;
  if (age <= 9) return "ACTION" as const;
  return "HEROIQUE" as const;
};

const baseSequenceByMode: Record<AgingMode, TypeActivite[]> = {
  COCON: [
    "Coloring page",
    "Maze",
    "Coloring page",
    "Dot-to-dot",
    "Maze",
    "Coloring page",
    "Difference game",
    "Dot-to-dot",
    "Maze",
    "Coloring page",
    "Coloring page",
    "Coloring page"
  ],
  ACTION: [
    "Coloring page",
    "Maze",
    "Dot-to-dot",
    "Coloring page",
    "Difference game",
    "Maze",
    "Dot-to-dot",
    "Coloring page",
    "Difference game",
    "Maze",
    "Tracing letters",
    "Coloring page"
  ],
  HEROIQUE: [
    "Coloring page",
    "Maze",
    "Difference game",
    "Dot-to-dot",
    "Coloring page",
    "Maze",
    "Difference game",
    "Dot-to-dot",
    "Maze",
    "Difference game",
    "Tracing letters",
    "Coloring page"
  ]
};

const themeTemplates: Record<string, string[]> = {
  "Coloring page": [
    "gentle scene of a {universe} landmark",
    "hero moment in a {universe} landscape",
    "friends exploring a {universe} path",
    "calm hideout in the {universe} world"
  ],
  Maze: [
    "maze shaped like a {universe} gateway",
    "maze trail across a {universe} map",
    "maze around a {universe} tower",
    "maze through a {universe} canyon"
  ],
  "Dot-to-dot": [
    "dot-to-dot reveals a {universe} companion",
    "dot-to-dot reveals a {universe} vehicle",
    "dot-to-dot reveals a {universe} treasure",
    "dot-to-dot reveals a {universe} creature"
  ],
  "Difference game": [
    "spot-the-difference in a {universe} camp",
    "spot-the-difference at a {universe} lookout",
    "spot-the-difference inside a {universe} base",
    "spot-the-difference on a {universe} bridge"
  ],
  "Tracing letters": [
    "tracing boxes beside a {universe} scene",
    "tracing boxes near a {universe} vehicle",
    "tracing boxes next to a {universe} garden"
  ]
};

const normalizeUniverse = (value: string) => value.trim().toLowerCase();

const themeFor = (activity: TypeActivite, universe: string, index: number) => {
  const templates = themeTemplates[activity] ?? themeTemplates["Coloring page"];
  const template = templates[index % templates.length];
  return template.replace("{universe}", normalizeUniverse(universe));
};

const rotatePassions = (passions: string[], index: number) => {
  if (!passions.length) return [] as string[];
  const first = passions[index % passions.length];
  if (passions.length < 2) return [first];
  const second = passions[(index + 1) % passions.length];
  return first === second ? [first] : [first, second];
};

export function buildWorkbookPlan(args: {
  childAge: number;
  agingMode?: AgingMode;
  universeCategory: string;
  passions: string[];
  languagePrimary: string;
  includeTracing: boolean;
  totalPages?: number;
  answerSheetMode?: "grouped10" | "perPage50";
}): WorkbookPlan {
  const agingMode = args.agingMode ?? deriveAgingMode(args.childAge);
  const totalPages = args.totalPages ?? 50;
  const answerSheetMode = args.answerSheetMode ?? "grouped10";
  const baseSequence = baseSequenceByMode[agingMode];
  const baseWithoutFinal = baseSequence.slice(0, Math.max(0, baseSequence.length - 1));
  const sequence: TypeActivite[] = [];

  for (let i = 0; i < Math.max(1, totalPages - 1); i += 1) {
    sequence.push(baseWithoutFinal[i % baseWithoutFinal.length]);
  }

  sequence.push("Coloring page");

  const normalizedSequence = sequence.map((type) => {
    if (type === "Tracing letters" && !args.includeTracing) return "Coloring page";
    return type;
  });

  const pages = normalizedSequence.slice(0, totalPages).map((type, idx) => {
    const isFinal = idx === totalPages - 1;
    const themePage = themeFor(type, args.universeCategory, idx);
    const passionsToIntegrate = rotatePassions(args.passions, idx);

    const includeWritingBoxes = type === "Tracing letters";
    const includeAvatar = type === "Coloring page" || type === "Difference game" || isFinal;
    const includeDoudouGuide = type === "Maze" || type === "Dot-to-dot";
    const includePet = type === "Maze" || type === "Difference game" || isFinal;

    return {
      index: idx + 1,
      typeActivite: type,
      themePage,
      passionsToIntegrate,
      includeAvatar,
      includeDoudouGuide,
      includePet,
      includeWritingBoxes,
      isFinalVictoryPage: isFinal
    };
  });

  const solutions =
    answerSheetMode === "perPage50"
      ? pages.map((page, idx) => ({
          index: idx + 1,
          coversPages: [page.index]
        }))
      : Array.from({ length: 10 }).map((_, idx) => {
          const start = idx * 5 + 1;
          const coversPages = Array.from({ length: 5 }).map((_, offset) => start + offset);
          return { index: idx + 1, coversPages };
        });

  return workbookPlanSchema.parse({
    totalPages,
    agingMode,
    answerSheetMode,
    pages,
    solutions
  });
}
