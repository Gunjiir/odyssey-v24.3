process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

import { describe, expect, it } from "vitest";

describe("alerting", () => {
  it("triggers alert from fail counter", async () => {
    const { shouldAlert } = await import("../src/services/alerting.js");
    const snapshot = {
      counters: [
        { metric: "worker_step_fail{step=story,code=UNKNOWN}", value: 7 },
        { metric: "provider_429{provider=openai}", value: 0 }
      ]
    };
    expect(shouldAlert(snapshot)).toBe(true);
  });

  it("email body has metrics only and no pii fields", async () => {
    const { buildEmailText } = await import("../src/services/alerting.js");
    const snapshot = {
      counters: [
        { metric: "download_error{kind=book,status=500}", value: 12 },
        { metric: "worker_step_fail{step=images,code=IMG_PROVIDER_UNKNOWN}", value: 1 }
      ]
    };
    const text = buildEmailText(snapshot);
    expect(text).toContain("download_error");
    expect(text).not.toMatch(/@/);
    expect(text).not.toContain("prompt");
    expect(text).not.toContain("story");
  });
});
