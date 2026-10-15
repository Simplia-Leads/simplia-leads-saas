# Rediseño UI/UX del onboarding y guías de integraciones dentro de la app

| Campo | Valor |
|---|---|
| Versión | 1.0 |
| Fecha | 2026-10-15 |
| Rama | `feat/onboarding-ui-ux` (sin desplegar; requiere confirmación — Prodeseg es cliente real) |
| Alcance | Solo UI/UX del onboarding (`/configuracion-inicial/:projectId`) y de las tarjetas de `/integraciones`. Cero cambios de backend, payloads, validaciones o gating. |
| Fuentes | Prompt «Rediseño y mejora del onboarding UI-UX del SaaS», `SimpliaLeads_Onboarding_Final_UI_UX.md`, prototipo `SimpliaLeads_Onboarding_5.0.html`, las 9 guías de `guias-simples-integraciones/` |

## 1. Qué cambió

- **3 partes arriba** (Tu negocio · Tu asistente · Conecta y activa), cada una con su avance; debajo, los pasos de la parte activa con estado real: hecho, actual, opcional o bloqueado *con el motivo escrito*.
- **Mismo recorrido de 15 etapas**: mismo orden, mismas acciones, mismo gating. `canVisitStage`/`isStageFilled` se movieron tal cual a `model/stageGating.ts`.
- **El paso vive en la URL**: `?paso=<etapa>&sub=<submódulo>`. Recargar o «Atrás» del navegador vuelve al mismo lugar. Un `paso` que el proyecto aún no puede abrir se ignora.
- **Borradores locales** (`ui/shared/useStepDraft.ts`): lo escrito sin guardar sobrevive a cambiar de paso, recargar o cerrar la pestaña; el paso queda marcado «Sin guardar». Si el valor guardado cambió mientras tanto, el borrador se descarta con aviso en vez de pisar datos más nuevos.
- **Marco común por paso** (`OnboardingStepShell` + `StepFrame`): pregunta, para qué sirve, el paso, y plegado «Ver un ejemplo» (datos ficticios), «¿Cómo sé que quedó bien?», «¿No tienes este dato?». Textos en `model/onboardingStepCopy.ts`.
- **Submódulos** donde saturaba: Números de venta (modelo · ticket · LTV · CAC), Qué vendes (fichas · documentos), Reglas de tiempo de reuniones (días y horas · duración y zona), Datos que pedirá (estándar · propios).
- **Calculadora conservada y mejorada**: cada métrica se escribe directo o con «Calcúlalo conmigo» (`domain/business/salesMetricCalculators.ts`; nunca divide para cero; el resultado solo se aplica con «Usar este valor»).
- **Vistas simuladas en vivo**: chat de WhatsApp por opción de emojis, chat de cómo pedirá los datos, horas reales que ofrecerá el asistente (misma regla de «último inicio» del bot), fichas de catálogo de ejemplo, preguntas filtro numeradas.
- **«¿Te ayudo?» sin LLM**: «Explícame este paso», «Muéstrame un ejemplo», buscador local y WhatsApp al **0980267544** con el paso ya escrito en el mensaje.
- **Espacio para clip grabado por submódulo**: `model/onboardingMediaManifest.ts` (vacío hoy). Cuando tenga una clave `<etapa>/<submódulo>`, `StepFrame` muestra ese clip en «Ver un ejemplo» sin tocar componentes.
- **Las 9 guías de integraciones dentro de la app** como diapositivas, con clips por paso y video completo, servidos desde R2. Reemplazan los 4 enlaces Loom crudos.

## 2. Mapa paso a paso

| Parte | Etapa | Nombre visible | Cambio principal |
|---|---|---|---|
| Tu negocio | `before_start` | Bienvenida | Las 3 partes; las 8 tarjetas de preparación plegadas; aviso de seguridad |
| | `sources` | Tu web y redes | Web obligatoria al frente; redes y otras páginas plegadas; el botón explica por qué no avanza |
| | `processing` | Leyendo tu información | Marco nuevo |
| | `gaps` | Revisa lo que encontramos | Respuestas sin guardar como borrador |
| | `internal` | Tus números de venta | 4 submódulos + calculadora |
| | `catalog` | Qué vendes | Fichas · documentos (prop `section` nuevo de `CatalogEditor`, por defecto `"all"`: Asistente de Ventas no cambia) |
| Tu asistente | `qualifying` | Qué preguntar antes (Opcional) | Editor intacto + ejemplo de chat |
| | `objective` | Qué quieres lograr | Citas presenciales / Reuniones online (Google Meet **o** Microsoft Teams) |
| | `locations` | Tus sedes (solo citas) | Una sede a la vez + «usar el horario del primer día en todos» |
| | `agenda` | Reglas de tiempo | Etiquetas simples + horas reales que ofrecerá |
| | `lead_fields` | Datos que pedirá | Estándar · propios + chat en vivo; avisos largos plegados (texto intacto) |
| | `style` | Tono y emojis | Vista previa de WhatsApp por opción |
| | `generate` | Revisa y crea | Resumen legible con «Editar» por sección |
| | `review` | Revisión técnica | Solo platform_admin, sin cambios |
| Conecta y activa | `connect` | Conecta tus cuentas | Acordeón igual; guías dentro de Google, Microsoft, Meta Ads y Meta CAPI |

## 3. Decisiones y lo descartado

- **Sin autoguardado al servidor.** `save_sources` lanza el scraping, `save_operational_objective` invalida en cascada y `save_context_answer` recalcula: autoguardar dispararía eso con cada tecla. El borrador local resuelve «no perder lo escrito» sin ese riesgo.
- **Sin diálogo de «cambios sin guardar»** (estaba en el plan): con el borrador nunca se pierde nada al salir, así que solo añadía fricción. Lo reemplaza el aviso «Sin guardar».
- **Ayuda sin embeddings**: convertir la pregunta en vector exige una llamada a un modelo o un modelo local de ~20 MB. Búsqueda por tokens normalizados + prefijos + refuerzo del paso actual; con 70 entradas curadas responde bien y, sin coincidencia, lo dice y ofrece WhatsApp.
- **Del prototipo se descartó**: «Guardar y salir», ⚙ de configuración, webhook n8n del chat, exportar JSON, etapa «Pruébalo», responsables/contrato, prueba real de reserva, recordatorios, KPIs, inventario ONB-01…47.
- **GIF descartado como formato de entrega**: 81 GIF = 81,3 MB (alguno de 7 MB) y no se pueden pausar. Se sirven como `<video>` mudo en bucle (WebM 8,6 MB en total + MP4) que solo corre en la diapositiva activa y visible, con pausa y sin autoplay con `prefers-reduced-motion` o `saveData`.
- **Portada de Meta Ads cambiada**: `meta-ad-accounts.png` muestra el portafolio real y una foto personal (ya retirada en v18). La portada es el primer clip censurado; el test `integrationGuidesContent` impide que vuelva junto con `facebook-login.png` y `tiktok-login.png`.
- **OpenAI conserva su Loom**: no hay guía censurada para esa clave; el test permite ese único Loom.

## 4. Medios: de los decks a R2

```sh
node scripts/guides/extract-guide-content.mjs     # decks HTML → src/shared/integration-guides/data/<id>.ts (tipado)
node scripts/guides/optimize-guide-media.mjs      # solo lo referenciado → scripts/guides/out/ + mediaManifest.ts
node --env-file=.env.guides scripts/guides/upload-guide-media.mjs --apply   # sin --apply es dry-run
```

- **Destino**: bucket `simplialeads-help-videos`, dominio `videos.simpliaconsulting.com`, prefijo `guias/v1/`, `Cache-Control: public, max-age=31536000, immutable`. Para cambiar un medio se sube `v2`; `v1` nunca se sobrescribe.
- **Credenciales**: `.env.guides` (gitignored) con `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (par R2 «set 2»). **Rotarlo**: se pegó en el chat del 2026-10-15.
- **Resultado verificado 2026-10-15**: 128 medios → 299 objetos, 74,2 MB. Clips: GIF 81,3 MB → WebM 8,6 MB / MP4 14,6 MB. Ilustraciones: PNG 27,6 MB → WebP 0,7 MB. Videos: 70,1 MB → 48,8 MB. Los 299 responden 200 con `immutable`; Range sobre MP4 → 206.
- **La censura se conserva**: se recodifica desde los archivos ya censurados (README v19). Comprobado con fotogramas intermedios de los pasos con secretos.
- **Contenido corregido al extraer** (`CONTENT_FIXES`, falla si deja de coincidir): WhatsApp decía «único canal que conectas tú»; desde 2026-10-07 los seis son autoservicio.
- **Trampa**: 12 HEAD en paralelo contra `videos.simpliaconsulting.com` → 429 (rate limit de Cloudflare). En secuencia, cero. Un usuario pide 1-2 archivos por diapositiva: solo afecta a verificaciones masivas.

## 5. Dónde aparecen las guías

- **Onboarding, Conecta y activa**: Google, Microsoft, Meta Ads, Meta CAPI.
- **`/integraciones`**: tarjetas de WhatsApp, Telegram, Facebook, Instagram, TikTok (botón en la tarjeta y «¿Primera vez?» dentro de los diálogos de conexión), pestañas Correo y Calendario y Meta Ads y CAPI. Sitio web no tiene guía.
- **Asistente de Ventas**: las recibe porque reutiliza las tarjetas de Google/Microsoft.
- Componente: `src/shared/ui/integration-guide/IntegrationGuideButton.tsx` (diálogo diferido; cada guía es su propio chunk de ~7 KB).

## 6. Bug corregido de paso

`scripts/video/lib/capture.mjs` → `injectSupabaseSession` escribía la sesión en `localStorage` con la clave anterior al 2026-09-30; desde la sesión por pestaña (`docs/operacion/SESION_POR_PESTANA.md`) la app la lee de `sessionStorage` con clave por pestaña, así que **toda captura automática caía en el login**. Ahora escribe `sl-tab-id` + `sb-<tab>-auth-token` en `sessionStorage`.

## 7. Verificación

- `npm run check` (incluye `integrationGuidesContent`, `onboardingStageParts`, `onboardingHelpSearch`): verde el 2026-10-15.
- `node --env-file=.env.qa scripts/qa/ui-smoke-integration-guides.mjs` (servidor en :8080, solo lectura sobre Test 3): **13/13**. Si el Chatwoot del negocio no responde, omite las tarjetas de canales y prueba desde la pestaña Correo. Los errores CORS de Faro en `localhost` se filtran (Faro solo acepta el dominio de producción).
- Capturas reales del wizard (platform_admin sobre el proyecto de Test 3, sin guardar nada) en 1440 y 390 px: sin errores de consola ni scroll horizontal.

## 8. Pendiente

- **Fase 8, solo con «aprobado»**: grabar los clips de cada submódulo con una cuenta de prueba nueva (negocio ficticio de citas), optimizarlos con el mismo pipeline bajo `guias/v1/onboarding/` y llenar `onboardingMediaManifest.ts`. Consume la clave global de OpenAI (scraping y «Generar»).
- Guía censurada para la clave de OpenAI; guía para «Sitio web».
- Deploy: solo con confirmación explícita.
