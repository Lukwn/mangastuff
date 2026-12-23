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
# are pruned from DEST. Copy DEST off the VM too (see docs/despliegue.md).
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

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
COMPOSE="docker compose -f $ROOT/infra/docker-compose.prod.yml"
DATA_DIR=/home/suwayomi/.local/share/Tachidesk
STAMP=$(date +%Y-%m-%d_%H-%M)

mkdir -p "$DEST/tachibk"
CONTAINER=$($COMPOSE ps -aq suwayomi)
[ -n "$CONTAINER" ] || { echo "Suwayomi container does not exist" >&2; exit 1; }
if $COMPOSE cp "suwayomi:$DATA_DIR/backups/." "$DEST/tachibk/"; then
  echo "$(date -Is) tachibk: $(ls "$DEST/tachibk" | wc -l) file(s) in $DEST/tachibk"
else
  echo "$(date -Is) tachibk: no backups directory yet in $DATA_DIR/backups (skipping)"
fi

# A failure here does not stop the rest, but the script ends with an error.
STATUS=0
CLIPS_CONTAINER=$($COMPOSE ps -aq clips) || CLIPS_CONTAINER=
if [ -z "$CLIPS_CONTAINER" ]; then
  echo "$(date -Is) clips: no clips container (skipping)"
elif mkdir -p "$DEST/clips" && $COMPOSE cp "clips:/data/." "$DEST/clips/"; then
  echo "$(date -Is) clips: $(find "$DEST/clips" -type f -name '*.json' | wc -l) clipping(s) in $DEST/clips"
else
  echo "$(date -Is) clips: copy failed" >&2
  STATUS=1
fi

if [ "$FULL" = true ]; then
  VOLUME=$(docker volume ls -q \
    --filter label=com.docker.compose.project=lector-manga-prod \
    --filter label=com.docker.compose.volume=suwayomi-data)
  [ -n "$VOLUME" ] || { echo "Could not resolve the Suwayomi data volume name" >&2; exit 1; }
  $COMPOSE stop suwayomi
  # Always restart Suwayomi, even if the archive fails.
  trap '$COMPOSE start suwayomi >/dev/null' EXIT
  # shellcheck disable=SC2086 # the excludes are meant to be split into words
  docker run --rm --entrypoint tar \
    -v "$VOLUME:/data:ro" -v "$DEST:/dest" \
    lector-manga-web:local \
    -czf "/dest/full-$STAMP.tar.gz" -C /data \
    $EXCLUDES $DOWNLOADS_EXCLUDE .
  echo "$(date -Is) full: $DEST/full-$STAMP.tar.gz ($(du -h "$DEST/full-$STAMP.tar.gz" | cut -f1))"
fi

find "$DEST" -type f \( -name '*.tachibk' -o -name 'full-*.tar.gz' \) -mtime +"$KEEP_DAYS" -print -delete
exit "$STATUS"
