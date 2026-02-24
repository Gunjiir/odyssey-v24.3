import { describe, expect, it } from "vitest";
import {
  buildRedirectUrl,
  issueRedirectToken,
  verifyRedirectToken
} from "../src/services/redirectTokenService.js";

describe("redirect token service", () => {
  it("signs and verifies token payload", () => {
    const token = issueRedirectToken({ orderId: "order_123" });
    const verified = verifyRedirectToken(token);
    expect(verified).toEqual(
      expect.objectContaining({
        orderId: "order_123"
      })
    );
  });

  it("rejects tampered tokens", () => {
    const token = issueRedirectToken({ orderId: "order_123" });
    const tampered = `${token.slice(0, -2)}aa`;
    expect(verifyRedirectToken(tampered)).toBeNull();
  });

  it("builds /r redirect URL", () => {
    const token = issueRedirectToken({ orderId: "order_123" });
    const url = buildRedirectUrl(token);
    expect(url).toMatch(/\/r\//);
  });
});
