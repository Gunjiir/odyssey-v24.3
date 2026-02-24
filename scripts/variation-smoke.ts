#!/usr/bin/env node
import { buildVariationPack } from "../src/domain/variation/variationPack.js";
import { computeStoryFingerprint } from "../src/domain/variation/fingerprint.js";

const TOTAL = 50;
const UNIQUE_TARGET = 48;

function main() {
  const fingerprints = new Set<string>();
  for (let i = 0; i < TOTAL; i += 1) {
    const seed = `sim-${i}`;
    const pack = buildVariationPack({
      seed,
      totalPages: 12,
      ageMode: "ACTION",
      universeId: "FOREST",
      seasonId: null
    });
    fingerprints.add(computeStoryFingerprint(pack));
  }
  const uniqueCount = fingerprints.size;
  console.log(
    JSON.stringify({
      event: "variation_smoke",
      total: TOTAL,
      unique: uniqueCount
    })
  );
  if (uniqueCount < UNIQUE_TARGET) {
    console.error(
      JSON.stringify({
        event: "variation_smoke_failed",
        expected: UNIQUE_TARGET,
        actual: uniqueCount
      })
    );
    process.exit(1);
  }
  console.log("PASS");
}

main();
