import type { WorkbookFormV1 } from "../contracts/workbookForm.schema.js";
import type { WorkbookActivityType, WorkbookAgingMode } from "../catalogs/workbookEnums.js";
import type { UniverseId } from "../catalogs/universe.js";
import { computeAnswerSheetMode, computeComplexityLevel, validateActivityTypeAllowed } from "./rules.js";
import { pickActivityType } from "../catalogs/workbookUniverseRules.js";

export type WorkbookPageSpec = {
  pageIndex: number;
  activityType: WorkbookActivityType;
  difficultyHints: string[];
  seed: number;
  themePage: string;
  category: string;
  promptData: {
    themePage: string;
    category: string;
  };
};

export type WorkbookPlanV1 = {
  totalPages: 50;
  agingMode: WorkbookAgingMode;
  answerSheetMode: "grouped10" | "perPage50";
  pages: WorkbookPageSpec[];
  corrections: Array<{ index: number; coversPages: number[] }>;
};

const CATEGORY_COUNTS = {
  MATH: 10,
  GRAPHIC: 12,
  LOGIC: 12,
  LANGUAGE: 6,
  INCLUSION: 5,
  CREATIVITY: 5
} as const;

const CATEGORY_SEQUENCE = Object.entries(CATEGORY_COUNTS).flatMap(([key, count]) =>
  Array.from({ length: count }).map(() => key)
);

const ACTIVITY_POOL: Record<string, WorkbookActivityType[]> = {
  MATH: [
    "MATH_COUNTING",
    "MATH_ADDITION",
    "MATH_SUBTRACTION",
    "MATH_PATTERN",
    "MATH_SHAPES",
    "MATH_TIME_READING",
    "MATH_MONEY"
  ],
  GRAPHIC: ["COLORING_PAGE", "DOT_TO_DOT", "TRACING_LETTERS"],
  LOGIC: ["MAZE", "DIFFERENCE_GAME"],
  LANGUAGE: ["TRACING_LETTERS", "DOT_TO_DOT"],
  INCLUSION: ["COLORING_PAGE"],
  CREATIVITY: ["COLORING_PAGE", "DOT_TO_DOT"]
};

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash % 1000000000;
}

function shuffleDeterministic(items: string[], seed: string): string[] {
  return items
    .map((value, index) => ({ value, key: hashSeed(`${seed}:${index}:${value}`) }))
    .sort((a, b) => a.key - b.key)
    .map((item) => item.value);
}

function makeRng(seedBase: string) {
  let counter = 0;
  return () => {
    counter += 1;
    return (hashSeed(`${seedBase}:${counter}`) % 10000) / 10000;
  };
}

function filterMathByAging(agingMode: WorkbookAgingMode, pool: WorkbookActivityType[]) {
  return pool.filter((type) => {
    if (agingMode === "COCON") return type !== "MATH_TIME_READING" && type !== "MATH_MONEY";
    if (agingMode === "ACTION") return type !== "MATH_MONEY";
    return true;
  });
}

export function generateWorkbookPlan(form: WorkbookFormV1, orderId: string): WorkbookPlanV1 {
  const universe = (form.universe ?? form.themePage ?? "FOREST") as UniverseId;
  const categories = shuffleDeterministic([...CATEGORY_SEQUENCE], orderId);
  const pages: WorkbookPageSpec[] = [];
  const complexity = computeComplexityLevel(form.agingMode);
  const difficultyHints =
    complexity === "SIMPLE"
      ? ["very simple", "large shapes"]
      : complexity === "COMPLEX"
      ? ["detailed", "fine lines"]
      : ["moderate detail"];

  for (let i = 0; i < categories.length; i += 1) {
    const category = categories[i];
    let pool = ACTIVITY_POOL[category] ?? ACTIVITY_POOL.GRAPHIC;
    if (category === "MATH") {
      pool = filterMathByAging(form.agingMode, pool);
    }
    const rng = makeRng(`${orderId}:${category}:${i + 1}`);
    let activityType = pickActivityType(universe, form.agingMode, rng, pool);
    if (!pool.includes(activityType)) {
      activityType = pool[i % pool.length];
    }
    validateActivityTypeAllowed(form.agingMode, activityType);
    pages.push({
      pageIndex: i + 1,
      activityType,
      difficultyHints,
      seed: hashSeed(`${orderId}:${i + 1}`),
      themePage: universe,
      category,
      promptData: {
        themePage: universe,
        category
      }
    });
  }

  const answerSheetMode = computeAnswerSheetMode(form.agingMode, form.correctionPolicy);
  const corrections =
    answerSheetMode === "perPage50"
      ? pages.map((page, idx) => ({
          index: idx + 1,
          coversPages: [page.pageIndex]
        }))
      : Array.from({ length: 10 }).map((_, idx) => {
          const start = idx * 5 + 1;
          const coversPages = Array.from({ length: 5 }).map((_, offset) => start + offset);
          return { index: idx + 1, coversPages };
        });

  return {
    totalPages: 50,
    agingMode: form.agingMode,
    answerSheetMode,
    pages,
    corrections
  };
}


