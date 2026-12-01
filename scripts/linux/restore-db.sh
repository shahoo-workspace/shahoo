#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -lt 1 || ! -f "$1" ]]; then
  echo "Usage: $0 /path/to/verified-backup.dump" >&2
  exit 2
fi
DUMP_FILE="$1"
RESTORE_LIST=""
RESTART_ON_EXIT=0
RESTORE_STARTED=0
cleanup() {
  status=$?
  trap - EXIT
  if [[ -n "$RESTORE_LIST" ]]; then
    docker compose exec -T db rm -f -- "$RESTORE_LIST" >/dev/null || true
  fi
  if [[ "$RESTART_ON_EXIT" == "1" && "$RESTORE_STARTED" == "0" ]]; then
    docker compose start app worker || echo "WARNING: app/worker restart failed; start them manually after checking database state." >&2
  elif [[ "$RESTORE_STARTED" == "1" ]]; then
    echo "Database restore failed after destructive work began; app/worker remain stopped. Verify or restore the database, then start services manually." >&2
  fi
  exit "$status"
}
trap cleanup EXIT

RESTORE_LIST="$(docker compose exec -T db mktemp </dev/null)"
# The administrator recreates these extensions, so their archive entries cannot be restored by the NOLOGIN migration owner.
docker compose exec -T db pg_restore --list < "$DUMP_FILE" \
  | sed -E '/^[0-9]+;[[:space:]]+[0-9]+[[:space:]]+[0-9]+[[:space:]]+(EXTENSION -|COMMENT - EXTENSION)[[:space:]]+"?(pgcrypto|uuid-ossp)"?([[:space:]]|$)/d' \
  | docker compose exec -T db tee "$RESTORE_LIST" >/dev/null
DB_NAME="$(docker compose exec -T db printenv POSTGRES_DB </dev/null | tr -d '\r')"
DB_ADMIN_USER="$(docker compose exec -T db printenv POSTGRES_USER </dev/null | tr -d '\r')"
DB_MIGRATION_USER="$(docker compose exec -T db printenv MIGRATION_DB_USER </dev/null | tr -d '\r')"
[[ -n "$DB_MIGRATION_USER" ]] || { echo "Migration owner must be configured before restore" >&2; exit 1; }

role_ready="$(printf '%s\n' "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=:'migration_owner' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls AND pg_has_role(current_user,oid,'SET'));" | docker compose exec -T db psql -U "$DB_ADMIN_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -v "migration_owner=$DB_MIGRATION_USER" -At -f -)"
[[ "$role_ready" == t ]] || { echo "Configure and review the NOLOGIN migration owner before restore" >&2; exit 1; }

echo "WARNING: this overwrites objects in database '$DB_NAME'."
read -r -p "Type RESTORE to stop app/worker and continue: " CONFIRM
if [[ "$CONFIRM" != "RESTORE" ]]; then
  echo "Restore cancelled."
  exit 0
fi

RESTART_ON_EXIT=1
docker compose stop app worker
RESTORE_STARTED=1
docker compose exec -T db dropdb -U "$DB_ADMIN_USER" --if-exists --force "$DB_NAME"
docker compose exec -T db createdb -U "$DB_ADMIN_USER" -O "$DB_MIGRATION_USER" "$DB_NAME"
docker compose exec -T db psql -U "$DB_ADMIN_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; CREATE EXTENSION IF NOT EXISTS "pgcrypto";'
docker compose exec -T db pg_restore --exit-on-error --no-owner --use-list "$RESTORE_LIST" -U "$DB_ADMIN_USER" --role="$DB_MIGRATION_USER" -d "$DB_NAME" < "$DUMP_FILE"
docker compose exec -T db psql -U "$DB_ADMIN_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/10-shahoo-init.sql
RESTORE_STARTED=0
docker compose start app worker
RESTART_ON_EXIT=0
echo "Database restore command completed. Run the post-restore checks in docs/BACKUP_RESTORE_RUNBOOK.md."
