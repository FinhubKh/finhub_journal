# Finhub Desk

Trading journal for MT4/MT5 traders. React 19 + Vite frontend, Supabase for auth and data, Vercel serverless functions for the API.

## Hosts
- **Finhub Desk (traders):** `https://desk.finhubkh.com` (old `journal.finhubkh.com` stays allowed and should redirect here)
- **Admin console:** `https://admin.finhubkh.com` (same Vercel project + build; host-based routing)

### Attach `admin.finhubkh.com` (one-time)
1. Vercel → journal project → **Domains** → add `admin.finhubkh.com`
2. DNS (Cloudflare or your registrar): CNAME `admin` → the Vercel target shown in the Domains UI (or A/ALIAS as Vercel instructs)
3. Cloudflare Turnstile dashboard: allow hostname `admin.finhubkh.com` (also listed in `TURNSTILE_HOSTNAMES`)
4. Deploy once so CORS includes `https://admin.finhubkh.com`

Local: journal + admin both work on `localhost`. Force admin-only routes with `?adminHost=1` (persists for the tab via sessionStorage). Clear with `?adminHost=0`.

## Run
```bash
cp .env.example .env   # fill in Supabase + API keys
npm install
npm run dev            # Vite dev server (AI and bridge APIs are served by Vite plugins)
npm run api:dev        # optional: standalone local API server on :8787
```

## Scripts
- `npm test` — Vitest unit tests
- `npm run lint` — oxlint
- `npm run build` — production build to `dist/`
- `npm run db:check` — verify database tables exist
- `npm run functions:deploy` — deploy Supabase edge functions
- `npm run ea:config` / `npm run ea:compile` — regenerate the MT5 EA config

## Structure
- `src/pages/` — routed pages (dashboard, journal, calendar, backtests, compounding, leaderboard, admin, public share)
- `src/components/` — UI grouped by feature
- `src/api/` — Supabase REST and backend API clients
- `src/lib/` — pure logic (stats, formatting, SIAC eligibility, MT5 report parsing) with colocated tests
- `src/context/` — auth, app data, theme, dialogs, trade modal
- `api/` — Vercel serverless entry points (EA sync, MT5 bridge, AI advisor)
- `backend/api/` — request handlers shared by `api/`, the Vite dev plugins, and `npm run api:dev`
- `backend/migrations/` — dated SQL migrations
- `backend/ea/` — MT4/MT5 Expert Advisors
- `supabase/functions/` — Supabase edge functions (`sync-trades`, `embed`)
