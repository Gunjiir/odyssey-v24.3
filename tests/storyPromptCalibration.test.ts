import { describe, expect, it } from "vitest";
import { buildNarrativeCalibrationBlockForStage } from "../src/domain/generation/flowA_story.js";

describe("story prompt calibration", () => {
  it("includes the unified narrative calibration block for write stages", () => {
    const block = buildNarrativeCalibrationBlockForStage("write");

    expect(block).toContain("AGING PRIORITY RULES (MANDATORY)");
    expect(block).toContain("NARRATIVE DEPTH PROTOCOL (MANDATORY)");
    expect(block).toContain("ODYSSEY TONAL CALIBRATION (SLIGHTLY EPIC)");
  });

  it("includes the unified narrative calibration block for boundary repair", () => {
    const block = buildNarrativeCalibrationBlockForStage("boundary_repair");

    expect(block).toContain("AGING PRIORITY RULES (MANDATORY)");
    expect(block).toContain("ODYSSEY TONAL CALIBRATION (SLIGHTLY EPIC)");
  });

  it("does not inject the calibration block into the plan stage", () => {
    expect(buildNarrativeCalibrationBlockForStage("plan")).toBe("");
  });
});
