import { describe, expect, it, vi, beforeEach } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.LLM_PROVIDER = "openai";
process.env.OPENAI_MODEL = "gpt-test";
process.env.OPENAI_API_KEY = "test-key";

const incCounter = vi.fn();
const observeTimer = vi.fn();

vi.mock("../src/infra/observability.js", () => ({
  incCounter: (...args: any[]) => incCounter(...args),
  observeTimer: (...args: any[]) => observeTimer(...args)
}));

describe("text monitoring", () => {
  beforeEach(() => {
    incCounter.mockClear();
    observeTimer.mockClear();
  });

  it("increments invalid_json on schema errors", async () => {
    const err: any = new Error("Zod error");
    err.name = "ZodError";
    const { generateStoryWithFallback } = await import("../src/services/textGenerator.js");
    const result = await generateStoryWithFallback(sampleGenerationInput as any, async () => {
      throw err;
    });
    expect(result.status).toBe("TEXT_FAILED_RECOVERED");
    expect(incCounter).toHaveBeenCalledWith(
      "llm_text_invalid_json_count",
      expect.objectContaining({ model: "gpt-test" })
    );
  });

  it("increments fail_count on provider errors", async () => {
    const err: any = new Error("server error");
    err.status = 500;
    const { generateStoryWithFallback } = await import("../src/services/textGenerator.js");
    const result = await generateStoryWithFallback(sampleGenerationInput as any, async () => {
      throw err;
    });
    expect(result.status).toBe("TEXT_FAILED_RECOVERED");
    expect(incCounter).toHaveBeenCalledWith(
      "llm_text_fail_count",
      expect.objectContaining({ code: "500" })
    );
  });
});
