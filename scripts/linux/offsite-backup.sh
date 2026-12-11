#!/usr/bin/env bash
# Off-site, encrypted copy of the newest database dump and media archive (T14).
#
# Encryption uses an age PUBLIC key (OFFSITE_AGE_RECIPIENT, "age1..."): this
# server can encrypt but never decrypt. Keep the matching identity (private key)
# offline, outside this server and outside the off-site storage account.
# Upload uses rclone (any backend: S3/ArvanCloud/MinIO/SFTP/...). Configure the
# remote with `rclone config`; give the remote a write-only / no-delete key and
# turn on bucket versioning or object lock so a compromised server cannot erase
# history. Remote retention is the bucket's lifecycle rule, not this script.
#
# Usage: scripts/linux/offsite-backup.sh
# Env:   OFFSITE_AGE_RECIPIENT (required), OFFSITE_RCLONE_REMOTE (e.g. offsite:shahoo-backups;
#        blank = encrypt into the staging directory only), DB_BACKUP_DIR, MEDIA_BACKUP_DIR,
#        OFFSITE_STAGING_DIR, OFFSITE_STAGING_KEEP_DAYS (default 7).
set -Eeuo pipefail

DB_DIR="${DB_BACKUP_DIR:-/opt/shahoo/backups/database}"
MEDIA_DIR="${MEDIA_BACKUP_DIR:-/opt/shahoo/backups/media}"
STAGING="${OFFSITE_STAGING_DIR:-/opt/shahoo/backups/offsite}"
KEEP_DAYS="${OFFSITE_STAGING_KEEP_DAYS:-7}"
RECIPIENT="${OFFSITE_AGE_RECIPIENT:-}"
REMOTE="${OFFSITE_RCLONE_REMOTE:-}"

fail() { echo "offsite-backup: $*" >&2; exit 1; }
[[ "$RECIPIENT" =~ ^age1[0-9a-z]{58}$ ]] || fail "OFFSITE_AGE_RECIPIENT must be an age public key (age1...)."
case "$KEEP_DAYS" in ''|*[!0-9]*) fail "OFFSITE_STAGING_KEEP_DAYS must be a whole number." ;; esac
command -v age >/dev/null || fail "age is not installed (apt-get install age)."
if [[ -n "$REMOTE" ]]; then
  command -v rclone >/dev/null || fail "rclone is not installed."
  [[ "$REMOTE" =~ ^[A-Za-z0-9_-]+:[A-Za-z0-9._/-]*$ ]] || fail "OFFSITE_RCLONE_REMOTE must look like remote:bucket/path."
fi

newest() {
  [[ -d "$1" ]] || return 0
  { find "$1" -maxdepth 1 -type f -name "$2" -printf '%T@ %p\n' || true; } | sort -nr | head -n1 | cut -d' ' -f2-
}
DB_FILE="$(newest "$DB_DIR" 'shahoo_db_*.dump')"
MEDIA_FILE="$(newest "$MEDIA_DIR" 'shahoo_media_*.tar.gz')"
[[ -n "$DB_FILE" ]] || fail "no database backup found in $DB_DIR."
# Refuse to ship a stale dump: the nightly backup must have run in the last 26 h.
[[ -n "$(find "$DB_FILE" -mmin -1560)" ]] || fail "newest database backup is older than 26 h: $DB_FILE"

umask 077
mkdir -p "$STAGING"
uploaded=()
for source in "$DB_FILE" ${MEDIA_FILE:+"$MEDIA_FILE"}; do
  [[ -s "$source" ]] || fail "backup is empty: $source"
  target="$STAGING/$(basename "$source").age"
  if [[ -n "$REMOTE" && -e "$target.sent" ]]; then echo "Already off-site: $(basename "$target")"; continue; fi
  temp="$target.tmp"
  trap 'rm -f "$temp"' EXIT
  age -r "$RECIPIENT" -o "$temp" "$source"
  head -c 21 "$temp" | grep -q '^age-encryption.org/v1' || fail "encrypted file has no age header: $temp"
  mv "$temp" "$target"
  sha256sum "$target" | sed "s#  .*/#  #" > "$target.sha256"
  if [[ -n "$REMOTE" ]]; then
    dest="$REMOTE/$(date +%Y/%m)"
    rclone copy --immutable --no-traverse "$target" "$dest/"
    rclone copy --immutable --no-traverse "$target.sha256" "$dest/"
    local_size="$(stat -c %s "$target")"
    remote_size="$(rclone size --json "$dest/$(basename "$target")" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')"
    [[ "$remote_size" == "$local_size" ]] || fail "uploaded size mismatch for $(basename "$target") ($remote_size != $local_size)."
    uploaded+=("$dest/$(basename "$target")")
    : > "$target.sent"
  fi
done
trap - EXIT

find "$STAGING" -maxdepth 1 -type f \( -name '*.age' -o -name '*.age.sha256' -o -name '*.age.sent' \) -mtime "+$KEEP_DAYS" -delete
if [[ -n "$REMOTE" ]]; then
  date -u +%Y-%m-%dT%H:%M:%SZ > "$STAGING/last-offsite-ok"
  if ((${#uploaded[@]})); then printf 'Off-site copy verified: %s\n' "${uploaded[@]}"; fi
else
  echo "OFFSITE_RCLONE_REMOTE is blank: encrypted copies are only in $STAGING (NOT off-site yet)." >&2
fi
