import type { PromptSection, PromptSpec } from "./promptSpec.js";

export type PromptMode = "dev" | "prod";

function toBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const lowered = value.trim().toLowerCase();
  return lowered === "1" || lowered === "true" || lowered === "yes";
}

function compactHelpfulText(text: string): string {
  const lines = String(text ?? "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return lines.map((line) => (line.startsWith("-") ? line : `- ${line}`)).join("\n");
}

function largestSections(sections: PromptSection[]): string {
  return sections
    .slice()
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 5)
    .map((section) => `${section.id}:${section.text.length}`)
    .join(", ");
}

function maxCharsProd(): number {
  const raw = Number(process.env.PROMPT_MAX_CHARS_PROD ?? 12000);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 12000;
}

export function compactSpec(spec: PromptSpec, mode: PromptMode): PromptSpec {
  if (mode === "dev") {
    return {
      ...spec,
      sections: spec.sections.slice()
    };
  }

  const includeExamples = toBool(process.env.PROMPT_INCLUDE_EXAMPLES_PROD, false);
  let sections = spec.sections.filter((section) => {
    if (section.tier === "core") return true;
    if (section.tier === "examples") return includeExamples;
    if (section.prodKeep) return true;
    return true;
  });

  sections = sections.map((section) => {
    if (section.tier !== "helpful") return section;
    if (!section.prodCompress) return section;
    return {
      ...section,
      text: compactHelpfulText(section.text)
    };
  });

  const renderLength = sections.reduce((sum, section) => sum + section.text.length + section.id.length + 16, 0);
  const maxChars = maxCharsProd();
  if (renderLength > maxChars) {
    const withoutExamples = sections.filter((section) => section.tier !== "examples");
    const secondLength = withoutExamples.reduce(
      (sum, section) => sum + section.text.length + section.id.length + 16,
      0
    );
    sections = withoutExamples;
    if (secondLength > maxChars) {
      const shortened = sections.map((section) => {
        if (section.tier !== "helpful") return section;
        const firstLine = compactHelpfulText(section.text).split("\n")[0] ?? "";
        return { ...section, text: firstLine };
      });
      const thirdLength = shortened.reduce(
        (sum, section) => sum + section.text.length + section.id.length + 16,
        0
      );
      sections = shortened;
      if (thirdLength > maxChars) {
        throw new Error(
          `PROMPT_MAX_CHARS_PROD_EXCEEDED:${thirdLength}>${maxChars};largest=${largestSections(sections)}`
        );
      }
    }
  }

  return {
    ...spec,
    sections
  };
}
