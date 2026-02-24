# Odyssey Runbook

## Payment Succeeded But No PDF
1. Confirm Stripe event received in logs and /internal/metrics counters.
2. Check order status in DB is PAID or GENERATING.
3. If status is PAID and no job exists, enqueue a retry via /internal/orders/:orderNumber/retry.
4. Verify storage bucket has PDF artifacts under `orders/{orderId}/pdf/`.
5. If artifacts exist but download fails, test /api/download with auth or claim.

## Webhook Failing
1. Verify Stripe webhook secret configured and correct.
2. Check /internal/metrics window for webhook_invalid_signature spikes.
3. Ensure IP allowlist and rate limits are not blocking Stripe IPs.
4. Replay a test event from Stripe dashboard.

## Worker Stuck
1. Check queue counts in /api/admin/queue (devtools) or /api/dev/health.
2. If a job is stuck, retry via /internal/orders/:orderNumber/retry.
3. Confirm worker concurrency and Redis connectivity.

## Provider Quota 429
1. Check /internal/metrics window for provider_429_count spikes.
2. Reduce concurrency using `WORKER_CONCURRENCY` or `PROVIDER_MAX_INFLIGHT`.
3. Allow circuit breaker cooldown to expire before retrying.

## LLM Structured Output Failures
1. Check /internal/metrics for `llm_refusal` and `worker_step_fail{code=LLM_REFUSAL}`.
2. Verify OpenAI model supports Structured Outputs (`LLM_USE_STRUCTURED_OUTPUTS=true`).
3. Re-run the order once the refusal cause is resolved.

## Download Complaints
1. Verify claim or auth access is valid.
2. Regenerate signed URLs by hitting /api/download.
3. Ensure presigned URLs use the S3/R2 endpoint (not a custom domain).
4. Check rate limits for download spikes and adjust if necessary.

## Refund Request
1. Verify orderNumber and status.
2. Record the refund reason and Stripe refund ID.
3. Invalidate claim tokens if required and update internal notes.
