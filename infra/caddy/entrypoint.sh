#!/bin/sh
# Refuses to publish the app on the internet without a login. Suwayomi has no password
# unless AUTH_MODE says so, and forgetting it is easy.
set -eu

if [ -n "${PUBLIC_DOMAIN:-}" ]; then
  case "${AUTH_MODE:-none}" in
    none | NONE | "")
      echo "ERROR: PUBLIC_DOMAIN is set but AUTH_MODE is not: anyone could use the app." >&2
      echo "Add AUTH_MODE=ui_login to infra/.env (see docs/despliegue.md), or remove PUBLIC_DOMAIN." >&2
      exit 1
      ;;
  esac
fi

exec "$@"
