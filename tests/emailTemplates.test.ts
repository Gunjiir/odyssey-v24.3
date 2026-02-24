process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

import { describe, it, expect } from "vitest";
import { findForbiddenHits } from "../src/domain/safety/forbiddenTerms.js";

const templates = [
  "PDF_READY",
  "ORDER_CONFIRMED",
  "GENERATION_STARTED",
  "GENERATION_READY",
  "PRINT_STATUS_UPDATE",
  "PASSWORD_RESET",
  "ACCOUNT_DELETED",
  "SUPPORT_TICKET_ACK"
] as const;

const locales = ["fr", "en", "de", "es"] as const;

describe("email templates", () => {
  it("renders all templates in all locales", async () => {
    const { renderEmail } = await import("../src/domain/email/templates.js");
    for (const locale of locales) {
      for (const templateId of templates) {
        const { subject, text } = await renderEmail({
          templateId,
          locale,
          variables: {
            orderNumber: "ODY-000123",
            accessUrl: "https://example.com/claim/abc",
            token: "123456",
            expiresMinutes: 15,
            supportEmail: "support@example.com"
          }
        });
        expect(subject.length).toBeGreaterThan(3);
        expect(text.length).toBeGreaterThan(10);
        const hits = findForbiddenHits(`${subject} ${text}`);
        expect(hits.brandHits.length).toBe(0);
        expect(hits.healthHits.length).toBe(0);
      }
    }
  });
});
