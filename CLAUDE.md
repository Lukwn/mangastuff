# CLAUDE.md — lector-manga

Lector web de manga **privado y autohospedado**. Backend: **Suwayomi-Server** (reutiliza las extensiones `.apk` de Mihon). Frontend propio centrado en una experiencia de lectura rápida y limpia. Despliegue final en una VM **ARM64** (Oracle Cloud, 2 OCPU / 12 GB) accesible solo por **Tailscale**.

## Estructura

```
infra/   Docker Compose (Suwayomi + Byparr), .env.example; más adelante prod + Caddy
web/     Frontend (Vite + React + TS). En Fase 1 solo codegen GraphQL
  src/graphql/schema.graphql     esquema introspeccionado (SE COMMITEA)
  src/graphql/operations/*.graphql  queries/mutations del proyecto
  src/graphql/generated/         salida de codegen (NO se commitea)
```

## Stack y decisiones

- **Frontend:** Vite + React + TypeScript (strict) + Tailwind CSS v4 + `vite-plugin-pwa`.
- **GraphQL:** `@graphql-codegen/cli` (`client-preset` + `schema-ast`) → `TypedDocumentNode`; se ejecutan con un wrapper `fetch` propio. **Sin Apollo ni urql.**
- **Datos:** TanStack Query (caché, prefetch del siguiente capítulo, invalidación tras mutaciones).
- **Routing:** React Router.
- **Estado del lector:** Zustand + `persist` (localStorage) para preferencias globales y por manga.
- **Paquetes:** pnpm (`npm i -g pnpm`; Node 26 no trae corepack).
- **Solver Cloudflare:** Byparr (drop-in de FlareSolverr; Suwayomi lo usa vía `FLARESOLVERR_URL`).
- **Acceso:** sin auth HTTP. Dev → puertos en `127.0.0.1`. Prod → `tailscale serve` (HTTPS `*.ts.net`) → Caddy (HTTP local) → SPA + proxy `/api` a Suwayomi. Si algún día hace falta auth, valorar el login de sesión de Suwayomi (no Basic Auth: rompe manifest/Service Worker de la PWA).

## Reglas de la API (Suwayomi) — IMPORTANTE

- **Solo GraphQL** (`/api/graphql`). Nada de endpoints REST, **excepto** las URLs de imagen que devuelva la propia API (páginas, portadas), que se usan tal cual.
- **No inventar campos, argumentos ni mutaciones.** La fuente de verdad es `web/src/graphql/schema.graphql`. Antes de escribir una operación, búscala ahí. El esquema cambia entre versiones de Suwayomi.
- Si se sube `SUWAYOMI_TAG`: regenerar esquema (`pnpm codegen:schema`), luego `pnpm codegen`, y arreglar lo que rompa. Commitear el esquema junto con el cambio de tag.
- Suwayomi usa **mutaciones** para forzar el scraping remoto (refrescar capítulos de un manga, obtener las páginas de un capítulo, etc.); las **queries** solo leen lo que ya está en su base de datos. Al abrir un capítulo/ficha, decidir explícitamente si basta la caché o hay que lanzar la mutación de fetch.
- El progreso (capítulo y última página leída) se sincroniza contra Suwayomi con su mutación correspondiente; con *debounce* y al salir del capítulo, nunca en cada scroll.

## Reglas del lector (prioridad máxima)

- Modos: cascada vertical continua (sin huecos), página simple LTR/RTL, doble página LTR/RTL con offset de portada.
- Fondo del lector **`#000000`**; barra de controles con auto-ocultación.
- Precarga con `new Image()` + `img.decode()` en una **ventana acotada** (N configurable) + inicio del siguiente capítulo. Sin `loading="lazy"` dentro de la ventana precargada (evita parpadeos).
- **RAM en tablet (cascada):** precarga limitada a la ventana, **nunca decodificar un capítulo entero de golpe**; liberar/desmontar imágenes lejanas (reservar su altura para que no salte el scroll). Los webtoons tienen imágenes muy altas: medir, no suponer.
- Página actual en cascada vía IntersectionObserver.
- Atajos: flechas, A/D, espacio, F (pantalla completa), M (cambio de modo). Zonas táctiles configurables.

## Convenciones de código

- **Idioma:** código, identificadores, comentarios y **commits en inglés**; documentación (`*.md`) en **español**.
- TypeScript `strict`, sin `any` (usar `unknown` + narrowing). Tipos de la API siempre desde lo generado por codegen.
- Componentes funcionales; hooks con prefijo `use`. Archivos en `kebab-case`.
- Tailwind para estilos; nada de CSS-in-JS.
- Mensajes de commit estilo Conventional Commits (`feat:`, `fix:`, `chore:`…).

## Infra

- Solo imágenes con manifiesto **`linux/arm64`** (comprobar con `docker manifest inspect <img>:<tag>` antes de añadir/subir una). No fijar `platform:` en el compose.
- Tags de imagen **fijados** en `infra/.env` (`SUWAYOMI_TAG`, `BYPARR_TAG`), nunca `latest`.
- Variables de entorno de Suwayomi **sobrescriben** su `server.conf` en cada arranque: definir solo las que el proyecto quiere controlar.
- Secretos y configuración local en `infra/.env` (ignorado por git). Nunca commitear `.env`.
- Ficheros de infra con finales de línea LF (ver `.gitattributes`).

## Comandos

```powershell
# Backend (desde la raíz del repo)
docker compose -f infra/docker-compose.yml up -d
docker compose -f infra/docker-compose.yml logs -f suwayomi
docker compose -f infra/docker-compose.yml down

# Frontend (desde web/, cuando exista)
pnpm install
pnpm codegen:schema   # introspección de http://localhost:4567/api/graphql -> schema.graphql
pnpm codegen          # tipos y documentos a partir de schema.graphql + operations/
pnpm dev
```

URLs dev: GraphQL `http://localhost:4567/api/graphql` · WebUI de Suwayomi `http://localhost:4567`.
