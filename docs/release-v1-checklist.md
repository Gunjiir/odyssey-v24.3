# ODYSSEY V1 Release Checklist

## Environment
- [ ] DATABASE_URL
- [ ] REDIS_URL
- [ ] APP_BASE_URL
- [ ] PUBLIC_BASE_URL
- [ ] STRIPE_SECRET_KEY
- [ ] STRIPE_WEBHOOK_SECRET
- [ ] STRIPE_PRICE_ID (or price_data fallback enabled)
- [ ] STORAGE_PROVIDER=local|s3
- [ ] STORAGE_LOCAL_DIR (if local)
- [ ] S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_BASE_URL (if s3)
- [ ] INTERNAL_ADMIN_KEY (for internal retry/reconcile endpoints)
- [ ] PRINT_ENABLED + GELATO_* (if print enabled)
- [ ] EMAIL_FROM + SMTP_* (if smtp enabled)

## Local Run
- [ ] `npm install`
- [ ] `npx prisma generate`
- [ ] `npm run dev`
- [ ] `npm run worker`

## Typecheck + Tests
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npx vitest run`

## End-to-End Test (Dev)
- [ ] Create onboarding session + consent
- [ ] POST `/api/orders`
- [ ] POST `/api/checkout`
- [ ] Trigger `/api/webhooks/stripe` (test event) to mark paid
- [ ] Worker processes TEXT -> IMAGES -> PDF
- [ ] GET `/api/orders/:id/status` shows userMessage + progress
- [ ] Auth + download via `/api/me/orders/:id/download/:kind`

## Failure Scenarios & Recovery
- [ ] Duplicate Stripe webhook => no duplicate job (jobId = `order:{id}`)
- [ ] Image failure => placeholder used, PDF still generated
- [ ] Print failure => order DONE (digital), print status pending retry
- [ ] Internal retry: POST `/internal/orders/:id/retry`
- [ ] Internal retry print: POST `/internal/orders/:id/retry-print`
- [ ] Reconcile assets: POST `/internal/orders/:id/reconcile-assets`

## Parent-safe Status
- [ ] `/api/orders/:id/status` returns stage + progress + calm `userMessage`
- [ ] No internal error details exposed

## Data Privacy
- [ ] Logs contain orderNumber/stage only (no prompts, no child data)
- [ ] Account deletion endpoint removes assets + DB records
