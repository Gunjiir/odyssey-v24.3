# Odyssey2 Test Harness

Backend + worker + web app to generate personalized kids stories/workbooks, handle checkout, and optionally print via Gelato.

## Architecture
- `src/` Fastify API + worker (BullMQ/Redis) + Prisma/Postgres
- `web/` Next.js frontend (onboarding flow + workbook)
- `prisma/` DB schema + migrations

## Quickstart (local)
1) Copy `.env.example` → `.env` and set values.
2) Install deps: `npm install`
3) DB migrate: `npx prisma migrate dev`
4) Run backend + worker:
   - `npm run dev`
   - `npm run worker`
5) Frontend (workbook flow):
   - `cd web`
   - `npm run dev`
   - Set `NEXT_PUBLIC_API_BASE_URL` to your backend URL

## No-keys validation (local)
Requirements:
- Postgres running (set `DATABASE_URL`)
- Redis running (set `REDIS_URL`)
- `CLAIM_SESSION_SECRET` (any non-empty value)

Run the full no-keys suite:
- `npm run odyssey:check`

Notes:
- The suite sets `FLOW_TEST_MODE=true` for mock providers (no external keys).
- To enable real providers later, set `LLM_PROVIDER=openai` + `OPENAI_API_KEY`, choose `IMAGE_PROVIDER` + keys,
  and set `PRINT_ENABLED=true` with Gelato credentials if you need printing.

## Common scripts
- `npm run dev` API server
- `npm run worker` background worker
- `npm run smoke` basic backend checks
- `npm run e2e:order -- <sessionId>` end-to-end order flow
- `npm run test` unit tests (Vitest)

## Docs
- Image pipeline: `README-image-generation.md`
- Print flow: `README-print.md`
- Local testing: `README-testing-local.md`

## Notes
- Dev endpoints require `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true`.
- By default, image + email providers are mocked.

## QA checklist (pre-ship)
- [ ] `npm run test` passes
- [ ] GenerationInput validation rejects invalid enums
- [ ] Story prompt compiles and includes PEGI level
- [ ] Image prompts compile for all pages and include “NO TEXT, NO LETTERS, NO NUMBERS”
- [ ] Workbook prompt compiles and includes print-safe constraints
