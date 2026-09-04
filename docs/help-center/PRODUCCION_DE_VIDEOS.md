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
scripts/video/lib/narration.mjs       → voz (OpenAI TTS), cacheada por hash
scripts/video/lib/slides.mjs          → láminas Brand V2 (Playwright como lienzo)
scripts/video/lib/capture.mjs         → capturas reales de la app (ver §6)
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
OPENAI_API_KEY=... node scripts/video/build-video.mjs <numeroDeVideo>
```

Ejemplo, el piloto ya producido:

```sh
OPENAI_API_KEY=... node scripts/video/build-video.mjs 1
```

Esto:

1. Parsea la ficha `### Video 1. ...` de `Plan_..._v2.md` con `script-parser.mjs`.
2. Lee `scripts/video/shots/video-01.json` — el manifiesto que dice, toma por toma, qué visual usar.
3. Por cada toma: sintetiza la narración (o la reutiliza si ya está en caché, `scripts/video/.cache/narration/`, cacheada por hash de `{texto, voz, instrucciones, modelo, velocidad}`), renderiza la lámina correspondiente (`scripts/video/.cache/slides/`, cacheada por hash del spec) y ensambla un segmento de video con ffmpeg cuya duración es **la duración real del audio sintetizado**, no el timecode nominal del guion.
4. Concatena todos los segmentos y escribe `scripts/video/out/video-01/video-01.mp4` + un `.vtt` de subtítulos con los timestamps reales.

**El audio manda sobre el tiempo, nunca al revés.** Los timecodes del guion (`0:00-0:20`, etc.) son un objetivo de ritmo para quien escribió el guion, no una duración exacta que el video deba forzar — acelerar o recortar el audio para encajar en el timecode sonaría robótico. El CLI imprime la desviación real de cada toma frente a su presupuesto de guion.

### Voz y ritmo (ajustado empíricamente, no adivinado)

`gpt-4o-mini-tts` a velocidad `1.0` lee **~2 veces más rápido** de lo que los timecodes del guion presuponen — medido: una toma presupuestada en 20s salió en 10.7s. `scripts/video/lib/narration.mjs` usa por defecto:

- `speed: 0.75` — el control de velocidad de reproducción propio de la API de OpenAI (rango 0.25-4.0, preserva el tono).
- Instrucciones de estilo pidiendo un ritmo "muy pausado, con pausas naturales entre frases, como un narrador de documental".

Con ambos ajustes, esa misma toma sale en 19.4s — casi exacto al presupuesto. El piloto completo del Video 1 salió en **1:48** contra un objetivo de guion de "2-3 min" (contenido íntegro, ningún corte; la diferencia es puro ritmo de lectura). Si un video futuro necesita un ritmo distinto, se ajusta `DEFAULT_TTS_SPEED`/`DEFAULT_TTS_INSTRUCTIONS` en `narration.mjs`, no por sitio de llamada.

### El piloto: Video 1, solo láminas

`scripts/video/shots/video-01.json` mapea las 5 tomas del Video 1 a láminas Brand V2 (título + viñetas), **no** a capturas reales de la aplicación. Es una decisión deliberada para el piloto, no una limitación del pipeline: `capture.mjs` (§6) existe y está probado en su patrón, pero autenticar una captura real requiere `SUPABASE_SERVICE_ROLE_KEY`, y esa credencial no se extrajo de la configuración local de la máquina para evitar sumar una nueva exposición de secreto en la sesión que la construyó. El pipeline soporta mezclar ambos tipos de toma en el mismo video — basta con cambiar `"kind": "title"` por `"kind": "capture"` en el manifiesto de la toma que corresponda y correr con `SUPABASE_SERVICE_ROLE_KEY` disponible.

Esto no es una limitación estética: el Video 1 es conceptual ("qué es la plataforma"), así que un video 100% de láminas de marca es un estilo legítimo y común para un video de bienvenida — no un placeholder.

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

## 5. Pendiente operativo: habilitar R2

**Cloudflare R2 no está habilitado todavía en la cuenta** (`Please enable R2 through the Cloudflare Dashboard. [code: 10042]`, verificado con `wrangler r2 bucket list` el 4 de septiembre de 2026). Es un paso de activación de producto a nivel de cuenta que Cloudflare exige hacer una vez desde el dashboard — no existe una API para esa primera activación. Con R2 habilitado:

1. Crear el bucket (nombre sugerido: `simplialeads-help-videos`).
2. Añadir un dominio personalizado al bucket: `videos.simpliaconsulting.com` (misma zona que ya administra el proyecto) — esto es lo que hace que las URLs sean `https://videos.simpliaconsulting.com/help/<slug>.mp4` en vez de la URL cruda de R2, y es exactamente el host que `src/domain/support/helpVideoUrl.ts`/`supabase/functions/_shared/help-video-url.ts` ya tienen en su allowlist (`HELP_VIDEO_OWN_HOST`).
3. Correr `publish-video.mjs` (§4) para el Video 1 ya compilado.

Ninguna otra pieza depende de este paso: el pipeline de compilación (§3), la validación de URL en el backend, y el reproductor en `/ayuda` ya están completos y probados.

## 6. Capturas reales de la aplicación (`capture.mjs`)

`scripts/video/lib/capture.mjs` autentica sin contraseña y sin enviar correo: usa el mismo patrón de `scripts/regenerate_bot_version.mjs` (emitir un magiclink por la Admin API de Supabase Auth y canjearlo server-side) para obtener una sesión real, y la inyecta en `localStorage` del navegador **antes** de que la app arranque (`context.addInitScript`), así que no depende de que el formulario de login exista o se vea de una forma particular.

```js
import { chromium } from "playwright";
import { mintSessionForEmail, captureAppScreenshot } from "./lib/capture.mjs";

const browser = await chromium.launch({ headless: true });
const session = await mintSessionForEmail(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, "justin.gomezcoello@simpliaconsulting.com");
await captureAppScreenshot({
    browser, appUrl: "https://leads.simpliaconsulting.com",
    supabaseUrl: SUPABASE_URL, session,
    routePath: "/", outPath: "scripts/video/.cache/capture/dashboard.png",
});
```

La cuenta usada para el piloto/pruebas es `justin.gomezcoello@simpliaconsulting.com` — dueño (`company_admin`) de **Test 3 Leads SaaS** (Coriesgos, objetivo citas), verificado por SQL que **no** es `platform_admin` y no tiene ningún `internal_role_assignments`, así que nunca dispara `MfaGate` (evita toda la complejidad de enrolar TOTP que sí necesitan los scripts que capturan `/admin`, como `scripts/qa/marketing-screenshots.mjs`).

**Por qué el piloto usa capturas estáticas y no grabación de pantalla con cursor:** el video de referencia que se usó como vara de estilo (`video_guia.mp4`, 12:15 min, 1080p30) mide **359 kbps de bitrate de video** — solo se llega a un bitrate tan bajo con fotogramas mayormente estáticos sostenidos por segundos, no con movimiento continuo de cursor. `build-video.mjs` puede animar una captura estática con un *pan/zoom* lento tipo Ken Burns vía el filtro `zoompan` de ffmpeg para darle vida sin sacrificar ese perfil de bitrate — deliberadamente no incluido en el piloto (una toma que valga la pena animar se decide video por video, no como comportamiento por defecto).

## 7. Qué falta para producir el resto del catálogo

1. Aprobar el estilo del piloto (Video 1) — sonido, ritmo, diseño de láminas.
2. Habilitar R2 (§5) y publicar el Video 1.
3. Para cada uno de los 11 videos restantes de la ola de lanzamiento (ver `Plan_..._v2.md` §5): crear su `scripts/video/shots/video-NN.json`, decidir qué tomas usan lámina y cuáles usan captura real de la app, y correr `build-video.mjs` + `publish-video.mjs`.
4. Una vez publicados ≥12 videos con URL válida (Loom o R2), `/admin` → Soporte → Contenido permite encender el interruptor "Videos guía" — la barrera de `admin_update_help_settings` es un conteo puro, no exige ninguna categoría específica (a diferencia de FAQs, que sí exige cobertura mínima por categoría).

## 8. Transcripción y subtítulos

`build-video.mjs` ya genera un `.vtt` con los timestamps **reales** (no los nominales del guion) junto al `.mp4`. Ese mismo texto es exactamente `help_videos.transcript` — una columna que existe desde el primer día del Centro de Ayuda y que hasta ahora nadie llenaba. `publish-video.mjs` no la sube todavía (ver `main()` — solo actualiza `video_url`); cargarla es un `UPDATE` adicional trivial cuando se decida exponer transcripciones en el reproductor de `/ayuda`.
