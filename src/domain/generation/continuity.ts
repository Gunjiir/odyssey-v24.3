export function buildContinuityBlock(params: {
  volumeNumber: number;
  canonSummary?: string | null;
  canonFacts?: Record<string, unknown> | null;
}): string {
  const volume = params.volumeNumber ?? 1;
  if (volume <= 1) return "";
  const summary = (params.canonSummary ?? "").trim();
  const facts = params.canonFacts ?? {};
  const factsJson = JSON.stringify(facts, null, 2);

  return `
STANDALONE RULES
- This volume must be fully understandable on its own.
- The reader must not need earlier volumes.
- If referencing past events, explain naturally in 1 short sentence maximum.
- Introduce a NEW central challenge.
- Include a clear climax before the resolution.
- Resolve it fully before the final page.
- End with emotional closure.

DO NOT
- Write "as you remember".
- Write "previously".
- Write explicit recap paragraphs.

CONTINUITY RULES
- Keep names consistent with canon facts.
- Keep magical objects consistent.
- Keep the symbol consistent.
- Progress the theme slightly (e.g., courage to responsibility).

CANON SUMMARY (soft reference only)
${summary || "No prior canon summary available."}

CANON FACTS (do not contradict)
${factsJson}
`.trim();
}
