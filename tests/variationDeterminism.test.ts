import { describe, expect, it } from "vitest";
import { pickManyUnique, pickOne } from "../src/domain/variation/seededPicker.js";
import {
  EXTERNAL_CHALLENGE_POOL,
  INTERNAL_CHALLENGE_POOL,
  SECONDARY_CHARACTER_POOL
} from "../src/domain/variation/pools/index.js";

describe("variation determinism", () => {
  it("is deterministic for the same seed", () => {
    const seed = "order_1:seed";
    const a = pickOne(EXTERNAL_CHALLENGE_POOL, `${seed}:external`).id;
    const b = pickOne(EXTERNAL_CHALLENGE_POOL, `${seed}:external`).id;
    expect(a).toBe(b);
  });

  it("differs across different seeds", () => {
    const seedA = "order_1:seed";
    const seedB = "order_2:seed";
    const picksA = [
      pickManyUnique(EXTERNAL_CHALLENGE_POOL, `${seedA}:external`, 5).map((p) => p.id).join(","),
      pickManyUnique(INTERNAL_CHALLENGE_POOL, `${seedA}:internal`, 5).map((p) => p.id).join(","),
      pickManyUnique(SECONDARY_CHARACTER_POOL, `${seedA}:secondary`, 3).map((p) => p.id).join(",")
    ].join("|");
    const picksB = [
      pickManyUnique(EXTERNAL_CHALLENGE_POOL, `${seedB}:external`, 5).map((p) => p.id).join(","),
      pickManyUnique(INTERNAL_CHALLENGE_POOL, `${seedB}:internal`, 5).map((p) => p.id).join(","),
      pickManyUnique(SECONDARY_CHARACTER_POOL, `${seedB}:secondary`, 3).map((p) => p.id).join(",")
    ].join("|");
    expect(picksA).not.toBe(picksB);
  });

  it("pickManyUnique returns unique ids", () => {
    const picks = pickManyUnique(EXTERNAL_CHALLENGE_POOL, "seed:uniq", 10);
    const ids = picks.map((p) => p.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });
});
