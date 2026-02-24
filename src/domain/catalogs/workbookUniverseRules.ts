import type { UniverseId } from "./universe.js";
import type { WorkbookActivityType, WorkbookAgingMode } from "./workbookEnums.js";
import { validateActivityTypeAllowed } from "../workbook/rules.js";

export const WORKBOOK_CORE_TYPES: WorkbookActivityType[] = [
  "COLORING_PAGE",
  "MAZE",
  "DOT_TO_DOT",
  "DIFFERENCE_GAME",
  "TRACING_LETTERS",
  "MATH_COUNTING",
  "MATH_ADDITION",
  "MATH_SUBTRACTION",
  "MATH_PATTERN",
  "MATH_SHAPES",
  "MATH_TIME_READING",
  "MATH_MONEY"
];

export const WORKBOOK_UNIVERSE_BOOSTS: Record<UniverseId, WorkbookActivityType[]> = {
  SPACE: ["MAZE", "DOT_TO_DOT", "MATH_SHAPES", "MATH_PATTERN"],
  FOREST: ["COLORING_PAGE", "DOT_TO_DOT", "MATH_COUNTING"],
  OCEAN: ["MAZE", "DOT_TO_DOT", "DIFFERENCE_GAME"],
  CASTLE: ["COLORING_PAGE", "DIFFERENCE_GAME", "TRACING_LETTERS"],
  DINOSAUR: ["COLORING_PAGE", "MATH_COUNTING", "MATH_ADDITION"],
  ROBOTS: ["MATH_PATTERN", "MATH_SHAPES", "MAZE"],
  DRAGONS: ["COLORING_PAGE", "MAZE", "DIFFERENCE_GAME"],
  FARM: ["COLORING_PAGE", "MATH_COUNTING", "DOT_TO_DOT"],
  CITY: ["MAZE", "DIFFERENCE_GAME", "MATH_TIME_READING"],
  MOUNTAINS: ["MAZE", "DOT_TO_DOT", "MATH_PATTERN"],
  JUNGLE: ["DOT_TO_DOT", "COLORING_PAGE", "MATH_COUNTING"],
  DESERT: ["MAZE", "MATH_SHAPES", "DIFFERENCE_GAME"],
  PIRATES: ["MAZE", "DIFFERENCE_GAME", "MATH_PATTERN"],
  FAIRYTALE: ["COLORING_PAGE", "TRACING_LETTERS", "DOT_TO_DOT"],
  CIRCUS: ["COLORING_PAGE", "DIFFERENCE_GAME", "MATH_COUNTING"],
  MUSIC: ["TRACING_LETTERS", "MATH_PATTERN", "COLORING_PAGE"],
  SPORT: ["MATH_COUNTING", "MATH_ADDITION", "MAZE"],
  SCIENCE_LAB: ["MATH_SHAPES", "MATH_PATTERN", "MATH_ADDITION"],
  MAGIC_SCHOOL: ["TRACING_LETTERS", "DIFFERENCE_GAME", "COLORING_PAGE"],
  FAMILY_HOME: ["COLORING_PAGE", "MATH_COUNTING", "DIFFERENCE_GAME"]
};

function filterAllowed(agingMode: WorkbookAgingMode, types: WorkbookActivityType[]) {
  return types.filter((type) => {
    try {
      validateActivityTypeAllowed(agingMode, type);
      return true;
    } catch {
      return false;
    }
  });
}

function pickFromPool(pool: WorkbookActivityType[], rng: () => number): WorkbookActivityType {
  const index = Math.max(0, Math.min(pool.length - 1, Math.floor(rng() * pool.length)));
  return pool[index];
}

export function pickActivityType(
  universeId: UniverseId,
  agingMode: WorkbookAgingMode,
  rng: () => number,
  allowedTypes?: WorkbookActivityType[]
): WorkbookActivityType {
  const corePool = filterAllowed(agingMode, allowedTypes ?? WORKBOOK_CORE_TYPES);
  const boostPool = filterAllowed(agingMode, WORKBOOK_UNIVERSE_BOOSTS[universeId] ?? []);
  const useBoost = boostPool.length > 0 && rng() < 0.3;
  const pool = useBoost ? boostPool : corePool.length ? corePool : boostPool;
  return pickFromPool(pool, rng);
}


