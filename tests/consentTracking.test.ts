import { describe, it, expect, vi, afterEach } from "vitest";
import { getAnalyticsConsent, track } from "../web/src/lib/track.js";

describe("consent tracking", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    // @ts-expect-error cleanup
    delete globalThis.window;
    // @ts-expect-error cleanup
    delete globalThis.document;
  });

  it("detects consent from cookie", () => {
    expect(getAnalyticsConsent("analytics_consent=granted")).toBe("granted");
    expect(getAnalyticsConsent("analytics_consent=denied")).toBe("denied");
    expect(getAnalyticsConsent("")).toBe("unset");
  });

  it("no-ops when consent is denied", () => {
    process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = "true";
    // @ts-expect-error set globals for test
    globalThis.document = { cookie: "analytics_consent=denied" };
    const gtag = vi.fn();
    // @ts-expect-error set globals for test
    globalThis.window = { gtag };
    track("begin_checkout", { orderNumber: "ODY-000123" });
    expect(gtag).not.toHaveBeenCalled();
  });
});
