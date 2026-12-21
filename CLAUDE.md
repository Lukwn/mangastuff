# CLAUDE.md — lector-manga

Lector web de manga **privado y autohospedado**. Backend: **Suwayomi-Server** (reutiliza las extensiones `.apk` de Mihon). Frontend propio centrado en una experiencia de lectura rápida y limpia. Despliegue final en una VM **ARM64** (Oracle Cloud, 2 OCPU / 12 GB) accesible solo por **Tailscale**.

## Estructura

```
infra/   Docker Compose (Suwayomi + Byparr), .env.example; más adelante prod + Caddy
web/     Frontend (Vite + React + TS). De momento solo codegen GraphQL
  codegen.schema.ts / codegen.ts  introspección / generación de tipos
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

### Mapa de la API verificado (Suwayomi v2.4.2373)

Operaciones en `web/src/graphql/operations/`. Lectura de caché = query; scraping remoto = mutación.

| Necesidad | Operación | Notas |
|---|---|---|
| Biblioteca / categorías | `LibraryMangas`, `Categories` | `mangas(condition: { inLibrary: true }, filter: { categoryId })`. La categoría por defecto es `id: 0` |
| Ficha (caché) | `Manga`, `MangaChapters` | Capítulos ordenados por `SOURCE_ORDER DESC` |
| Ficha (remoto) | `FetchMangaAndChapters` | Si `initialized` es false o la lista está obsoleta (`chaptersLastFetchedAt`) |
| Páginas de capítulo | `FetchChapterPages` | **Mutación.** Devuelve `pages: [String!]!` (URLs de imagen) y un posible `syncConflict` |
| Progreso | `UpdateChapterProgress` | `updateChapter(patch: { lastPageRead, isRead })` |
| Fuentes / búsqueda | `Sources`, `FetchSourceManga` | `type`: `SEARCH`, `POPULAR` o `LATEST`, `page` empieza en 1. `source` es `LongString` |
| Repos / extensiones | `ExtensionStores`, `Extensions`, `FetchExtensions`, `Add/RemoveExtensionStore`, `UpdateExtension` | Los repos se llaman *extension stores*; `extensionRepos` está obsoleto. El id de una extensión es su `pkgName` |

Escalares: `LongString` (entero de 64 bits como string: ids de fuente y timestamps en ms), `Cursor`, `Duration` (ISO-8601) → `string`; `Upload` → `File`.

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

# Frontend (desde web/)
pnpm install
pnpm codegen:schema   # codegen.schema.ts: introspección de http://localhost:4567/api/graphql -> schema.graphql
                      # (otra URL: $env:SUWAYOMI_GRAPHQL_URL)
pnpm codegen          # codegen.ts: tipos y documentos a partir de schema.graphql + operations/
pnpm typecheck
pnpm dev              # cuando exista la app Vite
```

URLs dev: GraphQL `http://localhost:4567/api/graphql` · WebUI de Suwayomi `http://localhost:4567`.
