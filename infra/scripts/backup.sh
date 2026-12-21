#!/usr/bin/env sh
# Copies Suwayomi's backups out of its Docker volume, onto the VM's disk.
#
#   infra/scripts/backup.sh [--full] [DEST]
#
# - Default: copies the automatic daily backups Suwayomi writes to its data volume
#   (backups/*.tachibk: library, categories, read progress, settings; kept 14 days by
#   Suwayomi) into DEST. Cheap, no downtime.
# - --full: also archives the whole data volume (database, installed extensions,
#   downloads) into DEST/full-<date>.tar.gz. Stops Suwayomi for the copy so the
#   database file is consistent (usually a few seconds), then starts it again.
#
# DEST defaults to /var/backups/lector-manga. Files older than KEEP_DAYS (default 30)
# are pruned from DEST. Copy DEST off the VM too (see docs/despliegue.md).
set -eu

FULL=false
if [ "${1:-}" = "--full" ]; then
  FULL=true
  shift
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

if [ "$FULL" = true ]; then
  VOLUME=$(docker volume ls -q \
    --filter label=com.docker.compose.project=lector-manga-prod \
    --filter label=com.docker.compose.volume=suwayomi-data)
  [ -n "$VOLUME" ] || { echo "Could not resolve the Suwayomi data volume name" >&2; exit 1; }
  $COMPOSE stop suwayomi
  # Always restart Suwayomi, even if the archive fails.
  trap '$COMPOSE start suwayomi >/dev/null' EXIT
  # Re-downloadable bulk (cache, bundled WebUI, logs, KCEF) is left out.
  docker run --rm --entrypoint tar \
    -v "$VOLUME:/data:ro" -v "$DEST:/dest" \
    lector-manga-web:local \
    -czf "/dest/full-$STAMP.tar.gz" -C /data \
    --exclude=./cache --exclude=./webUI --exclude=./logs --exclude=./bin .
  echo "$(date -Is) full: $DEST/full-$STAMP.tar.gz ($(du -h "$DEST/full-$STAMP.tar.gz" | cut -f1))"
fi

find "$DEST" -type f \( -name '*.tachibk' -o -name 'full-*.tar.gz' \) -mtime +"$KEEP_DAYS" -print -delete
