# ODYSSEY V1 — Local Run

## Prérequis
- Node.js 20+
- Postgres
- Redis

## Variables d’environnement (backend)
- Copier `.env.example` -> `.env`
- Vérifier:
  - `DATABASE_URL`
  - `REDIS_URL`
  - `PORT` (backend)
  - `ODYSSEY_SIM_MODE=true`

## Variables d’environnement (web)
- Copier `web/.env.example` -> `web/.env.local`
- Vérifier:
  - `BACKEND_API_BASE_URL=http://localhost:3001`

## Lancement rapide
```bash
npm run dev:up
```

## Smoke test (SIM MODE)
```bash
npm run dev:smoke
```

## Arrêt
```bash
npm run dev:down
```

## Reset (DEV uniquement)
```bash
npm run dev:reset
```

## Endpoints utiles
- Web: http://localhost:3000
- API: http://localhost:3001
- Health: http://localhost:3001/healthz