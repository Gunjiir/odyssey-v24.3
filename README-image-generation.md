# Image Generation (V1)

This repository supports a provider-agnostic image pipeline via `ImageGenerator`.

## Providers

- `IMAGE_PROVIDER=mock`
  - Default for local/dev.
  - No external API call.
  - Returns deterministic `mock://...` image URLs.
- `IMAGE_PROVIDER=replicate` or `IMAGE_PROVIDER=sd_replicate`
  - Uses Replicate HTTP API.
  - Uses:
    - `REPLICATE_MODEL_IMAGE_BASE` for prompt-only generation.
    - `REPLICATE_MODEL_IMAGE_REF` when a child reference photo exists.
- `IMAGE_PROVIDER=hf` or `IMAGE_PROVIDER=sd_hf`
  - Uses existing Hugging Face adapter.

## Required env vars (Replicate)

- `REPLICATE_API_TOKEN`
- `REPLICATE_MODEL_IMAGE_BASE` (fallback: `REPLICATE_MODEL`)
- `REPLICATE_MODEL_IMAGE_REF` (fallback: `REPLICATE_MODEL`)

Optional:

- `IMAGE_REFERENCE_STRENGTH` (default `0.7`)
- `IMAGE_PROVIDER_MAPPING_JSON` (for model-specific input key overrides)

## Prompt templates

- Scene prompt template: `src/prompts/image.prompt.v1.ts`
- Prompt rendering is done through `buildPrompt(...)` with strict variable substitution.
- Worker does not hardcode narrative text.

## Dev test (mock)

1. Set:
   - `IMAGE_PROVIDER=mock`
2. Run:
   - `npm run worker`
   - `npm run e2e:order -- <sessionId>`
3. Check order payload:
   - `imageResultsJson` contains generated page entries with `mock://...` URLs.

## Notes

- Image jobs are idempotent per page: already generated pages are skipped on retry.
- Page-level failures are stored per page (`status=ERROR`) without aborting the entire order.
- Stable error codes:
  - `IMG_PROVIDER_TIMEOUT`
  - `IMG_PROVIDER_RATE_LIMIT`
  - `IMG_PROVIDER_BAD_INPUT`
  - `IMG_PROVIDER_UNKNOWN`

