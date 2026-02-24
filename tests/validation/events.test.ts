import { describe, expect, it } from "vitest";
import { eventInputSchema } from "../../src/domain/validation/events.js";

describe("eventInputSchema", () => {
  it("accepts a valid experience_mode_selected event", () => {
    const parsed = eventInputSchema.safeParse({
      event_type: "experience_mode_selected",
      scene_id: "landing",
      payload: { experience_mode: "EXPRESS" }
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects missing payload", () => {
    const parsed = eventInputSchema.safeParse({
      event_type: "experience_mode_selected",
      scene_id: "landing"
    });
    expect(parsed.success).toBe(false);
  });
});

