import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryFixture } from "./fixtures/story.fixture.js";
import {
  buildAnchorTotemPlan,
  buildParentCameoPlan,
  buildSceneryPrompt,
  buildSpreadSceneryDirectives,
  containsRawEnumToken,
  getUniverseVisualProfile,
  readParentCameoSpecFromMetadata,
  readIdentitySpecFromMetadata,
  resolveCharacterIdentitySpec,
  resolveImageReferenceSpecs,
  selectPendingSpreadPages
} from "../src/domain/image/promptAdaptation.js";
import { createHash } from "node:crypto";

describe("image prompt adaptation layer", () => {
  it("keeps identity spec stable and reusable for same order", () => {
    const first = resolveCharacterIdentitySpec({
      orderId: "order-identity-1",
      input: sampleGenerationInput
    });
    const second = resolveCharacterIdentitySpec({
      orderId: "order-identity-1",
      input: sampleGenerationInput,
      existingSpec: first.spec
    });

    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(second.spec).toEqual(first.spec);

    const fromMetadata = readIdentitySpecFromMetadata({ imageIdentitySpecV2: first.spec });
    expect(fromMetadata).toEqual(first.spec);
  });

  it("resolves identity + totem once and reuses metadata for idempotence", async () => {
    const first = await resolveImageReferenceSpecs({
      orderId: "order-refspec-1",
      input: sampleGenerationInput,
      childPhotoRef: "https://assets.example/child-1.png",
      anchorPhotoRef: "https://assets.example/anchor-1.png"
    });
    const second = await resolveImageReferenceSpecs({
      orderId: "order-refspec-1",
      input: sampleGenerationInput,
      metadata: first.metadata,
      childPhotoRef: "https://assets.example/child-1.png",
      anchorPhotoRef: "https://assets.example/anchor-1.png"
    });

    expect(first.updated).toBe(true);
    expect(second.updated).toBe(false);
    expect(second.identitySpec).toEqual(first.identitySpec);
    expect(second.totemSpec).toEqual(first.totemSpec);
    expect(second.totemPlan).toEqual(first.totemPlan);
  });

  it("builds varying scenery directives while keeping universe profile and totem plan", () => {
    const story = buildStoryFixture(24, 3) as any;
    const totemPlan = buildAnchorTotemPlan({
      orderId: "order-directive-1",
      totemSpec: {
        version: "v2",
        source: { photoHash: "hash-anchor", extractedAt: "2026-01-01T00:00:00.000Z" },
        kind: "plush",
        shortName: "lapin en peluche",
        visual: {
          primaryColor: "beige",
          secondaryColor: "cream",
          shapeNotes: "rounded plush silhouette",
          distinguishing: ["small stitched seam"]
        },
        usageRules: {
          subtle: true,
          notMainFocus: true,
          illustrationOnly: true,
          avoidPhotoreal: true
        }
      }
    });
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story,
      totemSpec: {
        version: "v2",
        source: { photoHash: "hash-anchor", extractedAt: "2026-01-01T00:00:00.000Z" },
        kind: "plush",
        shortName: "lapin en peluche",
        visual: {
          primaryColor: "beige",
          secondaryColor: "cream",
          shapeNotes: "rounded plush silhouette",
          distinguishing: ["small stitched seam"]
        },
        usageRules: {
          subtle: true,
          notMainFocus: true,
          illustrationOnly: true,
          avoidPhotoreal: true
        }
      },
      totemPlan
    });

    expect(directives).toHaveLength(12);
    expect(directives[0].spreadIndex).toBe(1);
    expect(directives[9].spreadIndex).toBe(10);
    expect(directives[0].action).not.toBe(directives[9].action);
    expect(directives.some((item) => item.pace === "INTENSE")).toBe(true);
    expect(directives.some((item) => item.pace === "CALM")).toBe(true);
    const totemCount = directives.filter((item) => item.totem).length;
    expect(totemCount).toBeGreaterThanOrEqual(3);
    expect(totemCount).toBeLessThanOrEqual(4);
  });

  it("adapts prompts per provider and keeps replicate prompt tighter", () => {
    const story = buildStoryFixture(24, 3) as any;
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story
    });
    const identity = resolveCharacterIdentitySpec({
      orderId: "order-provider-1",
      input: sampleGenerationInput
    }).spec;
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);
    const directive = directives[0];

    const openai = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: identity,
      directive,
      universeProfile,
      childName: sampleGenerationInput.child.name
    });
    const replicate = buildSceneryPrompt({
      provider: "replicate",
      mode: "SCENERY",
      identitySpec: identity,
      directive,
      universeProfile,
      childName: sampleGenerationInput.child.name
    });

    expect(replicate.prompt.length).toBeLessThan(openai.prompt.length);
    expect(replicate.negativePrompt).toContain("watermark");
  });

  it("keeps prompts humanized without raw enum tokens", () => {
    const story = buildStoryFixture(24, 3) as any;
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story
    });
    const identity = resolveCharacterIdentitySpec({
      orderId: "order-humanized-1",
      input: sampleGenerationInput
    }).spec;
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);

    const prompts = [
      buildSceneryPrompt({
        provider: "openai_image",
        mode: "IDENTITY",
        identitySpec: identity,
        directive: directives[0],
        universeProfile,
        childName: sampleGenerationInput.child.name
      }).prompt,
      buildSceneryPrompt({
        provider: "replicate",
        mode: "SCENERY",
        identitySpec: identity,
        directive: directives[9],
        universeProfile,
        childName: sampleGenerationInput.child.name
      }).prompt
    ];

    for (const prompt of prompts) {
      expect(containsRawEnumToken(prompt)).toBe(false);
    }
  });

  it("includes central symbol mention for required symbol spreads", () => {
    const story = buildStoryFixture(24, 3) as any;
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story
    });
    const identity = resolveCharacterIdentitySpec({
      orderId: "order-symbol-1",
      input: sampleGenerationInput
    }).spec;
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);

    const required = directives.filter((directive) => Boolean(directive.symbol.usage));
    expect(required.length).toBeGreaterThanOrEqual(2);

    for (const directive of required) {
      const openai = buildSceneryPrompt({
        provider: "openai_image",
        mode: "SCENERY",
        identitySpec: identity,
        directive,
        universeProfile,
        childName: sampleGenerationInput.child.name
      });
      expect(openai.prompt.toLowerCase()).toContain(directive.symbol.name.toLowerCase());
    }
  });

  it("injects totem mention only for planned spreads", async () => {
    const story = buildStoryFixture(24, 3) as any;
    const resolved = await resolveImageReferenceSpecs({
      orderId: "order-totem-prompt-1",
      input: sampleGenerationInput,
      childPhotoRef: "https://assets.example/child-a.png",
      anchorPhotoRef: "https://assets.example/totem-a.png"
    });
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story,
      totemSpec: resolved.totemSpec,
      totemPlan: resolved.totemPlan
    });
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);
    const withTotem = directives.find((directive) => Boolean(directive.totem));
    const withoutTotem = directives.find((directive) => !directive.totem);
    expect(withTotem).toBeDefined();
    expect(withoutTotem).toBeDefined();

    const withPrompt = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: resolved.identitySpec,
      directive: withTotem!,
      universeProfile,
      childName: sampleGenerationInput.child.name
    }).prompt.toLowerCase();
    const withoutPrompt = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: resolved.identitySpec,
      directive: withoutTotem!,
      universeProfile,
      childName: sampleGenerationInput.child.name
    }).prompt.toLowerCase();

    expect(withPrompt).toContain(resolved.totemSpec.shortName.toLowerCase());
    expect(withoutPrompt).not.toContain(resolved.totemSpec.shortName.toLowerCase());
  });

  it("keeps parent cameo disabled when no parent photo is provided", async () => {
    const resolved = await resolveImageReferenceSpecs({
      orderId: "order-parent-off-1",
      input: sampleGenerationInput,
      childPhotoRef: "https://assets.example/child-ref.png",
      anchorPhotoRef: "https://assets.example/totem-ref.png"
    });
    expect(resolved.parentCameoSpec.enabled).toBe(false);
    expect(resolved.parentCameoSpec.placement).toHaveLength(0);
    const readFromMeta = readParentCameoSpecFromMetadata(resolved.metadata);
    expect(readFromMeta?.enabled).toBe(false);
  });

  it("plans optional parent cameo on intro/epilogue only and caps at two spreads", async () => {
    const story = buildStoryFixture(24, 3) as any;
    const resolved = await resolveImageReferenceSpecs({
      orderId: "order-parent-on-1",
      input: sampleGenerationInput,
      story,
      childPhotoRef: "https://assets.example/child-ref.png",
      anchorPhotoRef: "https://assets.example/totem-ref.png",
      parentPhotoRef: "https://assets.example/parent-ref.png"
    });
    expect(resolved.parentCameoSpec.enabled).toBe(true);
    expect(resolved.parentCameoSpec.placement.length).toBeGreaterThanOrEqual(1);
    expect(resolved.parentCameoSpec.placement.length).toBeLessThanOrEqual(2);

    const plannedSpreads = resolved.parentCameoSpec.placement.map((entry) => entry.spreadIndex);
    for (const spread of plannedSpreads) {
      expect([1, 12]).toContain(spread);
      expect(spread >= 6 && spread <= 11).toBe(false);
    }

    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story,
      totemSpec: resolved.totemSpec,
      totemPlan: resolved.totemPlan,
      parentCameoSpec: resolved.parentCameoSpec
    });
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);
    for (const directive of directives) {
      const prompt = buildSceneryPrompt({
        provider: "openai_image",
        mode: "SCENERY",
        identitySpec: resolved.identitySpec,
        directive,
        universeProfile,
        childName: sampleGenerationInput.child.name
      }).prompt.toLowerCase();
      const hasCameoPhrase = prompt.includes("parent figure appears as a soft");
      const isPlanned = plannedSpreads.includes(directive.spreadIndex);
      expect(hasCameoPhrase).toBe(isPlanned);
    }
  });

  it("buildParentCameoPlan chooses intro or epilogue only", () => {
    const story = buildStoryFixture(24, 3) as any;
    const plan = buildParentCameoPlan({
      universeId: sampleGenerationInput.narrative.universeCategory,
      story,
      frequency: "TWICE_MAX"
    });
    expect(plan.length).toBeLessThanOrEqual(2);
    for (const entry of plan) {
      expect([1, 12]).toContain(entry.spreadIndex);
      expect(["INTRO", "EPILOGUE"]).toContain(entry.mode);
    }
  });

  it("supports idempotent page selection when assets already exist", () => {
    const pages = Array.from({ length: 12 }, (_, idx) => ({ page: idx + 1 }));
    const pending = selectPendingSpreadPages(pages, [
      { page: 1, status: "OK", url: "https://img/1.png" },
      { page: 2, status: "FALLBACK", url: "https://img/2.png" },
      { page: 3, status: "ERROR", url: "" }
    ]);
    expect(pending.find((page) => page.page === 1)).toBeUndefined();
    expect(pending.find((page) => page.page === 2)).toBeUndefined();
    expect(pending.find((page) => page.page === 3)).toBeDefined();
  });

  it("keeps directive-derived prompts deterministic and appends avoid tokens", () => {
    const story = buildStoryFixture(24, 3) as any;
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story
    });
    const identity = resolveCharacterIdentitySpec({
      orderId: "order-canonical-prompt-1",
      input: sampleGenerationInput
    }).spec;
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);
    const canonicalDirective = {
      spread: 1,
      subject: "Lina and Orel",
      setting: "mossy forest path with luminous ferns and layered roots",
      visible_action: "Lina lifts the lantern and studies the next marker with Orel beside her",
      visible_emotion: "steady shoulders, focused eyes, slower breath",
      required_props: ["Lina", "Orel", "light lantern"],
      continuity: {
        hero_markers: "blue aura accents, spiral star motif",
        recurring_object: "lantern-like trail marker"
      },
      composition: "medium-wide travel framing with readable landmarks",
      lighting: "cool filtered canopy light with soft highlights",
      palette_words: ["moss", "teal", "blue", "silver"],
      avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
    } as const;

    const first = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: identity,
      directive: directives[0],
      imageDirective: canonicalDirective,
      universeProfile,
      childName: sampleGenerationInput.child.name
    });
    const second = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: identity,
      directive: directives[0],
      imageDirective: canonicalDirective,
      universeProfile,
      childName: sampleGenerationInput.child.name
    });

    expect(first.prompt).toBe(second.prompt);
    expect(createHash("sha256").update(first.prompt).digest("hex")).toBe(
      createHash("sha256").update(second.prompt).digest("hex")
    );
    expect(first.prompt.toLowerCase()).toContain("castle");
    expect(first.prompt.toLowerCase()).toContain("spaceship");
    expect(first.prompt.toLowerCase()).toContain("lina and orel");
  });
});
