# ODYSSEY E2E Flow

## Endpoints Used
- Create onboarding session: `POST /api/onboarding/start`
- Record consent: `POST /api/consent`
- Create order: `POST /api/orders` (alias: `POST /api/orders/create`)
- Simulate payment: `POST /api/dev/simulate-payment` (DEV/E2E only)
- Dev endpoints require `X-ODYSSEY-DEV-SECRET`
- Worker processor: `src/orchestration/worker/index.ts`
- Claim session (cookie): `POST /api/claim/session`
- Order status: `GET /api/orders/:orderNumber/status`
- Dashboard (claim): `GET /api/dashboard`
- Downloads: `GET /api/download/:orderNumber/:kind`

## Required Env Vars
- `DATABASE_URL`
- `REDIS_URL`
- `CLAIM_SESSION_SECRET`
- `ODYSSEY_DEV_SECRET` (used for `X-ODYSSEY-DEV-SECRET`)
- `ODYSSEY_E2E_MODE=true`
- `ODYSSEY_SIM_MODE=true`
- `AI_SIM_MODE=true`
- `APP_BASE_URL` (defaults to `http://localhost:3001`)
- `PUBLIC_BASE_URL` (optional)

## Commands
1. `npm run e2e:up`
2. `npm run dev` (API)
3. `npm run e2e:flow`

The harness spawns a local worker process automatically. Run `npm run worker` separately only if you want to keep a standalone worker running.

## Expected Output
- PASS line
- orderNumber
- dashboard URL

## Checks
- 404 on create order: verify `POST /api/orders` or alias `POST /api/orders/create`.
- Redis missing: check `REDIS_URL` and container status.
- DB missing: check `DATABASE_URL` and migrations.
- Stuck in QUEUED: ensure worker running and Redis reachable.
