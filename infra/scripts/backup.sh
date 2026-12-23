#!/usr/bin/env sh
# Copies Suwayomi's backups and the clippings out of their Docker volumes, onto the VM's disk.
#
#   infra/scripts/backup.sh [--full [--with-downloads]] [DEST]
#
# - Default: copies the automatic daily backups Suwayomi writes to its data volume
#   (backups/*.tachibk: library, categories, read progress, settings; kept 14 days by
#   Suwayomi) into DEST. Cheap, no downtime.
# - Always: mirrors the clippings (images cropped in the reader, one folder per user) and the
#   own covers (in each user's covers/) into DEST/clips/, if the clips container exists.
#   Incremental: images never change, nothing is removed from the mirror and KEEP_DAYS does
#   not apply to it. No downtime.
# - --full: also archives the data volume (database, installed extensions, settings) into
#   DEST/full-<date>.tar.gz. Stops Suwayomi for the copy so the database file is
#   consistent (usually a few seconds), then starts it again.
# - --with-downloads: include the chapters downloaded on the server too. They can be
#   downloaded again and take gigabytes in every copy, so they are left out by default.
#
# DEST defaults to /var/backups/lector-manga. Files older than KEEP_DAYS (default 30)
# are pruned from DEST, but only when everything went well, and never the newest full archive:
# copies that stopped working must not end up deleting the last good ones.
# Ends with an error if anything could not be copied, or if Suwayomi has not written a backup
# for FRESH_DAYS (default 3). Copy DEST off the VM too (see docs/despliegue.md).
set -eu

FULL=false
# Re-downloadable bulk (cache, bundled WebUI, logs, KCEF, chapters) is left out.
EXCLUDES="--exclude=./cache --exclude=./webUI --exclude=./logs --exclude=./bin"
DOWNLOADS_EXCLUDE="--exclude=./downloads"
while [ $# -gt 0 ]; do
  case "$1" in
    --full) FULL=true ;;
    --with-downloads) DOWNLOADS_EXCLUDE="" ;;
    --*) echo "Unknown option: $1" >&2; exit 2 ;;
    *) break ;;
  esac
  shift
done
if [ -z "$DOWNLOADS_EXCLUDE" ] && [ "$FULL" = false ]; then
  echo "--with-downloads only makes sense with --full" >&2
  exit 2
fi
DEST=${1:-/var/backups/lector-manga}
KEEP_DAYS=${KEEP_DAYS:-30}
FRESH_DAYS=${FRESH_DAYS:-3}

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
COMPOSE="docker compose -f $ROOT/infra/docker-compose.prod.yml"
DATA_DIR=/home/suwayomi/.local/share/Tachidesk
STAMP=$(date +%Y-%m-%d_%H-%M)

mkdir -p "$DEST/tachibk"
CONTAINER=$($COMPOSE ps -aq suwayomi)
[ -n "$CONTAINER" ] || { echo "Suwayomi container does not exist" >&2; exit 1; }

# A failure here does not stop the rest, but nothing is pruned and the script ends with an error.
STATUS=0
MISSING=false
fail() {
  echo "$(date -Is) $*" >&2
  STATUS=1
}

tachibk_count() {
  find "$DEST/tachibk" -type f -name '*.tachibk' "$@" | wc -l
}

if OUTPUT=$($COMPOSE cp "suwayomi:$DATA_DIR/backups/." "$DEST/tachibk/" 2>&1); then
  echo "$(date -Is) tachibk: $(tachibk_count) file(s) in $DEST/tachibk"
  if [ "$(tachibk_count)" -gt 0 ] && [ "$(tachibk_count -mtime -"$FRESH_DAYS")" -eq 0 ]; then
    fail "tachibk: Suwayomi has not written a backup for $FRESH_DAYS days"
  fi
else
  case "$OUTPUT" in
    # Only a new server has none yet.
    *"Could not find the file"*) [ "$(tachibk_count)" -gt 0 ] || MISSING=true ;;
  esac
  if [ "$MISSING" = true ]; then
    echo "$(date -Is) tachibk: no backups directory yet in $DATA_DIR/backups (skipping)"
  else
    fail "tachibk: copy failed: $OUTPUT"
  fi
fi

CLIPS_CONTAINER=$($COMPOSE ps -aq clips) || CLIPS_CONTAINER=
if [ -z "$CLIPS_CONTAINER" ]; then
  echo "$(date -Is) clips: no clips container (skipping)"
elif mkdir -p "$DEST/clips" && $COMPOSE cp "clips:/data/." "$DEST/clips/"; then
  echo "$(date -Is) clips: $(find "$DEST/clips" -type f -name '*.json' | wc -l) clipping(s) in $DEST/clips"
else
  fail "clips: copy failed"
fi

if [ "$FULL" = true ]; then
  VOLUME=$(docker volume ls -q \
    --filter label=com.docker.compose.project=lector-manga-prod \
    --filter label=com.docker.compose.volume=suwayomi-data)
  [ -n "$VOLUME" ] || { echo "Could not resolve the Suwayomi data volume name" >&2; exit 1; }
  ARCHIVE="$DEST/full-$STAMP.tar.gz"
  # Left by a run that was cut short.
  rm -f "$DEST"/full-*.tar.gz.part
  $COMPOSE stop suwayomi
  # Always restart Suwayomi, even if the archive fails.
  trap '$COMPOSE start suwayomi >/dev/null' EXIT
  # shellcheck disable=SC2086 # the excludes are meant to be split into words
  docker run --rm --entrypoint tar \
    -v "$VOLUME:/data:ro" -v "$DEST:/dest" \
    lector-manga-web:local \
    -czf "/dest/full-$STAMP.tar.gz.part" -C /data \
    $EXCLUDES $DOWNLOADS_EXCLUDE .
  # Only a finished one gets the name of a copy.
  mv "$ARCHIVE.part" "$ARCHIVE"
  echo "$(date -Is) full: $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"
fi

if [ "$STATUS" -ne 0 ]; then
  echo "$(date -Is) backup finished with errors: old copies are kept" >&2
  exit "$STATUS"
fi
# The date in the name sorts them.
NEWEST_FULL=$(find "$DEST" -maxdepth 1 -type f -name 'full-*.tar.gz' | sort | tail -n 1)
find "$DEST" -type f \( -name '*.tachibk' -o -name 'full-*.tar.gz' \) ! -path "$NEWEST_FULL" \
  -mtime +"$KEEP_DAYS" -print -delete
