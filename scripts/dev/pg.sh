#!/usr/bin/env bash
# Starts a throwaway local Postgres on port 5433 (trust auth, 127.0.0.1 only) for development and tests.
set -euo pipefail
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=${PBC_PGDATA:-/var/lib/postgresql/pbc-dev}
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
[ -d "$DIR" ] || run "$BIN/initdb -D $DIR -U postgres -A trust >/dev/null"
pg_isready -q -h 127.0.0.1 -p 5433 || run "$BIN/pg_ctl -D $DIR -o '-p 5433 -k /tmp' -l $DIR/log -w start >/dev/null"
for db in "$@"; do createdb -h 127.0.0.1 -p 5433 -U postgres "$db" 2>/dev/null || true; done
