<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The venue is drawn with three.js (React Three Fiber) using the `3d-game` skill. Before any change to the 3D venue, its rendering or its performance, small fixes included, read that skill when it is in your skill list. Why: flicker, freezes and lag in a three.js scene have causes that the obvious fix misses.
- Venue geometry, sightlines and the walking network live in `src/venue/` and sales, fees and travel rules in `src/sim/`, as plain TypeScript with no React or three.js imports; the 3D scene, the 2D map and the panels only read them. Why: one source keeps the map, the written steps and the tests in agreement.
- Sales, parking and the venue are simulated in the browser; `src/store.ts` saves device and guest data with localStorage. Why: the app is a labelled demo with no real tickets or payments.
- Account data (bookings, passes, pass history, trip preferences) lives in Lovable Cloud and is held in memory only while signed in, never written to localStorage; `src/account/` reads it and `src/store.ts` swaps it in and out on sign-in and sign-out. Why: one person's data must not stay on a shared device.
- Bookings and passes change only through the server functions in `src/lib/account.functions.ts`, which verify the caller and call database functions reserved for the server; the browser has read-only access to those tables. Why: prices and the per-account ticket limit must not be settable from the browser.
- Discover (`/`) is the home screen and the original concert lives at `/concert`; every Discover page renders inside `Shell` from `src/components/platform/`, which never shows concert details. Why: the concert header must not stick to unrelated pages.
- Demo listings and the price, discount, limit and cancellation rules live in `src/catalog/` as plain TypeScript with no React; the pages and the server both call the same `quote` and `refundFor`. Why: the total shown and the total charged must come from one rule.
- Orders, reserved seats and gift vouchers change only through `src/lib/orders.functions.ts`, which re-prices on the server and calls database functions reserved for the server; `src/platform/` holds that account data in memory only. Why: totals, the 5-ticket limit and duplicate confirmations must not be decidable in the browser.
- The browser writes only saved items, reviews and support requests, with plain insert, update of the granted columns, or delete, never an upsert that rewrites key columns. Why: those tables grant column-level updates only.
- Saved-list changes go through `writeSaved` (requests the browser finishes after a reload) and `commit` in `src/platform/store.ts`: the list changes only once the write is confirmed, one write per listing at a time, and results from before a sign-out or account switch are dropped. Why: a heart must never show a save that was not stored, or one account's pending save to another.
- Colours, type and radii come from the light tokens in `src/styles.css`; the concert map area carries the `arena` class, which swaps the same tokens to the dark set, so anything rendered inside it stays dark without separate classes. Why: one token set per surface keeps the light pages and the dark map from drifting.
- Availability, booking pace and sell-out outlook for Discover listings come only from `src/catalog/demand.ts`, worked out from the clock and the listing's own key with nothing stored; cards, booking, checkout and the server's `quote` all call it, and the concert keeps its own figures from `src/sim/sales.ts`. Why: every screen and the server check must agree on what is left.
- Plans (handles, friends, plans, join requests, chats, blocks, reports) are read and changed only through `POST /api/community`, whose rules live in `src/lib/community.server.ts`; those tables grant the browser nothing, the caller's id comes only from the verified session token, and only handles ever leave the server. `scripts/community-db-check.ts` tests the rules with made-up people. Why: who may see a plan or a chat must be decided on the server, and one JSON endpoint lets the walkthrough stub it without real accounts.
- Every physical listing except the flagship concert gets its venue view from `src/venue/layouts.ts` (plain TypeScript), drawn by `VenueViewer` in 3D or 2D inside the booking screen; the flagship keeps `src/venue/model.ts` and `/concert`. Why: other events must never borrow the Aarohi Sen arena, and booking state must survive opening the view.
- Listing artwork is one generated picture per listing id under `src/assets/listings/` as asset pointers, shown by `Poster` over its patterned fallback. Why: a missing or failed picture must still leave a poster.

