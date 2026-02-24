# ODYSSEY Web

## Env
- `BACKEND_API_BASE_URL` (ex: http://localhost:3001) for Next.js API proxy
- `NEXT_PUBLIC_API_BASE_URL` (optional) direct backend calls; leave empty to use proxy

## Local dev
```bash
npm install
npm run dev
```

## Smoke check (orders proxy)
1) Run backend at `http://localhost:3001`
2) Set `BACKEND_API_BASE_URL=http://localhost:3001`
3) From the frontend, POST `/api/orders` and confirm it reaches the backend

## Deploy (Cloudflare Pages)
- Build command: `npm run build`
- Output: `.next`
- Set `NEXT_PUBLIC_API_BASE_URL`
