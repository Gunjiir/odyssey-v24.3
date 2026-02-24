# Deploy Staging (Cloudflare Pages + R2 + Node)

This guide sets up a **staging** environment with:
- **Frontend** on Cloudflare Pages
- **Storage** on Cloudflare R2 (S3-compatible)
- **API + Worker** on Node compute (any provider)

## 1) Cloudflare Pages (Frontend)

**Project settings**
- Root directory: `web`
- Framework preset: **Next.js**
- Build command: `npm ci && npm run build`
- Output directory: `.next`

**Required env vars**
- `NEXT_PUBLIC_API_BASE_URL=https://api-staging.your-domain.tld`
- `NEXT_PUBLIC_SUPPORT_EMAIL=support@your-domain.tld`
- `NEXT_PUBLIC_DEV_TOOLS=false`

## 2) R2 (Storage)

Create an R2 bucket and API key. Use the S3-compatible endpoint:

- `S3_ENDPOINT=https://<accountid>.r2.cloudflarestorage.com`
- `S3_REGION=auto`
- `S3_BUCKET=odyssey-staging`
- `S3_ACCESS_KEY_ID=...`
- `S3_SECRET_ACCESS_KEY=...`
- `S3_PUBLIC_BASE_URL=https://<bucket>.<accountid>.r2.dev` (or a custom domain)
- `S3_FORCE_PATH_STYLE=true` (required for R2)
- `STORAGE_PROVIDER=s3`
- `USE_SIGNED_URLS=true`
- `SIGNED_URL_TTL_SECONDS=600`

Signed downloads are served by the API (`/api/download/...`) and **redirect** to short-lived R2 signed URLs.

## 3) Database + Redis

**Neon (Postgres)**
- `DATABASE_URL=postgresql://...`

**Upstash (Redis)**
- `REDIS_URL=redis://...`

## 4) API Service (Node)

Use `.env.example` as the base and set staging values.

**Staging flags**
- `STRIPE_TEST_MODE=true`
- `EMAIL_SANDBOX=true`
- `AI_SIM_MODE=true`

**Other required**
- `NODE_ENV=production`
- `APP_BASE_URL=https://api-staging.your-domain.tld`
- `PUBLIC_BASE_URL=https://api-staging.your-domain.tld`
- `SUPPORT_EMAIL=support@your-domain.tld`
- `CLAIM_SESSION_SECRET=...`
- Stripe test keys:
  - `STRIPE_SECRET_KEY=sk_test_...`
  - `STRIPE_WEBHOOK_SECRET=whsec_...`

Start:
```
npm run dev
```
or
```
node --import tsx src/api/server.ts
```

## 5) Worker Service (Node)

Use `.env.worker.example` as the base.

Start:
```
npm run worker
```

## 6) Stripe Webhook (Test Mode)

Webhook endpoint:
```
https://api-staging.your-domain.tld/api/webhooks/stripe
```

Events:
- `checkout.session.completed`

## 7) Staging Smoke Test

Set these env vars locally (or in CI) before running:
- `STAGING_WEB_URL=https://staging.your-domain.tld`
- `STAGING_API_URL=https://api-staging.your-domain.tld`

Optional (if claim token is available):
- `STAGING_CLAIM_TOKEN=...`

Run:
```
npm run smoke:staging
```

This script:
- `GET /` (frontend)
- `POST /api/onboarding/start`
- `POST /api/consent`
- `POST /api/orders`
- optionally simulates payment in SIM mode
- `GET /api/dashboard` (accepts 401/403 if no claim)
