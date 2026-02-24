import { describe, expect, it } from "vitest";
import { buildClosedBookExample, closedBookFormSchemaV1 } from "../src/domain/contracts/closedForm.v1.js";
import { buildGenerationInputV1 } from "../src/domain/generation/inputBuilder.js";

describe("emotional profile schema", () => {
  it("accepts emotionalProfileId in closed form schema", () => {
    const example = buildClosedBookExample();
    const parsed = closedBookFormSchemaV1.parse(example);
    expect(parsed.inclusion.emotionalProfileId).toBeDefined();
  });

  it("maps emotionalProfileId into generation input and keeps theme neutral", () => {
    const example = buildClosedBookExample();
    const input = buildGenerationInputV1({
      parentForm: { schemaVersion: 1, productType: "BOOK", form: example }
    });
    expect(input.inclusion.emotionalProfileId).toBeDefined();
    expect(input.inclusion.theme).toBe("none");
  });
});
