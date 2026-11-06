# Producción de videos del Centro de Ayuda

**Fecha:** 4 de septiembre de 2026
**Estado:** pipeline construido y verificado end-to-end; piloto del Video 1 producido; publicación pendiente de habilitar R2 en el dashboard de Cloudflare (paso manual, ver §5)
**Ruta cliente:** `/ayuda` → pestaña "Videos guía"
**Ruta interna:** `/admin` → Soporte → Contenido → Videos

## 1. Qué es esto y por qué existe

El catálogo de 26 videos (`Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`) tiene guion completo, con narración palabra por palabra y timecode, para cada video. Lo único que faltaba era producirlos: convertir ese texto aprobado en un archivo de video real, sin depender de que alguien se siente a grabarse con cámara y micrófono, y sin pagar un proveedor de video por SaaS.

`scripts/video/` es un pipeline que **compila** un video directamente desde su ficha en el Markdown — el mismo principio que ya usa el compilador de prompts del asistente y los generadores de documentación de este repo: **el Markdown es la única fuente; el video es una vista renderizada de él.** Editar una línea de un guion y volver a compilar produce el mismo video con esa línea cambiada, sin tocar nada más, y sin volver a pagar la síntesis de voz de las tomas que no cambiaron (ver §3, caché por hash de contenido).

## 2. Arquitectura del pipeline

```
docs/help-center/Plan_..._v2.md   (fuente: guion con timecodes)
scripts/video/shots/video-NN.json (fuente: qué visual usa cada toma)
            │
            ▼
scripts/video/lib/script-parser.mjs   → parsea la ficha en una lista de tomas
scripts/video/lib/edge-narration.mjs  → voz (Edge TTS, GRATIS) + tiempos por palabra
scripts/video/lib/narration.mjs       → voz alternativa de pago (OpenAI TTS), ya no es la de por defecto
scripts/video/lib/pronunciation.mjs   → arregla "SimpliaLeads"/"leads" antes de enviarlo al TTS
scripts/video/lib/themes.mjs          → paletas y movimiento de fondo por video (ver §9)
scripts/video/lib/icons.mjs           → set de iconos SVG en línea (sin CDN)
scripts/video/lib/slides.mjs          → láminas Brand V2 animadas (Playwright como lienzo)
scripts/video/lib/app-capture.mjs     → GRABACIÓN real de la app con guía en pantalla (ver §6)
scripts/video/lib/capture.mjs         → autenticación (sesión minteada) + capturas fijas
            │
            ▼
scripts/video/build-video.mjs         → ensambla con ffmpeg, escribe .mp4 + .vtt
scripts/video/publish-video.mjs       → sube a R2, registra en help_videos
```

Cada módulo de `lib/` es independiente y probado por separado antes de integrarse (mismo criterio que el resto del repo: nada se ensambla sin verificar sus piezas primero).

### Por qué Cloudflare R2 y no Supabase Storage

La organización de Supabase de este proyecto está en **plan free**: 5 GB de egress al mes, **compartidos con toda la aplicación**, no solo con los videos. El catálogo completo (26 videos) pesa varios cientos de MB; un puñado de visualizaciones completas agotaría el egress mensual del producto entero, no solo del Centro de Ayuda. R2 nunca cobra egress — es su razón de ser — y regala 10 GB de almacenamiento. Se descartó también Google Drive (bloquea el hotlink directo, aplica cuotas por archivo que pueden tumbar un video 24h) y YouTube (marca ajena, "videos sugeridos" dentro de un SaaS de pago).

### Por qué `ffmpeg-static`, no una instalación global

El ffmpeg que trae Playwright (`node_modules/playwright-core`) está compilado `--disable-everything`: solo decodifica MJPEG y muxea WebM/VP8 para sus grabaciones de pantalla. **No tiene ningún codec de audio ni el muxer de MP4** — no puede montar la narración. `ffmpeg-static` (devDependency, igual que `deno`) trae un build completo (libx264, aac, mp3, mp4) que `npm install` descarga solo, sin pedirle nada al usuario ni depender de que `ffmpeg` esté en el PATH del sistema.

## 3. Cómo compilar un video

```sh
node scripts/video/build-video.mjs <numeroDeVideo> [--recapture]
```

Ejemplos, los dos videos ya producidos:

```sh
node scripts/video/build-video.mjs 1              # solo láminas, no necesita credenciales
node scripts/video/build-video.mjs 2 --recapture  # con grabación real de la app
```

**No lleva `OPENAI_API_KEY`**: la voz por defecto es Edge TTS, que es gratis y no pide clave (§3.1). Un video con tomas `capture` sí necesita credenciales, que se leen solas de `.env` y `.env.qa` (§6).

`--recapture` vuelve a grabar las tomas de app en lugar de reutilizar el clip cacheado. La app está viva y cambia bajo nuestros pies, así que una grabación en caché puede quedar desactualizada de una forma en que una lámina nunca lo hace: **úsalo siempre que la interfaz haya cambiado**.

Esto:

1. Parsea la ficha `### Video 1. ...` de `Plan_..._v2.md` con `script-parser.mjs`.
2. Lee `scripts/video/shots/video-01.json` — el manifiesto que dice, toma por toma, qué visual usar.
3. Por cada toma: sintetiza la narración (o la reutiliza si ya está en caché, `scripts/video/.cache/narration/`, cacheada por hash de `{texto, voz, instrucciones, modelo, velocidad}`), renderiza la lámina correspondiente (`scripts/video/.cache/slides/`, cacheada por hash del spec) y ensambla un segmento de video con ffmpeg cuya duración es **la duración real del audio sintetizado**, no el timecode nominal del guion.
4. Concatena todos los segmentos y escribe `scripts/video/out/video-01/video-01.mp4` + un `.vtt` de subtítulos con los timestamps reales.

**El audio manda sobre el tiempo, nunca al revés.** Los timecodes del guion (`0:00-0:20`, etc.) son un objetivo de ritmo para quien escribió el guion, no una duración exacta que el video deba forzar — acelerar o recortar el audio para encajar en el timecode sonaría robótico. El CLI imprime la desviación real de cada toma frente a su presupuesto de guion.

### 3.1. Voz: Edge TTS, gratis (corrige la versión anterior de este documento)

**El pipeline ya NO usa OpenAI TTS por defecto.** La voz se sintetiza con **Microsoft Edge TTS** (`scripts/video/lib/edge-narration.mjs`, paquete `msedge-tts`): las mismas voces neurales del "Leer en voz alta" de Edge, sin clave, sin cuenta y sin costo, para siempre. Se eligió al plantear el costo de producir 26 videos de forma recurrente; OpenAI TTS sigue en el repo (`narration.mjs`) como backend alternativo de pago, pero no es el que corre.

Voz elegida tras comparar 25 candidatas en tres rondas: **"Paloma C"** — `es-US-PalomaNeural`, `rate +28%`, `pitch +12%`. Ganó por sonar natural pero entusiasta; una voz plana no sostiene la atención de quien mira un tutorial. Si un video necesita otro ritmo, se ajustan los `DEFAULT_EDGE_*` de `edge-narration.mjs`, nunca por sitio de llamada.

**Pronunciación**: `lib/pronunciation.mjs` reescribe fonéticamente "SimpliaLeads" → "Simplia Lids" y "leads" → "lids" **solo en el texto que va al TTS**; el texto en pantalla y la transcripción conservan la ortografía correcta. Cualquier motor de TTS en español lee "leads" a la española si no se le corrige.

**Sincronización real, no estimada**: Edge TTS devuelve eventos de límite de palabra (`wordBoundary`) con el desplazamiento exacto de cada palabra. `build-video.mjs` busca la palabra `anchor` de cada viñeta/paso en esos tiempos reales y dispara el visual en ese segundo exacto (con 150 ms de adelanto, que se lee más natural que ir por detrás de la voz). Las unidades se verificaron empíricamente: son **tics de 100 ns (10.000.000 = 1 segundo)**, contrastados contra la duración real del mp3 medida con ffmpeg.

> **Trampa de anclas repetidas.** Si la palabra ancla aparece dos veces en la misma toma, se sincroniza con la primera, que casi nunca es la que se quiere. Pasó de verdad: en el Video 1, "lids" hacía match con el "Lids" de *SimpliaLeads* dicho al inicio de la toma, no con el "leads" de la lista. La solución es usar una frase de varias palabras (`"de lids"`), que se busca como secuencia consecutiva.

### Desviación frente al presupuesto del guion

Los timecodes del guion se escribieron suponiendo el ritmo de un video con pausas y navegación real; la narración hablada sola corre bastante más rápido. Medido: Video 1 dura **54,55 s** contra un presupuesto de 165 s, y Video 2 **93,25 s** contra 280 s. El contenido está íntegro, no hay cortes — es puro ritmo de lectura. Es esperado; el CLI imprime la desviación de cada toma para que nunca sea una sorpresa silenciosa.

### Los dos videos producidos: dos estilos distintos a propósito

- **Video 1 (Bienvenida)** — 100% láminas Brand V2 claras (tema `aurora`), con iconos y viñetas que se encienden sincronizadas. Es un video conceptual ("qué es la plataforma"), así que las láminas son un estilo legítimo, no un placeholder.
- **Video 2 (Acceso y navegación)** — una lámina oscura de apertura (tema `spotlight`) y **cinco tomas de grabación real de la app**. Su trabajo es enseñar *dónde* está cada cosa, y para eso una lámina no sirve (§6).

Que se vean distintos es deliberado: ver §9.

## 4. Publicar un video ya compilado

```sh
CLOUDFLARE_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
node scripts/video/publish-video.mjs <numeroDeVideo> <slug> --publish
```

Ejemplo para el piloto:

```sh
node scripts/video/publish-video.mjs 1 bienvenida-simplia-leads --publish
```

Esto sube `scripts/video/out/video-01/video-01.mp4` al bucket R2 en `help/<slug>.mp4`, y si se pasa `--publish`, **lee la fila `help_videos` existente completa, cambia solo `video_url`, y la reenvía entera** a `admin_save_help_video`. Esto último importa: esa acción hace un `UPDATE` con exactamente el payload que recibe — no es un PATCH parcial — así que enviar solo `{id, videoUrl}` habría borrado el título, la categoría y todo lo demás de esa fila (la misma clase de landmine que este repo ya documentó pisar varias veces con arrays vacíos que parecen configurados). `publish-video.mjs` hace el mismo "leer, modificar un campo, reenviar completo" que ya hace el editor de `/admin` → Soporte → Contenido cuando un humano guarda un cambio.

El video queda en el estado en que ya estaba (normalmente `draft`) — este script **nunca publica automáticamente**; un humano sigue revisando y cambiando el estado a `Publicado` desde `/admin`, igual que con cualquier video de Loom hoy.

## 5. R2 habilitado — los 26 videos están publicados (2026-09-09)

**Cerrado.** R2 se habilitó desde el dashboard de Cloudflare (aprobado por el equipo con una nota de decisión que cubría qué es, por qué esta opción y no otra, y el costo real esperado — $0.00/mes con el tamaño del catálogo). El aviso `Please enable R2 through the Cloudflare Dashboard. [code: 10042]` (visto con `wrangler r2 bucket list` el 4 de septiembre) ya no aplica; el panel mostró además que esta cuenta había tenido R2 activo antes y la suscripción se había retirado en algún momento — reactivarla no cambió el costo esperado, sigue partiendo de $0.00 sujeto a los mismos límites gratuitos.

Lo que se hizo, en orden:

1. Bucket creado: `simplialeads-help-videos` (región `Eastern North America (ENAM)`, automática).
2. Token de API de R2 generado con permiso **Object Read & Write**, alcance limitado a ese bucket únicamente (nunca al bucket `simplia-leads-backups`, que guarda backups cifrados de otra función del proyecto).
3. Dominio personalizado `videos.simpliaconsulting.com` conectado desde el bucket → Settings → Custom Domains — como la zona `simpliaconsulting.com` ya está en la misma cuenta de Cloudflare, el propio dashboard crea el registro CNAME solo, sin necesitar un token con permiso de escritura en DNS.
4. Los 26 videos subidos y los 26 registrados en `help_videos.video_url` con `publish-video.mjs <N> <slug> --publish` (§4) — ver el bug de autenticación real que esto destapó, corregido en el propio script, más abajo.
5. Verificado con `curl -I` contra las 26 URLs: **26/26 responden HTTP 200**.
6. El equipo marcó los 26 como `published` desde `/admin` → Soporte → Contenido.

**Pendiente, y es decisión de negocio, no técnica:** `help_center_settings.videos_enabled` sigue en `false` — la pestaña "Videos guía" de `/ayuda` sigue mostrando "Próximamente" hasta que un `platform_admin` encienda ese interruptor desde `/admin` → Soporte → Contenido. El mínimo de 12 ya está superado (26).

### El bug real que esto destapó

La primera corrida de `publish-video.mjs --publish` subió los 26 videos a R2 sin problema, pero **los 26 registros en `help_videos` fallaron con 401 "Sesión no válida."** — el script enviaba `SUPABASE_SERVICE_ROLE_KEY` directo como `Authorization: Bearer` hacia `support-api`, y eso nunca puede funcionar: `getAuthProfile` llama `supabase.auth.getUser(jwt)`, que solo resuelve un JWT atado a una fila real de `auth.users` — un JWT de `service_role` no tiene ninguna. El arreglo reutiliza el mismo patrón que ya usa el resto del repo para scripts sin navegador (`scripts/regenerate_bot_version.mjs`, `lib/capture.mjs`): el service-role key se usa **solo** para mintear una sesión real de un `platform_admin` (`ADMIN_EMAIL`, por defecto `admin@simpliaconsulting.com`) vía la Admin API de Auth, y es el `access_token` de esa sesión — nunca el service-role key en sí — el que viaja a `support-api`.

## 6. Capturas reales de la aplicación (`capture.mjs`)

`scripts/video/lib/capture.mjs` autentica sin contraseña y sin enviar correo: usa el mismo patrón de `scripts/regenerate_bot_version.mjs` (emitir un magiclink por la Admin API de Supabase Auth y canjearlo server-side) para obtener una sesión real, y la inyecta en `localStorage` del navegador **antes** de que la app arranque (`context.addInitScript`), así que no depende de que el formulario de login exista o se vea de una forma particular.

```js
import { chromium } from "playwright";
import { mintSessionForEmail, captureAppScreenshot } from "./lib/capture.mjs";

const browser = await chromium.launch({ headless: true });
const session = await mintSessionForEmail(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, "justin.gomezcoello@simpliaconsulting.com");
await captureAppScreenshot({
    browser, appUrl: "https://simplialeads.com",
    supabaseUrl: SUPABASE_URL, session,
    routePath: "/", outPath: "scripts/video/.cache/capture/dashboard.png",
});
```

La cuenta usada para el piloto/pruebas es `justin.gomezcoello@simpliaconsulting.com` — dueño (`company_admin`) de **Test 3 Leads SaaS** (Coriesgos, objetivo citas), verificado por SQL que **no** es `platform_admin` y no tiene ningún `internal_role_assignments`, así que nunca dispara `MfaGate` (evita toda la complejidad de enrolar TOTP que sí necesitan los scripts que capturan `/admin`, como `scripts/qa/marketing-screenshots.mjs`).

### 6.1. Grabación real con guía en pantalla (`app-capture.mjs`)

> **Corrige una decisión anterior de este documento.** Una versión previa argumentaba en contra de grabar la pantalla, razonando desde el bitrate del video de referencia (`video_guia.mp4`, 359 kbps a 1080p30, alcanzable solo con fotogramas casi estáticos). Ese razonamiento optimizaba lo que no debía: **un video cuyo trabajo es enseñar dónde está un botón no puede enseñarlo con una imagen fija.** Las capturas estáticas siguen siendo la herramienta correcta para tomas que solo ilustran un concepto; se elige por toma, no por video.

`scripts/video/lib/app-capture.mjs` graba la app real (`recordVideo` de Playwright) mientras dibuja encima una capa de guía, con cada beat disparado en el segundo exacto en que se dice su palabra:

| Acción | Qué hace en pantalla |
|---|---|
| `highlight` | Foco: oscurece todo menos el elemento, con anillo violeta y una etiqueta que lo nombra |
| `click` | Igual, y además **hace clic de verdad** — la pestaña cambia, el menú se abre |
| `note` | Apila una tarjeta de chequeo abajo a la izquierda |
| `clear` / `clearNotes` | Apaga el foco / limpia las tarjetas |
| `outro` | Cierra con una tarjeta de marca sobre la app |

**Playwright no dibuja el puntero del mouse en sus grabaciones**, así que un clic real sería invisible. El cursor es un elemento que pintamos nosotros y movemos con una transición — por eso además puede ser violeta de marca y dejar un pulso al hacer clic.

**Los selectores de `steps` tienen que ser CSS puro.** Se resuelven en dos sitios: Playwright (para el clic) y `document.querySelector` dentro de la página (para posicionar el foco). Sintaxis exclusiva de Playwright como `:has-text()` falla en silencio en el segundo. Los de `setup` sí pueden usarla, porque solo los toca Playwright.

**Los pasos de `setup` corren ANTES del t0 de la grabación**, así que caen en el pre-roll que ffmpeg descarta y no se ven jamás. Ahí es donde se deja la app en el estado que la toma necesita. Esto resolvió un problema real y caro de credibilidad: el dashboard abre por defecto en el mes actual, y las conversaciones reales del negocio de demostración son todas de agosto de 2026 — grabar el rango por defecto mostraba **un dashboard de ceros**, que se lee como un producto roto. Los pasos de setup caminan el calendario un mes atrás y seleccionan 1-31 de agosto; el video muestra 57 leads, 53 calificados, 15 citas y 26% de conversión, que es producto real funcionando.

**`redactions` y `hides` son obligación editorial, no adorno**: la cuenta de captura es interna (`justin.gomezcoello@simpliaconsulting.com` aparece en el pie del sidebar) y el dashboard muestra avisos operativos de sincronización que solo confundirían a un cliente. El manifiesto reemplaza el correo por `gerencia@tunegocio.com` y oculta ese aviso.

**El pre-roll se mide y se recorta.** La grabación arranca junto con el contexto del navegador, así que el arranque de la app queda inevitablemente grabado antes de que la coreografía pueda empezar. `recordAppShot` devuelve `preRollSeconds` y `build-video.mjs` lo descarta con `-ss` de ffmpeg; sin eso, toda la imagen iría corrida respecto a la narración.

Credenciales (se leen solas de `.env` y `.env.qa`, nunca se escriben en el repo): `VITE_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE` (el pipeline también acepta `SUPABASE_SERVICE_ROLE_KEY`). `APP_URL` y `CAPTURE_EMAIL` permiten apuntar a otro despliegue o a otra cuenta de demostración.

## 7. Qué falta para producir el resto del catálogo

1. Aprobar el estilo del piloto (Video 1) — sonido, ritmo, diseño de láminas.
2. Habilitar R2 (§5) y publicar el Video 1.
3. Para cada uno de los 11 videos restantes de la ola de lanzamiento (ver `Plan_..._v2.md` §5): crear su `scripts/video/shots/video-NN.json`, decidir qué tomas usan lámina y cuáles usan captura real de la app, y correr `build-video.mjs` + `publish-video.mjs`.
4. Una vez publicados ≥12 videos con URL válida (Loom o R2), `/admin` → Soporte → Contenido permite encender el interruptor "Videos guía" — la barrera de `admin_update_help_settings` es un conteo puro, no exige ninguna categoría específica (a diferencia de FAQs, que sí exige cobertura mínima por categoría).

## 8. Transcripción y subtítulos

`build-video.mjs` ya genera un `.vtt` con los timestamps **reales** (no los nominales del guion) junto al `.mp4`. Ese mismo texto es exactamente `help_videos.transcript` — una columna que existe desde el primer día del Centro de Ayuda y que hasta ahora nadie llenaba. `publish-video.mjs` no la sube todavía (ver `main()` — solo actualiza `video_url`); cargarla es un `UPDATE` adicional trivial cuando se decida exponer transcripciones en el reproductor de `/ayuda`.

## 9. Temas: una identidad, varios estilos

Un catálogo de 26 videos renderizados con una sola plantilla se ve como **un solo video larguísimo cortado en pedazos**. `scripts/video/lib/themes.mjs` define temas para que cada video se sienta propio sin dejar de ser inconfundiblemente SimpliaLeads: el logotipo, el violeta, el azul marino y la tipografía no cambian nunca; lo que cambia es la paleta y el movimiento de fondo.

| Tema | Fondo y movimiento | Usado en |
|---|---|---|
| `aurora` | Claro, dos manchas de color difuminadas a la deriva | Video 1 (Bienvenida) |
| `spotlight` | Azul marino profundo, retícula violeta, barrido de luz y resplandor que respira | Video 2 (Acceso y navegación) |

El tema se declara una vez por video (`"theme"` en la raíz del manifiesto). Es independiente del **layout**, que se elige por toma:

| Layout | Composición |
|---|---|
| `title` | Centrada y simétrica: logotipo, titular, subtítulo, iconos flotando en los márgenes |
| `bullets` | Viñetas con icono a la izquierda, tarjetas espejo a la derecha que se encienden sincronizadas |
| `chapter` | Asimétrica y tipográfica: numeral gigante fantasma, titular que se desenmascara, chips de contenido |
| `capture` | Grabación real de la app (§6.1) |

Mezclar layouts dentro de un mismo tema es lo que evita que un explicativo de varios minutos se vuelva monótono. Al añadir un tema o un layout nuevo, respetar la regla que los hace funcionar: **el movimiento ambiental nunca se detiene** — un fotograma que termina de animarse y se queda quieto mientras sigue la narración se lee como tiempo muerto, y es exactamente la nota de revisión que tumbó la primera versión de este pipeline.

> Regresión a cuidar: `aurora` tiene que seguir renderizando el Video 1 **idéntico** a como se aprobó. Todos sus tokens son la identidad de los valores anteriores (`aurora.ink === BRAND.navy`, etc.); si tocas `themes.mjs`, vuelve a renderizar una lámina del Video 1 con la caché vacía y compárala antes de dar el cambio por bueno.

## 10. Videos del onboarding desactualizados tras el rediseño (2026-10-15)

La configuración inicial se rediseñó y salió a producción el 15-oct-2026 (`docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md`). **Los videos 3 a 6 (categoría Onboarding: ruta general; fuentes y contexto; objetivo, agenda, sedes y campos; estilo y generación) muestran la interfaz anterior**: otra navegación (sin las 3 partes), otros nombres de pasos («Confirmar información», «Datos internos», «Activación») y los Loom de integraciones que ya no existen en la app. Siguen en `published`, pero la pestaña «Videos guía» no se ve todavía (`videos_enabled = false`).

**`videos_enabled` ya está encendido, así que los clientes los ven hoy.** Hay que decidir qué hacer con esos cuatro:

- **Regrabarlos** con el mismo pipeline (fichas en `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`, manifiestos `scripts/video/shots/video-03.json` a `video-06.json`). Hay que actualizar primero la narración a los nombres nuevos (§1 del documento del rediseño tiene la tabla), y conviene grabar con los dos negocios ficticios que ya existen (Clínica Buena Vida y Estudio Contable Horizonte), no con Test 3.
- **O retirarlos** del catálogo: dentro del onboarding cada pantalla ya trae su clip en «Ver un ejemplo» (25 clips) y cada integración su guía paso a paso, así que el recorrido en video completo aporta menos que antes.

Los otros 22 videos no recorren la configuración inicial. Los videos 7 a 9 (Meta Ads, Meta CAPI, Google Calendar) graban las tarjetas desde `/integraciones`, que siguen siendo las mismas salvo un botón nuevo, «Ver guía paso a paso»: no quedan incorrectos, solo no lo muestran. Conviene revisar si su narración remite a un video de Loom, porque esos enlaces ya no están en la app.
