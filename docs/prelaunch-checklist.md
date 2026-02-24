# Odyssey Prelaunch Checklist

1. `npm run build` passes.
2. `npm test` passes.
3. `npm run smoke:claim` passes.
4. `npm run smoke:download` passes.
5. Stripe webhook test event returns 200 and marks order PAID.
6. Download endpoint returns 302 signed URL in production config.
7. Dashboard shows no public storage URLs.
8. Email provider sends a ready email (or mock logs in DEV_SIM).
9. /api/health returns OK for DB, Redis, storage.
10. ALERT_EMAIL receives a test alert from /internal/alerts/test.
