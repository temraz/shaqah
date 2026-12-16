# Shaqah — going live

Everything runs with Docker Compose on one server: the web app, the API, Postgres, a Caddy proxy that gets
the HTTPS certificate by itself, and the nightly backups. Uploads (photos, invoices, signed contracts,
payment proofs) live in a private S3 bucket.

## What is ready

| Piece | Where | Status |
|---|---|---|
| Uploads bucket | `shaqah-uploads-079776948484` (eu-central-1, Shattab's AWS account) | Created: private, encrypted, versioned, deleted files kept 30 days. Tested end to end. |
| Production compose | `deploy/docker-compose.prod.yml` | No demo data, no demo sign-in, no test inbox, database closed to the internet. |
| HTTPS | `deploy/Caddyfile` | Let's Encrypt certificate for `$DOMAIN`, `www.` redirects to it. |
| Backups | `deploy/backup.sh` + `backup-offsite` | Database dump every night, 14 days on the server, copied to `s3://…/backups/`. `deploy.sh` also dumps before every deploy. |
| Email | `deploy/use-shattab-email.sh` | Copies Shattab's `SMTP_*` settings on the server (the password never leaves the server). |
| Deploy | `deploy/deploy.sh` | Build checks → backup → copy → rebuild → wait for `/healthz`. |
| Terms and privacy | `/terms`, `/privacy` in the web app | Drafts; have a lawyer review them. Linked from the footer and the sign-up form. |

## What is still needed (decisions)

1. **Server.** Either a new small EC2 (`t4g.small`, ~$12/month, Ubuntu 24.04 Arm, 30 GB gp3) — simplest —
   or Shattab's server (cheaper, but Shattab's web container already uses port 80, so Shaqah would need
   its own CloudFront distribution or a shared proxy).
2. **Domain** for Shaqah, with an `A` record for it and `www` pointing at the server's Elastic IP.
3. **Email sender.** `MAIL_FROM` must be an address on a domain Shattab's email provider is allowed to send from
   (or add Shaqah's domain to that provider).

## First deploy (new server)

1. EC2: launch the server, security group `22` from your IP, `80`/`443` from anywhere, allocate an Elastic IP.
2. IAM: create a role `shaqah-server` with the policy in `deploy/iam-policy.json`, attach it to the instance
   (the API and the backups read their S3 keys from it; no keys on disk).
3. DNS: `A` records for the domain and `www` → the Elastic IP.
4. On the server: `curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker ubuntu` (log in again).
5. On this Mac: `cp deploy/server.env.example deploy/server.env`, fill it in, then `deploy/deploy.sh` once
   to copy the code (the first start fails until `.env` exists — that's expected).
6. On the server, in `~/shaqah`: `cp deploy/.env.prod.example .env`, fill in `DOMAIN`, `POSTGRES_PASSWORD`,
   `JWT_SECRET` (`openssl rand -base64 48`), `MAIL_FROM`; run `deploy/use-shattab-email.sh` (if Shattab is on
   this server) or fill `SMTP_*` by hand; then `deploy/up.sh up -d --build`.
7. Open `https://<domain>/healthz`, sign up with your email, then make yourself admin:
   `deploy/up.sh exec db psql -U shaqah -c "UPDATE users SET role='admin' WHERE email='you@…'"`.

After that, every update is just `deploy/deploy.sh` from this Mac.

## Useful commands (on the server)

```sh
deploy/up.sh ps                 # what's running
deploy/up.sh logs -f api        # follow the API
ls backups/                     # nightly dumps
deploy/up.sh exec -T db pg_restore -U shaqah -d shaqah --clean < backups/db-YYYY-MM-DD.dump   # restore
```

## Test setup on Shattab's server (December 2026)

Shaqah temporarily runs on Shattab's EC2 behind Shattab's CloudFront (`https://shattab.app`), with
`CLOUDFRONT=1` in `~/shaqah/.env`. CloudFront's `/uploads/*` behavior was switched to the new origin
`shaqah-uploads-s3` (the Shaqah bucket, same origin access control). Shattab's original distribution config is
saved in `deploy/cloudfront-shattab-original.json`.

To bring Shattab back: `deploy/up.sh down` in `~/shaqah`, move `~/archive/shattab-20261216` and
`~/archive/frontend-20261216` back to `~/shattab` and `~/frontend`, run `deploy/up-aws.sh up -d` there, and point
CloudFront's `/uploads/*` behavior back at `shattab-uploads-s3`.
