<p align="center">
  <img src="web/public/icon.svg" width="112" height="112" alt="Mangastuff logo" />
</p>

<h1 align="center">Mangastuff</h1>

<p align="center">
  Lector de manga privado y autohospedado sobre <strong>Suwayomi-Server</strong>, con cliente <strong>Web/PWA</strong> y app <strong>Android nativa ultraligera</strong> pensada para tablets con pocos recursos.
</p>

<p align="center">
  <a href="https://github.com/Lukwn/mangastuff/actions/workflows/android.yml">
    <img src="https://github.com/Lukwn/mangastuff/actions/workflows/android.yml/badge.svg" alt="Android APK & Release" />
  </a>
  <a href="https://github.com/Lukwn/mangastuff/releases/latest">
    <img src="https://img.shields.io/github/v/release/Lukwn/mangastuff?color=FFD21F&label=Release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Android-8.0%2B%20(Kotlin)-3DDC84?logo=android&logoColor=white" alt="Android 8.0+ Kotlin" />
  <img src="https://img.shields.io/badge/Web-React%20%C2%B7%20Vite%20%C2%B7%20TS-0B0B0B?logo=react&logoColor=white" alt="React Vite TypeScript" />
  <img src="https://img.shields.io/badge/Docker-AMD64%20%2F%20ARM64-2496ED?logo=docker&logoColor=white" alt="Docker AMD64 ARM64" />
</p>

<p align="center">
  <a href="#características">Características</a> ·
  <a href="#arquitectura">Arquitectura</a> ·
  <a href="#app-android">App Android</a> ·
  <a href="#desarrollo-local">Desarrollo local</a> ·
  <a href="#producción-y-monitorización">Producción y monitorización</a>
</p>

---

## Características

### Lector avanzado (Android y Web)
- **Tres modos de lectura:** cascada vertical continua (webtoon), página simple y doble página (LTR / RTL, portada sola y detección automática de páginas apaisadas).
- **Ajustes en dos niveles:** valores globales por defecto + sobrescritura independiente por manga.
- **Comodidad visual y control:** color de fondo (*Negro*, *Gris oscuro*, *Blanco*), atenuación nocturna (0 %–70 %), separación entre páginas en cascada, indicador de página siempre visible, desactivación de animaciones al pasar página, zonas táctiles configurables, precarga acotada y progreso sincronizado automáticamente.
- **Extras de tablet en Android:** navegación con teclas de volumen (con opción de invertir), bloqueo de orientación (*Auto / Vertical / Horizontal*) y `SubsamplingScaleImageView` con *tiling* para evitar límites de textura GPU en tiras largas.
- **Páginas dobles por mitades:** en pantallas estrechas se ven enteras un momento y después se acercan a cada mitad, en orden de lectura; en un monitor se quedan enteras.

### App Android nativa (`android/`)
- **Ultraligera (~1,5 MB release):** Kotlin + Android Views (`ViewBinding`, controles del sistema y unos pocos propios; sin Material, AppCompat, Compose ni WebView), Room, OkHttp y Coil (RGB_565 + caché RAM acotada) — diseñada para rendir fluida incluso en tablets con 2 GB de RAM.
- **Lectura 100 % sin conexión en `.cbz`:** descarga capítulos individuales o en lote en formato `.cbz` (`STORED`, sin pérdida de calidad) en cualquier carpeta del almacenamiento interno o **tarjeta microSD** mediante *Storage Access Framework (SAF)*, leyendo páginas por acceso aleatorio (`SeekableZipReader`) sin descomprimir el archivo completo.
- **Lista de capítulos rápida:** reciclado nativo con `ConcatAdapter` + `ListAdapter` (`DiffUtil` en segundo plano), filtro rápido, filtro *Solo locales* y actualización optimista.
- **Descargas al leer (opcional):** al abrir un capítulo pone en cola los siguientes sin leer y puede borrar los ya leídos.
- **Descargar solo con Wi-Fi:** activado por defecto. Si se pierde el Wi-Fi a mitad, las descargas al dispositivo esperan y siguen solas cuando vuelve.
- **Descargas en el servidor:** la ficha indica qué capítulos están ya en el servidor y permite pedirle que descargue más.
- **Inicio, recomendaciones e historial:** *Nuevo* con los últimos capítulos de tu biblioteca, *Para ti* y *Porque lees…* a partir de lo que lees, *Similares* en la ficha, *No me interesa* e historial de lectura con el mes en viñetas.
- **Búsqueda global:** *Mejores coincidencias* reúne el mismo título de varias fuentes y deja elegir en cuál abrirlo.
- **Avisos de capítulos nuevos:** consulta al servidor cada pocas horas y avisa de lo que ha encontrado en tu biblioteca (se puede desactivar en *Ajustes*).
- **Interfaz adaptativa:** el mismo diseño de revista que la web, con la navegación abajo en móvil y arriba en tablets (`sw600dp`).
- **Color de acento a elegir:** ocho colores en *Ajustes → Color*; el logo y el icono de la app cambian con él.
- **Recortes y marcadores:** mantén pulsada una viñeta para guardarla, también sin conexión (se sube después). El mural es el mismo que en la web, y cada recorte se puede descargar a la galería.
- **Portada propia y página final:** las mismas que en la web; en el lector se llega al final pasando la última página o, en cascada, desde el botón *Ver el final*.
- **Actualizaciones desde la app:** comprobación y descarga directa desde **GitHub Releases** en *Ajustes → Buscar actualización*.

### Cliente Web / PWA (`web/`)
- **SPA + PWA instalable:** React, TypeScript, Vite y Tailwind CSS, diseñada como una revista de manga impresa: negro, blanco y un color de acento a elegir (en *Más*; el logo cambia con él), titulares enormes e ilustraciones a sangre.
- **Inicio y Descubrir:** el último manga a medias, *Nuevo* en tu biblioteca, *Tu estantería* de lomos, el mes en viñetas y exploración con **AniList** (filtros de origen, estado, géneros y temas, similares y salto directo a extensiones).
- **Recomendaciones personales:** *Para ti* y *Porque lees…*, con el motivo de cada sugerencia, a partir de lo que recomiendan los lectores de AniList. *No me interesa* se comparte con la app Android.
- **Historial, cambio de fuente y seguimiento:** historial de lectura por días, paso de un manga a otra fuente conservando el progreso, y envío de lo leído a AniList, MyAnimeList y otras listas (se conectan desde la web; la app Android también envía el progreso).
- **Recortes y marcadores:** mantén pulsada una viñeta en el lector (o pulsa **R**) para guardarla; el mural las reúne y cada una lleva de vuelta a su página o se descarga como imagen. Los capítulos marcados tienen su propia lista.
- **Portada propia:** cambia la portada de cualquier manga por la de otro tomo o por uno de tus recortes, encuadrada a tu gusto. Solo la ve tu cuenta.
- **Página final:** al terminar una serie acabada, un cierre con cuánto has tardado, sus tomos, lo que recortaste y qué leer después.
- **Cuentas de usuario:** invitaciones con un enlace de un solo uso y permisos por cuenta (descargar en el servidor, instalar extensiones). Cada una tiene su biblioteca y su progreso.
- **Biblioteca, Explorar y Extensiones:** categorías personalizadas, fuentes fijadas, filtros nativos por extensión, búsqueda global con *Mejores coincidencias*, gestión de repositorios/extensiones de Mihon y cola de descargas en servidor.

---

## Arquitectura

```mermaid
flowchart LR
    subgraph Clients["Clientes"]
        AND["App Android nativa<br/>(Kotlin · Offline CBZ)"]
        WEB["Web / PWA<br/>(React · Vite · TS)"]
    end

    subgraph VM["Servidor Docker (AMD64 / ARM64)"]
        CADDY["Caddy<br/>(HTTPS + SPA + /api)"]
        SUW["Suwayomi-Server<br/>(GraphQL · Extensiones Mihon)"]
        CLI["Clips<br/>(Recortes)"]
        BYP["Byparr<br/>(Cloudflare Solver)"]
        MON["Beszel + Dozzle<br/>(Monitorización · Tailnet only)"]
    end

    ANILIST["AniList API<br/>(Descubrir · Recomendaciones)"]
    GH["GitHub Releases<br/>(Actualizaciones APK)"]

    AND -->|HTTPS / JWT| CADDY
    WEB -->|HTTPS / JWT| CADDY
    CADDY -->|/api/*| SUW
    CADDY -->|/api/clips| CLI
    CLI -->|¿de quién es?| SUW
    SUW --> BYP
    AND -.-> ANILIST
    WEB -.-> ANILIST
    AND -.-> GH
```

## Estructura del repositorio

| Carpeta | Descripción |
| :--- | :--- |
| [`android/`](android/) | Cliente Android nativo en Kotlin (`minSdk 26`, `targetSdk 35`) con lector propio, Room y descargas `.cbz` vía SAF. |
| [`web/`](web/) | Frontend Web/PWA en React + TypeScript + Vite + GraphQL Codegen. |
| [`clips/`](clips/) | Servicio que guarda los recortes y las portadas propias (Node + TypeScript, sin dependencias). |
| [`infra/`](infra/) | Docker Compose de desarrollo, producción (`Caddy + Suwayomi + Clips + Byparr`), monitorización (`Beszel + Dozzle`) y scripts de backup. |
| [`docs/`](docs/) | Guías de operación y despliegue ([`docs/despliegue.md`](docs/despliegue.md)). |
| [`scripts/`](scripts/) | Utilidades de desarrollo (p. ej. generador de mangas locales de prueba). |

---

## App Android

### Instalación rápida
1. Descarga `mangastuff-release.apk` desde la última versión en [**GitHub Releases**](https://github.com/Lukwn/mangastuff/releases/latest) e instálalo en tu móvil o tablet.
2. Inicia sesión con la URL y credenciales de tu servidor (o entra en **Modo sin conexión** si ya tienes `.cbz` locales). La app no trae ninguna URL por defecto y solo acepta `https://`; las compilaciones *debug* también admiten `http://`.
3. En **Descargas → Seleccionar carpeta**, elige una carpeta en memoria interna o tarjeta microSD para guardar capítulos offline.
4. Para futuras versiones, usa **Ajustes → Buscar actualización** dentro de la propia app.

#### Recuperar las descargas tras reinstalar
Al desinstalar, los `.cbz` se quedan en tu carpeta, pero la app pierde su registro. Vuelve a elegir **la misma carpeta** en **Descargas** y la app la revisará y recuperará los capítulos. También puedes repetirlo con **Buscar capítulos en la carpeta**.

- Los capítulos descargados con la **v1.1.2 o posterior** llevan dentro los datos del manga y se reconocen sin conexión.
- Los anteriores solo se reconocen con el servidor accesible, porque hay que preguntarle a qué manga pertenecen.

### Compilación local
Requisitos: **JDK 17+** (o el JBR de Android Studio) y **Android SDK 35**.

```powershell
cd android
.\gradlew.bat --no-daemon testDebugUnitTest assembleDebug assembleRelease
```

Los APK se generan en:
- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/apk/debug/app-debug.apk`

#### Firma de Release (local y GitHub Actions)
- **En local:** crea `android/keystore.properties` (ignorado por Git) con `storeFile`, `storePassword`, `keyAlias` y `keyPassword`.
- **En CI ([`.github/workflows/android.yml`](.github/workflows/android.yml)):** define los *Repository secrets* `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` y `KEY_PASSWORD`. Cada push a `main` que toque `android/` ejecuta los tests, compila ambos APK y publica la Release `v<versionName>`.
  - Cada versión se publica **una sola vez**: para sacar otra, sube `versionCode` y `versionName` en `android/app/build.gradle.kts`. Si no cambian, el workflow compila y no publica.
  - Si falta `KEYSTORE_BASE64`, el workflow falla en vez de publicar un APK con firma de depuración, que no se podría instalar encima del anterior.
  - Los *pull requests* se compilan y se prueban, pero no publican nada.

---

## Desarrollo local

Requisitos: **Docker** (con Compose), **Node 22+ / 26+** y **pnpm**.

1. **Levantar backend (Suwayomi + Byparr + recortes):**
   ```powershell
   Copy-Item infra/.env.example infra/.env
   docker compose -f infra/docker-compose.yml up -d
   docker compose -f infra/docker-compose.yml ps
   ```
   - GraphQL API: `http://localhost:4567/api/graphql`
   - WebUI integrada de Suwayomi (solo depuración): `http://localhost:4567`

2. **Arrancar el frontend Web:**
   ```powershell
   pnpm --dir web install
   pnpm --dir web dev
   ```
   Disponible en `http://localhost:5173` (Vite redirige `/api` automáticamente a Suwayomi).

3. **Comprobaciones** (las mismas que ejecuta [`.github/workflows/web.yml`](.github/workflows/web.yml)):
   ```powershell
   pnpm --dir web lint
   pnpm --dir web test
   pnpm --dir web check:android-graphql   # valida las queries de Android contra el esquema
   pnpm --dir web build
   ```

4. *(Opcional)* Generar mangas de prueba en la fuente local sin instalar extensiones:
   ```powershell
   node scripts/seed-test-manga.mjs
   ```

> Todos los puertos de desarrollo escuchan únicamente en `127.0.0.1`. `Byparr` no expone puertos al host: solo Suwayomi se comunica con él en la red interna de Compose.

---

## Producción y monitorización

Consulta la guía completa paso a paso en **[`docs/despliegue.md`](docs/despliegue.md)** (pensada para una VM Linux ARM64/AMD64 con Docker, Caddy HTTPS y Tailscale).

### Stack de producción
```bash
touch infra/.env
docker compose -f infra/docker-compose.prod.yml up -d --build
```

### Monitorización ligera (Beszel + Dozzle)
[`infra/docker-compose.monitoring.yml`](infra/docker-compose.monitoring.yml) añade **Beszel** (métricas de sistema, contenedores Docker y alertas por socket Unix) y **Dozzle** (logs de Docker en vivo) con un consumo total aproximado de **~25 MB de RAM**, enlazados solo a `127.0.0.1`:

```bash
cp infra/.env.monitoring.example infra/.env.monitoring
docker compose -f infra/docker-compose.monitoring.yml --env-file infra/.env.monitoring up -d
```

Acceso privado sin abrir puertos públicos mediante `tailscale serve` (`--https=8443` / `--https=8444`) o túnel SSH (`ssh -L 8090:127.0.0.1:8090 -L 8091:127.0.0.1:8091 <vm>`).

---

<sub>Convenciones internas y guía de arquitectura en <a href="CLAUDE.md"><code>CLAUDE.md</code></a>.</sub>
