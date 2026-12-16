# Shaqah webapp

React + Vite + Tailwind, the same stack and design tokens as Shattab's web app
(`shattab workspace/frontend`). Arabic first, with an English switch.

**Frontend only for now.** There is no backend yet: the screens run on demo data kept in
the browser (`src/mock/`). When the Go API exists, swap the functions in `src/mock/store.ts`
for API calls; the shapes in `src/mock/types.ts` are what the API should return.

## Run it

Everything runs in Docker from the workspace folder (`Shaqah Workspace/docker-compose.yml`):

```bash
docker compose up -d --build   # http://localhost:3100
docker compose down
```

Ports never clash with Shattab: web 3100 (reserved next: api 8180, db 5434, mail 8125/1125).

For quick edits with hot reload: `npm install && npm run dev -- --port 5180`.

On the sign-in page, "Try a demo account" signs you in as an owner, tenant, broker or admin.
The account menu has "Reset demo data" to start over.

## Screens

| Who | Route | What |
|-----|-------|------|
| Everyone | `/` | Landing page: the whole journey (find → visit and sign → live while Shaqah manages rent and contract) |
| Everyone | `/owners` | For owners: one apartment fully managed by Shaqah (tenant, contract, rent) |
| Everyone | `/apartments`, `/apartments/:id` | Browse with filters grouped like the owner's listing steps; apartment page with the move-in cost (first payment + deposit + Shaqah fee of 2.5% of a year's rent, `src/lib/fees.ts`) |
| Everyone | `/login`, `/register` | Email code sign-in, account type on sign-up |
| Owner | `/owner` | The owner's only menu page: rent this month, contracts waiting for them, what needs attention, apartment cards grouped by state (rented, contract in progress, looking, waiting for a broker, drafts) |
| Owner | `/owner/apartments/new`, `.../edit/1-4`, `.../publish` | Shattab's 4-step unit flow, for rent: apartment and location, rooms and furnishing, rent and terms, photos |
| Owner | `/owner/apartments/:id` | One page per state: looking → the broker's board, read-only, tenant names masked (S*** ***); contract phase → the contract builder on top of the board; rented → payments timeline, schedule, lease details and actions |
| Owner | `/owner/contracts/new`, `/:id` | Add a lease by hand; a lease's page (also shown inside the apartment page) |
| Tenant | `/tenant`, `/tenant/saved`, `/tenant/visits` | Browse, saved, visit requests |
| Tenant | `/tenant/rentals`, `/:id` | My rental: needs your attention (late/due rent, lease ending, contract details missing), apartment and contacts, payments timeline, lease details and contract text |
| Broker | `/broker` | The broker's only menu page for now: assigned apartments (cards show new requests) |
| Broker | `/broker/apartments/:id` | One assigned apartment: compact details on top, its deal board below (new requests + a column per stage; drag cards between columns, click to edit) |
| Broker | `/broker/opportunities/:id` | A deal's full page (opened from a board card) |
| Broker | `/broker/apartments/:id/lost` | Lost deals with the reason; reopen puts them back on the board |
| Broker + owner | `/broker/contracts/:id`, `/owner/contracts/:id/edit` | Contract builder: Egyptian lease template (Arabic), furniture list with values, owner invoices, owner approves → active lease |
| Admin | `/admin` | Assign brokers to published apartments |

## Notifications

Every signed-in account has a bell in the header. Notifications are worked out from the data per role
(`src/mock/notifications.ts`); read ones are remembered in the browser.

## Flow

Owner lists an apartment → publishes → admin assigns a broker → tenants browse and request a visit →
the broker takes over and opens an opportunity on that apartment → the broker creates the contract
from the deal → broker and owner fill it in, the owner attaches invoices for the furniture → the owner
approves → the lease is active, the deal is won and Shaqah tracks every rent payment.
