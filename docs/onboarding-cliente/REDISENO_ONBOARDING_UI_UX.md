# Rediseño UI/UX del onboarding y guías de integraciones dentro de la app

> La especificación canónica del comportamiento vigente, incluidos roles, contratos, QA y operación, está en [`ONBOARDING_PRODUCTO_Y_OPERACION.md`](ONBOARDING_PRODUCTO_Y_OPERACION.md). Este documento conserva el detalle de medios y grabación del rediseño.

| Campo | Valor |
|---|---|
| Versión | 2.1 (recorrido animado y conversión de trial) |
| Fecha | 2026-11-19 (subpaso «Cómo conversa el asistente») |
| Rama | `feat/onboarding-ui-ux`, integrada a `main` (`a3c253a`) y **desplegada a producción el 2026-10-15** (`npm run deploy:prod`, versión del Worker `fa8a5b96`), con confirmación explícita del usuario |
| Alcance | UI/UX del onboarding (`/configuracion-inicial/:projectId`), tarjetas de `/integraciones`, recuperación del snippet web y gate obligatorio de OpenAI tras convertir una demo a plan. |
| Fuentes | Prompt «Rediseño y mejora del onboarding UI-UX del SaaS», `SimpliaLeads_Onboarding_Final_UI_UX.md`, prototipo `SimpliaLeads_Onboarding_5.0.html`, las 10 guías audiovisuales de `guias-simples-integraciones/` y el manual compartido del sitio web. |

## 1. Qué cambió

- **3 partes arriba** (Tu negocio · Tu embudo de ventas · Conecta y activa), cada una con su avance. La bienvenida vive fuera del progreso; la revisión técnica es el último paso del embudo solo para `platform_admin`, incluido view-as.
- **El contrato de backend no cambia**: las etapas técnicas, payloads, integraciones y reglas de permisos existentes siguen siendo la fuente de verdad. `model/onboardingJourney.ts` las traduce al recorrido pedagógico.
- **El paso vive en la URL con un id estable**: `?paso=business.website`, `?paso=funnel.qualifying` o `?paso=activate.google`. Los enlaces antiguos (`?paso=sources`, `?paso=agenda`, etc.) se aceptan y se canonicalizan. Recargar o usar Atrás/Adelante vuelve al mismo mini-paso.
- **Borradores locales con debounce** (`ui/shared/useStepDraft.ts`): lo escrito sin guardar sobrevive a cambiar de paso, recargar o cerrar la pestaña; el paso queda marcado «Sin guardar». Si el valor guardado cambió mientras tanto, el borrador se descarta con aviso en vez de pisar datos más nuevos. El progreso v2 se versiona por proyecto y solo contiene el id del paso y una marca de tiempo; nunca credenciales.
- **Marco común por paso** (`OnboardingStepShell` + `StepFrame`): pregunta, para qué sirve, el paso, y plegado «Ver un ejemplo» (datos ficticios), «¿Cómo sé que quedó bien?», «¿No tienes este dato?». Textos en `model/onboardingStepCopy.ts`.
- **Submódulos** donde saturaba: Números de venta (modelo · ticket · LTV · CAC), Qué vendes (fichas · documentos), Reglas de tiempo de reuniones (días y horas · duración y zona), Datos que pedirá (estándar · propios; desde 2026-12-21 se eligen dentro de «Qué preguntar antes» y ese paso ya no existe).
- **Calculadora conservada y mejorada**: cada métrica se escribe directo o con «Calcúlalo conmigo» (`domain/business/salesMetricCalculators.ts`; nunca divide para cero; el resultado solo se aplica con «Usar este valor»).
- **Vistas simuladas en vivo**: chat de WhatsApp por opción de emojis, chat de cómo pedirá los datos, horas reales que ofrecerá el asistente (misma regla de «último inicio» del bot), fichas de catálogo de ejemplo, preguntas filtro numeradas.
- **«¿Te ayudo?» sin LLM**: «Explícame este paso», «Muéstrame un ejemplo» y buscador local. Si hace falta soporte, abre `/ayuda`; no expone teléfonos, direcciones internas ni canales temporales.
- **Fuentes separadas en mini-pasos**: primero la web obligatoria; luego solo las redes opcionales que el negocio selecciona. LinkedIn continúa deshabilitado como «Próximamente».
- **Catálogo guiado**: tarjetas compactas y creación/edición en modal dentro del onboarding; la importación conserva el editor y los contratos existentes. El editor compartido de Asistente de Ventas no cambió.
- **Preguntas filtro guiadas** (obligatorias desde 2026-12-21: sin la decisión sí/no; sedes y producto se marcan dentro de las respuestas, ver `PREGUNTAS_Y_DATOS_POR_RUTA.md` §5): seis explicaciones antes del editor, recomendación determinística basada en el catálogo real (o marcada «Ejemplo»), preview en vivo y mapa completo dentro de un diálogo amplio. El avance tiene una animación visible entre siete puntos, transición al cambiar de explicación y CTA móvil; `prefers-reduced-motion` conserva toda la información sin movimiento. En el editor, `Repetir guía` permite verla aun si el proyecto ya estaba configurado. Nada recomendado se persiste sin una acción explícita.
- **Activación por pantallas**: en demo, correo/agenda → Telegram opcional → sitio web opcional → correos de notificación → espera. En un alta pagada se añade la clave propia de OpenAI. Meta Ads y Meta CAPI se ocultan del onboarding y permanecen en Integraciones. Cada pantalla explica para qué sirve y permite avanzar o retroceder. La solicitud final conserva la operación idempotente existente.
- **Conversión de demo a plan**: una clave temporal marcada `simplia_trial` activa una compuerta de OpenAI a pantalla completa cuando la suscripción pasa a `active` o `past_due`. La pantalla contiene la guía aprobada, el campo seguro y Ayuda; guardar una clave propia marca `customer` y devuelve al dashboard.
- **Clip grabado por submódulo** en «Ver un ejemplo» (`model/onboardingMediaManifest.ts`, que `StepFrame` lee por clave `<etapa>/<submódulo>`, con variante por objetivo). Grabados con dos negocios ficticios reales: ver §8.
- **Las 10 guías audiovisuales de integraciones dentro de la app** como diapositivas, con clips por paso y video completo, servidos desde R2, más el manual textual compartido del sitio web. Reemplazan los enlaces externos crudos.

## 2. Mapa paso a paso

| Parte | Etapa | Nombre visible | Cambio principal |
|---|---|---|---|
| Fuera del progreso | `welcome` | Bienvenida | Preparación y CTA «Comenzar configuración» |
| Tu negocio | `business.website` / `business.social` | Tu web y redes | Web obligatoria primero; redes opcionales seleccionables; LinkedIn «Próximamente» |
| | `processing` | Leyendo tu información | Marco nuevo |
| | `business.review` | Revisa lo que encontramos | Una pregunta por pantalla y revisión completa en diálogo |
| | `internal` | Tus números de venta | 4 submódulos + calculadora |
| | `business.catalog` | Qué vendes | Tarjetas y modal propios del onboarding · importación con el editor existente |
| Tu embudo de ventas | `funnel.objective` | Qué quieres lograr | Citas presenciales / Reuniones online (Google Meet **o** Microsoft Teams) |
| | `agenda` | Reglas de tiempo | Etiquetas simples + horas reales que ofrecerá |
| | `funnel.qualifying` | Qué preguntar antes (obligatorio) | Recomendación · una pregunta por pantalla · sedes y datos del lead dentro de cada respuesta · mapa en diálogo · «Cómo conversa el asistente» al final |
| | `style` | Tono y emojis | Vista previa de WhatsApp por opción · trato de tú o de usted, con la misma vista previa en vivo |
| | `funnel.summary` | Revisa y genera | Resumen legible derivado de datos existentes; no crea un objeto nuevo |
| Tu embudo de ventas | `admin.review` | Revisión técnica | Solo `platform_admin`, también en view-as |
| Conecta y activa | `activate.*` | Conecta tus cuentas | Seis pantallas; 3 obligatorias, Meta opcional y espera idempotente |

## 3. Decisiones y lo descartado

- **Sin autoguardado al servidor.** `save_sources` lanza el scraping, `save_operational_objective` invalida en cascada y `save_context_answer` recalcula: autoguardar dispararía eso con cada tecla. El borrador local resuelve «no perder lo escrito» sin ese riesgo.
- **Sin diálogo de «cambios sin guardar»** (estaba en el plan): con el borrador nunca se pierde nada al salir, así que solo añadía fricción. Lo reemplaza el aviso «Sin guardar».
- **Ayuda sin embeddings**: convertir la pregunta en vector exige una llamada a un modelo o un modelo local de ~20 MB. Búsqueda por tokens normalizados + prefijos + refuerzo del paso actual; con 70 entradas curadas responde bien y, sin coincidencia, deriva al Centro de Ayuda.
- **Del prototipo se descartó**: «Guardar y salir», ⚙ de configuración, webhook n8n del chat, exportar JSON, etapa «Pruébalo», responsables/contrato, prueba real de reserva, recordatorios, KPIs, inventario ONB-01…47.
- **GIF descartado como formato de entrega**: 81 GIF = 81,3 MB (alguno de 7 MB) y no se pueden pausar. Se sirven como `<video>` mudo en bucle (WebM 8,6 MB en total + MP4) que solo corre en la diapositiva activa y visible, con pausa y sin autoplay con `prefers-reduced-motion` o `saveData`.
- **Portada de Meta Ads cambiada**: `meta-ad-accounts.png` muestra el portafolio real y una foto personal (ya retirada en v18). La portada es el primer clip censurado; el test `integrationGuidesContent` impide que vuelva junto con `facebook-login.png` y `tiktok-login.png`.
- **OpenAI usa la guía censurada `openai-key`**: la misma guía aparece en el onboarding pagado y en la compuerta posterior a una demo.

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

- **Onboarding, Conecta y activa**: Google, Microsoft, Telegram, sitio web y OpenAI cuando corresponde al plan. Telegram reutiliza su guía audiovisual; sitio web usa el manual compartido de preparación e instalación.
- **`/integraciones`**: tarjetas de WhatsApp, Telegram, Facebook, Instagram, TikTok (botón en la tarjeta y «¿Primera vez?» dentro de los diálogos de conexión), sitio web (manual y botón para volver a copiar el código de instalación), pestañas Correo y Calendario y Meta Ads y CAPI.
- **Asistente de Ventas**: las recibe porque reutiliza las tarjetas de Google/Microsoft.
- Componente: `src/shared/ui/integration-guide/IntegrationGuideButton.tsx` (diálogo diferido; cada guía es su propio chunk de ~7 KB).

## 6. Bug corregido de paso

`scripts/video/lib/capture.mjs` → `injectSupabaseSession` escribía la sesión en `localStorage` con la clave anterior al 2026-09-30; desde la sesión por pestaña (`docs/operacion/SESION_POR_PESTANA.md`) la app la lee de `sessionStorage` con clave por pestaña, así que **toda captura automática caía en el login**. Ahora escribe `sl-tab-id` + `sb-<tab>-auth-token` en `sessionStorage`.

## 7. Verificación

- `npm run check` (incluye `integrationGuidesContent`, `onboardingStageParts`, `onboardingHelpSearch`): verde el 2026-10-15.
- `scripts/qa/ui-smoke-onboarding-v2.mjs`: **39/39** en 1366×768, 1440×900, 1920×1080, 1024×768 y 390×844. Comprueba ids estables, Atrás/Adelante, recuperación de borradores, modal de catálogo, editor guiado, mapa en diálogo, consola limpia, ausencia de overflow, teclado y `prefers-reduced-motion` sin escribir en el servidor.
- `node --env-file=.env.qa scripts/qa/ui-smoke-integration-guides.mjs` (servidor en :8080, solo lectura sobre Test 3): **13/13**. Si el Chatwoot del negocio no responde, omite las tarjetas de canales y prueba desde la pestaña Correo. Los errores CORS de Faro en `localhost` se filtran (Faro solo acepta el dominio de producción).
- Capturas reales del wizard (platform_admin sobre el proyecto de Test 3, sin guardar nada) en 1440 y 390 px: sin errores de consola ni scroll horizontal.

## 8. Clips grabados de cada paso (Fase 8, 2026-10-15)

Cada pantalla del onboarding tiene su clip mudo «cómo hacerlo» dentro de «Ver un ejemplo», grabado recorriendo el wizard **de verdad** con dos negocios ficticios. Aprobado el 2026-10-15 por hasta USD 1,40 de OpenAI.

### Los dos negocios de prueba (se conservan, no se borran)

| Negocio | Objetivo | Dueño (prueba gratuita) | Proyecto BRE |
|---|---|---|---|
| Clínica Buena Vida | citas · 2 sedes | `justingomezcoello1@outlook.es` | `b69323be-c4b2-4b23-86d8-027e96fef311` |
| Estudio Contable Horizonte | reuniones | `justingomezcoello@yahoo.com` | `f34cb2d3-3faa-4c22-be89-d787e66d63c7` |

- **Registradas a mano en `/register`**: Turnstile está activo (`turnstile_required = true`), así que un script no puede crear la cuenta. No se apagó Turnstile ni se escribió el registro por SQL: ambas cosas se saltarían el antiabuso en producción.
- **Protegidas del borrado de pruebas abandonadas** (`cleanup_audit_only = false`, el cron sí borra): `node --env-file=.env.qa scripts/onboarding-demo/keep-demo-accounts-alive.mjs --email <dueño> --email <dueño> --months 4` usa `admin_extend_onboarding`, que **suma** horas al plazo. Vencen el **2027-02-20**; volver a correrlo antes.
- **Datos ficticios completos**: `scripts/onboarding-demo/demo-businesses.mjs` (servicios, sedes, horarios, métricas, preguntas filtro, datos que pide). Teléfonos con patrón `000`; los dominios `clinicabuenavida.ec` y `estudiocontablehorizonte.com` no existen. **`clinicabuenavida.com` sí es un sitio real: no usarlo.**
- **Sitio web**: el scraper necesita una página real, así que cada negocio tiene la suya en R2 (`videos.simpliaconsulting.com/guias/demo/<slug>/index.html`, 3 páginas, `publish-demo-sites.mjs`). El clip muestra escribir el dominio ficticio y el guardado real va con la URL de R2; un `MutationObserver` reemplaza la URL de R2 en pantalla. Solo leyó la página de inicio (faltaron teléfonos y direcciones): eso dio preguntas reales en «Revisa lo que encontramos» y sedes llenadas a mano en cámara.
- **Catálogo Excel**: la plantilla oficial llenada con openpyxl (`build_demo_catalogs.py`), que conserva sus listas desplegables. SheetJS las borra.

### Cómo se graba

```sh
node --env-file=.env.qa scripts/onboarding-demo/record-onboarding-clips.mjs --business clinica-buena-vida [--only <clave>,…] [--rerecord] [--after-only]
node --env-file=.env.guides scripts/onboarding-demo/publish-onboarding-clips.mjs --apply   # sin --apply es dry-run
```

- `lib/clip-recorder.mjs`: un contexto de navegador por clip, viewport 1100×720, recorte al marco del paso (`fullWidth` para los que abren la guía), cursor dibujado y textos breves en la barra superior. El arranque de la app se recorta con `-ss`.
- `onboarding-clip-scripts.mjs`: qué hace cada clip. Los pasos que comparten pantalla se graban una sola vez, con la clínica. La firma contable solo filma lo suyo y recorre el resto **sin grabar** (llena y guarda igual que un onboarding real).
- **Claves**: `<etapa>/<submódulo>`, más `@appointments|@meetings` cuando la pantalla cambia por objetivo (`resolveOnboardingMediaKey`, con el clip común como respaldo).
- **Borradores entre clips**: «Tus números de venta» se llena en 4 clips y se guarda en el último, así que el `localStorage` viaja de un clip al siguiente (`storageState` en `out/state-<negocio>.json`).
- `--rerecord` vuelve a filmar una pantalla ya guardada sin volver a guardar ni a scrapear: la vacía fuera de cámara (`rerecordPrepare`) y descarta el borrador al final.
- **Nombres con hash**: `guias/v1/` se sirve `immutable`, así que cada archivo lleva un hash de su contenido. Una toma nueva tiene otra URL.

### Trampas encontradas

- **Un borrador local no sobrevive a un contexto nuevo**: por eso se pasa el `storageState`.
- **Codificar antes del guardado**: si el paso fuera de cámara falla, la toma buena no se pierde.
- **Póster**: el último fotograma suele ser el velo borroso de «Guardando…». Se usa el fotograma con más detalle de 8 tomados en la segunda mitad del clip.
- **«Revisa lo que encontramos» no se puede reabrir** una vez respondido: la clínica lo respondió antes de corregir el encuadre, así que ese clip se filmó con la firma contable (`recordWith: "meetings"`).
- **Una tarjeta de pregunta filtro vuelve cerrada** tras recargar, y elegir «guardar en la ficha» añade otro selector que corre el orden: los selectores se buscan por su texto, no por posición.
- **El botón de borrar pregunta filtro no tenía `aria-label`**. Corregido en `QualifyingTreeEditor.tsx`, componente que también usa Asistente de Ventas.
- **«Crear mi asistente» salta solo al paso siguiente**: se espera el cambio de URL, no un botón.
- **«Leyendo tu información» también se va sola** a `?paso=gaps` al terminar el análisis: el modo sin grabar espera ese cambio de URL. Esperar el botón «Revisar lo que encontramos» agotaba los 10 minutos con el análisis ya terminado.
- **«Ciudad» viene obligatoria y bloqueada en reuniones** (casilla deshabilitada): el clip salta las casillas deshabilitadas o ya marcadas.

### Bugs de la interfaz encontrados al grabar (corregidos)

- **«Así los pedirá tu asistente» mostraba «Clínica Buena Vida» y «quiero agendar una limpieza» a cualquier negocio.** La vista es en vivo (usa los datos que eligió el negocio), pero el nombre estaba fijo. Ahora usa `project.name` y dice «cita» o «reunión» según el objetivo. En reuniones, «Datos que pedirá» también decía «confirmar la cita»: corregido.
- **En «Reglas de tiempo» de reuniones las horas se salían de la caja de cada día**: el paso es angosto (`max-w-3xl`) y en dos columnas no cabían dos campos de hora con AM/PM. Ahora va un día por fila. «Tus sedes» no tiene el problema porque es un paso ancho.

### Resultado

- **25 clips**: 18 de la clínica y 7 de la firma contable; «Revisa lo que encontramos» quedó con la toma de la firma. **12,5 MB** en total (WebM + MP4 + póster), entre 5 y 26 s cada uno.
- **Verificado en la app** (`localhost:8080`): «Ver un ejemplo» elige la variante correcta (citas para la clínica, reuniones para la firma, la común si no hay variante) y los tres tipos de archivo responden 200 con `immutable`.
- **OpenAI**: 2 análisis de sitio, 12 validaciones de respuesta (mini), 1 enriquecedor geográfico (mini) y 2 «Crear mi asistente». `bre.ai_runs` solo guarda los tokens de los dos últimos tipos: 13.751 de entrada y 3.612 de salida en las creaciones, y 2.612 / 553 en el enriquecedor. El costo exacto está en el panel de OpenAI.

## 9. Correcciones tras probarlo en vivo (2026-10-19)

Ocho arreglos de interfaz. Ninguno toca backend, migraciones, n8n ni el prompt.

| # | Qué pasaba | Qué se hizo |
|---|---|---|
| 1 | «Revisa lo que encontramos» **expulsaba** a «Tus números de venta» a quien ya lo había pasado: era imposible volver a corregir un dato encontrado. | Se eliminó el salto automático `gaps → internal` de `ProjectWizard`. Era redundante: `GapsStep` ya avanza solo al responder la última pregunta. |
| 2 | Al corregir un paso anterior, el wizard mandaba al «siguiente» fijo, no a donde estabas. | `?volver=<routeId>` en la URL (como `paso`/`sub`), franja «Estás corrigiendo un paso anterior… Al guardar, vuelves a «X»» con «Volver ahora», y `advanceFrom()` en lugar de los 12 `requestStage("…")` fijos. |
| 3 | Los errores salían a 13 px abajo a la derecha, y los de infraestructura en inglés. | `sonner`: `top-center`, `richColors`, 16 px, botón de cerrar — **global**. `toSpanishError` mapea los textos de supabase-js y ya no deja pasar inglés. Al fallar la validación, la vista baja sola hasta el aviso. |
| 4 | Las casillas de varias respuestas (modelo de negocio, antes de LTV/CAC) se veían **redondas**. | Causa raíz: `rounded-sm` = `calc(var(--radius) - 4px)` = 10 px sobre una caja de 16 px, que el navegador recorta a 8 px = círculo. Afectaba a **toda la app**. Se fijó `rounded-[4px]` en `components/ui/checkbox.tsx`. |
| 5 | El botón de continuar quedaba debajo de la vista previa del chat. | Pasa a la columna de configuración en Preguntas filtro, Datos a pedir y Catálogo. Medido en vivo a 768 px: el botón va **antes** que la vista previa. |
| 6 | El menú de las 3 partes abría colapsado. | Abre por defecto y, abierto, ya no repite la barra compacta de la parte activa. |
| 7 | «Tu negocio debe traer su API key de OpenAI con saldo» asustaba. | «Tu cuenta de OpenAI»: es tuya, se crea en minutos con la guía, solo pagas tu consumo. Mismo encuadre en `OpenAiBotKeyCard`. |
| 8 | Los avisos del árbol decían `Pregunta "pregunta_1"` (clave interna). | Nombran el texto de la pregunta o su posición. Cambiado en el dominio **y su espejo Deno** (lo vigila `qualifyingTreeParity.test.mjs`). |

**Trampas que conviene no repetir**

- No tocar `--radius` ni el token `sm` de `tailwind.config.ts` para arreglar las casillas: reformaría toda la app.
- El punto de regreso vive en la URL, **no** en `localStorage`: es el hilo de una corrección puntual, no progreso, y debe morir con la pestaña.
- `goToRoute(..., { returnTo })` distingue tres casos a propósito: `undefined` deja el parámetro intacto (los saltos automáticos y los retornos de OAuth no deben perderlo), `null` lo borra y una ruta lo fija.

**Verificado en navegador real** (Playwright + sesión minteada contra Clínica Buena Vida, solo lectura: ningún guardado): menú abierto en las 6 pantallas, `border-radius: 4px` en las casillas, `business.review` ya no rebota, la franja aparece con el nombre correcto del paso y el botón de Gaps se relabela a «Volver a «X»», un destino no visitable se ignora, el aviso sale arriba al centro a 16 px y la página baja sola hasta el error.

## 9 bis. Un componente por paso, compartido con la app (2026-12-21)

Regla del dueño: «todas las cosas de la app tienen la misma interfaz del onboarding». Cada paso es un componente de presentación en `src/shared/ui/` y las dos pantallas lo usan (prueba `appIgualOnboardingScreens`): Tus números de venta (`SalesNumbersEditor`), Qué vendes (`CatalogWorkspace`, con `OnboardingCatalogItems` y `CatalogConversationPreview`), Qué quieres lograr (`ObjectiveOptionCards`), Reglas de tiempo (`AgendaRulesEditor`), Tono y emojis (`ToneAndEmojiPicker`, con un espacio `extra` donde irá el trato de tú o usted), Restricciones (`RestrictionsEditor`) y la tarjeta de cada dato en «Revisa lo que encontramos» (`ContextFieldCard`). Las reglas puras viven en `src/domain/bre/` (`restrictions`, `agendaPreview`, `catalogConversationPreview`, `costDisplay`). Lo que cambia entre pantallas es quién guarda: el onboarding guarda cada paso; la app lo deja como borrador del asistente.

- **Restricciones:** una regla por campo, «Agregar restricción», y debajo de cada una un chat de ejemplo sin modelo. En el onboarding vive en la pregunta de «Revisa lo que encontramos» sobre restricciones generales. El texto guardado sigue siendo una regla por línea.
- **LTV y CAC son opcionales** (no bloquean el paso, no entran al prompt). El ticket promedio y el modelo de negocio siguen siendo obligatorios.
- **Costo estimado** en centavos («0,24 centavos»).

## 10. Pendiente

- Guía censurada para la clave de OpenAI; guía para «Sitio web».
- **Video de 1 minuto en la pantalla de bienvenida** explicando el onboarding completo: decidido el 2026-10-19, aplazado porque el video todavía no existe.
- Desplegado el 2026-10-15. Para desplegar, `npm run deploy:prod` necesita `CLOUDFLARE_API_TOKEN` en el entorno: en una sesión no interactiva wrangler no puede iniciar sesión solo.
