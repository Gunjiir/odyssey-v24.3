import { describe, expect, it } from "vitest";
import { generateWorkbookPlan } from "../../src/domain/workbook/plan.js";
import { workbookFormSchema } from "../../src/domain/contracts/workbookForm.schema.js";

describe("generateWorkbookPlan", () => {
  it("creates a 50-page plan with corrections", () => {
    const form = workbookFormSchema.parse({
      totalPages: 50,
      agingMode: "COCON",
      languagePrimary: "fr",
      universe: "FOREST",
      lineArtStyle: "LINE_ART_BOLD",
      zoneEcritureLangue: "latin"
    });

    const plan = generateWorkbookPlan(form, "order-123");
    expect(plan.totalPages).toBe(50);
    expect(plan.pages).toHaveLength(50);
    expect(plan.corrections.length).toBeGreaterThan(0);
  });
});

