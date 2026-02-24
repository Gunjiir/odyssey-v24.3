# Gelato Audit (A4 Book + A5 Workbook)

Date: 2026-02-18

## Checklist

- [x] A) Gelato credentials are defined in env surface and validated.
  - `src/infra/env.ts`
  - `.env.example`
  - `docs/env.backend.example`

- [x] B) Gelato receives external PDF URLs (never local filesystem paths).
  - URL validation and localhost guard in production:
    - `src/providers/print/integrations/gelato/catalog.ts`
  - Signed URL/public URL resolution for print payload:
    - `src/providers/print/print.ts`

- [x] C) Product UID mapping is explicit for A4 book + A5 workbook (+ pack path).
  - `src/providers/print/integrations/gelato/catalog.ts`
  - `src/domain/pdf/spec.ts`

- [x] D) Create-order idempotence is enforced.
  - Skip submission when a Gelato order id already exists for the order:
    - `src/providers/print/print.ts`
  - Stable provider idempotency key header:
    - `src/providers/print/print.ts`
    - `src/providers/print/integrations/gelato/client.ts`

- [x] E) Webhook security + status mapping + timestamps are implemented.
  - Signature verification (fail-closed `401` on invalid signature):
    - `src/api/routes/webhooks_gelato.ts`
  - Status mapping and event dedupe by event id/hash:
    - `src/api/routes/webhooks_gelato.ts`
  - Persist `lastStatus`, `lastEventAt`, `lastEventType`, `lastWebhookAt`, bounded events:
    - `src/api/routes/webhooks_gelato.ts`

- [x] F) Retries/timeouts are bounded and safe.
  - Request timeout clamped to 30-60s.
  - Retry exactly once on network/timeout/5xx only.
  - No retry for 4xx.
  - `src/providers/print/integrations/gelato/client.ts`

- [x] G) Operational metadata is persisted for debugging.
  - `gelatoOrderId`, `gelatoStatus`, `gelatoCreatedAt`, `lastStatus`, `lastEventAt`,
    `printFiles`, `lastGelatoResponse`:
    - `src/providers/print/print.ts`
    - `src/api/routes/webhooks_gelato.ts`

## Print-Ready PDF Verification

- Book interior spec: trim `210x297mm`, bleed `3mm` => document `216x303mm`.
- Workbook interior spec: trim `148x210mm`, bleed `3mm` => document `154x216mm`.
- Safe margins are encoded in templates/spec.
- Full-bleed image behavior is enforced in templates (`object-fit: cover`) and PDFKit fallback renderer.

References:
- `src/domain/pdf/spec.ts`
- `src/pdf/pdfGenerator.ts`
- `src/pdf/templates/bookA5.ts`
- `src/pdf/templates/activityA4.ts`
- `src/providers/pdf.ts`

## Stuck Detection

- Worker now runs periodic stuck-order sweep for Gelato submissions lacking webhook progress.
- Flags metadata and links for operator visibility without duplicating provider orders.

References:
- `src/providers/print/print.ts`
- `src/orchestration/worker/index.ts`
