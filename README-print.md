# Print V1 (Gelato)

This repo supports a minimal Print-on-Demand flow using Gelato.

## Enable print in dev

1) Add env vars in `.env`:
- `PRINT_ENABLED=true`
- `PUBLIC_BASE_URL=http://localhost:3000`
- `GELATO_API_KEY=...` (required in production; optional in dev)
- `GELATO_BOOK_PRODUCT_UID=...`
- `GELATO_WORKBOOK_PRODUCT_UID=...`
- `SUPPORT_EMAIL=...`

If `NODE_ENV=development`, a fake Gelato client is used by default.

## Product UID mapping

Gelato product UIDs are configured via:
- `GELATO_BOOK_PRODUCT_UID`
- `GELATO_WORKBOOK_PRODUCT_UID`

Find these in the Gelato dashboard product catalog.

## PDF/X validation (best effort)

The worker attempts to inspect PDF/X markers and can optionally convert to PDF/X-4 if Ghostscript is installed.

Optional conversion:
- Install Ghostscript and ensure `gs` is available on PATH.
- The worker will attempt to convert to PDF/X-4 and use the converted file for Gelato.

## Webhook simulation (dev)

Use the helper script to simulate Gelato status updates:

```powershell
node --import tsx scripts/gelato_webhook_sim.ts <orderId>
```

This posts `IN_PRODUCTION -> SHIPPED -> DELIVERED` to `/api/webhooks/gelato`.

## Print smoke test

```powershell
node --import tsx scripts/print_smoke.ts
```

If `STRIPE_SECRET_KEY` is not configured, the script validates the checkout schema and exits.

## Print checklist

- PDFs are generated with safe margins and a QR page.
- Worker checks PDF/X markers (best effort).
- Print submission is idempotent: only one Gelato order per Order.
- Gelato webhook updates `printStatus` and tracking.
