#!/bin/sh
# On the server: use Shattab's email settings for Shaqah. Copies the SMTP_* lines from ~/shattab/.env into
# this folder's .env (replacing any there), so the password never leaves the server. MAIL_FROM stays Shaqah's.
set -eu
cd "$(dirname "$0")/.."
src=${SHATTAB_ENV:-$HOME/shattab/.env}
[ -f "$src" ] || { echo "No $src — is Shattab on this server?"; exit 1; }
[ -f .env ] || { echo "Create .env first (cp deploy/.env.prod.example .env)"; exit 1; }
grep -E '^SMTP_(HOST|PORT|USER|PASSWORD)=' "$src" > .smtp.tmp || { rm -f .smtp.tmp; echo "No SMTP_* in $src"; exit 1; }
grep -vE '^SMTP_(HOST|PORT|USER|PASSWORD)=' .env > .env.tmp
cat .smtp.tmp >> .env.tmp && mv .env.tmp .env && rm -f .smtp.tmp
chmod 600 .env
echo "Copied $(grep -cE '^SMTP_' .env) SMTP settings from $src. Restart with: deploy/up.sh up -d api"
