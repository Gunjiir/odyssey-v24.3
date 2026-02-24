# Gaps After v4 (Quick Inventory)

## LLM / Story JSON
- Story generation uses `flowA_story.ts` with OpenAI Responses Structured Outputs when `LLM_USE_STRUCTURED_OUTPUTS=true`.
- JSON schema (`storyOutput.jsonschema.ts`) is enforced with strict validation and retry/repair.
- Refusals are detected and surfaced as `LLM_REFUSAL`.

## Images
- `openai_image` provider is implemented and `dalle` is aliased to OpenAI.
- Image results now store provider and mode metadata for ops debugging.

## Downloads
- `/api/download/:orderNumber/:kind` uses short-lived presigned URLs when `USE_SIGNED_URLS=true`.
- Presign helper (`r2Presign.ts`) signs against the S3/R2 endpoint domain.
- Dashboard APIs return only internal download endpoints (no storage URLs).

## Logging / Monitoring
- Metrics can be stored in Redis or DB (`METRICS_BACKEND=redis|db`).
- Alerts include download 5xx spikes.
- Dev endpoints are gated by `ODYSSEY_DEV_SECRET` in non-prod and disabled in prod.
