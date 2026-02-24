import { normalizeUniverseId, ensureUniverseMatch } from "../src/domain/rules/universe.js";

const cases = [
  ["forest_magic", "FOREST"],
  ["space_odyssey", "SPACE"],
  ["deep_ocean", "OCEAN"],
  ["DRAGONS", "DRAGONS"]
] as const;

for (const [input, expected] of cases) {
  const result = normalizeUniverseId(input);
  console.log(`normalize(${input}) =>`, result);
  if (result !== expected) {
    throw new Error(`normalizeUniverseId failed for ${input}`);
  }
}

const envDev = { NODE_ENV: "development" };
try {
  ensureUniverseMatch("FOREST", "OCEAN", envDev);
  throw new Error("Expected mismatch to throw in dev");
} catch {
  console.log("dev mismatch correctly throws");
}

const envProd = { NODE_ENV: "production" };
const aligned = ensureUniverseMatch("FOREST", "OCEAN", envProd);
if (aligned !== "FOREST") {
  throw new Error("prod mismatch should align to book universe");
}
console.log("prod mismatch aligned to book universe");

