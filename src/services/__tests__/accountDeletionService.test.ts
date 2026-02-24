import { describe, expect, it, vi } from "vitest";
import { deleteAccountAndData } from "../accountDeletionService.js";

vi.mock("../../infra/prisma.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(), deleteMany: vi.fn() },
    order: { findMany: vi.fn(), deleteMany: vi.fn() },
    generationArtifact: { deleteMany: vi.fn() },
    artifact: { deleteMany: vi.fn(), findFirst: vi.fn() },
    generationRun: { deleteMany: vi.fn() },
    generationJob: { deleteMany: vi.fn() },
    printOrder: { deleteMany: vi.fn() },
    dashboardLink: { deleteMany: vi.fn() },
    authSession: { deleteMany: vi.fn() },
    asset: { findUnique: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() },
    onboardingEvent: { deleteMany: vi.fn() },
    onboardingSession: { deleteMany: vi.fn() },
    shippingAddress: { deleteMany: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn({}))
  }
}));

vi.mock("../../providers/storageCleanup.js", () => ({
  deleteStorageKey: vi.fn(async () => {})
}));

describe("deleteAccountAndData", () => {
  it("handles missing user idempotently", async () => {
    const { prisma } = await import("../../infra/prisma.js");
    (prisma.user.findUnique as any).mockResolvedValue(null);
    const result = await deleteAccountAndData("u1");
    expect(result.ordersDeleted).toBe(0);
  });
});
