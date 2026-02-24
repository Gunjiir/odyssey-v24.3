# ODYSSEY V1 — Production Readiness Checklist

## Configuration
- [ ] `DATABASE_URL` configurée
- [ ] `REDIS_URL` configurée
- [ ] `APP_BASE_URL` & `PUBLIC_BASE_URL` configurées
- [ ] `STORAGE_PROVIDER` configuré (S3/R2 ou local)
- [ ] `STRIPE_SECRET_KEY` & `STRIPE_WEBHOOK_SECRET` configurés
- [ ] `GELATO_API_KEY` (si impression activée)
- [ ] `EMAIL_PROVIDER` + SMTP si email réel

## Sécurité / RGPD
- [ ] Logs sans PII
- [ ] Endpoints dev désactivés en prod
- [ ] Accès PDF via endpoints sécurisés uniquement

## Pipeline
- [ ] Paiement déclenche 1 seule génération
- [ ] Idempotence OK (pas de double PDF)
- [ ] Image failures -> placeholder
- [ ] PDF toujours généré

## Observabilité
- [ ] Logs structurés (orderNumber, stage, errorCode)
- [ ] /healthz OK

## Tests
- [ ] `npm run dev:smoke` passe en local

## Storage signed URLs (recommended)
- Set `USE_SIGNED_URLS=true` in production.
- Set `SIGNED_URL_TTL_SECONDS=900` (recommended baseline).
- Ensure presigned URLs are generated against the S3/R2 endpoint domain, not a public custom asset domain.
