# iZhinga City Vibe / City Pulse

City Vibe is the staff admin for live city alerts. City Pulse is the public feed the customer app reads.

npm workspaces:

- `apps/web`: Next.js admin (`/city-vibe`) and REST API (`/api/v1`)
- `apps/worker`: background process (publishing, expiry, source polling). It polls MongoDB with atomic leases; there is no Redis or queue.
- `packages/domain`: pure rules (windows, eligibility, workflow, category policies, CAP alert parsing)
- `packages/db`: Atlas client, indexes, seed, workflow services, public feed, automated inbox
- `packages/config`: validated environment

## Setup

1. Copy `.env.example` to `.env.local` in the repo root and fill in `MONGODB_URI` (Atlas), `AUTH_SECRET` (16+ characters),
   `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (10+ characters).
2. `npm install`
3. `npm run db:migrate`, then `npm run db:seed` (indexes, Amritsar, 8 categories and their policies, the NDMA source, the super admin)
4. `npm run dev` for the admin at http://localhost:3000, and `npm run worker` in a second terminal

## Production

- `npm ci && npm run build`, then `npm start` (web) and `npm run worker:start` (worker, always running).
- Set `MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET` and `APP_ORIGIN` in the host's environment. Do not deploy `.env.local`.
- After the first seed, remove `SEED_ADMIN_PASSWORD` from the environment and change the admin's password.
- Run `npm run db:migrate` on each deploy (idempotent).
- Allow the host's IP in the Atlas network access list.

## Automated alerts

The worker reads NDMA SACHET (official CAP alerts, public feed) every 10 minutes. Alerts for a configured city are saved in the Automated inbox, and valid weather alerts become draft items in the Review queue. A person verifies and approves every item; nothing publishes itself.

## Checks

`npm run typecheck` · `npm run lint` · `npm run build`
