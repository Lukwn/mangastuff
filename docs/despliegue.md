# Despliegue en la VM (Oracle Cloud ARM64 + Tailscale)

Guía para poner Mangastuff en la VM de Oracle (Ampere A1, 2 OCPU / 12 GB, Ubuntu) y usarlo desde la tablet o el móvil por Tailscale, con HTTPS y como PWA instalable.

```
tablet / móvil ── tailnet ──► tailscale serve (HTTPS *.ts.net, en la VM)
                                   │
                                   ▼ http://127.0.0.1:8080
                              Caddy (contenedor web)
                              ├─ /api/clips ─► clips :4568 (recortes)
                              ├─ /api/*  ─► Suwayomi :4567 ─► Byparr (Cloudflare)
                              └─ resto   ─► SPA (dist/ compilado en la imagen)
```

- **Por defecto, nada queda expuesto a internet.** Los puertos se publican solo en `127.0.0.1` de la VM. La única entrada es `tailscale serve`, accesible solo desde tu tailnet, y no hay usuario ni contraseña: la barrera es el tailnet.
- **El acceso sin VPN es opcional** ([más abajo](#alternativa-opcional-acceso-sin-vpn-duckdns--https--login)) y entonces la app exige usuario y contraseña.
- El servicio `clips` guarda los recortes de viñetas que haces en el lector, porque Suwayomi no puede guardar imágenes. No publica ningún puerto y pregunta a Suwayomi de quién es cada petición, así que cada cuenta solo ve los suyos. También guarda las portadas propias y pide a MangaDex las portadas de los tomos, así que necesita salida a Internet.
- La SPA se compila **dentro de Docker** (`infra/web.Dockerfile`), así que en la VM no hace falta Node.
- Todas las imágenes publican `linux/arm64`. Si cambias alguna, compruébalo antes con `docker manifest inspect`.

## 1. Preparar la VM

Con Ubuntu 24.04 o 26.04 (imagen `aarch64` de Oracle; Docker y Tailscale publican paquetes `arm64` para ambas). La imagen *Minimal* no trae `git` ni `cron`, que hacen falta en los pasos 2 y 9:

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y git cron nano
sudo timedatectl set-timezone Europe/Madrid
```

### Docker Engine + Compose

Sigue la guía oficial (<https://docs.docker.com/engine/install/ubuntu/>). En resumen:

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"   # cierra la sesión SSH y vuelve a entrar
docker version && docker compose version
```

### Tailscale

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh        # --ssh es opcional: SSH por el tailnet, sin abrir el 22
```

En la consola de administración de Tailscale (<https://login.tailscale.com/admin/dns>) activa **MagicDNS** y **HTTPS Certificates**. Sin esto, `tailscale serve` no puede servir HTTPS.

**Firewall de Oracle:** no hace falta abrir ningún puerto de entrada. Tailscale solo usa conexiones salientes. Si usas Tailscale SSH, puedes incluso cerrar el 22 en la *security list* (después de comprobar que entras por el tailnet).

## 2. Código

```bash
git clone https://github.com/Lukwn/mangastuff.git ~/mangastuff
cd ~/mangastuff
```

El repositorio es público: no subas nunca `infra/.env` ni tu dominio.

Si algún día lo haces privado, la VM necesitará una **deploy key** de solo lectura:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/mangastuff_deploy
cat ~/.ssh/mangastuff_deploy.pub
```

Añade esa clave pública en GitHub: repositorio → *Settings* → *Deploy keys* → *Add deploy key*, sin permiso de escritura. Después:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-mangastuff
  HostName github.com
  User git
  IdentityFile ~/.ssh/mangastuff_deploy
  IdentitiesOnly yes
EOF
git -C ~/mangastuff remote set-url origin github-mangastuff:Lukwn/mangastuff.git
```

## 3. Configuración

El compose de producción ya trae valores por defecto para todo, y las **versiones de imagen viajan con el código**. Por eso en la VM **no copies `.env.example`**: si fijas `SUWAYOMI_TAG` en `.env`, un `git pull` que suba de versión (con su esquema GraphQL regenerado) dejaría la app y el servidor desincronizados.

Crea `infra/.env` solo con lo que quieras cambiar. Puede estar vacío:

```bash
touch infra/.env
# Ejemplos opcionales:
# echo 'TZ=Europe/Madrid' >> infra/.env
# echo 'HTTP_PORT=8080' >> infra/.env
```

## 4. Arrancar

```bash
docker compose -f infra/docker-compose.prod.yml up -d --build
docker compose -f infra/docker-compose.prod.yml ps
```

- El primer build tarda varios minutos: descarga imágenes, instala dependencias, compila la SPA y compila Caddy con el módulo que limita los intentos de login. Los siguientes reutilizan casi todo.
- El primer arranque de Suwayomi tarda hasta ~3 min, porque descarga KCEF. Mientras tanto, la app muestra errores de conexión. Espera a que `ps` muestre `healthy`.

Comprobación local en la VM:

```bash
curl -sI http://127.0.0.1:8080/ | head -3
curl -s http://127.0.0.1:8080/api/graphql -H 'Content-Type: application/json' -d '{"query":"{ aboutServer { version } }"}'
```

## 5. HTTPS con `tailscale serve`

```bash
sudo tailscale serve --bg http://127.0.0.1:8080
tailscale serve status
```

La app queda en `https://<nombre-de-la-vm>.<tu-tailnet>.ts.net`. La primera visita tarda unos segundos mientras se emite el certificado. Con `--bg`, la configuración persiste entre reinicios. Para quitarla: `sudo tailscale serve reset`.

### Alternativa opcional: acceso sin VPN (DuckDNS + HTTPS + login)

Si prefieres entrar desde tablet/móvil sin activar Tailscale:

1. Crea un subdominio gratuito en <https://www.duckdns.org> apuntando a la IP fija de la VM.
2. Abre los puertos TCP `80` y `443` en la *Security List* de Oracle (`0.0.0.0/0`) y en el `iptables` de la VM.
3. Añade en `infra/.env`:
   ```env
   PUBLIC_DOMAIN=mimanga.duckdns.org
   PUBLIC_BIND_IP=10.0.0.121
   AUTH_MODE=ui_login
   ```
   *(Usa la IP privada de la NIC de Oracle en `PUBLIC_BIND_IP` si `tailscale serve` ya ocupa `:443` en la interfaz de Tailscale. El usuario y la contraseña se guardan en `server.conf` dentro del volumen `suwayomi-data` —no en `.env`— para que puedas cambiarlos desde **Mi cuenta** sin que se sobrescriban al reiniciar.)*
4. Ejecuta `docker compose -f infra/docker-compose.prod.yml up -d`. Caddy emite y renueva el certificado Let's Encrypt automáticamente en `:443`, y la app pide usuario/contraseña (JWT de Suwayomi con cookie para las imágenes y refresco automático). `tailscale serve` en `:8080` sigue funcionando en paralelo si lo dejas activo para mantenimiento.

Protecciones de este modo:

- **Sin `AUTH_MODE` no arranca.** Si defines `PUBLIC_DOMAIN` y olvidas `AUTH_MODE`, el contenedor `web` se detiene con un error en `logs web`, en vez de publicar la biblioteca sin contraseña.
- **Intentos de login limitados** a 10 cada 5 minutos por IP, también al usar un enlace de invitación o de contraseña. Al superarlos, la app pide esperar unos minutos. Por `tailscale serve` todos los dispositivos comparten el mismo contador.
- **OPDS (`/api/opds`) y los websockets de Suwayomi están bloqueados** en Caddy, también por el tailnet: ni la web ni la app los usan, y son otra vía para probar contraseñas. Si quieres usar un lector OPDS, quita la regla `@unused` de `infra/caddy/Caddyfile`; ten en cuenta que ahí no se limitan los intentos.
- Usa una contraseña larga y única: el límite frena los ataques, pero no arregla una contraseña débil.

## 6. Primer uso

1. Abre la URL desde un dispositivo del tailnet.
2. En **Extensiones**, añade el repositorio (p. ej. `https://github.com/keiyoushi/extensions/raw/repo/index.pb`) e instala las extensiones que quieras.
3. **Instala la PWA**:
   - iPad / iPhone (Safari): *Compartir* → *Añadir a pantalla de inicio*.
   - Android (Chrome): menú → *Instalar aplicación*.

Para traer una biblioteca existente (una copia `.tachibk` de Mihon o de otro Suwayomi), restáurala desde la WebUI de Suwayomi (ver «Mantenimiento»: *Settings* → *Backup* → *Restore*).

## 7. Usuarios

Con `AUTH_MODE=ui_login`, cada persona puede tener su cuenta, con su propia biblioteca, progreso, categorías y seguimiento. Los capítulos descargados en el servidor son archivos comunes.

1. En la web: **Más → Mi cuenta → Usuarios → Invitar**. Elige qué podrá hacer (por defecto, solo leer) y envía el enlace. Sirve una vez y caduca a los 7 días.
2. Quien lo abra elige su nombre y su contraseña. En la app Android se entra después con esos mismos datos y la dirección del servidor.

Los permisos se cambian en esa misma pantalla y tardan hasta 5 minutos en aplicarse. Si alguien olvida su contraseña, crea ahí un enlace para que ponga otra (24 horas).

Ten en cuenta que:
- La cuenta de administración es la de `server.conf`: su contraseña se cambia en **Mi cuenta**, no con un enlace.
- Suwayomi todavía no permite borrar cuentas ni ocultar fuentes +18 a una en concreto.
- Quien pueda descargar en el servidor puede también pausar o vaciar la cola de todos.

## 8. Actualizar

```bash
cd ~/mangastuff
git pull
docker compose -f infra/docker-compose.prod.yml up -d --build
docker image prune -f
```

`up -d --build` solo recrea lo que ha cambiado; los servicios nuevos, como `clips`, los crea él solo, con su volumen. Una versión nueva de Suwayomi llega con el código (con el esquema ya regenerado), así que no hay que tocar nada en la VM.

**De Suwayomi v2.4.2373 a v2.4.2539 o posterior (cuentas de usuario):** la base de datos se convierte al arrancar y la versión anterior ya no puede abrirla. Haz antes una copia completa con `infra/scripts/backup.sh --full`. La biblioteca y el progreso pasan a la cuenta de administración, y hay que volver a iniciar sesión una vez en cada dispositivo. Para volver atrás, recupera el código anterior (`git checkout <commit>`), restaura esa copia ([más abajo](#9-copias-de-seguridad)) y ejecuta `up -d --build`.

## 9. Copias de seguridad

Suwayomi hace él solo una copia diaria (a las 00:00, conservando 14 días) de la biblioteca, categorías, progreso y ajustes en su volumen (`backups/*.tachibk`, un archivo por cuenta). El script `infra/scripts/backup.sh` las saca del volumen al disco de la VM y, con `--full`, archiva además el volumen (base de datos, extensiones y ajustes), parando Suwayomi unos segundos para que la base de datos quede consistente.

Los **recortes** se copian en cada ejecución, con o sin `--full`, a `clips/` dentro del destino (una carpeta por cuenta: un `.json` y una imagen por recorte, y las portadas propias en `covers/`), sin parar nada. Esa copia solo crece: no se borra nada de ella, tampoco por antigüedad.

Los capítulos descargados en el servidor **no** entran en `--full`: ocupan gigas en cada copia y se pueden volver a descargar. Para incluirlos, añade `--with-downloads`. Si restauras una copia sin ellos, los capítulos seguirán marcados como descargados pero sin archivo: bórralos y vuelve a descargarlos desde la ficha.

```bash
sudo mkdir -p /var/backups/lector-manga && sudo chown "$USER" /var/backups/lector-manga
infra/scripts/backup.sh            # prueba manual
infra/scripts/backup.sh --full
infra/scripts/backup.sh --full --with-downloads   # también los capítulos descargados
```

Programa las copias con `crontab -e`:

```cron
# Copias diarias de Suwayomi (.tachibk), después de su copia de las 00:00
15 4 * * * $HOME/mangastuff/infra/scripts/backup.sh >> $HOME/lector-backup.log 2>&1
# Volumen (sin capítulos descargados) los domingos
45 4 * * 0 $HOME/mangastuff/infra/scripts/backup.sh --full >> $HOME/lector-backup.log 2>&1
```

En el destino, se borran los archivos con más de 30 días (`KEEP_DAYS`), salvo la última copia completa. Si algo falla, o si Suwayomi lleva 3 días sin escribir su copia, el script lo dice en el registro, termina con error y no borra nada. Míralo de vez en cuando con `grep -E 'failed|errors|has not' ~/lector-backup.log`. **Una copia que solo está en la VM no protege de perder la VM.** Llévala a otro sitio, por ejemplo a tu PC por el tailnet:

```bash
# Desde tu PC (con Tailscale): copia la carpeta de copias de la VM
scp -r <usuario>@<nombre-de-la-vm>:/var/backups/lector-manga ./lector-backups
```

**Restaurar:**
- Un `.tachibk` se restaura desde la WebUI de Suwayomi.
- Un `full-*.tar.gz` se restaura parando Suwayomi y extrayendo el archivo en el volumen:

```bash
docker compose -f infra/docker-compose.prod.yml stop suwayomi
docker run --rm --entrypoint tar -v lector-manga-prod_suwayomi-data:/data -v /var/backups/lector-manga:/b \
  lector-manga-web:local -xzf /b/full-AAAA-MM-DD_HH-MM.tar.gz -C /data
docker compose -f infra/docker-compose.prod.yml start suwayomi
```

- Los recortes se restauran copiando los archivos de vuelta a su volumen, con el usuario `node` como propietario (si la VM es nueva, ejecuta antes `up -d --build`, que crea el volumen):

```bash
docker compose -f infra/docker-compose.prod.yml stop clips
docker run --rm --user root --entrypoint sh -v lector-manga-prod_clips-data:/data -v /var/backups/lector-manga/clips:/b:ro \
  lector-manga-clips:local -c 'cp -r /b/. /data/ && chown -R node:node /data'
docker compose -f infra/docker-compose.prod.yml start clips
```

## 10. Mantenimiento

```bash
# Estado y logs
docker compose -f infra/docker-compose.prod.yml ps
docker compose -f infra/docker-compose.prod.yml logs -f suwayomi   # o web, clips, byparr
# Reiniciar un servicio
docker compose -f infra/docker-compose.prod.yml restart suwayomi
```

**WebUI de Suwayomi** (ajustes que la app no tiene, restaurar copias):
1. Pon `WEB_UI_ENABLED=true` en `infra/.env` y ejecuta `docker compose -f infra/docker-compose.prod.yml up -d`.
2. Desde tu PC, abre un túnel: `ssh -L 4567:127.0.0.1:4567 <usuario>@<nombre-de-la-vm>`.
3. Entra en <http://localhost:4567>.
4. Al terminar, quita la variable y vuelve a ejecutar `up -d`.

Las variables de entorno sobrescriben `server.conf` en cada arranque: lo que cambies en la WebUI para una variable que el compose define se pierde al reiniciar.

**Cerrar todas las sesiones** (modo público con login): **cambiar la contraseña de la cuenta de administración no cierra las sesiones ya abiertas** (en las demás cuentas, sí). Suwayomi las firma con una clave propia, duran 60 días y no dependen de la contraseña. Si has perdido un dispositivo o alguien ha podido entrar, cambia primero la contraseña y después borra esa clave; Suwayomi crea otra al arrancar y todos los dispositivos tienen que volver a iniciar sesión:

```bash
docker compose -f infra/docker-compose.prod.yml exec suwayomi \
  rm /home/suwayomi/.local/share/Tachidesk/settings/jwt.xml
docker compose -f infra/docker-compose.prod.yml restart suwayomi
```

**Monitorización** (opcional; Beszel para métricas y Dozzle para logs, solo en `127.0.0.1`):

```bash
cp infra/.env.monitoring.example infra/.env.monitoring
docker compose -f infra/docker-compose.monitoring.yml --env-file infra/.env.monitoring up -d
```

Sus versiones están fijadas en `infra/docker-compose.monitoring.yml` y llegan con `git pull`. Después de actualizar, repite el `up -d`.

**Leer manga local**: las carpetas o CBZ que copies en `~/mangastuff/infra/data/local/` aparecen en la fuente «Local source».

## Problemas frecuentes

| Síntoma | Causa probable |
|---|---|
| La app carga pero todo da error de red justo después de arrancar | Suwayomi aún está arrancando (hasta ~3 min la primera vez): `docker compose … ps` |
| El contenedor `web` se reinicia sin parar | `PUBLIC_DOMAIN` está definido sin `AUTH_MODE`: `logs web` lo dice |
| «Demasiados intentos» al iniciar sesión | Límite de 10 intentos cada 5 minutos por IP: espera unos minutos |
| `tailscale serve` no da HTTPS o el navegador avisa del certificado | Falta activar MagicDNS + HTTPS Certificates en la consola de Tailscale |
| No aparece la opción de instalar la PWA | Hay que entrar por la URL `https://…ts.net`, no por IP ni HTTP |
| Una fuente falla con Cloudflare | Mira `logs byparr`; algunas fuentes necesitan subir `FLARESOLVERR_TIMEOUT` |
| La app no se actualiza tras un `git pull` | El service worker se actualiza en segundo plano: cierra y vuelve a abrir la app |
