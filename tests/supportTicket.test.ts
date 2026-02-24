process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

import { describe, it, expect } from "vitest";

describe("support ticket", () => {
  it("validates schema", async () => {
    const { supportTicketSchema } = await import("../src/services/supportTicket.js");
    const parsed = supportTicketSchema.safeParse({
      email: "parent@example.com",
      message: "Besoin d'aide.",
      orderNumber: "ODY-000123",
      locale: "fr"
    });
    expect(parsed.success).toBe(true);
  });

  it("sends support + ack emails", async () => {
    const { sendSupportTicket } = await import("../src/services/supportTicket.js");
    const calls: Array<{ to: string; subject: string; text: string }> = [];
    const provider = {
      send: async (params: { to: string; subject: string; text: string }) => {
        calls.push(params);
        return { messageId: "mock-id" };
      }
    };
    const result = await sendSupportTicket({
      payload: {
        email: "parent@example.com",
        message: "Besoin d'aide.",
        orderNumber: "ODY-000123",
        locale: "fr"
      },
      inboxEmail: "support@example.com",
      provider
    });
    expect(result.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[0].to).toBe("support@example.com");
    expect(calls[1].to).toBe("parent@example.com");
  });
});
