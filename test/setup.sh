#!/bin/bash
# Local test database on port 5499 and test-only node_modules. Needs PostgreSQL binaries.
set -e
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
DATA=/tmp/sbpg
if [ -f $DATA/d/postmaster.pid ]; then kill "$(head -1 $DATA/d/postmaster.pid)" 2>/dev/null || true; sleep 2; fi
rm -rf $DATA && mkdir -p $DATA
AS=""; [ "$(id -u)" = 0 ] && chown postgres $DATA && AS="su postgres -c"
run() { if [ -n "$AS" ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
run "$PGBIN/initdb -D $DATA/d -A trust -U postgres >/dev/null"
run "$PGBIN/pg_ctl -D $DATA/d -o '-p 5499 -k $DATA' -l $DATA/log start >/dev/null"
for f in test/supabase-stubs.sql database/schema.sql database/seed.sql; do psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5499 -U postgres -d postgres -f $f; done
