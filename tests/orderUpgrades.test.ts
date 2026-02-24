import { describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

const {
  getAvailableUpgrades,
  getOrderEntitlements,
  UPGRADE_PRICING_CENTS
} = await import("../src/services/orderUpgrades.js");

describe("order upgrades", () => {
  it("offers book print upgrade for book PDF orders", () => {
    const order = {
      productType: "BOOK",
      printIncluded: false,
      metadata: null
    };
    const entitlements = getOrderEntitlements(order);
    const upgrades = getAvailableUpgrades(entitlements);
    const addPrint = upgrades.find((u) => u.upgradeCode === "ADD_BOOK_PRINT");
    expect(addPrint?.deltaPriceCents).toBe(
      UPGRADE_PRICING_CENTS.bookPrint - UPGRADE_PRICING_CENTS.bookPdf
    );
  });

  it("offers workbook print upgrade when pack lacks workbook print", () => {
    const order = {
      productType: "PACK",
      printIncluded: true,
      metadata: {
        entitlements: {
          hasBookPdf: true,
          hasBookPrint: true,
          hasWorkbookPdf: true,
          hasWorkbookPrint: false,
          hasCorrectionsPdf: true
        }
      }
    };
    const entitlements = getOrderEntitlements(order);
    const upgrades = getAvailableUpgrades(entitlements);
    const workbookPrint = upgrades.find((u) => u.upgradeCode === "ADD_WORKBOOK_PRINT");
    expect(workbookPrint?.deltaPriceCents).toBe(
      UPGRADE_PRICING_CENTS.premiumPack - UPGRADE_PRICING_CENTS.packPrintBookWorkbookPdf
    );
  });

  it("never returns negative delta prices", () => {
    const order = {
      productType: "PACK",
      printIncluded: true,
      metadata: {
        entitlements: {
          hasBookPdf: true,
          hasBookPrint: true,
          hasWorkbookPdf: true,
          hasWorkbookPrint: true,
          hasCorrectionsPdf: true
        }
      }
    };
    const entitlements = getOrderEntitlements(order);
    const upgrades = getAvailableUpgrades(entitlements);
    for (const upgrade of upgrades) {
      expect(upgrade.deltaPriceCents).toBeGreaterThanOrEqual(0);
    }
  });
});
