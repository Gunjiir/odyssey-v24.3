async function main() {
  process.env.ODYSSEY_SIM_MODE = "true";
  process.env.LLM_PROVIDER = "mock";
  process.env.LLM_USE_STRUCTURED_OUTPUTS = "false";
  process.env.STORY_PROMPT_VERSION = "v2";
  process.env.NODE_ENV = process.env.NODE_ENV ?? "development";
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgres://dev/db";
  process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

  const { sampleGenerationInput } = await import(
    "../tests/fixtures/generationInput.fixture.js"
  );
  const { generateStory } = await import("../src/domain/generation/flowA_story.js");
  const { createStoryOutputSchema } = await import(
    "../src/domain/generation/storyOutput.schema.js"
  );
  const { normalizeStoryOutput } = await import(
    "../src/domain/generation/normalizeStoryOutput.js"
  );
  const { checkStoryInvariants } = await import(
    "../src/domain/generation/storyInvariants.js"
  );

  const input = sampleGenerationInput;
  const story = await generateStory({ generationInput: input });

  const schema = createStoryOutputSchema({
    totalPages: input.book.totalPages,
    climaxPagesCount: input.book.climaxPagesCount
  });
  schema.parse(story);
  const normalized = normalizeStoryOutput(story);
  const result = checkStoryInvariants(normalized, input);

  if (!result.ok) {
    console.error("STORY_VALIDATE_FAIL");
    for (const err of result.errors) {
      console.error(`- ${err}`);
    }
    await shutdown();
    process.exit(1);
  }
  console.log("STORY_VALIDATE_PASS");
  await shutdown();
  process.exit(0);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err ?? "unknown error");
  console.error(`STORY_VALIDATE_FAIL: ${message}`);
  shutdown()
    .catch(() => undefined)
    .finally(() => process.exit(1));
});

async function shutdown() {
  try {
    const { redis } = await import("../src/infra/redis.js");
    await redis.quit();
  } catch {
    // ignore shutdown errors
  }
}
