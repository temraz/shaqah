#!/bin/sh
# On the server: start, update or inspect Shaqah in production.
#   deploy/up.sh up -d --build     start / update
#   deploy/up.sh logs -f api       follow the API
#   deploy/up.sh ps                what's running
# With CLOUDFRONT=1 in .env the server sits behind CloudFront (no Caddy; the web container listens on port 80).
cd "$(dirname "$0")/.."
extra=
if grep -q '^CLOUDFRONT=1' .env 2>/dev/null; then extra="-f deploy/docker-compose.cloudfront.yml"; fi
exec docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml $extra "$@"
