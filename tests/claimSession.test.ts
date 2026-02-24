import { describe, it, expect, vi } from "vitest";

vi.mock("../src/infra/env.js", () => ({
  env: {
    CLAIM_SESSION_SECRET: "test-claim-secret"
  }
}));

const { createClaimSession, verifyClaimSession } = await import(
  "../src/services/claimSession.js"
);

describe("claimSession", () => {
  it("signs and verifies a valid session", () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const token = createClaimSession("order-123", expiresAt);
    const verified = verifyClaimSession(token);
    expect(verified?.orderId).toBe("order-123");
  });

  it("rejects expired session", () => {
    const expiresAt = new Date(Date.now() - 1_000);
    const token = createClaimSession("order-expired", expiresAt);
    const verified = verifyClaimSession(token);
    expect(verified).toBeNull();
  });

  it("rejects tampered signature", () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const token = createClaimSession("order-tamper", expiresAt);
    const [encoded] = token.split(".");
    const tampered = `${encoded}.bad-signature`;
    const verified = verifyClaimSession(tampered);
    expect(verified).toBeNull();
  });
});
