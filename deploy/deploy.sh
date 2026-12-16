#!/bin/sh
# From this Mac: ship Shaqah (backend + web app) to the production server the same way every time.
#   1. smoke-tested code, server reachable
#   2. backs up the database on the server
#   3. copies the code and rebuilds (migrations run when the API starts)
#   4. waits until https://…/healthz answers, or stops and shows the API logs
# Needs deploy/server.env (copy deploy/server.env.example).
set -eu
cd "$(dirname "$0")/.."
. deploy/server.env
SSH="ssh -i $SSH_KEY -o ConnectTimeout=10 -o BatchMode=yes"
step() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31m✗ %s\033[0m\n' "$*"; exit 1; }

step "Checking the code"
(cd backend && go vet ./... && go build ./...) || fail "The backend doesn't build — nothing was deployed."
(cd webapp && npx tsc -b && npm run -s lint) || fail "The web app has errors — nothing was deployed."

step "Reaching the server"
$SSH "$SERVER" true || fail "Can't reach $SERVER over SSH."

step "Backing up the database"
stamp=$(date +%Y%m%d-%H%M%S)
$SSH "$SERVER" "cd $REMOTE_DIR && mkdir -p backups && if docker ps --format '{{.Names}}' | grep -q '^shaqah-db-1$'; then \
  docker exec shaqah-db-1 sh -c 'pg_dump -U \${POSTGRES_USER:-shaqah} -Fc \${POSTGRES_DB:-shaqah}' > backups/pre-deploy-$stamp.dump && \
  test -s backups/pre-deploy-$stamp.dump && echo saved backups/pre-deploy-$stamp.dump; else echo 'first deploy: nothing to back up'; fi" \
  || fail "Backup failed — nothing was deployed."

step "Copying the code"
rsync -az --delete -e "$SSH" \
  --exclude .env --exclude 'backups/' --exclude 'node_modules/' --exclude 'dist/' --exclude 'uploads/' \
  --exclude 'deploy/server.env' --exclude .DS_Store --exclude 'design/' \
  ./ "$SERVER:$REMOTE_DIR/"

step "Rebuilding and restarting"
$SSH "$SERVER" "cd $REMOTE_DIR && deploy/up.sh up -d --build --remove-orphans 2>&1 | tail -5"

step "Waiting for the API"
for _ in $(seq 1 40); do
  if curl -fsS -m 5 "$PUBLIC_URL/healthz" >/dev/null 2>&1; then
    printf '\n\033[32m✓ Deployed — %s is up\033[0m\n' "$PUBLIC_URL"; exit 0
  fi
  sleep 3
done
$SSH "$SERVER" "cd $REMOTE_DIR && deploy/up.sh logs api --since 3m | tail -30"
fail "The API isn't answering at $PUBLIC_URL/healthz."
