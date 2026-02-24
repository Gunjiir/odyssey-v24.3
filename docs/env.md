# Environment Variables (ODYSSEY)

## Core
- `DATABASE_URL` Postgres connection string.
- `REDIS_URL` Redis connection string (BullMQ + metrics).
- `CLAIM_SESSION_SECRET` HMAC secret for claim sessions.
- `SUPPORT_EMAIL` Support contact email.
- `SEED_SALT` Salt used for deterministic narrative variation (set non-default in production).
- `VARIATION_FINGERPRINT_WINDOW` Number of recent fingerprints used to avoid repetition (default 200).

## Frontend
- `NEXT_PUBLIC_SITE_URL` Base public site URL used for SEO links and sitemap.

## LLM (Text)
- `OPENAI_API_KEY` OpenAI API key.
- `OPENAI_MODEL_TEXT` Text model override (falls back to `OPENAI_MODEL`).
- `OPENAI_MODEL` Default text model (legacy name).
- `OPENAI_BASE_URL` OpenAI base URL (default `https://api.openai.com`).
- `LLM_USE_STRUCTURED_OUTPUTS` Enable JSON schema Structured Outputs.

## Images
- `OPENAI_MODEL_IMAGE` OpenAI image model (maps to `OPENAI_IMAGE_MODEL` in code).
- `OPENAI_IMAGE_MODEL` Image model used by the OpenAI image provider.
- `OPENAI_IMAGE_QUALITY` Optional image quality.
- `IMAGE_PROVIDER` `mock | openai_image | dalle | sd_replicate | sd_hf | replicate | hf`.
- `IMAGE_CONCURRENCY` Max in-flight image provider calls (global).
- `IMAGE_CIRCUIT_429_THRESHOLD` 429s within 5 min before opening circuit.
- `IMAGE_CIRCUIT_PAUSE_SEC` Circuit open duration in seconds (image backpressure).

## Storage (R2/S3)
- `STORAGE_PROVIDER` `local | s3`.
- `S3_ENDPOINT` R2/S3 endpoint (used for signing).
- `S3_REGION` Region (R2 uses `auto`).
- `S3_BUCKET` Bucket name.
- `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` Access keys.
- `S3_FORCE_PATH_STYLE` `true` for R2.
- `S3_PUBLIC_BASE_URL` Public base URL for non-signed access.
- `USE_SIGNED_URLS` `true` to force private downloads.
- `SIGNED_URL_TTL_SECONDS` TTL for presigned URLs.
Note: R2 uses the `S3_*` variables above (S3-compatible API).
Note: presigned URLs are generated against the S3/R2 endpoint domain (not a custom domain).

## Alerts / Monitoring
- `ALERT_EMAIL` Destination for alerts.
- `METRICS_BACKEND` `redis | db`.

## Workers / Rate Limits
- `TEXT_RATE_LIMIT_MAX` Max text jobs per window (BullMQ limiter).
- `TEXT_RATE_LIMIT_WINDOW_MS` Window size for text limiter in ms.

## Dev / E2E
- `ODYSSEY_DEV_SECRET` Required header `X-ODYSSEY-DEV-SECRET` for dev endpoints.
- `ODYSSEY_E2E_MODE` Enables E2E/dev simulation flags (non-production only).
