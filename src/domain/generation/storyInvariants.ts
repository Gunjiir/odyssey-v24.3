import type { GenerationInputV1 } from "./generationInput.js";
import type { StoryOutput } from "./storyOutput.schema.js";

export type StoryInvariantResult = {
  ok: boolean;
  errors: string[];
};

function maxSecondaryCharacters(mode: GenerationInputV1["aging"]["mode"]) {
  if (mode === "COCON") return 1;
  if (mode === "ACTION") return 2;
  return 3;
}

function stripDiacritics(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const STANDALONE_BANNED = [
  "precedemment",
  "comme vu",
  "recap",
  "tome precedent",
  "volume precedent",
  "comme vu dans"
];

export function checkStoryInvariants(
  story: StoryOutput,
  input: GenerationInputV1
): StoryInvariantResult {
  const errors: string[] = [];
  const expectedTotal = input.book.totalPages;
  const maxSecondaries = maxSecondaryCharacters(input.aging.mode);

  if (story.book.total_pages !== expectedTotal) {
    errors.push("book.total_pages does not match expected total pages");
  }
  if (story.pages.length !== expectedTotal) {
    errors.push("pages length does not match expected total pages");
  }

  story.pages.forEach((page) => {
    const pageLabel = `page ${page.page}`;
    if (!page.text || !page.text.trim()) {
      errors.push(`${pageLabel}: text is empty`);
    }
    const sceneIntent = (page as any).sceneIntent ?? page.beat_tag;
    if (!sceneIntent || !String(sceneIntent).trim()) {
      errors.push(`${pageLabel}: sceneIntent missing`);
    }
    if (!page.externalChallenge || !page.externalChallenge.trim()) {
      errors.push(`${pageLabel}: externalChallenge missing`);
    }
    if (!page.internalChallenge || !page.internalChallenge.trim()) {
      errors.push(`${pageLabel}: internalChallenge missing`);
    }
    if (!Array.isArray(page.secondaryCharacters)) {
      errors.push(`${pageLabel}: secondaryCharacters is not an array`);
    } else if (page.secondaryCharacters.length > maxSecondaries) {
      errors.push(`${pageLabel}: secondaryCharacters exceeds max ${maxSecondaries}`);
    }
  });

  const fullText = story.pages.map((p) => p.text ?? "").join(" ");
  const normalized = stripDiacritics(fullText).toLowerCase();
  for (const banned of STANDALONE_BANNED) {
    if (normalized.includes(banned)) {
      errors.push(`standalone rule violation: "${banned}" found`);
    }
  }

  return { ok: errors.length === 0, errors };
}
