# Production web image: builds the SPA and serves it with Caddy, which also proxies
# /api to Suwayomi. Build context is the repository root (see docker-compose.prod.yml).
#
# All base images are multi-arch (checked 2026-12-22: linux/amd64 + linux/arm64), so
# building on the Oracle VM produces an arm64 image without any platform flag.

ARG NODE_TAG=26.15.1-trixie-slim
ARG CADDY_TAG=2.11.4-alpine
# Same Caddy version as CADDY_TAG.
ARG CADDY_BUILDER_TAG=2.11.4-builder-alpine

# --- Build the SPA ---
FROM node:${NODE_TAG} AS build
# Node 26 no longer ships corepack: pin the pnpm used in development.
ARG PNPM_VERSION=12.30.1
RUN npm install --global pnpm@${PNPM_VERSION}
WORKDIR /app/web

# Dependencies first, so source edits reuse this layer.
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY web/ ./
# codegen (from the committed schema.graphql) + typecheck + vite build (SW + PWA icons).
RUN pnpm build

# --- Caddy with the rate limit module (login attempts, see the Caddyfile) ---
FROM caddy:${CADDY_BUILDER_TAG} AS caddy
ARG RATELIMIT_VERSION=v0.1.0
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@${RATELIMIT_VERSION}

# --- Serve ---
FROM caddy:${CADDY_TAG}
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --chmod=755 infra/caddy/entrypoint.sh /usr/local/bin/lector-entrypoint
COPY --from=build /app/web/dist /srv
ENTRYPOINT ["lector-entrypoint"]
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
