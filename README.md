# Milo

A labelled demo of a going-out guide for Indian cities: movies, events, dining, stores and streaming,
a 3D concert venue, group plans and a demo checkout. Listings, inventory, payments and refunds are
simulated; nothing is charged and no tickets are real.

## Stack

- TanStack Start (React 19, TanStack Router, server functions and `/api` routes), built with Vite
- Tailwind CSS v4 (`src/styles.css`), Lightning CSS
- Nitro for the server build (`NITRO_PRESET` picks the target; `node-server` when unset)
- Supabase for sign-in and data (`@supabase/supabase-js`)
- three.js with React Three Fiber for the venue views

## Run it

```sh
bun install
cp .env.example .env   # then fill in the values
bun run dev            # http://localhost:8080
bun run test           # rule tests
bun run build          # writes .output/
node --env-file=.env .output/server/index.mjs
```

## Configuration

| Name | Where | Secret | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | browser, fixed at build time | no | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | browser, fixed at build time | no | Publishable (anon) key |
| `SUPABASE_URL` | server, at run time | no | Same project; falls back to the public value |
| `SUPABASE_PUBLISHABLE_KEY` | server, at run time | no | Used to verify callers' access tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | server, at run time | **yes** | Orders, bookings and Plans rules; bypasses row-level rules |

The service role key is read only in `src/supabase/admin.server.ts`, which the build refuses to
include in browser code. Keep it in the host's secret store.

Supabase sign-in settings to match on your own project: email and password sign-in, and your site's
address in the allowed redirect URLs (password reset returns to `/reset-password`).

## Database

`drizzle/migrations/` holds the schema, row-level rules, grants and the server-only database
functions as plain SQL files, numbered in the order they were applied. To set up a Supabase project
of your own, run them in that order, for example `psql "$DATABASE_URL" -f drizzle/migrations/0000_*.sql`
and so on. `src/integrations/supabase/types.ts` is generated from the schema
(`supabase gen types typescript`). Existing accounts and rows are not part of the repository and
have to be exported from the current backend separately.

## Layout

- `src/routes/` pages and `/api` routes; `src/lib/*.functions.ts` server functions
- `src/supabase/` Supabase clients and the sign-in middleware
- `src/catalog/`, `src/sim/`, `src/venue/` pricing, demand, travel and venue rules as plain TypeScript
- `src/assets/` the listing artwork, bundled with the app
- `scripts/community-db-check.ts` server rule checks for Plans (needs the server variables)
