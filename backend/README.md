# Shaqah backend

Go + PostgreSQL API, built like Shattab's backend (same structure, email sender, S3 upload store, JWT sessions,
embedded SQL migrations). Everything runs in Docker from the workspace folder:

| Service  | Address                 | What it is |
|----------|-------------------------|------------|
| Web app  | http://localhost:3100   | React site; forwards `/api` and `/uploads` to the API |
| API      | http://localhost:8180   | `/api/v1/...`, `/healthz`, `/uploads/...` |
| Postgres | localhost:5434          | user / password / db: `shaqah` |
| Mailpit  | http://localhost:8125   | every email the API sends lands here |

```bash
docker compose up -d --build          # from "Shaqah Workspace"
docker compose down -v && docker compose up -d --build   # wipe and start again with demo data
./backend/scripts/smoke_test.sh       # end-to-end checks of every flow (43 checks)
```

Demo accounts (sign in with the 4-digit code; dev mode returns it and Mailpit has the email):
ahmed@ / mona@ (owners), sara@ / omar@ / youssef@ / nadia@ / mahmoud@ (tenants), karim@ / nour@ (brokers), admin@ — all `@example.com`.

## Layout

- `internal/db/migrations/001_init.sql` — the schema. Every index is commented with the query it serves.
- `internal/app/server.go` — all routes, grouped by screen.
- `auth.go` (4-digit email codes, register), `apartments.go` (browse filters, apartment page, listing flow, uploads, saved),
  `deals.go` (visits, take over, board, stages, notes, lost), `contracts.go` (draft from a deal, shared builder, approve with
  commissions, manual/renewal, end), `payments.go` (schedule, tenant proof, approve/reject/mark), `dashboards.go` (owner,
  broker, tenant pages, notifications), `admin.go` (settings, email notification center, brokers), `reminders.go`
  (rent due / late / lease ending, once each), `events.go` (the notification center), `mail_message.go` (Shattab's email design).

## Commission

Admin → Settings sets `owner_commission_pct` and `tenant_commission_pct` (a % of a full year's rent). The tenant rate is in
every apartment's move-in cost (`GET /apartments/{id}` → `move_in`); both are fixed on the contract when it is activated
(`owner_commission`, `tenant_commission`).

## Email notification center

Every action calls `emit(Event)`: each recipient gets an in-app notification (Arabic and English), and an email when the
admin's rule for (event, recipient role) is on (`GET/PUT /admin/email-rules`). Every email is logged (`GET /admin/email-log`).
`POST /admin/email-test {event}` sends the admin a sample.

## Production

- **Email**: the same SMTP server as Shattab. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` to Shattab's values
  (on the Shattab server in `~/shattab/.env`) and `MAIL_FROM` to Shaqah's sender.
- **Uploads**: set `S3_BUCKET` to Shaqah's own bucket in Shattab's AWS account (credentials from the EC2 role or `AWS_*`).
- Set `DEV_MODE=false`, `SEED_DEMO_DATA=false` and a long random `JWT_SECRET`.
