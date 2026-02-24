import { describe, it, expect, vi, beforeEach } from "vitest";

const store: Array<any> = [];

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    claimToken: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: `ct_${store.length + 1}`,
          createdAt: new Date(),
          revokedAt: null,
          ...data
        };
        store.push(row);
        return row;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const now = new Date();
        return (
          store.find(
            (t) =>
              t.tokenHash === where.tokenHash &&
              t.revokedAt === null &&
              t.expiresAt > now
          ) ?? null
        );
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const token of store) {
          if (token.orderId === where.orderId && token.revokedAt === null) {
            token.revokedAt = data.revokedAt ?? new Date();
            count += 1;
          }
        }
        return { count };
      })
    }
  }
}));

const { issueForOrder, verify, revokeForOrder } = await import(
  "../src/services/claimTokenService.js"
);

describe("claimTokenService", () => {
  beforeEach(() => {
    store.length = 0;
  });

  it("issues token and verifies it", async () => {
    const { token } = await issueForOrder("order-1");
    const verified = await verify(token);
    expect(verified?.orderId).toBe("order-1");
  });

  it("expired token fails verification", async () => {
    const { token } = await issueForOrder("order-2");
    store[0].expiresAt = new Date(Date.now() - 1000);
    const verified = await verify(token);
    expect(verified).toBeNull();
  });

  it("revoked token fails verification", async () => {
    const { token } = await issueForOrder("order-3");
    await revokeForOrder("order-3");
    const verified = await verify(token);
    expect(verified).toBeNull();
  });
});
