#!/bin/sh
# Daily database backup. Needs pg_dump and DATABASE_URL. Cron example: 0 2 * * * DATABASE_URL=... /path/backup.sh
set -e
mkdir -p "${BACKUP_DIR:-backups}"
pg_dump "$DATABASE_URL" --schema=public --no-owner -Fc -f "${BACKUP_DIR:-backups}/shivam-$(date +%F).dump"
find "${BACKUP_DIR:-backups}" -name 'shivam-*.dump' -mtime +30 -delete
