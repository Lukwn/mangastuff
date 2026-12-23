# Clippings service (clips/): images the reader crops from pages, which Suwayomi cannot
# store. No npm dependencies and no build step: Node runs the TypeScript directly.
# Build context is the repository root (see docker-compose.prod.yml).

# Same tag as infra/web.Dockerfile (multi-arch: linux/amd64 + linux/arm64).
ARG NODE_TAG=26.15.1-trixie-slim

FROM node:${NODE_TAG}
ENV NODE_ENV=production DATA_DIR=/data
WORKDIR /app
COPY clips/package.json ./
COPY clips/src ./src
# A new named volume takes this ownership.
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 4568
# No shell or npm in between: SIGTERM reaches the service, which stops by itself.
CMD ["node", "src/main.ts"]
