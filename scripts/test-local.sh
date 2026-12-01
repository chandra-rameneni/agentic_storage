#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

pg_bin="${PG_BIN:-$(pg_config --bindir)}"
pilot_pid=""
cluster="$(mktemp -d /tmp/occupancy-pg.XXXXXX)"
cleanup() {
  if [[ -n "$pilot_pid" ]]; then kill "$pilot_pid" 2>/dev/null || true; fi
  "$pg_bin/pg_ctl" -D "$cluster/data" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf "$cluster"
}
trap cleanup EXIT

"$pg_bin/initdb" -D "$cluster/data" -U occupancy_admin --auth-local=trust --auth-host=scram-sha-256 --no-locale >/dev/null
# The temporary socket directory is private to the current OS user.
"$pg_bin/pg_ctl" -D "$cluster/data" -l "$cluster/postgres.log" -o "-h '' -k $cluster" -w start >/dev/null
"$pg_bin/psql" -X -v ON_ERROR_STOP=1 -h "$cluster" -U occupancy_admin -d postgres <<'SQL'
CREATE ROLE occupancy_reader LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE occupancy_setup LOGIN NOSUPERUSER NOBYPASSRLS;
SQL
export TEST_DATABASE_ADMIN_URL="postgresql://occupancy_admin@localhost/postgres?host=$cluster"
export DATABASE_URL="postgresql://occupancy_reader@localhost/postgres?host=$cluster"
export SETUP_DATABASE_URL="postgresql://occupancy_setup@localhost/postgres?host=$cluster"
case "${1:-test}" in
  test) npm test ;;
  migrate-check)
    "$pg_bin/psql" -X -v ON_ERROR_STOP=1 -h "$cluster" -U occupancy_admin -d postgres \
      -c 'DROP ROLE occupancy_reader, occupancy_setup'
    for attempt in 1 2; do
      PGHOST="$cluster" PGPORT=5432 PGDATABASE=postgres PGUSER=occupancy_admin npm run migrate
    done
    count=$("$pg_bin/psql" -X -At -v ON_ERROR_STOP=1 -h "$cluster" -U occupancy_admin -d postgres \
      -c 'SELECT count(*) FROM occupancy.organizations')
    [[ "$count" == 0 ]]
    echo "Migration can be run twice and leaves the organization list empty."
    ;;
  pilot|pilot-check)
    npm run seed
    "$pg_bin/pg_dump" -h "$cluster" -U occupancy_admin -d postgres -Fc -f "$cluster/pilot.backup"
    "$pg_bin/createdb" -h "$cluster" -U occupancy_admin pilot_restore
    "$pg_bin/pg_restore" -h "$cluster" -U occupancy_admin -d pilot_restore --exit-on-error "$cluster/pilot.backup"
    for database in postgres pilot_restore; do
      "$pg_bin/psql" -X -At -v ON_ERROR_STOP=1 -h "$cluster" -U occupancy_admin -d "$database" \
        -c "SELECT row_to_json(f) FROM occupancy.facilities f ORDER BY id" \
        -c "SELECT row_to_json(u) FROM occupancy.units u ORDER BY facility_id, unit_number" > "$cluster/$database.snapshot"
    done
    cmp "$cluster/postgres.snapshot" "$cluster/pilot_restore.snapshot"
    echo "Synthetic backup restored and facility and unit rows matched."
    node scripts/pilot-local.ts "${1}" &
    pilot_pid=$!
    wait "$pilot_pid"
    ;;
  *) echo "Usage: $0 [test|pilot|pilot-check|migrate-check]" >&2; exit 2 ;;
esac
