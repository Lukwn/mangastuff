#!/usr/bin/env sh
# Sends the folder with the copies (see backup.sh) out of the VM, encrypted with restic.
#
#   infra/scripts/offsite-backup.sh [DIR]              send DIR and drop the old copies
#   infra/scripts/offsite-backup.sh restic ARGS...     any restic command on the repository
#   infra/scripts/offsite-backup.sh restore DEST       bring the last copy back into DEST
#
# The destination and the password are in infra/.env.backup (see .env.backup.example).
# backup.sh runs this on its own when that file exists.
set -eu

RESTIC_TAG=${RESTIC_TAG:-0.20.0}
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
ENV_FILE=${BACKUP_ENV_FILE:-$ROOT/infra/.env.backup}
# Fixed: the hostname of a container changes on every run and restic groups copies by it.
HOST=lector-manga

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (see infra/.env.backup.example)" >&2; exit 1; }
value() { sed -n "s/^$1=//p" "$ENV_FILE" | tr -d '\r' | tail -n 1; }
REPOSITORY=$(value RESTIC_REPOSITORY)
[ -n "$REPOSITORY" ] || { echo "RESTIC_REPOSITORY is empty in $ENV_FILE" >&2; exit 1; }
[ -n "$(value RESTIC_PASSWORD)" ] || { echo "RESTIC_PASSWORD is empty in $ENV_FILE" >&2; exit 1; }

# restic MOUNT ARGS...   (MOUNT: "-v src:dst" or empty)
restic() {
  mount=$1
  shift
  # A folder as destination has to be visible inside the container.
  case "$REPOSITORY" in
    /*) set -- -v "$REPOSITORY:$REPOSITORY" "restic/restic:$RESTIC_TAG" "$@" ;;
    *) set -- "restic/restic:$RESTIC_TAG" "$@" ;;
  esac
  [ -z "$mount" ] || set -- -v "$mount" "$@"
  docker run --rm --env-file "$ENV_FILE" -v lector-manga-restic-cache:/root/.cache/restic "$@"
}

case "${1:-}" in
  restic)
    shift
    restic "" "$@"
    exit
    ;;
  restore)
    [ -n "${2:-}" ] || { echo "Say where to restore: restore DEST" >&2; exit 2; }
    mkdir -p "$2"
    TARGET=$(CDPATH= cd -- "$2" && pwd)
    restic "$TARGET:/restore" restore latest --host "$HOST" --target /restore
    exit
    ;;
esac

SOURCE=${1:-/var/backups/lector-manga}
[ -d "$SOURCE" ] || { echo "$SOURCE does not exist: run backup.sh first" >&2; exit 1; }
SOURCE=$(CDPATH= cd -- "$SOURCE" && pwd)

# 10 = the repository does not exist. Any other failure (network, wrong password) must not
# end up creating one.
status=0
restic "" cat config >/dev/null || status=$?
case $status in
  0) ;;
  10) restic "" init ;;
  *) echo "Could not open the repository (restic exit code $status)" >&2; exit "$status" ;;
esac

restic "$SOURCE:/lector-manga:ro" backup /lector-manga --host "$HOST" --quiet
restic "" forget --host "$HOST" --group-by host --prune --quiet \
  --keep-daily 7 --keep-weekly 5 --keep-monthly 12
# Reads part of what is stored, to find out about a damaged copy before it is needed.
restic "" check --read-data-subset=5% --quiet
echo "$(date -Is) offsite: sent"
