import { describe, expect, it } from "vitest";
import { pageDataSchema } from "../src/domain/generation/pageData.schema.js";

function mapPageData(raw: Record<string, unknown>) {
  const normalizeString = (value: unknown) => {
    if (typeof value === "string") return value.trim();
    if (value === null || value === undefined) return null;
    return String(value).trim();
  };
  const normalizeStringArray = (value: unknown) => {
    if (!Array.isArray(value)) return null;
    const items = value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
    return items.length ? items : [];
  };
  const sceneIntent =
    normalizeString(raw.sceneIntent) ??
    normalizeString((raw as any).scene_intent) ??
    normalizeString((raw as any).scene_intent_fr) ??
    normalizeString(raw.scene) ??
    normalizeString(raw.intent) ??
    normalizeString(raw.emotion) ??
    normalizeString((raw as any).beat_tag) ??
    "curiosité";
  const externalChallenge =
    normalizeString(raw.externalChallenge) ??
    normalizeString((raw as any).external_challenge) ??
    normalizeString((raw as any).challengeExternal) ??
    normalizeString((raw as any).challenge_externe) ??
    normalizeString((raw as any).defi_externe) ??
    undefined;
  const internalChallenge =
    normalizeString(raw.internalChallenge) ??
    normalizeString((raw as any).internal_challenge) ??
    normalizeString((raw as any).challengeInternal) ??
    normalizeString((raw as any).challenge_interne) ??
    normalizeString((raw as any).defi_interne) ??
    undefined;
  const secondaryCharacters =
    normalizeStringArray(raw.secondaryCharacters) ??
    normalizeStringArray((raw as any).secondary_characters) ??
    normalizeStringArray((raw as any).secondaryCharactersNames) ??
    normalizeStringArray((raw as any).secondary) ??
    normalizeStringArray((raw as any).personnages_secondaires) ??
    [];
  const candidate = { sceneIntent, externalChallenge, internalChallenge, secondaryCharacters };
  const parsed = pageDataSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      sceneIntent: "curiosité",
      externalChallenge,
      internalChallenge,
      secondaryCharacters: secondaryCharacters ?? []
    };
  }
  return parsed.data;
}

describe("pageData bridge", () => {
  it("maps known keys deterministically", () => {
    const mapped = mapPageData({
      scene_intent: "courage",
      external_challenge: "pont glissant",
      internal_challenge: "hésitation",
      secondary_characters: ["Lumi"]
    });
    expect(mapped.sceneIntent).toBe("courage");
    expect(mapped.externalChallenge).toBe("pont glissant");
    expect(mapped.internalChallenge).toBe("hésitation");
    expect(mapped.secondaryCharacters).toEqual(["Lumi"]);
  });

  it("fills defaults when missing", () => {
    const mapped = mapPageData({});
    expect(mapped.sceneIntent).toBe("curiosité");
    expect(mapped.secondaryCharacters).toEqual([]);
  });
});
