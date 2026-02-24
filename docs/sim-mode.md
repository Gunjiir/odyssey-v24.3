# ODYSSEY Simulation Mode (local/dev only)

Simulation mode runs the full flow locally without external providers:
personalization → “payment” → generation → PDFs → dashboard + downloads.

## Env flags

Set these in `.env` (or via your shell):

```
ODYSSEY_SIM_MODE=true
ODYSSEY_SIM_SEED=odyssey
ODYSSEY_SIM_SKIP_PRINT=true
ODYSSEY_SIM_SKIP_EMAIL=true
```

Notes:
- `ODYSSEY_SIM_MODE` forces mock LLM + mock image providers.
- Print and email are skipped when the corresponding flags are true.
- Dev tools are enabled automatically in non‑production.

## Run the API + worker

```
npm run dev
npm run worker
```

## Run the full flow script

```
node --env-file .env --import tsx scripts/simulateFlow.ts
```

Expected output:
- Order created
- Marked paid (simulated)
- Worker completed
- PDFs generated
- Downloads OK

## Dev‑only “payment” endpoint

```
POST /api/dev/orders/:id/mark-paid
```

Enabled only when `ODYSSEY_SIM_MODE=true` and `NODE_ENV!=production`.
