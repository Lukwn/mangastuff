# lector-manga

Lector de manga privado y autohospedado: **Suwayomi-Server** como backend (extensiones de Mihon) + frontend propio (Vite + React + TypeScript, PWA). Convenciones del proyecto en [CLAUDE.md](CLAUDE.md).

## Arranque rápido (desarrollo)

Requisitos: Docker Desktop (WSL2), Node 26+, pnpm (`npm i -g pnpm`).

```powershell
Copy-Item infra/.env.example infra/.env
docker compose -f infra/docker-compose.yml up -d
```

El primer arranque de Suwayomi tarda unos minutos (descarga WebView/WebUI). Comprueba el estado con:

```powershell
docker compose -f infra/docker-compose.yml ps
```

- API GraphQL: http://localhost:4567/api/graphql
- WebUI integrada de Suwayomi: http://localhost:4567 (útil para depurar; los repos y extensiones se gestionan desde la pantalla Extensiones de la app)

Frontend:

```powershell
pnpm --dir web install
```

```powershell
pnpm --dir web dev
```

La app queda en http://localhost:5173 y Vite redirige `/api` a Suwayomi.

Para tener algo que leer sin instalar extensiones, genera los mangas de prueba en la fuente local:

```powershell
node scripts/seed-test-manga.mjs
```

Los puertos solo escuchan en `127.0.0.1`. Byparr (solver de Cloudflare) no se publica: solo Suwayomi lo usa por la red interna de Compose.

## Producción

Despliegue en la VM ARM64 con Tailscale: [docs/despliegue.md](docs/despliegue.md).

## Estado

- [x] Fase 1 · Arquitectura, `CLAUDE.md`, compose de desarrollo
- [x] Fase 1 · Introspección del esquema GraphQL (Suwayomi v2.4.2373) y codegen (`web/`)
- [x] Frontend · Scaffold (Vite + React + Tailwind + PWA, router, cliente GraphQL)
- [x] Lector · Modo cascada vertical (precarga acotada, progreso sincronizado, capítulo siguiente instantáneo)
- [x] Lector · Página simple LTR/RTL (tecla M para cambiar de modo, modo y dirección por manga)
- [x] Lector · Doble página (LTR/RTL, portada sola, páginas apaisadas solas), zonas táctiles configurables
- [x] Lector · Ajustes por defecto + por manga, *scrubber*, selector de capítulo, Esc, transición al capítulo anterior
- [x] Inicio / Descubrir · «Seguir leyendo» y novedades de tu biblioteca (filtrable por categoría) + AniList con filtros de origen/estado/géneros, modo catálogo paginado, similares y salto a extensiones
- [x] Biblioteca · Pestañas por categoría, búsqueda, filtro "Sin leer", orden persistente, "continuar leyendo"
- [x] Ficha de manga · Detalles, capítulos con acciones de leído/marcador, biblioteca y categorías, actualización desde la fuente
- [x] Biblioteca · Gestión de categorías (crear, renombrar, borrar, reordenar) y actualización de la biblioteca
- [x] Explorar · Fuentes fijadas, buscador de fuentes, filtros nativos por extensión, catálogo infinito y búsqueda global (solo fijadas / todas, aciertos primero)
- [x] Extensiones · Repositorios, instalar / actualizar / desinstalar, filtros de idioma y +18
- [x] Descargas en servidor · Cola `/downloads`, descarga por capítulo y en lote, formato `.cbz` (calidad original)
- [x] Producción · Compose prod (SPA compilada en una imagen Caddy + proxy `/api`), `tailscale serve`, copias de seguridad: guía en [docs/despliegue.md](docs/despliegue.md)
