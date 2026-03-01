export type StoryAgeProfile = {
  bucket: "AGE_3_5" | "AGE_6_7" | "AGE_8_9" | "AGE_10_11";
  minWordsPerSpread: number;
  maxWordsPerSpread: number;
  directives: string[];
  requireSensoryDetails: boolean;
  allowInternalMonologue: boolean;
  allowDialogue: boolean;
  requireContradictoryThought: boolean;
};

export type StoryWordWindow = {
  targetMin: number;
  targetMax: number;
  hardMin: number;
  hardMax: number;
};

function toSafeInt(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

export function ageProfile(age: number): StoryAgeProfile {
  const safeAge = toSafeInt(age, 7);
  if (safeAge <= 6) {
    return {
      bucket: "AGE_3_5",
      minWordsPerSpread: 110,
      maxWordsPerSpread: 150,
      directives: [
        "Use short, simple sentences",
        "Keep emotions explicit and concrete",
        "Avoid complex internal monologue"
      ],
      requireSensoryDetails: false,
      allowInternalMonologue: false,
      allowDialogue: false,
      requireContradictoryThought: false
    };
  }
  if (safeAge <= 7) {
    return {
      bucket: "AGE_6_7",
      minWordsPerSpread: 160,
      maxWordsPerSpread: 220,
      directives: [
        "Use varied sentence rhythm",
        "Allow one short dialogue occasionally",
        "Use light imagery and small metaphors"
      ],
      requireSensoryDetails: false,
      allowInternalMonologue: true,
      allowDialogue: true,
      requireContradictoryThought: false
    };
  }
  if (safeAge <= 9) {
    return {
      bucket: "AGE_8_9",
      minWordsPerSpread: 160,
      maxWordsPerSpread: 220,
      directives: [
        "Require sensory details (sound, texture, light)",
        "Allow rare but pivotal first-person inner thought",
        "Sustain tension across multiple spreads"
      ],
      requireSensoryDetails: true,
      allowInternalMonologue: true,
      allowDialogue: true,
      requireContradictoryThought: true
    };
  }
  return {
    bucket: "AGE_10_11",
    minWordsPerSpread: 250,
    maxWordsPerSpread: 300,
    directives: [
      "Show internal conflict and ambivalence",
      "Delay resolution so progress feels earned",
      "Strengthen symbol thread and callbacks"
    ],
    requireSensoryDetails: true,
    allowInternalMonologue: true,
    allowDialogue: true,
    requireContradictoryThought: true
  };
}

export function storyWordWindowForProfile(
  profile: StoryAgeProfile,
  options?: { softNarrative?: boolean }
): StoryWordWindow {
  const softNarrative = options?.softNarrative === true;
  const lowerSlack =
    profile.bucket === "AGE_3_5" ? 35 : profile.bucket === "AGE_10_11" ? 40 : 35;
  const upperSlack =
    profile.bucket === "AGE_3_5" ? 45 : profile.bucket === "AGE_10_11" ? 55 : 45;
  const softBonus = softNarrative ? 10 : 0;

  return {
    targetMin: profile.minWordsPerSpread,
    targetMax: profile.maxWordsPerSpread,
    hardMin: Math.max(60, profile.minWordsPerSpread - lowerSlack - softBonus),
    hardMax: profile.maxWordsPerSpread + upperSlack + softBonus
  };
}
