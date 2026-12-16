#!/bin/sh
# Nightly: database dump (+ uploads archive when they live on the server disk), kept 14 days in ./backups.
# backup-offsite copies the folder to S3.
set -e
stamp=$(date +%Y-%m-%d)
pg_dump --format=custom --file="/backups/db-$stamp.dump"
if [ -n "$(ls -A /uploads 2>/dev/null)" ]; then tar -czf "/backups/uploads-$stamp.tar.gz" -C /uploads .; fi
find /backups -name 'db-*.dump' -mtime +14 -delete
find /backups -name 'uploads-*.tar.gz' -mtime +14 -delete
echo "backup $stamp done"
