# Testing locally

## Prerequisites
- Node.js 18+
- Postgres running (DATABASE_URL in .env)
- Redis running (REDIS_URL in .env)

## Setup
1) Copy `.env.example` to `.env` and update values.
2) Install deps:
   - `npm install`
3) Init DB:
   - `npx prisma migrate dev`

## Run backend + worker
- Backend: `npm run dev`
- Worker: `npm run worker`

## Level 1 (backend only)
- `npm run smoke`
- `npm run onboarding:seed`
- Use returned sessionId:
  - `npm run e2e:order -- <sessionId>`

## Level 2 (UI with dev tools)
- Set `NEXT_PUBLIC_DEV_TOOLS=true` in frontend `.env`.
- Show sessionId badge, "Simuler paiement" button calling `/api/dev/mark-paid`, and a debug panel.

## Workbook quickstart (WORKBOOK)
1) Start backend + worker as usual.
2) Frontend:
   - `cd web`
   - `npm run dev`
3) Open `http://localhost:3000/workbook`.
4) Pick Express or Adventure, fill the parent form, then click "Simuler paiement".
5) Watch `/workbook/generate` -> `/workbook/result`.

### Workbook env
- `ENABLE_WORKBOOK_IMAGES=false` (default)
- If enabled, the worker will also generate page images using the ImageProvider.

## Level 3 (Stripe test mode)
- Use Stripe CLI to forward webhooks locally:
  - `stripe listen --forward-to localhost:3000/api/webhooks/stripe`
- Create test checkout flow and call `/api/checkout`.
- Replace mock with real Stripe checkout + webhook handling.

## Notes
- DEV endpoints only work when `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true`.
- `/api/dev/reset` can wipe a session/order for clean runs.

## Images (optional)
By default the image generator is mocked. To enable Stable Diffusion via Replicate:
- `IMAGE_PROVIDER=sd_replicate`
- `REPLICATE_API_TOKEN=...`
- `REPLICATE_MODEL=...` (use a Replicate model that supports IP-Adapter / FaceID inputs)
- optional: `IMAGE_PROVIDER_MAPPING_JSON` to override input keys
