import { prisma } from "../src/infra/prisma.js";
import { Prisma } from "@prisma/client";
import { env } from "../src/infra/env.js";
import { createImageProvider } from "../src/providers/images/factory.js";
import { ImagePromptsOutput } from "../src/domain/generation/imagePromptsOutput.schema.js";

type AssetRefs = {
  child_ref?: string;
  style_refs?: string[];
  comfort_object_ref?: string;
  pet_ref?: string;
  hero_master_ref?: string;
  hero_lora_id?: string | null;
  hero_lora_strength?: number | null;
};

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v) => typeof v === "string" && v.trim() !== "");
  }
  const single = asString(value);
  return single ? [single] : [];
}

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash % 1000000000;
}

async function main() {
  const orderId = process.argv[2];
  if (!orderId) {
    console.error("Usage: node --import tsx scripts/gen_images.ts <orderId>");
    process.exit(1);
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    console.error("Order not found");
    process.exit(1);
  }

  if (!order.imagePromptsJson) {
    console.error("Order has no imagePromptsJson. Run gen_image_prompts first.");
    process.exit(1);
  }

  const prompts = order.imagePromptsJson as unknown as ImagePromptsOutput;
  const rawAssets = (order.assetsJson ?? {}) as Record<string, unknown>;
  const assets: AssetRefs = {
    child_ref: asString(rawAssets.child_ref),
    style_refs: asStringArray(rawAssets.style_refs),
    comfort_object_ref: asString(rawAssets.comfort_object_ref),
    pet_ref: asString(rawAssets.pet_ref),
    hero_master_ref: asString(rawAssets.hero_master_ref),
    hero_lora_id: (rawAssets.hero_lora_id as string | null) ?? null,
    hero_lora_strength:
      typeof rawAssets.hero_lora_strength === "number" ? rawAssets.hero_lora_strength : null
  };

  const provider =
    env.IMAGE_PROVIDER === "replicate"
      ? "sd_replicate"
      : env.IMAGE_PROVIDER === "hf"
        ? "sd_hf"
        : env.IMAGE_PROVIDER;

  const imageProvider = createImageProvider({
    provider,
    apiKey: env.OPENAI_API_KEY,
    baseUrl: env.OPENAI_BASE_URL
  });

  if (env.ENABLE_HERO_MASTER && assets.child_ref) {
    const heroPrompt = [
      "Hero master portrait, neutral background, soft lighting",
      "NO TEXT, NO LETTERS, NO NUMBERS"
    ].join(", ");
    const heroResult = await imageProvider.generateImage({
      prompt: heroPrompt,
      references: [{ url: assets.child_ref, type: "child_ref" }],
      seed: hashSeed(`${orderId}:hero_master`),
      width: 1024,
      height: 1024,
      meta: {
        orderId,
        type: "hero_master",
        hero_lora_id: assets.hero_lora_id ?? null,
        hero_lora_strength: assets.hero_lora_strength ?? null
      }
    });
    assets.hero_master_ref = heroResult.url;
  }

  const imageResults = [];
  const pages = prompts.pages.slice(0, 2);
  for (const page of pages) {
    const refs = [];
    if (assets.hero_master_ref) refs.push({ url: assets.hero_master_ref, type: "hero_master" });
    if (assets.child_ref) refs.push({ url: assets.child_ref, type: "child_ref" });
    for (const styleRef of assets.style_refs ?? []) {
      refs.push({ url: styleRef, type: "style_ref" });
    }
    if (assets.comfort_object_ref) {
      refs.push({ url: assets.comfort_object_ref, type: "comfort_object_ref" });
    }
    if (assets.pet_ref) refs.push({ url: assets.pet_ref, type: "pet_ref" });

    const result = await imageProvider.generateImage({
      prompt: page.illustration_prompt,
      references: refs.length ? refs : undefined,
      seed: hashSeed(`${orderId}:${page.page}`),
      width: 1024,
      height: 1024,
      meta: {
        orderId,
        page: page.page,
        hero_lora_id: assets.hero_lora_id ?? null,
        hero_lora_strength: assets.hero_lora_strength ?? null
      }
    });
    imageResults.push({
      page: page.page,
      url: result.url,
      provider: result.provider,
      prompt: page.illustration_prompt,
      meta: result.meta ?? {}
    });
  }

  await prisma.order.update({
    where: { id: orderId },
    data: {
      assetsJson: { ...rawAssets, ...assets },
      imageResultsJson: imageResults as Prisma.InputJsonValue
    }
  });

  console.log("orderId:", orderId);
  console.log("images generated:", imageResults.length);
}

main()
  .catch((err) => {
    console.error("gen_images failed", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

