import { describe, expect, it, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";

vi.mock("../src/infra/globalLimiter.js", () => ({
  withGlobalLimit: async (_opts: any, fn: () => Promise<any>) => fn()
}));

function makeResponse(status: number, body: any, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body
  };
}

describe("openai retry", () => {
  it("retries on 429 with retry-after", async () => {
    const { createLLMProvider } = await import("../src/providers/llm.js");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(makeResponse(429, {}, { "retry-after": "2", "x-request-id": "req_123" }))
      .mockResolvedValueOnce(
        makeResponse(200, { choices: [{ message: { content: "OK" } }] })
      );
    vi.stubGlobal("fetch", fetchMock as any);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const prompt = "USER_PROMPT_TEST";
    const provider = createLLMProvider({
      provider: "openai",
      apiKey: "test-key",
      baseUrl: "http://localhost",
      model: "gpt-4o-mini"
    });

    vi.useFakeTimers();
    const promise = provider.generate({ system: "sys", user: prompt });
    await vi.advanceTimersByTimeAsync(2000);
    const result = await promise;
    expect(result).toBe("OK");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const logs = logSpy.mock.calls.map((c) => c.join(" ")).join(" ");
    expect(logs).not.toContain(prompt);

    vi.useRealTimers();
    logSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
