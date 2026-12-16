# Shaqah workspace

Apartment rentals: owners list apartments, Shaqah assigns a broker, tenants request visits, the broker
runs the deal, and owners manage rent and contracts on the platform.

Same stack and design system as Shattab:

- `webapp/` React + Vite + Tailwind (frontend screens done, on demo data)
- `mobile/` Flutter (next)
- `backend/` Go + Postgres API (see backend/README.md)

Run everything with `docker compose up -d --build`, then open http://localhost:3100 (API 8180, Postgres 5434, Mailpit 8125).
