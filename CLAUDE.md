# CLAUDE.md — Mangastuff

**Mangastuff**: lector web de manga **privado y autohospedado**. Backend: **Suwayomi-Server** (reutiliza las extensiones `.apk` de Mihon). Frontend propio centrado en una experiencia de lectura rápida y limpia. Despliegue final en una VM **ARM64** (Oracle Cloud, 2 OCPU / 12 GB) accesible solo por **Tailscale**.

## Estructura

```
infra/   Docker Compose dev (Suwayomi + Byparr) y prod (+ Caddy), .env.example
  web.Dockerfile / caddy/Caddyfile  imagen prod: compila la SPA y la sirve con Caddy (+ proxy /api y límite de login)
  caddy/entrypoint.sh               no arranca con PUBLIC_DOMAIN y sin AUTH_MODE
  docker-compose.monitoring.yml     Beszel + Dozzle (opcional, solo 127.0.0.1)
  scripts/backup.sh                 copias de Suwayomi fuera del volumen (ver docs/despliegue.md)
  clips.Dockerfile                  imagen del servicio de recortes
clips/   Servicio que guarda los recortes y las portadas propias, y trae de MangaDex las portadas de los tomos (Node + TypeScript, sin dependencias ni compilación)
docs/    despliegue.md: guía de la VM (Docker, Tailscale, actualizaciones, copias)
android/ App Android nativa ultraligera (Kotlin + Views del sistema, sin Material ni AppCompat; Room, Coil, SubsamplingScaleImageView)
  app/src/main/java/com/lukwn/lectormanga/
    data/prefs/    AppPrefs, ReaderSettings (2 niveles: por defecto + por manga)
    data/network/  SuwayomiAuth, SuwayomiHttpClient (plain + auth), SuwayomiApi, AniListApi
    data/storage/  SanitizeFilename, SafStorageManager (SAF tree), SeekableZipReader (.cbz random-access),
                   CbzMetadata (lector-manga.json dentro del .cbz), CoverStore
    data/discover/ Recommender (misma lógica que la web), RecommendationRepository, DiscoverGenres
    data/notify/   NewChaptersWorker, NewChaptersChecker, NewChaptersNotifier (avisos de capítulos nuevos)
    data/progress/ ProgressRepository, ChapterProgressTracker, ProgressMerge
    data/clips/    ClipRepository (recortes: primero en el dispositivo, luego en el servidor), ClipsApi
    data/library/  ChapterBatch (reglas de «Juntar capítulos»), BatchRepository, WeeklyIssue e IssueRepository (número de la semana)
    data/covers/   CoverRepository (portadas propias y de los tomos), CoversApi, OwnCover (coverOf)
    data/db/       Room (local_mangas, local_chapters, download_tasks, pending_progress)
    data/download/ ChapterDownloadWorker, ProgressSyncWorker, LocalDownloadManager,
                   ReadingDownloads (siguientes capítulos y borrado al leer),
                   LocalLibraryImporter + DownloadMatcher (recuperan .cbz tras reinstalar)
    data/update/   AppUpdater (GitHub Releases)
    ui/            RootActivity (NavBar: abajo / arriba en sw600dp), widget (controles propios), common, auth, home, library, browse, manga, reader (reader/clipping: recortar), clips (mural y marcadores), covers (elegir portada), ending (página final), author (página de autor), cast (reparto), issue (número de la semana), downloads, history, settings
  licenses/      licencia de la fuente de los titulares (OFL)
  app/src/test/  tests JVM con Robolectric; FakeSuwayomi y FakeStorageProvider simulan servidor y SAF
.github/workflows/android.yml   tests + APK; publica la Release solo si la versión es nueva
.github/workflows/web.yml       lint, tests, build, queries de Android contra el esquema e imagen web
web/     Frontend (Vite + React + TS, PWA)
  codegen.schema.ts / codegen.ts    introspección / generación de tipos
  scripts/check-android-graphql.mjs valida las operaciones GraphQL de Android contra schema.graphql
  pwa-assets.config.ts              iconos PWA generados desde public/icon.svg en el build
  accent-icons.ts                   plugin de Vite: icono y manifiesto de cada color de acento
  src/main.tsx                      providers (TanStack Query, router) + registro del SW
  src/app/                          router, layout, páginas de error/404
  src/features/<feature>/           una carpeta por pantalla: home, library, browse, manga, reader, clips, search, extensions, downloads, history, migration, tracking, covers, ending, author, cast, issue, auth, users
  src/components/                   componentes compartidos (icon, dialog, ink-title, controls, shelf, feedback…) y styles.ts
  src/assets/                       fuentes M PLUS 1 (texto) y Sofia Sans Extra Condensed (titulares), OFL y autoalojadas
  src/lib/                          graphql-client (execute), authorized-fetch, query-client, title-size, cover-tone, sharpest-cover, use-page-scroll
  src/graphql/schema.graphql        esquema introspeccionado (SE COMMITEA)
  src/graphql/operations/*.graphql  queries/mutations del proyecto
  src/graphql/generated/            salida de codegen (NO se commitea; dev/build la regeneran)
```

## Stack y decisiones

- **Frontend:** Vite 8 + React 19 + TypeScript 7 (strict) + Tailwind CSS v4 + `vite-plugin-pwa`.
- **GraphQL:** `@graphql-codegen/cli` (`client-preset` con `documentMode: 'string'` + `schema-ast`) → `TypedDocumentString`. Se ejecutan con `execute(Document, variables, { signal })` de `src/lib/graphql-client.ts`, que lanza `GraphQLRequestError` / `HttpError`. **Sin Apollo ni urql**, y la librería `graphql` no se incluye en el bundle.
- **Datos:** TanStack Query (caché, prefetch del siguiente capítulo, invalidación tras mutaciones). Pasar siempre el `signal` de `queryFn` a `execute`.
- **Routing:** React Router 8 (`createBrowserRouter` en `src/app/router.tsx`; `RouterProvider` desde `react-router/dom`). El lector va fuera del layout y con `lazy` (chunk propio).
- **Tests:** Vitest + happy-dom (`*.test.ts(x)` junto al código).
- **Lint:** oxlint (`.oxlintrc.json`), como la plantilla oficial de Vite. No ESLint: `typescript-eslint` no soporta TypeScript 7.
- **Estado del lector:** Zustand + `persist` (localStorage) para preferencias globales y por manga.
- **Paquetes:** pnpm (`npm i -g pnpm`; Node 26 no trae corepack).
- **Solver Cloudflare:** Byparr (drop-in de FlareSolverr; Suwayomi lo usa vía `FLARESOLVERR_URL`).
- **Acceso:** por defecto sin auth HTTP (dev → `127.0.0.1`; prod → `tailscale serve` → Caddy `:8080`). Modo opcional público sin VPN (DuckDNS + HTTPS Let's Encrypt automático en Caddy): definir `PUBLIC_DOMAIN`, `PUBLIC_BIND_IP` (IP privada de la NIC si convive con `tailscale serve`) y `AUTH_MODE=ui_login` en `infra/.env`. `AUTH_USERNAME`/`AUTH_PASSWORD` no se fijan en el compose para que los cambios desde **Mi cuenta** (`features/auth/account-dialog.tsx`) persistan en `server.conf`. La web (`src/lib/auth.ts` + `features/auth/auth-gate.tsx`) gestiona el JWT de Suwayomi (`Authorization: Bearer` + cookie `suwayomi-server-token` en `/api` para las `<img>`) con refresco automático y pantalla de login ante 401 o `UnauthorizedException` de GraphQL. `execute` renueva el token caducado antes de enviar, así que no hay pantalla de «comprobando sesión».
- **Actualizaciones de la PWA** (`app/app-update.ts`, `registerType: 'prompt'`): una versión nueva se aplica cuando la pestaña queda oculta, nunca delante del usuario, y no en el lector, con un diálogo abierto o en un campo de formulario.

## Reglas de la API (Suwayomi) — IMPORTANTE

- **Solo GraphQL** (`/api/graphql`). Nada de endpoints REST, **excepto** las URLs de imagen que devuelva la propia API (páginas, portadas), que se usan tal cual, y `/api/clips`, que no es de Suwayomi sino del servicio propio de recortes.
- **No inventar campos, argumentos ni mutaciones.** La fuente de verdad es `web/src/graphql/schema.graphql`. Antes de escribir una operación, búscala ahí. El esquema cambia entre versiones de Suwayomi.
- Si se sube `SUWAYOMI_TAG`: regenerar esquema (`pnpm codegen:schema`), luego `pnpm codegen`, y arreglar lo que rompa. Commitear el esquema junto con el cambio de tag.
- Suwayomi usa **mutaciones** para forzar el scraping remoto (refrescar capítulos de un manga, obtener las páginas de un capítulo, etc.); las **queries** solo leen lo que ya está en su base de datos. Al abrir un capítulo/ficha, decidir explícitamente si basta la caché o hay que lanzar la mutación de fetch.
- `lastPageRead` se recorta al número de páginas del capítulo, desconocido hasta que se piden: para guardar una página en un capítulo nunca abierto, lanzar antes `FetchChapterPages`.
- El progreso (capítulo y última página leída) se sincroniza contra Suwayomi con su mutación correspondiente; con *debounce* y al salir del capítulo, nunca en cada scroll.

### Mapa de la API verificado (Suwayomi v2.4.2539)

Operaciones en `web/src/graphql/operations/`. Lectura de caché = query; scraping remoto = mutación.

| Necesidad | Operación | Notas |
|---|---|---|
| Biblioteca / categorías | `LibraryMangas`, `Categories`, `CreateCategory`, `RenameCategory`, `DeleteCategory`, `ReorderCategory`, `UpdateLibrary`, `LibraryUpdateStatus`, `StopLibraryUpdate`, `UserUpdateSettings`, `SetUserUpdateSettings` | `mangas(condition: { inLibrary: true }, filter: { categoryId })`. La categoría por defecto es `id: 0` |
| Ficha (caché) | `Manga`, `MangaChapters` | Capítulos ordenados por `SOURCE_ORDER DESC` |
| Ficha (remoto) | `FetchMangaAndChapters` | Si `initialized` es false o la lista está obsoleta (`chaptersLastFetchedAt`) |
| Ficha (acciones) | `SetMangaInLibrary`, `UpdateMangaCategories`, `UpdateChapters` | Categorías con `addToCategories` / `removeFromCategories` (diferencia, no `clearCategories`) |
| Páginas de capítulo | `FetchChapterPages` | **Mutación.** Devuelve `pages: [String!]!` (URLs de imagen) y un posible `syncConflict` |
| Progreso | `UpdateChapterProgress` | `updateChapter(patch: { lastPageRead, isRead })` |
| Fuentes / búsqueda | `Sources`, `FetchSourceManga` | `type`: `SEARCH`, `POPULAR` o `LATEST`, `page` empieza en 1. `source` es `LongString` |
| Historial | `ReadingHistory`, `ReadingsBetween` | Capítulos con `lastReadAt > 0`, el último primero; el segundo, entre dos fechas (el mes en viñetas). Solo BD |
| Marcadores | `Bookmarks` | Capítulos con `isBookmarked`, con su manga. Solo BD |
| Metadatos propios | `GlobalMetas`, `SetGlobalMeta`, `DeleteGlobalMeta`, `SetMangaMetas` | Clave/valor en Suwayomi, compartido entre web y Android |
| Seguimiento | `Trackers`, `SearchTracker`, `BindTrack`, `BindTrackRecord`, `UpdateTrack`, `FetchTrack`, `UnbindTrack`, `TrackProgress`, `LoginTracker*`, `LogoutTracker` | Suwayomi **no** envía el progreso por sí solo: lo pide el cliente con `TrackProgress` |
| Cuentas | `CurrentUser`, `Users`, `UserCodes`, `CreateRegistrationCode`, `CreateRecoveryCode`, `RevokeUserCode`, `UpdateUser`, `SetPassword`, `RedeemRegistrationCode`, `RedeemRecoveryCode` | Ver «Cuentas y permisos» |
| Repos / extensiones | `ExtensionStores`, `Extensions`, `FetchExtensions`, `Add/RemoveExtensionStore`, `UpdateExtension` | Los repos se llaman *extension stores*; `extensionRepos` está obsoleto. El id de una extensión es su `pkgName` |

Escalares: `LongString` (entero de 64 bits como string: ids de fuente y timestamps), `Cursor`, `Duration` (ISO-8601) → `string`; `Upload` → `File`.

**Unidades de los timestamps (verificado):** `inLibraryAt`, `lastFetchedAt`, `chaptersLastFetchedAt`, `lastReadAt` y `fetchedAt` van en **segundos** Unix; `uploadDate` va en **milisegundos**. Convertir siempre según el campo.

**Última lectura de un manga:** `lastReadChapter` es el último abierto (de uno sin leer, cualquiera con `lastReadAt` 0); `latestReadChapter`, el más avanzado de los terminados. Para saber cuándo se leyó, siempre el primero (web: `lastReadAt` en `library-utils.ts`).

## Diseño de la web

- **Idea: una revista de manga impresa.** Fondo negro liso (`#0b0b0b`), blanco y un solo color de acento (amarillo por defecto); titulares enormes en negra condensada, ilustraciones a sangre sin velos ni degradados y esquinas rectas. Nada de brillos de fondo, tramas de puntos, iconos decorativos ni etiquetas en mayúsculas encima de los títulos: era lo que hacía que pareciera una plantilla.
- **Titulares** (`title`): los de mangas, con `InkTitle` (`components/ink-title.tsx`), que los recorta sobre la ilustración en un bloque del color de la página. `titleSize` (`lib/title-size.ts`) calcula en CSS el tamaño y el número de líneas a partir del ancho de las letras, sin medir el DOM; `InkTitle` pone `--title-w`; quien lo usa, `--title-h` y `--title-max`. Si se cambia la fuente, rehacer la tabla `ADVANCES`.
- **Ningún hueco negro sin motivo** (daba la impresión de que faltaba el fondo). Donde una portada llena solo la derecha (ficha y autor sin ilustración ancha), a la izquierda va la misma portada **a una tinta** (`OneInk`): ampliada, en negro sobre el color de su lomo, aclarado si hace falta (`paperOf` en `lib/cover-tone.ts`). La tinta se calcula en un `<canvas>` (`lib/ink.ts`, `lib/cover-print.ts`): negro donde la imagen es más oscura que su alrededor, para que una miniatura ampliada salga nítida. Se le pasa la misma portada que se ve al lado, también si es de AniList; como lee los píxeles, esa `<img>` lleva `crossOrigin={crossOriginOf(src)}` antes de `src`, o se descargaría dos veces. En la ficha espera a saber que no hay ilustración de AniList, para no enseñar las dos. En Inicio no: el usuario la vio saturada, y el negro lo llenan el título y el número.
- **Las demás páginas** toman la portada del manga leído más recientemente (`coverManga` y `sharpCoverOf`, repartida por `AppLayout` con `PageArtContext`): `PageHeader` recorta el título y los botones sobre una franja (`ArtStrip`), solo desde `sm`; `ArtPage`, para las páginas sin nada que enseñar (404, sin permiso, ruta no válida), también en móvil. Con la biblioteca vacía no hay ilustración. Mientras la franja se ve, la barra solo ocupa su esquina; al pasar de largo vuelve a todo el ancho, para que la lista no asome al lado.
- **Las cajas se ven por su filete** (`panel`), no por su gris. Las páginas usan todo el ancho: desde `lg`, en dos columnas (Historial, Descargas, Usuarios, Seguimiento). `EmptyState` es una caja alineada a la izquierda, sin icono.
- **Lo que flota es tinta plana**: sin cristal, desenfoques, sombras ni esquinas redondas (solo son redondos los indicadores de carga). Diálogos (`Dialog`, utilidad `sheet`): viñeta negra con filete blanco. Menú «···»: bloque blanco. Controles del lector: bloques negros en las esquinas y una franja abajo. Botones sobre ilustraciones: variante `ink`.
- `bleed` llega a los bordes de la ventana con `--edge-start` / `--edge-end`, que incluyen el margen sobrante en pantallas anchas. `--page-top` y `--stick-top` dejan sitio a la barra: lo que se quede fijo arriba usa `top-(--stick-top)`.
- **Un significado por color:** el blanco actúa (botones; el acento al pasar por encima); el acento (`obi`, la faja del tomo) = nuevo, sin leer, progreso, notas y marcadores. Nunca hay dos acentos a la vez.
- **Color de acento a elegir** (`lib/accents.ts`, `lib/accent.ts`; selector en «Más», `app/accent-picker.tsx`): ocho colores, guardado en cada dispositivo (`lector.accent`). Cambia `--color-obi`, el logo, el icono de la pestaña y el manifiesto. **Android ofrece la misma paleta en `ui/common/Accent.kt`: cambiar las dos a la vez.** Un color nuevo debe leerse sobre negro y con letra negra encima (contraste ≥ 4,5; hay un test). Usar siempre el token `obi`, nunca el hexadecimal.
- El color de los lomos sale de la portada (`lib/cover-tone.ts`, una vez por dispositivo, `lector.cover-tones`).
- Los colores, radios y sombras son tokens de `@theme` en `src/index.css`; no usar `neutral-*` ni colores sueltos. Ahí están también las utilidades propias (`title`, `bleed`, `spine`, `skeleton`, `panel`, `field`, `switch`, `range`, `sheet`…).
- Botones, chips y rejillas de portadas: clases de `src/components/styles.ts` (`buttonClass`, `iconButtonClass`, `chipClass`, `COVER_GRID`). Diálogos siempre con `Dialog`; estados vacíos, errores y esqueletos con `feedback.tsx`.
- **Navegación:** palabras en la letra de los titulares sobre un bloque del color de la página, sin cristal ni esquinas redondas. Desde `sm`, arriba: recorta la esquina de la ilustración en Inicio y la ficha, y ocupa todo el ancho en las demás; en móvil, una franja abajo. Lo que se queda fijo debajo (pestañas de la biblioteca, fechas del historial) sigue el mismo estilo. «Más» abre un índice a toda altura (`app/index-panel.tsx`) con historial, seguimiento, extensiones y cuenta (y descargas en móvil).
- **Buscar** (`features/search/`): capa a pantalla completa con la biblioteca, que también se abre escribiendo en cualquier pantalla menos el lector (`useTypeToSearch`; no si el foco está en un campo o hay un diálogo abierto).
- En un `useEffect`, `scrollTo` y similares siempre entre llaves: en Chromium reciente devuelven una promesa y React la tomaría por la función de limpieza.
- `<ScrollRestoration/>` en `app-layout.tsx`: sin él, una página nueva se abre con el desplazamiento de la anterior.
- La portada viaja de la tarjeta a la ficha con *view transitions* (`markCover` en `lib/view-transition.ts`): solo se nombra la pulsada, para no animar toda la rejilla. Todo respeta `prefers-reduced-motion`.
- `useMangaArt` (`features/home/manga-art.ts`) pide a AniList el banner solo si ya se conoce su id; si no, se usa la portada. `useSharpestCover` prefiere la mayor de las dos versiones de una portada (Suwayomi / AniList), pero nunca cambia la que se está viendo, porque suelen ser dibujos distintos: la recuerda (`lector.sharp-covers`) y la usa desde la siguiente visita.
- En listas `grid` de una columna, poner `grid-cols-1`: con la columna implícita, un nombre largo ensancha la fila y se sale en móvil.

## Reglas del lector (prioridad máxima)

- Modos: cascada vertical continua (sin huecos), página simple LTR/RTL, doble página LTR/RTL con offset de portada.
- Fondo del lector **`#000000`**; barra de controles con auto-ocultación.
- Precarga con `new Image()` + `img.decode()` en una **ventana acotada** (N configurable) + inicio del siguiente capítulo. Sin `loading="lazy"` dentro de la ventana precargada (evita parpadeos).
- **RAM en tablet (cascada):** precarga limitada a la ventana, **nunca decodificar un capítulo entero de golpe**; liberar/desmontar imágenes lejanas (reservar su altura para que no salte el scroll). Los webtoons tienen imágenes muy altas: medir, no suponer.
- Página actual en cascada vía IntersectionObserver.
- Atajos: flechas, A/D, espacio, F (pantalla completa), M (cambio de modo), R (recortar), P (reparto). Zonas táctiles configurables.

### Implementación actual (`web/src/features/reader/`)

- `reader-page.tsx` carga capítulo + páginas y monta `ReaderSession` con `key={chapterId}`: todo el estado se reinicia por capítulo.
- **Vistas intercambiables**: `ReaderSession` monta la vista del modo activo (`cascade/`, `paged/`). Todas implementan `ReaderViewHandle` (`reader-view.ts`: `step(±1, { scrollFirst })`, `goToPage`). El teclado emite lados físicos (←/→, A/D) que la sesión traduce a orden de lectura según la dirección (`sideToDelta`); Espacio/AvPág son siempre "adelante". Cambiar de modo (tecla M o ajustes) remonta la vista en la página actual.
- **Ajustes en dos niveles** (`reader-settings.ts`, Zustand + `localStorage` `lector.reader-settings`, v5 con migración desde versiones anteriores; la 5 añade `zoomWide` a lo guardado en la 4): `defaults` + `mangaOverrides[mangaId]` para lo que depende del manga (modo, dirección, ancho de cascada, ajuste paginado, portada sola, recortar márgenes, acercar las páginas dobles); `useMangaSettings` los combina. Lo que depende del dispositivo es global: ancho máximo (px o %), páginas precargadas, zonas táctiles. El panel elige dónde se guardan los cambios ("Este manga" / "Por defecto") y permite restablecer el manga. M siempre escribe en el manga. La dirección solo afecta a los modos paginados.
- `image-preloader.ts`: descarga **y decodifica** una ventana priorizada (concurrencia 3); lo que sale de la ventana se cancela o se libera. La `<img>` solo se monta cuando su imagen está decodificada.
- `cascade/`: cada página tiene siempre un contenedor con `aspect-ratio` (tamaño estimado 720×1040 hasta conocer el real), de modo que desmontar imágenes no mueve el scroll. Ventana montada: actual −1 … actual + `preloadAhead`.
- **Páginas dobles en cascada** (`cascade/page-layout.ts`): solo con el ancho «Limitado», una página apaisada se sale de la columna, centrada: hasta el doble de su ancho, sin pasar del ancho de la ventana (sin la barra de desplazamiento) ni ser más alta que ella, y nunca más estrecha que la columna. Los webtoons quedan fuera, porque sus tiras suelen venir troceadas en imágenes apaisadas: se reconocen por sus géneros (`isVertical`) o por tener alguna página más de 2,2 veces más alta que ancha. El alto se mide en `svh`, no en `dvh`, para que no cambie al plegarse la barra del navegador en el móvil.
- **Compensación de scroll manual**: al conocer el tamaño real de una página que está entera por encima del viewport (tolerancia 1 px), se hace `scrollBy` con la diferencia. `overflow-anchor` se desactiva porque Safari (iPad) no lo soporta.
- **Inicio/Fin los gestiona el lector** (`goToPage`): los saltos nativos calculan el destino con alturas estimadas y se quedan cortos cuando llegan las reales.
- **Al cambiar el ancho** (girar la tablet, redimensionar), la cascada conserva la página y el punto de ella que había en la línea de página actual: el ancla se recuerda al hacer scroll, porque cuando llega el aviso la altura ya ha cambiado.
- El panel de fin de capítulo cuenta como "última página" para la línea de página actual (45 % del viewport); si no, tras un salto al final nunca se marcaría como leído.
- Progreso (`use-reader-progress.ts`): `lastPageRead` en base 0 con *debounce* de 1,5 s, *flush* con `keepalive` al salir/ocultar la pestaña, `isRead: true` al llegar a la última página (nunca se desmarca al volver atrás).
- **Progreso sin confirmar** (`pending-progress.ts`): cada guardado se anota antes en `localStorage` (`lector.pending-progress`) y se borra cuando el servidor lo confirma. Lo pendiente se envía al entrar, al recuperar la conexión, al volver a la pestaña y tras el siguiente guardado; gana lo más reciente según `lastReadAt`. Las copias de otros grupos también pasan por ahí, con `lastPageRead = -2`: solo marcar como leído. **Android tiene las mismas reglas en `ProgressMerge.kt`: cambiar las dos a la vez.**
- **El mismo capítulo de varios grupos** (`features/manga/chapter-copies.ts`): «Siguiente» y «Anterior» se saltan las copias (mismo número, contiguas y de otro `scanlator`) y prefieren el grupo que se está leyendo; al terminar uno, sus copias se marcan como leídas solo con `isRead`, para que no salgan en el historial. Con el mismo grupo o sin grupo no son copias: pueden ser partes de un capítulo, y perder contenido es peor que repetir. **Android tiene la misma regla en `ui/common/ChapterCopies.kt`: cambiar las dos a la vez.**
- A 4 páginas del final se resuelve la lista de páginas del siguiente capítulo y se decodifican sus 2 primeras: el cambio de capítulo es instantáneo. En modos paginados, en el primer pliego se precarga la última página del capítulo anterior; retroceder desde ahí abre el anterior **por su final** (estado de navegación `startAt: 'end'`, `reader-location.ts`).
- `paged/paged-reader.tsx`: **un solo lector para página simple y doble**. Agrupa las páginas en pliegos con `paged/spreads.ts` (función pura: portada sola opcional; una página apaisada, `width > height` medido al decodificar, va siempre sola y no descuadra el resto; en página simple todos los pliegos son de 1). La posición es un índice de página, así que reagrupar al conocer tamaños no mueve al lector. Un pliego solo sustituye al visible cuando **todas** sus páginas están decodificadas (spinner con retardo si tarda). En RTL la primera página del pliego va a la derecha. El índice `pages.length` es un pliego virtual con el panel de fin. Ajuste: pantalla / ancho / alto / original; Espacio desplaza dentro de páginas altas antes de pasar.
- **Recortar márgenes** (`paged/page-trim.ts`, ajuste `trimMargins`, activado por defecto): solo en los modos paginados. Quita el borde blanco o negro del escaneado midiendo la página a 400 px de ancho; una línea con tinta de verdad nunca es margen, así que un dibujo a sangre o un bocadillo al borde se quedan como están. Las dos páginas de un pliego pierden lo mismo (`pairMargins`), para que sigan alineadas. Se dibuja con `object-view-box`, que solo tiene Chromium: en los demás no se recorta ni se ofrece el ajuste (`canTrim`). Lo recortado viaja con la página (`SourcePage.trim`) para que las tijeras corten la viñeta en su sitio. **Android tiene la misma medida en `ui/reader/PageTrim.kt`: cambiar las dos a la vez.**
- **Páginas dobles por mitades** (`paged/wide-zoom.ts`, ajuste `zoomWide`, activado por defecto): solo en los modos paginados con la página ajustada a la pantalla. Una página apaisada que va sola se ve entera 500 ms y se acerca a la mitad por la que se empieza a leer; «siguiente» pasa a la otra mitad antes de cambiar de página, y «anterior», al revés (volviendo desde una página posterior se entra por la última mitad). Decide la forma de la ventana, no el dispositivo, y solo si gana al menos un 25 %: en un monitor 16:9 se queda entera. **Android tiene la misma regla en `ui/reader/WideZoom.kt`: cambiar las dos a la vez.**
- Progreso en doble página: cuenta la **última** página visible del pliego; el indicador muestra el rango ("2-3 / 10").
- Entrada: `tap-zones.ts` (tercios; los laterales siguen la dirección; normal / invertidas / desactivadas; también en cascada), `paged/use-paged-gestures.ts` (toques, *swipe* horizontal solo con ajuste pantalla/ancho, rueda del ratón al llegar al borde) y `use-reader-keyboard.ts` (Esc funciona aunque el foco esté en un control).
- **El tomo se abre** (`open-tome.ts`, `tome-opening.tsx`): al leer desde Inicio o la ficha, la portada (`data-tome`) viaja al centro y se abre sobre las páginas ya decodificadas; `TomeOpening` vive junto al `RouterProvider`, para sobrevivir al cambio de pantalla. Cualquier tecla o toque la salta. No aparece con `prefers-reduced-motion`, con el ajuste `tomeOpening` desactivado ni en los webtoons, que se reconocen por sus géneros (`isVertical`).
- **Fin de capítulo** (`chapter-end-panel.tsx`): portada, número del siguiente y cuándo se acabaría al ritmo del último mes (`reading-pace.ts`; no se muestra con menos de 3 capítulos recientes).
- **El gesto que pasa página también pasa del panel de fin**, sin tener que apuntar al botón: en paginado, tocar o deslizar; en cascada, tocar o pulsar la tecla estando ya abajo del todo (en Android, también un tirón nuevo hacia arriba). El desplazamiento que solo llega al final nunca cambia de capítulo, y una tecla mantenida tampoco en cascada. En Android, el paginador tiene para esto una página en blanco detrás del panel, que no es un pliego.
- HUD (`reader-chrome.tsx`): selector de capítulo, *scrubber* de página (invertido en RTL) y enlaces anterior/siguiente. Los controles pierden el foco tras usarlos con puntero, para que Espacio/flechas vuelvan al lector; mover el *scrubber* no oculta el HUD aunque la cascada haga scroll.

## Recortes y marcadores

- **Servicio `clips/`:** Suwayomi no puede guardar imágenes, así que los recortes van a un servicio propio. No tiene cuentas: pregunta a Suwayomi de quién es el token (`CurrentUser`, guardado 60 s) y usa una carpeta por usuario en `/data`, con un `.json` y una imagen por recorte. La cookie solo vale para leer (`GET`); para escribir hace falta la cabecera.
- Borrar solo marca el recorte y se purga a los 7 días: permite «Deshacer» y que la marca llegue a la copia diaria. Límites: imagen de 4 MB y 5000 recortes por cuenta.
- El cliente puede mandar el `id` (UUID v4): repetirlo devuelve el recorte que ya existe (200 en vez de 201), aunque esté borrado. Así un reintento de Android nunca crea dos.
- La web lo llama con `authorizedFetch` (`lib/authorized-fetch.ts`), que renueva el token como `execute`. En dev, Vite redirige `/api/clips` a `CLIPS_URL` (por defecto `localhost:4568`).
- **Recortar** (`features/reader/clipping/`): pulsación larga sobre una viñeta, tecla R o tijeras del lector. `find-panels.ts` busca las viñetas en los píxeles de la página (función pura, sin modelo ni red): acierta en la mayoría, pero junta las que casi se tocan o tienen el corte muy inclinado; por eso los bordes se pueden mover. Pulsar en el hueco elige la más cercana (`panelAt`). En las tiras se analiza solo lo que se ve.
- El recorte se corta de la imagen original, no de lo que se ve en pantalla, y se sube en segundo plano desde `clip-store.ts`, fuera del lector, para que cambiar de capítulo no lo pierda.
- **`/clips`** (`features/clips/`): mural de recortes y, con `?ver=marcadores`, los capítulos marcados. «Ir a la página» abre el lector como visita (`page` en el estado de navegación, `visiting` en `use-reader-progress.ts`): no toca el progreso hasta que se lee más allá de lo leído.
- **Descargar un recorte** (`clip-download.ts` ↔ `ClipExport.kt`, mismo nombre de archivo): se guarda la imagen tal como está almacenada, sin recomprimir; el formato sale de la imagen, no de la URL. En Android 10 o posterior va a `Pictures/Mangastuff`; en 8 y 9 se pregunta dónde, para no pedir permiso de almacenamiento.

## Portada propia (`web/src/features/covers/`)

- Cada cuenta puede cambiar la portada de un manga por la de un tomo o un recorte suyo, encuadrada a mano (`/manga/:id/portada`, menú «···» de la ficha; `?recorte=<id>` la abre con ese recorte elegido).
- La imagen se sube al servicio (`POST /api/clips/covers`, una carpeta `covers/` por cuenta, 1 MB como mucho) y **nunca se borra ni se cambia**; cuál usa cada manga lo dice la meta de Suwayomi `lector.cover` (el id, o `''` = la original). Por eso deshacer es escribir el valor anterior y al cambiar de fuente basta con copiar la meta.
- **Donde se enseñe un manga del usuario, usar `coverOf(manga)`** (`lib/own-cover.ts`), nunca `thumbnailUrl`, y pedir `meta` en la query. Los catálogos, «Mejores coincidencias» y el cambio de fuente enseñan a propósito la portada de cada fuente.
- La portada propia gana a `useSharpestCover` y al banner de AniList en la ficha.
- **Portadas de los tomos** (`clips/src/volumes.ts`): vienen de MangaDex y las pide el servicio, porque MangaDex rechaza a los navegadores. Se busca por título, pero solo vale la obra cuyo enlace a AniList coincide. También da qué capítulos trae cada tomo; sus datos tienen errores, así que un tomo que no cuadra se queda sin capítulos. Una respuesta buena se guarda un día en memoria. Las imágenes pasan por el servicio (`?size=256|512`), solo con sesión: no debe ser un proxy abierto.

## Página final (`web/src/features/ending/`)

- `/manga/:id/fin`: al terminar una serie acabada (`isSeriesFinished`: estado completado, último capítulo leído y al menos el 90 % de los distintos; varias traducciones del mismo número cuentan una vez). En los modos paginados se llega pasando la última página (`onFinish` de `PagedReader`); en cascada, desde el panel final. Después, desde el menú «···» de la ficha.
- El lector pasa el capítulo recién terminado en el estado de navegación (`justRead`), porque puede no estar guardado todavía.
- Las fechas salen de `lastReadAt`: releer un capítulo las mueve. Si faltan muchas, la página no habla de días.
- Cada sección espera a las de arriba para que nada se mueva mientras se mira.

## Descargas en servidor (`web/src/features/downloads/`)

- `/downloads`: cola de descargas activa con *polling* adaptativo (1,5 s descargando, 5 s pausada, parada si está vacía), pausar/reanudar (`StartDownloader` / `StopDownloader`), vaciar cola (`ClearDownloader`) y quitar elementos (`DequeueChapterDownloads`).
- **Formato `.cbz` original:** ajustes de `downloadAsCbz` y `autoDownloadNewChapters` (sin recomprimir imágenes; calidad original de la fuente).
- Lista de mangas descargados en la VM (`downloadCount > 0`). En la ficha (`chapter-list.tsx`), botón de descarga directa por capítulo (`↓` / progreso con cancelar / `!` reintentar / `✓`) y menú masivo (`Sin leer`, `Siguientes 5/10`, `Todos`, `Borrar descargados`).

## Inicio y Descubrir (`web/src/features/home/`)

- `/` muestra **Inicio**, en este orden: portada con el último manga a medias (`continue-hero.tsx`), «Nuevo» en amarillo (`news.tsx`), «Tu estantería» de lomos, con las categorías como filtro (`book-shelf.tsx`), el mes en viñetas (`features/history/month-page.tsx`) y **Descubrir**, alimentado por la API pública GraphQL de **AniList** (`anilist-client.ts`, sin auth y con CORS). Todo lo local sale de `LibraryMangas`. La Biblioteca está en `/library`. Mientras carga la biblioteca se reserva el sitio de la portada (`ContinueHeroSkeleton`) y «Descubrir» espera.
- **La portada de Inicio desde `md`** («Titular, foto y pie»): sobre negro, el título y el número del capítulo que toca en acento; debajo, la ilustración de AniList entera, de borde a borde y sin nada encima; la barra de progreso como su canto, y el botón. Sin ilustración ancha, la misma franja con 7 portadas de tomos (`front-volumes.ts`): el tomo por el que se va en color y los demás apagados, para que no sature; se necesitan 6 como mínimo. Sin tomos (lo normal en los webtoons, que ni se preguntan) o con portada propia, la portada entera a la derecha. En móvil, y en Android, sigue siendo la portada con el título recortado.
  - Las dos disposiciones no miden lo mismo, así que hay que saber cuál toca antes de pintar: lo que se enseñó en la última visita se recuerda (`lector.front-banner`), se espera a AniList y a MangaDex 2,5 s como mucho y, una vez decidido, no cambia (`use-front-page.ts`). Lo que llega tarde sirve para la visita siguiente.
- **Descubrir se compone como una revista, no con carriles** (el usuario los rechazó: siete filas iguales), un archivo por bloque (`discover-lead.tsx`, `discover-because.tsx`…): una recomendación en grande, «Más para ti» (6), hasta dos «Si te gusta X» con la portada propia a una tinta, «Popular» (página blanca, del 1 al 10), «Recién estrenados» (6) y cuatro enlaces al catálogo.
  - El reparto y los textos salen de `discover-layout.ts` (funciones puras): ningún manga sale dos veces ni está en la biblioteca, y las filas de portadas siempre están completas. **Android tiene las mismas reglas en `data/discover/DiscoverLayout.kt`: cambiar las dos a la vez.**
  - En «Para ti» la ilustración va entera y sin nada encima: no debe parecerse a la portada de Inicio. El color de su página es el que da AniList (`coverImage.color`, sin leer la imagen), aclarado con `paperOf` hasta un contraste de 4,5. Sin ilustración, la portada a una tinta.
  - No se enseña nada hasta tener las recomendaciones y los carriles, para que nada cambie de sitio.
- `DiscoverHome` trae «Popular» y los estrenos de los últimos 18 meses. El origen (`Todos` / `Manga` / `Manhwa` / `Manhua`, persistido en `lector.home-settings`) está siempre a la vista; estado, géneros y orden, solo en el modo catálogo (`discover-catalog.tsx`, paginado con scroll infinito, `DiscoverBrowse`), que se abre desde los enlaces.
- **Recomendaciones personales** (`recommender.ts`, funciones puras; `recommendation-queries.ts`): «Para ti» y «Si te gusta…» suman lo que recomiendan los lectores de AniList a partir de los 10 mangas que más pesan (`pickSeeds`: lectura reciente y avanzada; lo abandonado casi no cuenta). Se renuevan una vez al día o al cambiar esos mangas, porque AniList limita las peticiones. Entre dos obras con el mismo título se elige la más conocida (`bestTitleMatch`). Con pocas sugerencias, «Para ti» recurre a los 2 géneros más frecuentes de la biblioteca. **Android tiene la misma lógica en `data/discover/Recommender.kt`: cambiar las dos a la vez.**
- El id de AniList de cada manga se guarda en Suwayomi (`lector.anilistId`; `none:<día>` si no se encontró, y se reintenta a los 30 días) y «No me interesa» en `lector.hidden.<id>`: los comparten la web y Android.
- **Pitfall de AniList:** omitir variables opcionales (`country`, `genres`, `status`, `minStartDate`) cuando no se filtran — enviar `null` explícito hace que AniList devuelva listas vacías (`IS NULL`).
- Pulsar una tarjeta abre `DiscoverPreviewDialog` (`<dialog>` nativo) con portada, banner, sinopsis limpia, nota, géneros, carril de **Similares** (`MediaRecommendations`) y enlace directo a la biblioteca (si ya coincide por título/sinónimo) o a la búsqueda global (`/browse/search?q=...`) pasando `state: { altTitles }` para probar títulos alternativos (inglés, romaji, sinónimos) en un clic.

## Biblioteca (`web/src/features/library/`)

- Una sola query (`LibraryMangas`) trae toda la biblioteca con los ids de categoría de cada manga; pestañas, búsqueda, filtro "Sin leer" y orden se resuelven en cliente con funciones puras (`library-utils.ts`), así que cambiar de pestaña es instantáneo.
- Los mangas sin categoría pertenecen a la categoría por defecto (`id: 0`, "Default"), que se oculta si está vacía salvo que sea la única (como Mihon).
- La pestaña activa va en la URL (`?categoria=<id>`); orden, dirección y "Sin leer" se guardan en `localStorage` (`lector.library-settings`).
- Búsqueda sin tildes ni mayúsculas (`normalizeForSearch`). Órdenes: alfabético, última lectura, último capítulo, fecha de añadido, sin leer; cada uno con su dirección natural.
- Tarjeta: portada (`loading="lazy"`, con respaldo si falla), contador de no leídos y botón "continuar" al `firstUnreadChapter`.
- Guardar progreso en el lector invalida `libraryMangas` para que los contadores estén al día al volver.
- Gestión de categorías (`manage-categories-dialog.tsx`): `<dialog>` nativo para crear, renombrar en línea (Esc cancela solo la edición), reordenar (`↑`/`↓` usando el `order` del vecino) y borrar con confirmación en línea; también permite crear categorías al vuelo desde el selector de la ficha (`category-dialog.tsx`). La categoría por defecto (`id: 0`) no es editable.
- Actualización de la biblioteca: botón «Actualizar» (`UpdateLibrary`) con seguimiento por *polling* cada 2 s (`LibraryUpdateStatus`) y botón «Detener» (`StopLibraryUpdate`). Al terminar, se invalidan biblioteca, categorías, fichas y listas de capítulos (sin tocar `chapterPages`).

## Ficha de manga (`web/src/features/manga/`)

- **Caché primero.** `Manga` y `MangaChapters` (la misma query que usa el lector) se muestran al instante. Al abrir la ficha se decide una vez (`fetchNeed` en `chapter-utils.ts`): si nunca se obtuvo (`initialized` false, `chaptersLastFetchedAt` 0 o sin capítulos) se lanza `FetchMangaAndChapters` mostrando «Obteniendo capítulos…»; si la lista tiene más de 24 h, se refresca en segundo plano sin ocultar la caché; si no, nada. Botón «Actualizar» para forzarlo.
- El resultado del *scraping* se escribe directamente en la caché de TanStack Query (`setQueryData`) y se invalida la biblioteca.
- Botón principal: «Empezar a leer» / «Seguir por el <número>» (`firstUnreadChapter`) / «Releer desde el principio» (`readTarget`).
- Lo demás (biblioteca, categorías, seguimiento, cambio de fuente…) está en el menú «···» (`more-menu.tsx`); las mutaciones invalidan ficha, biblioteca y categorías.
- **Tomos** (`volume-groups.ts`, `use-volume-groups.ts`, `volume-shelf.tsx`, `volume-panel.tsx`): tira de portadas y, debajo, el tomo abierto con sus capítulos. La vista elegida («Tomos» o «Capítulos») se recuerda (`lector.manga-page-settings`). Manda el nombre del capítulo («Vol.7 Ch.55») y, si no lo dice, los rangos de MangaDex, que tienen muchos huecos: lo dudoso va a un grupo sin tomo («Entre el 7 y el 61»), nunca bajo una portada que pueda no ser la suya, y con menos de la mitad de los capítulos colocados no se ofrece la vista. Los webtoons no la tienen. Se espera a los datos 2,5 s como mucho; si llegan después, solo aparece la pestaña, para no mover lo que se está leyendo.
- **Juntar capítulos** (`chapter-batch.ts`, `batch-dialog.tsx`, menú «···»): la serie no sale en «Nuevo» ni en la portada de Inicio, y Android no avisa, hasta que reúne 3, 5, 10 o 20 capítulos sin leer (meta `lector.batch`). Solo se junta lo que llega estando al día: quien va por la mitad de un lote la sigue viendo. Una serie terminada nunca espera. Suwayomi, por defecto, no busca capítulos en las series con alguno sin leer ni en las no empezadas, así que al elegir un tamaño se desactivan antes `excludeUnreadChapters` y `excludeNotStarted` de la cuenta (`setUserSettings`); si eso falla, no se guarda nada.
- «Similares» (`similar-mangas.tsx`): recomendaciones de AniList para ese manga; oculto si no está en AniList.
- **La historia sigue** (`features/home/story.ts`, `story-titles.tsx`): precuelas, secuelas y obra principal según AniList, bajo el titular de la ficha, en la vista previa de Descubrir y como primera propuesta de «Y ahora» en la página final. Fuera novelas, obras para adultos que no estén en la biblioteca y los demás tipos de relación. Lo que ya está en la biblioteca sale con su título de aquí y abre su ficha. Llega con las recomendaciones en una sola petición (`fetchMediaConnections`). Android: `data/discover/Story.kt` (cambiar las dos a la vez).
- **Reparto** (`features/cast/`): caras, nombres y si son protagonistas o secundarios, desde la ficha y desde el lector (ajustes o tecla P). **Nunca pedir las biografías ni los nombres alternativos de AniList:** muchos destripan la historia.
- Lista de capítulos: recientes/antiguos y «Ocultar leídos» (persistentes, `lector.manga-page-settings`), progreso «Página X de Y», marcador, descargado. Acciones por capítulo en línea (marcar leído / no leído —que reinicia `lastPageRead`—, marcar anteriores como leídos, marcador) con actualización optimista. Filas con `content-visibility: auto` para listas largas.

## Página de autor (`web/src/features/author/`)

- `/manga/:id/autor`, al pulsar un nombre en «Autor»: sus obras, primero las de la biblioteca con el progreso («En tu biblioteca») y después el resto desde AniList («Por descubrir»). Si hay varios autores (guion y dibujo) se elige con chips (`?id=`).
- `authors.ts` decide quién cuenta como autor por su papel (fuera ayudantes, traductores y editores) y descarta novelas y obras para adultos que no estén en la biblioteca. AniList: una petición para el equipo del manga y como mucho 4 por autor (100 obras), guardadas 1 h.
- Sin ficha en AniList o con un error, siempre ofrece buscar el nombre en las fuentes.

## El número de la semana (`web/src/features/issue/`)

- Cada domingo, los capítulos nuevos de las series que se siguen salen juntos como una revista: portada y sumario (`/numero`), portadilla de cada serie (`/numero/:mangaId`) y contraportada (`/numero/fin`). Se entra desde «Nuevo», en Inicio.
- **Reglas** (`weekly-issue.ts`, funciones puras): entran series empezadas, con entre 1 y 30 capítulos sin leer y que no estén en «Juntar capítulos»; de 1 a 4 capítulos por serie, los siguientes al más avanzado de los terminados, y al menos uno llegado desde el número anterior. Hacen falta 2 series como mínimo (si no, espera al domingo siguiente y va juntando) y caben 12. La portada es de la serie más leída que no haya salido en las dos últimas. **Android tiene la misma lógica en `data/library/WeeklyIssue.kt`: cambiar las dos a la vez.**
- **Se escribe al abrirlo, no antes** (meta global `lector.issue`): desde entonces no cambia y es el mismo en todos los dispositivos. Uno sin terminar sigue ahí hasta que haya otro. `useIssue({ opened: true })` pide solo el ya abierto: lo que se lee dentro no debe convertirlo en otro a mitad.
- **Abrirlo desactiva `excludeUnreadChapters` en la cuenta** (si no, una serie que se salta una semana no volvería a juntar capítulos), sin avisar y sin tocar `excludeNotStarted`; Android hace lo mismo.
- **El lector dentro del número** recibe `issue` en el estado de navegación (`reader-location.ts`): al acabar los capítulos de una serie, «Seguir» lleva a la portadilla de la siguiente, y Esc o atrás, a la portada. `over` indica que la página de debajo en el historial es del número, y entonces volver es retroceder, sin añadir entradas.
- Estas páginas y la final van fuera del layout: usan `usePageScroll` (`lib/use-page-scroll.ts`) para empezar arriba y volver a donde estaban.

## Historial, cambio de fuente y seguimiento

- **Historial** (`features/history/`, `/history`): capítulos leídos agrupados por día; varios seguidos del mismo manga son una sola entrada (misma regla en Android, `HistoryRows.kt`).
- **El mes en viñetas** (`reading-month.ts`, `month-page.tsx`): cada día muestra el manga más leído y varios días seguidos del mismo se unen en una viñeta. Suwayomi solo guarda la última lectura de cada capítulo, así que releer mueve el capítulo de día. Las viñetas anchas (varios días) usan siempre la ilustración de AniList, con otro encuadre cada vez (`FRAMES`); si no la hay, la portada una vez y el título sobre el color de su lomo (`SpinePanel`). Una portada nunca se estira a todo el ancho.
- **Cambio de fuente** (`features/migration/`): `planMigration` empareja capítulos por número y calcula qué escribir. Copia leídos, marcadores, página a medias, categorías, seguimiento, tamaño de «Juntar capítulos» y ajustes del lector. El manga antiguo solo se toca al final, así que si falla a medias se puede repetir.
- **Seguimiento** (`features/tracking/`, `/tracking`): lo gestiona Suwayomi. El permiso de AniList y similares pasa por suwayomi.org, que devuelve a `/tracker/login/oauth`. Antes de editar un registro se lanza `FetchTrack`: Suwayomi envía el registro entero y una copia vieja desharía cambios hechos en la web externa. Al terminar un capítulo, el lector llama a `TrackProgress` tras guardar.
- Caddy limita las operaciones cuyo texto contiene «login»: que solo lo mencionen las que de verdad inician sesión.

## Cuentas y permisos (`web/src/features/auth/`, `web/src/features/users/`)

- Con `ui_login`, Suwayomi separa por cuenta biblioteca, progreso, categorías, metas y seguimiento, y aplica los permisos. Los clientes solo ocultan lo que no se puede: `useCan` (`lib/permissions.ts`) y, en Android, `SuwayomiAuth.can` / `AppPrefs.canDownloadOnServer`. Los leen del propio token (`roles`, `permissions`), sin peticiones; sin token o sin `roles` (servidor sin cuentas) se puede todo. Al añadir algo que exija un permiso (`@requirePermissions` en el esquema), ocultarlo así en los dos.
- **La cuenta 1 es especial:** su contraseña vive en `server.conf` y se cambia con `setSettings`; tarda un segundo en aplicarse y no cierra la sesión, así que no se vuelve a iniciar. Las demás usan `SetPassword`, que cierra todas sus sesiones y obliga a entrar otra vez con la nueva.
- **Al invitar, pasar siempre `permissions`**, aunque sea `[]`: si se omite, la cuenta puede instalar extensiones, que es ejecutar código en el servidor.
- Los enlaces (`/invitacion#código`, `/recuperar#código`) llevan el código en el fragmento, para que no llegue a los registros. Los atiende `AuthGate`, fuera del router.
- Suwayomi no comprueba la longitud de las contraseñas: lo hacen los clientes.
- **Cambio de cuenta en el mismo dispositivo:** nada personal de la anterior puede quedar. Web: `forgetPersonalData` (`lib/auth.ts`, que borra también el progreso pendiente) y `queryClient.clear()`. Android: `AppContainer.forgetPreviousAccount`, que borra también el progreso pendiente, para que no se envíe a la otra cuenta. Todo lo personal que se guarde de nuevo tiene que añadirse ahí.

## Explorar (`web/src/features/browse/`)

- `/browse`: fuentes instaladas (`Sources`, solo BD) agrupadas por idioma (local primero; nombres con `Intl.DisplayNames`), buscador por nombre, fuentes **fijadas** (`★`), filtro de idiomas y «Usada recientemente» (persistentes, `lector.browse-settings` v2). Pulsar un idioma con «Todos» activo deja solo ese.
- `/browse/source/:id`: catálogo Populares / Recientes (solo si `supportsLatest`), búsqueda y **filtros nativos de la extensión** (`SourceFilters` + `source-filters-dialog.tsx`: checkbox, tri-state incluir/excluir, select, sort, texto y grupos); estado en la URL (`?modo=recientes`, `?q=`). Scroll infinito con IntersectionObserver y deduplicado por id.
- `/browse/search?q=`: búsqueda global en todas las fuentes de los idiomas elegidos o **solo en fijadas**; resultados con aciertos arriba, pendientes en medio y vacíos/errores plegados abajo. Encima van «Mejores coincidencias» (`search-matches.ts`, `best-matches.tsx`), que junta el mismo título de varias fuentes (título idéntico sin contar mayúsculas, tildes ni puntuación; dos obras distintas con el mismo nombre quedan juntas, por eso en el diálogo cada fuente enseña su propia portada), y la fila de cada fuente se ordena por parecido. El bloque espera hasta 2,5 s para enseñar la mayoría de golpe y mientras falten fuentes lo dice (contador, huecos al final y aviso en el diálogo), en la web y en Android. Android tiene la misma lógica en `ui/browse/SearchMatches.kt`: cambiar las dos a la vez. Las extensiones con una fuente por idioma (MangaDex: 62) se consultan **una sola vez** (`onePerSite` en `source-utils.ts`), en el idioma del selector (`searchLanguage`; si no, el del navegador, inglés o «Varios idiomas»). Las fijadas se consultan todas, porque se han elegido a mano. **Android tiene la misma lógica en `ui/browse/SourceSites.kt` (con el idioma del dispositivo): cambiar las dos a la vez.** Cada fuente es una consulta independiente (`useQueries`, como mucho 4 a la vez vía `lib/concurrency.ts`). La ficha de manga enlaza aquí con «Buscar en otras fuentes».
- `FetchSourceManga` es una **mutación que hace scraping**, pero idempotente: se modela como query (infinita en el catálogo) con `staleTime` de 5 min para no repetir el scraping al volver atrás. Solo se lanza al enviar el formulario, nunca al teclear.
- Al añadir/quitar un manga de la biblioteca se parchea su marca «En biblioteca» en los catálogos cacheados (`setInLibraryInCatalogs`) sin volver a consultar la fuente.
- En dev, `StrictMode` monta dos veces: React Query aborta y repite la primera petición, así que cada scraping se hace dos veces. En producción no pasa (verificado con `pnpm preview`).

## Extensiones (`web/src/features/extensions/`)

- `Extensions` trae **todas** las extensiones (instaladas + índices de los repos, ~1700 con Keiyoushi) y se agrupan en cliente (`extension-utils.ts`): actualizaciones pendientes, instaladas y disponibles por idioma («Varios idiomas» primero). Búsqueda por nombre sin tildes; el filtro de idiomas (compartido con Explorar) y «Mostrar +18» (`lector.extension-settings`) solo afectan a las disponibles. Filas con `content-visibility: auto`.
- Los índices de los repos se refrescan con `FetchExtensions` al abrir la página como mucho una vez por hora y sesión, y con «Buscar actualizaciones».
- **Suwayomi no reconstruye la lista de extensiones al añadir o quitar un repo**: solo cambia la lista de repos. Por eso, tras `AddExtensionStore` / `RemoveExtensionStore` se lanza `FetchExtensions`, que descarta las extensiones del repo quitado y marca como `isObsolete` las instaladas que ya no están en ningún repo.
- Instalar / actualizar / desinstalar: `UpdateExtension` con `patch: { install | update | uninstall: true }`; «Actualizar todas» usa `UpdateExtensions` en una sola petición. El estado «Instalando…» sale de `useIsMutating` por `pkgName`, así sobrevive a remontajes. Tras un cambio se actualiza la extensión en caché y se invalida `sources` (Explorar).
- Una extensión puede añadir muchas fuentes (MangaDex: 62, una por idioma): por eso el filtro de idiomas se pliega cuando hay más de 6.
- Los errores de Suwayomi traen la traza Java completa en `message`; `GraphQLRequestError` muestra solo la primera línea (`conciseErrorMessage`) y conserva las entradas completas en `errors`.

## App Android (`android/`)

- **Ligereza (prioridad):** sin Material Components, AppCompat ni ConstraintLayout: tema `android:Theme.Material` y unos pocos controles propios en `ui/widget/` (`ArtView`, `CoverView`, `FlowGroup` para chips, `InkTitle`, `NavBar`, `SheetFragment`, `ViewAdapter`). Las actividades son `FragmentActivity` y los diálogos, `Dialogs.builder`. Antes de añadir una dependencia, medir cuánto suma al APK.
- **Diseño:** el de la revista, como la web: mismos colores (`values/colors.xml`), titulares en `@font/title`, todo plano y con esquinas rectas, y la navegación con palabras (abajo en móvil, arriba en `sw600dp`, `R.bool.nav_on_top`). El texto normal usa la fuente del sistema para no engordar el APK. Estilos en `values/styles.xml` (`Title*`, `Button*`, `Chip`, `SettingsRow`…); no usar colores sueltos.
- **Color de acento** (`Accent`, `AppPrefs.accent`): en los recursos, `?attr/obi`, nunca `@color/obi`; en Kotlin, `context.obi()`. `LectorMangaApp` lo aplica a cada actividad antes de inflar. No definir `obi` en los temas de diálogos: lo heredan de la actividad.
- **Icono de la app:** un `activity-alias` por color, con uno solo activo (`LauncherIcon`). El amarillo se llama `.ui.MainActivity` y no se puede renombrar: Android quitaría el icono de la pantalla de inicio. Se cambia al salir de la app y nunca con una pantalla del sistema encima (el selector de carpeta), porque desactivar el alias con el que se abrió la app la cierra.
- **Titulares sobre la ilustración:** `InkTitle` (reparte las líneas con `TitleFit`, equivalente a `title-size.ts`) sobre `ArtView`. En pantallas anchas (`layout-w600dp`) la ilustración va a la derecha.
- **Márgenes:** el texto empieza a `@dimen/gutter`; las listas de portadas llevan `gutter_list` y cada tarjeta el resto, así que lo que va a sangre dentro de ellas usa márgenes de `-12dp`. Los chips no tienen fondo: se alinean por su texto (`gutter_chips`).
- **Nombres de capítulo:** `ChapterLabel` es la versión en Kotlin de `chapter-label.ts`: cambiar las dos a la vez.
- **Android 8 (API 26):** no admite un color con estados (`res/color/*.xml`) como `android:drawable`; meterlo en un `<shape>`. `ScreensTest` abre las pantallas también con esa versión.
- **Listas:** una sola `RecyclerView` por pantalla (`ConcatAdapter` o `HomeAdapter`), con la cabecera como primera fila (`ViewAdapter`), nunca dentro de un `ScrollView`: crearía todas las filas a la vez. Portadas siempre con `CoverView` + `loadCover`.
- **Al girar no se pierde nada:** lo que una pantalla ha cargado y cómo está filtrada va en un `ViewModel` sin lógica (`kept`, `ui/common/Kept.kt`) y se pinta antes de pedir nada, para que la lista encuentre su sitio. Si las filas llegan después, `stateRestorationPolicy = PREVENT` hasta tenerlas todas. La raíz de una pantalla con carriles o campos lleva `focusableInTouchMode`: si no, Android 8 enfoca el primero y la lista salta hasta él.
- **Márgenes negativos:** `layout_marginHorizontal` los ignora sin avisar; usar `marginStart` y `marginEnd`.
- **Búsqueda global:** comparte la lógica con la web (`SearchMatches.kt` ↔ `search-matches.ts`: cambiar las dos a la vez). Los resultados reutilizan `HomeAdapter`; un título que está en varias fuentes abre `MatchSourcesSheet`.
- **«Nuevo» en Inicio** (`HomeNews.kt`): como `news.tsx` de la web, bloque amarillo con los capítulos sin leer más recientes de la biblioteca (`uploadDate` en milisegundos).
- **Toques en cascada:** se leen en `CascadeReaderView.dispatchTouchEvent`, porque `SubsamplingScaleImageView` impide que la lista intercepte el gesto.
- `check:android-graphql` valida las queries pero no los tipos de los modelos Kotlin: al añadir un campo, comprobar su tipo en `schema.graphql` (un enum leído como `Boolean` dejó Explorar sin fuentes).
- Lo que AniList da para Inicio se guarda 1 h en memoria (`fetchDiscoverHome`); deslizar para actualizar lo vuelve a pedir.
- **Portadas a una tinta** (`OneInkView`): `Ink.kt` ↔ `lib/ink.ts` y `paperOf` en `CoverTone.kt` ↔ `cover-tone.ts` (cambiar las dos a la vez). Se calculan a 500 px, fuera del hilo principal.
- **Progreso** (`data/progress/`): todo pasa por `ProgressRepository`. Se escribe primero en `pending_progress` y solo se borra cuando el servidor lo confirma, desde `appScope`, para que cerrar el lector no lo pierda. Los conflictos con la web se resuelven por `lastReadAt` (gana el más reciente). «Marcar no leído» se guarda con `lastPageRead = MARK_UNREAD_PAGE` (-1), sin columna nueva.
- `lastReadAt` solo cambia en Suwayomi al enviar `lastPageRead`, no al enviar solo `isRead`.
- **Avisos de capítulos nuevos** (`data/notify/`): `NewChaptersWorker` pregunta cada 3 h por los capítulos con `fetchedAt` posterior al último visto; quien busca capítulos es el servidor. La primera vez, y al reactivar los avisos o cambiar de servidor, solo se fija el punto de partida.
- **Mes en viñetas** (Historial): `ReadingMonth.kt` es la versión en Kotlin de `reading-month.ts` (cambiar las dos a la vez) y lo pinta `MonthView`, solo con portadas: no pide banners a AniList. Los paneles de varios días dibujan la portada una sola vez, del ancho del primero, y el resto lleva el título sobre el color del lomo (`CoverTone.kt` ↔ `cover-tone.ts`: cambiar las dos a la vez).
- **Lector:** el capítulo siguiente (y en los modos paginados el anterior, desde el primer pliego) se prepara entero en su propio `ReaderPageSource` (`PreparedChapter`), así que se abre al instante; lo que no se usa se cierra. Capítulo y página se guardan en el estado de la actividad, porque el sistema puede cerrarla en segundo plano. En doble página los pliegos se rehacen cuando una página resulta apaisada, sin mover al lector y nunca a mitad de un gesto.
- **Páginas dobles por mitades** (`WideZoom.kt`, ajuste `zoomWide`, activado por defecto): en los modos paginados, una página apaisada se ve entera un momento y después se acerca a la mitad por la que se empieza a leer; «siguiente» pasa a la otra mitad antes de cambiar de página, y «anterior» hace lo contrario. Solo con la página ajustada a la pantalla y si gana al menos un 25 % de tamaño. La web hace lo mismo en `paged/wide-zoom.ts` (cambiar las dos a la vez).
- **Errores:** los mensajes que ve el usuario salen de `Throwable.readable()` (`ui/common/ReadableError.kt`), nunca de `message`. En la web los traducen `lib/graphql-client.ts` y `serverFetch` (`lib/server-fetch.ts`, en lugar de `fetch`), así que ahí `error.message` ya se puede enseñar; los textos comunes, iguales en los dos.
- **Descargas al leer** (`ReadingDownloads`, desactivadas por defecto): al abrir un capítulo de la biblioteca encola los siguientes sin leer. Al terminar uno se borra **solo el anterior**, si está leído y sin marcador: el recién terminado sigue en pantalla.
- **Solo con Wi-Fi** (`downloadWifiOnly`, activado por defecto; `DownloadNetwork`): vale para todas las descargas al dispositivo, también las manuales. «Wi-Fi» es una red sin uso medido. WorkManager para el trabajo si se pierde; el capítulo a medias vuelve a la cola y se empieza de nuevo. Un fallo sin la red pedida no marca el capítulo como erróneo.
- **Descargas en el servidor** (`ui/manga/ServerDownloads.kt`): la ficha marca lo que hay en el servidor, y lo pide o cancela desde la pulsación larga y el menú de descargas. La cola se consulta cada 2,5 s solo con la ficha en pantalla y algo pendiente. Suwayomi puede responder con un error de tiempo agotado aunque lo haya puesto en cola: tras pedirlo, se mira la cola antes de dar un error.
- **Descargas:** un capítulo que falla no detiene la cola. Cada `.cbz` nuevo lleva `lector-manga.json`.
- **Recuperar descargas** (`LocalLibraryImporter`): el id del capítulo del nombre del archivo se busca en el servidor; si el servidor se ha reinstalado, se busca por título y nombre; sin conexión, se usan los metadatos del propio `.cbz`. Se lanza al elegir carpeta, la primera vez que se abre Descargas con una carpeta sin revisar, y a mano. Nunca borrar registros porque la carpeta no esté accesible (microSD quitada).
- **Recortes** (`data/clips/`, `ui/reader/clipping/`, `ui/clips/`): el recorte se guarda primero en `filesDir/clips/pending` y lo sube `ClipSyncWorker`, así que se puede recortar sin conexión; el mural marca lo pendiente con «Sin subir». `list.json` es la última lista del servidor.
  - Misma lógica que la web, cambiar las dos a la vez: `FindPanels.kt` ↔ `find-panels.ts`, `ClipArea.kt` ↔ `clip-area.ts`, `StageLayout.kt` ↔ `stage-layout.ts`, `WallLayout.kt` ↔ `wall-layout.ts`, `ChapterProgressTracker.visitLimit` ↔ `use-reader-progress.ts`.
  - Se corta del archivo de la página (`PageRegion`, solo la zona pedida), no de la pantalla: la página nunca se decodifica entera, salvo en los formatos que `BitmapRegionDecoder` no lee.
  - Cada lector descarga sus páginas en una carpeta propia (`ReaderPageSource`): «Leer desde aquí» puede abrir el mismo capítulo dos veces y uno no debe borrar las del otro. Las que queden se limpian al arrancar.
- **Portada propia** (`data/covers/`, `ui/covers/`): como en la web. Donde se enseñe un manga del usuario, `manga.cover` (`OwnCover.kt`), nunca `thumbnailUrl`. `CoverChange` abre el selector y ofrece deshacer en un `NoticeBar`; las pantallas que siguen vivas debajo observan `ownCovers.changes`. Se enmarca leyendo solo la zona elegida del archivo (`PageRegion`).
- **Tomos en la ficha** (`VolumeStrip.kt`, `AppPrefs.mangaByVolume`): como en la web; `VolumeGroups.kt` ↔ `volume-groups.ts` (cambiar las dos a la vez). Si los tomos llegan tarde (más de 2,5 s) o con la lista ya desplazada, solo aparece la pestaña: la página no salta.
- **Juntar capítulos:** `ChapterBatch.kt` ↔ `chapter-batch.ts` (cambiar las dos a la vez). `NewChaptersChecker` avisa una sola vez, en la comprobación que completa el lote («5 capítulos listos para leer»).
- **Página de autor** (`ui/author/`): como en la web; `Authors.kt` ↔ `authors.ts` (cambiar las dos a la vez).
- **El número de la semana** (`ui/issue/`): como en la web; `WeeklyIssue.kt` ↔ `weekly-issue.ts` (cambiar las dos a la vez). `IssueActivity` lleva portada, portadillas y contraportada como pasos (`step`), y el lector se abre con `EXTRA_ISSUE`.
- **Disposiciones distintas en vertical y horizontal:** una vista con el mismo `id` tiene que ser de la misma clase en todas las variantes de un layout; si no, al girar se restaura el estado de una en la otra y la app se cierra. Cuando no pueda ser, `android:saveEnabled="false"` en las dos.
- **Reparto** (`ui/cast/CastSheet.kt`) y **La historia sigue** (`ui/home/StoryRows.kt`): como en la web. El lector gira sin recrearse, así que las hojas (`SheetFragment`) se reajustan en `onConfigurationChanged`.
- **Página final** (`ui/ending/`): `EndingActivity` es una sola `RecyclerView` cuyas secciones se añaden en orden, cada una cuando se resuelven las de arriba; si no hay nada que enseñar, no existe. `EndingModel` la conserva al rotar. El friso (`FriezeView`) solo mantiene bitmaps de las tiras en pantalla. En el lector, al abrir el último capítulo con servidor se mira si la serie está terminada: en paginado, pasar la última página abre la página final (y atrás vuelve a la última página); en cascada, botón en el panel.
  - Misma lógica que la web, cambiar las dos a la vez: `SeriesEnding.kt` ↔ `series-ending.ts` (y `inReadingOrder` / `evenly` de `ending-page.tsx`), `VolumeLocales.kt` ↔ `volume-queries.ts`, `Framing.kt` ↔ el encuadre de `features/covers/`.
  - Diferencia: en un manga fuera de la biblioteca, Android no ofrece «Usar de portada» sobre los recortes.
- **Red:** el token solo se envía al servidor configurado, nunca a otros hosts (portadas de AniList, GitHub). Sin URL por defecto; `http://` solo en *debug*. `login()` comprueba antes con `aboutServer` que la dirección es un Suwayomi (una URL mal escrita puede ser de otra persona) y las peticiones GraphQL no siguen redirecciones (`serverClient` / `authServerClient`).
- Las queries van como texto en `data/network/`: tras cambiarlas o subir `SUWAYOMI_TAG`, ejecutar `pnpm check:android-graphql`.
- **Publicar:** subir `versionCode` y `versionName`. Un push a `main` con una versión nueva **publica una Release pública**.

### Probar el lector, la biblioteca y la ficha

- `node scripts/seed-test-manga.mjs` genera en `infra/data/local` (montado como fuente local de Suwayomi) el webtoon de prueba (3 capítulos, páginas de alturas distintas con la etiqueta "C1 P03"; la página 5 del capítulo 3 es apaisada para probar la detección de pliegos) y cuatro mangas pequeños con portada para la biblioteca. Para registrarlos: `fetchSourceManga(source: "0", type: POPULAR, page: 1)`, luego `fetchMangaAndChapters` y `updateMangas(patch: { inLibrary: true })`. Si una portada da 500 tras regenerar, `fetchManga` la refresca.
- El panel del navegador de la app no genera *frames* si la ventana no está en primer plano (`requestAnimationFrame`, IntersectionObserver y `img.decode()` no avanzan): para verificar el lector usar un navegador headless real (p. ej. Edge con `playwright-core`).

## Convenciones de código

- **Idioma:** código, identificadores, comentarios y **commits en inglés**; documentación (`*.md`) en **español**.
- TypeScript `strict`, sin `any` (usar `unknown` + narrowing). Tipos de la API siempre desde lo generado por codegen.
- Componentes funcionales; hooks con prefijo `use`. Archivos en `kebab-case`.
- Tailwind para estilos; nada de CSS-in-JS.
- Textos de la interfaz en español.
- El nombre visible es **Mangastuff**. Los identificadores internos con el nombre antiguo (`com.lukwn.lectormanga`, las claves `lector.*` en localStorage y Suwayomi, `lector_manga.db`, `lector_manga_prefs`, `lector-manga.json`, los proyectos de Docker `lector-manga*` y sus volúmenes) no se renombran: se perderían datos o no se podría actualizar la app.
- Imports relativos (sin alias de rutas).
- Mensajes de commit estilo Conventional Commits (`feat:`, `fix:`, `chore:`…).

## Infra

- Solo imágenes con manifiesto **`linux/arm64`** (comprobar con `docker manifest inspect <img>:<tag>` antes de añadir/subir una). No fijar `platform:` en el compose.
- Tags de imagen **fijados**, nunca `latest`: `SUWAYOMI_TAG` y `BYPARR_TAG` como valor por defecto en los compose (y en `.env.example`); `NODE_TAG`, `CADDY_TAG`, `CADDY_BUILDER_TAG` (misma versión de Caddy), `RATELIMIT_VERSION` y la versión de pnpm en `infra/web.Dockerfile` (la de pnpm, también en `.github/workflows/web.yml`); `BESZEL_TAG` y `DOZZLE_TAG` en `infra/docker-compose.monitoring.yml`. Al subir uno, actualizarlo en todos los sitios.
- **Producción** (`infra/docker-compose.prod.yml`, proyecto `lector-manga-prod`): `web` (Caddy con la SPA compilada en la imagen) sirve HTTP local en `127.0.0.1:8080` → `tailscale serve`, y opcionalmente HTTPS automático en `:80`/`:443` cuando se define `PUBLIC_DOMAIN` + `PUBLIC_BIND_IP=0.0.0.0` (con volúmenes `caddy-data`/`caddy-config`). Suwayomi con la WebUI desactivada y en `127.0.0.1:4567` solo para mantenimiento por túnel SSH. En la VM, `infra/.env` contiene solo overrides: las versiones viajan con el código para que app y esquema no se desincronicen.
- **Caddy:** `/assets/*` con caché inmutable y 404 si no existe (nunca caer a `index.html`: un cliente antiguo pidiendo un chunk viejo se quedaría con HTML cacheado un año); todo lo demás con `no-cache`. Los matchers de `header` ven la ruta original, no la reescrita por `try_files`.
- **Login público:** Suwayomi no limita los intentos y responde 200 a todos, así que los limita Caddy (10 cada 5 min por IP) reconociendo la operación por el **cuerpo** (`login` o `redeem`), y rechaza las peticiones que repiten la palabra, porque GraphQL permite varios intentos en una sola; por la cabecera se podría esquivar, porque `login` acepta cualquier `Authorization`. `/api/opds` y los websockets están bloqueados. Si se añaden suscripciones o una operación con «login» o «redeem» en el texto, revisar el `Caddyfile`.
- **Sesiones:** cambiar la contraseña de la cuenta 1 no cierra las abiertas (JWT de 60 días firmados con `settings/jwt.xml`). Para cerrarlas todas, borrar ese archivo y reiniciar Suwayomi (ver `docs/despliegue.md`). No cambiar `jwtAudience` para esto: los tokens antiguos dan 404 en vez de «Unauthorized».
- **Recortes en producción:** el servicio `clips` no publica puertos; Caddy le pasa `/api/clips`, fuera de los límites de login.
- **Copias:** los recortes se copian siempre, a `clips/` del destino, y de esa copia nunca se borra nada. Suwayomi escribe un `.tachibk` diario en `backups/` de su volumen (14 días); `infra/scripts/backup.sh` lo saca del volumen y con `--full` archiva el volumen parando Suwayomi (un `trap` lo vuelve a arrancar aunque falle), sin los capítulos descargados salvo con `--with-downloads`. Si algo falla, o Suwayomi lleva 3 días sin escribir su copia (`FRESH_DAYS`), termina con error y no borra las antiguas; la última completa no se borra nunca.
- Variables de entorno de Suwayomi **sobrescriben** su `server.conf` en cada arranque: definir solo las que el proyecto quiere controlar.
- Secretos y configuración local en `infra/.env` (ignorado por git). Nunca commitear `.env`.
- Ficheros de infra con finales de línea LF (ver `.gitattributes`).

## Comandos

```powershell
# Backend (desde la raíz del repo)
docker compose -f infra/docker-compose.yml up -d
docker compose -f infra/docker-compose.yml logs -f suwayomi
docker compose -f infra/docker-compose.yml down

# Producción (en la VM; ver docs/despliegue.md)
docker compose -f infra/docker-compose.prod.yml up -d --build
infra/scripts/backup.sh [--full [--with-downloads]] [DEST]

# Recortes (desde clips/; en dev lo levanta también el compose)
npm test
npm run typecheck     # usa el TypeScript de web/

# Frontend (desde web/)
pnpm install
pnpm codegen:schema   # codegen.schema.ts: introspección de http://localhost:4567/api/graphql -> schema.graphql
                      # (otra URL: $env:SUWAYOMI_GRAPHQL_URL)
pnpm codegen          # codegen.ts: tipos y documentos a partir de schema.graphql + operations/
pnpm dev              # codegen + Vite en http://localhost:5173 (proxy /api -> $env:SUWAYOMI_URL o localhost:4567)
pnpm typecheck        # codegen + tsc -b
pnpm lint             # oxlint
pnpm test             # codegen + vitest
pnpm check:android-graphql   # queries de la app Android contra schema.graphql
pnpm build            # codegen + tsc -b + vite build (con SW e iconos PWA)
pnpm preview          # sirve dist/ con el mismo proxy /api

# Android (desde android/, con JDK 17)
.\gradlew.bat --no-daemon testDebugUnitTest assembleDebug assembleRelease
```

URLs dev: app `http://localhost:5173` · GraphQL `http://localhost:4567/api/graphql` · WebUI de Suwayomi `http://localhost:4567`.
