export type AgingMode = "COCON" | "ACTION" | "HEROIQUE";

export function deriveAgingModeFromAge(age: number): AgingMode {
  if (age <= 5) return "COCON";
  if (age <= 9) return "ACTION";
  return "HEROIQUE";
}

export function deriveClimaxPagesCount(mode: AgingMode): 1 | 2 | 3 {
  if (mode === "COCON") return 1;
  if (mode === "HEROIQUE") return 3;
  return 2;
}

export function deriveWorkbookComplexity(mode: AgingMode): "easy_bold" | "medium_detail" | "hard_fine" {
  if (mode === "COCON") return "easy_bold";
  if (mode === "HEROIQUE") return "hard_fine";
  return "medium_detail";
}

export function deriveZoneEcritureLangue(primaryLanguage: string): boolean {
  return primaryLanguage === "ar" || primaryLanguage === "zh";
}
