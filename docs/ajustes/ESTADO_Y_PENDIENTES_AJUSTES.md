# Estado y pendientes — Módulo Ajustes

**Fecha de corte:** 5 de agosto de 2026
**Diseño canónico:** [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md)

> **Actualización que supersede la navegación histórica de este documento:** Ajustes usa subrutas para Cuenta, Notificaciones, Elegir plan, Facturación y Equipo. El antiguo `Ajustes → Bot` es ahora el módulo independiente **Asistente de Ventas** (`/asistente-de-ventas`, `src/features/sales-assistant/`). View-as sí conserva acceso administrativo mediante el contexto efectivo. Las secciones cronológicas siguientes se mantienen para trazabilidad técnica.

## Reorganización UI/UX (2026-08-05)

- [x] Sidebar en orden Dashboard, Ayuda, Ajustes, Asistente de Ventas, Integraciones, Campañas.
- [x] Ajustes route-driven: `/ajustes/cuenta`, `/ajustes/notificaciones`, `/ajustes/elegir-plan`, `/ajustes/facturacion`, `/ajustes/equipo`.
- [x] Gating por rol/estado/tier, incluyendo suspensión y view-as.
- [x] Redirects compatibles de `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot`, preservando query/hash.
- [x] Facturación/Equipo retirados de Cuenta y reutilizados como contenido de Ajustes.
- [x] Slice `sales-assistant` separado y rebranding de toda la UX relacionada; contratos técnicos `bot_*` intactos.
- [x] Pruebas de regresión en `tests/features/navigationReorganization.test.mjs`.
- [ ] QA manual de esta entrega y despliegue a producción.

## Estado general

| Fase | Alcance | Estado |
|---|---|---|
| A — Docs | Docs fuente movidos al repo (`docs/onboarding-break/`, `docs/outbound/`), diseño del módulo creado, índice y help-center actualizados, roadmap actualizado | ✅ Completado (2026-07-23) |
| B — Sidebar placeholders | «Campañas» + «Integraciones» "Próximamente", solo admins | ✅ Completado (2026-07-23) |
| C — Shell Ajustes | `/ajustes` + Cuenta + Notificaciones + habilitar ítem del sidebar | ✅ Código completo — migración `20260723150000` aplicada; Preferencias/Embudo retirada 2026-07-24 (ver abajo) |
| D — Bot settings | 8 módulos editables + regeneración controlada + publicación/rollback + backfill + query n8n | ✅ Código completo (2026-07-23) — ⚠️ falta: aplicar migración `20260723170000`, desplegar `onboarding-bre-api`, cambio manual de query en n8n y QA end-to-end |

## Checklist Fase C

- [x] Ruta `/ajustes` en `AppRouter.tsx` + `PAGE_TITLES` en `CustomerAppShell`
- [x] Feature `src/features/settings/` con `SettingsPage` (nav interna por secciones: Cuenta, Notificaciones, Bot)
- [x] Cuenta: rol read-only, nombre del negocio editable (update directo a `public.organizations` bajo la RLS `organizations_admin_write` existente — no hizo falta acción nueva de Edge Function), cambio de contraseña con re-autenticación, enlaces a Facturación/Equipo
- [x] **Cambio de correo de acceso (2026-09-16)**: el campo "Correo" en Cuenta era `disabled` sin ningún flujo detrás desde que se construyó esta sección — nadie podía cambiarlo desde la app, tenía que pedírselo a Simplia. Agregado `updateEmail()` en `AuthContext.tsx` (mismo patrón que `updatePassword`: llama `supabase.auth.updateUser({ email })`) + formulario nuevo en `AccountSection.tsx` con re-autenticación (pide la contraseña actual antes de permitir el cambio, igual que el de contraseña). **`Secure email change` está ON** en Authentication → Sign In/Providers → Email del proyecto Supabase (verificado en vivo 2026-09-16) — esto significa que Supabase manda confirmación a las DOS direcciones (la vieja y la nueva) y el correo de acceso no cambia hasta que se confirma desde ambos enlaces; el mensaje de éxito en pantalla lo dice explícitamente. La plantilla de marca ya existía (`AUTH-EMAIL-CHANGE` en `supabase/templates/email/auth-email-templates.mjs`, deployada vía `scripts/deploy-auth-email-brand-v2.mjs`) — solo faltaba la UI, no el backend/Auth.
- [x] ~~Preferencias: configuración del embudo~~ — **retirada 2026-07-24**: se había construido reutilizando `TagConfigDialog`, pero se decidió que esa configuración no debe vivir en Ajustes; se eliminó el componente y la sección. Sigue existiendo solo en el toolbar del Dashboard.
- [x] Notificaciones: migración `supabase/migrations/20260723150000_organization_notification_settings.sql` + `OrganizationSettingsClient` + UI (correo de avisos del bot + toggles)
- [x] Sidebar: ítem Ajustes habilitado (link real, visible todos los roles); Campañas/Integraciones "Próximamente" al final (solo admins)
- [x] Gating por rol: operador solo ve Cuenta (`canManageOrganization` filtra Notificaciones/Bot)
- [x] `npm run check` (typecheck → tests → build) en verde
- [x] Actualizar docs de help-center que describen el sidebar (generador del plan de videos regenerado: guiones video 1 y 19, FAQ, tablas de sidebar)
- [ ] **Aplicar migración `20260723150000_organization_notification_settings.sql`** (⚠️ prod — requiere aprobación explícita)
- [ ] QA manual en navegador con los 3 roles (operador / admin / platform_admin)

## Checklist Fase D

- [x] Migración `bre` escrita: `supabase/migrations/20260723170000_bot_settings_publication.sql` — `published_at`/`published_by`/`source` en `prompt_versions` (+`matcher_versions`), `bre.template_overrides`, backfill de publicadas para negocios activados
- [x] Acciones `get_bot_settings` / `update_bot_settings_module` / `publish_prompt_version` / `rollback_prompt_version` en `onboarding-bre-api` (gated: admin del negocio + bot generado + Chatwoot activado; el objetivo NO es editable por ninguna vía)
- [x] Regeneración controlada: recompilado determinístico reutilizando `filter_rules`/`lopdp_config`/FAQs curadas del metadata de la última versión; `buildOperationalAssets` acepta `templateOverrides`; un solo candidate `source='settings'` pendiente (los sucesivos lo reemplazan)
- [x] Validación server-side anti-`{{ }}` en plantillas editadas (regla N8N_WORKFLOW §4.2)
- [x] UI sección Bot: 8 módulos + Objetivo read-only + barra de versión (publicar con diff de bloques, historial, restaurar)
- [x] **Bot en 2 pestañas + editor de FAQs (2026-08-04)**: "Disponibilidad del bot" y "Configuración del asistente" pasan de secciones apiladas a pestañas, porque se confundían: una controla SI y CUÁNDO responde el motor (efecto inmediato) y la otra QUÉ dice cuando responde (versionado, requiere publicar). Cada pestaña lleva un punto de estado — verde/rojo según el bot esté activo, ámbar cuando hay cambios sin publicar — para verlo sin entrar. Las FAQs dejan el textarea único por filas plegables con campos de pregunta y respuesta, botón de añadir, borrado por fila, marca de "Incompleta" y resumen de cuántas se guardarán. **El contrato con el backend no cambia**: se sigue enviando un único campo de texto.
- [x] **Fallo latente corregido en el mismo cambio**: el backend devuelve las FAQs uniendo el array con `", "` (`plainValue`) pero al compilar el prompt las separa por **salto de línea** (`splitPromptLines`), así que guardar FAQs desde Ajustes habría colapsado las 5 FAQs de un negocio en **una sola**. Verificado por SQL que ningún negocio las había guardado todavía desde la UI, así que no llegó a ocurrir. El serializador escribe ahora una FAQ por línea. La conversión vive en el dominio (`parseFaqEntries` / `serializeFaqEntries`) con 8 tests en `tests/domain/botFaqEntries.test.mjs`, incluido el caso de respuestas que llevan comas dentro.
- [x] **Restaurar versión anterior + ver qué cambia (2026-08-04)**: el historial no permitía volver atrás ni saber qué cambiaba. Dos causas: (1) al publicar solo se archivaba la versión **publicada**, así que un borrador ANTERIOR (el del onboarding) se quedaba en `candidate` — no se podía publicar (sería ir hacia atrás) ni restaurar (`rollback_prompt_version` exige `archived`), quedaba inalcanzable y encima se mostraba como "Borrador" junto a la publicada, como si estuviera pendiente. Publicar archiva ahora también los borradores con número menor, y se aplicó el backfill (la v1 de Test 2 pasó a archivada y ya es restaurable; la v1 de Test 1, borrador legítimo sin nada publicado encima, se dejó intacta). (2) No existía comparación entre versiones: nueva acción de solo lectura **`compare_prompt_versions`**, que compara bloque a bloque contra la publicada (o la anterior por número si aún no hay ninguna) y devuelve por bloque si es `nuevo`, `modificado` o `eliminado` con ambos textos. En la UI, cada versión no publicada gana **"Ver cambios"**: despliega los bloques que cambian con el texto publicado y el de esa versión lado a lado. Verificado en vivo sobre Test 2: al comparar v1 contra v2 detecta exactamente **2 bloques de 11** (`templates_block` y `compiled_prompt`), que es justo lo que se había editado.
- [x] **El prompt compilado no se le entrega al negocio (2026-08-04)**: "Ver cambios" listaba `compiled_prompt` como bloque modificado. Ese bloque es el prompt ya ensamblado —el resto concatenado más el andamiaje del sistema—, así que cambia siempre que cambie cualquier otra cosa, no aporta nada al negocio y expone el núcleo del asistente. **Se filtra en el servidor** (`BLOQUES_INTERNOS` en `compare_prompt_versions`), no en la interfaz: ocultarlo en el frontend habría dejado el prompt entero viajando al navegador, legible desde las herramientas de desarrollo. Verificado contra el servidor desplegado que la respuesta ya no contiene la cadena `compiled_prompt`. Efecto secundario bueno: el conteo pasa a reflejar lo accionable — sobre los datos reales de Test 2, "2 bloques cambian" pasó a "cambia 1 apartado" (Plantillas), que es justo lo editado. Se retiró también su etiqueta de `PROMPT_BLOCK_LABELS`, con un test que fija la decisión: si algún día se decide mostrarlo hay que tocar `BLOQUES_INTERNOS` en el backend, no solo la tabla de etiquetas.
- [x] **El modelo "corregía" las plantillas editadas (2026-08-04)**: se editó `PLANTILLA_BIENVENIDA_SIN_DATOS` poniendo `SimpliaAAaa TESTT`, se publicó, y el bot respondió `Simplia`. Parecía que el cambio no se aplicaba. **No era eso**, y se descartó paso a paso: la versión quedó publicada, n8n cargó esa versión, el system prompt que recibió OpenAI contenía `SimpliaAAaa TESTT` y el texto original aparecía **0 veces** en él. La respuesta era idéntica a la plantilla editada **salvo por el nombre**: el modelo copió la plantilla pero "arregló" lo que le pareció una errata, porque el nombre correcto aparece **20 veces más** en el prompt (contexto del negocio, otras plantillas, FAQs) y esa evidencia pesaba más que una mención suelta. Las reglas decían "usar la plantilla literal" pero **no prohibían corregir dentro de ella**. Se añadieron dos: copiar carácter por carácter, y no corregir nada aunque parezca error de escritura o incoherencia con el resto del prompt, porque el texto lo escribió el negocio a propósito y manda sobre todo lo demás. **Verificado en vivo**: tras regenerar y publicar, el bot responde el texto exacto. Ojo al probar: deformar el nombre del negocio es el peor caso posible porque compite con esas 20 menciones; para comprobar si el bot obedece, cambiar una frase entera es una prueba más limpia.
- [x] **Datos del negocio + plantillas legibles (2026-08-05)**: “Configuración del asistente” tiene como primera pestaña Ticket promedio, LTV, CAC y Modelo de negocio. Edita la misma `bre.section_answers` del onboarding sin invalidar su estado; genera un candidate y entra en vigor solo al publicar. Las plantillas se editan con saltos reales: el API decodifica el `\\n` técnico al leer y lo canonicaliza al guardar, preservando líneas vacías y el contrato con n8n. Historial y diff usan la misma vista legible.
- [x] **Aclaración del mensaje "bloques afectados" (2026-08-04)**: `computeChangedBlocks` compara el borrador contra la versión **publicada**, no contra el estado anterior del borrador — y **si no hay versión publicada devuelve TODOS los bloques** (`index.ts`: `if (!publishedVersion) return newBlocks.map(...)`). Como ningún negocio tenía una versión publicada, editar una sola plantilla mostraba "Bloques del prompt afectados: Contexto del negocio, Objetivo, Ubicaciones, …", dando a entender que el cambio había tocado el prompt entero. El recompilado sí regenera todos los bloques, pero los no editados quedan byte-idénticos; lo que faltaba era una línea base con la que comparar. El texto ahora distingue los dos casos: con versión publicada dice "Al publicar cambiarán estos bloques respecto a la versión vN"; sin ella, "todavía no hay ninguna versión publicada, así que al publicar se activará el prompt completo". Solo cambia el copy — la lógica de diff no se tocó.
- [x] `BotSettingsClient` + tipos en `src/features/settings/domain/botSettings.ts` (no hizo falta promover los tipos BRE — la feature settings tiene su propio contrato con el API)
- [x] Tests dominio (`tests/domain/botSettingsRules.test.mjs`) + `npm run check` en verde
- [x] **Migración `20260723170000` aplicada** (2026-07-23, vía MCP) — backfill verificado por SQL: los 2 negocios activados quedaron con exactamente 1 prompt + 1 matcher `published`, anteriores archivadas
- [x] **`onboarding-bre-api` desplegada** (2026-07-23, `--no-verify-jwt`) — smoke test OK (401 sin sesión)
- [x] **Manual n8n aplicado y verificado (2026-07-29)**: query de "Bring BRE bot version" en `citas` y `reuniones` ahora es `order by (pv.status = 'published') desc, pv.version_number desc limit 1` — el negocio lo aplicó a mano en la UI de n8n (en esa fecha se creía que la API lo bloqueaba; corregido el 2026-08-03, ver `N8N_WORKFLOW.md` §0) y se confirmó por lectura (`GET`) que quedó igual en ambos workflows, sin alterar `settings`/nodos/conexiones. Hasta este cambio, "Publicar"/"Rollback" no tenían ningún efecto real — n8n siempre tomaba la última versión por número, ignorando el estado
- [ ] Verificación end-to-end pendiente (editar → diff → publicar → confirmar que el bot responde con esa versión → rollback → confirmar que vuelve a la anterior → auditoría en `bre.audit_logs`). Confirmado por SQL que, a la fecha, **ninguna** versión de prompt está `published` para los 2 negocios reales — es decir, "Publicar" nunca se usó en producción porque hasta ahora no servía de nada

## Checklist ampliación: kill switch + horario de atención (2026-07-24)

- [x] Migración `20260724120000_bot_kill_switch_and_service_hours.sql`: `bre.projects.bot_enabled` + tabla `bre.service_hours`
- [x] Acciones `toggle_bot_enabled` / `update_service_hours` en `onboarding-bre-api` (runtime, sin ciclo de publicación)
- [x] UI: switch "Bot activo/apagado" con confirmación + pestaña "Horario de atención" en la sección Bot
- [x] Tests dominio (`serviceHoursWindowIsValid`, `serviceHoursHasAtLeastOneWindow`)
- [x] `N8N_WORKFLOW.md` §9: instrucciones exactas de copy-paste (verificadas por lectura real de ambos workflows vía API) — el gate `activation schedule → Does it meet the schedule?` ya existía, solo se hizo configurable
- [x] **Migración `20260724120000` aplicada** y `onboarding-bre-api` desplegada — confirmado por SQL (2026-07-29): `bre.projects.bot_enabled` y `bre.service_hours` existen y están en uso
- [x] **Manual n8n (usuario) ya aplicado**: los 3 nodos de `N8N_WORKFLOW.md` §9 (`Resolve Business` con `bot_enabled`/`service_hours`, `Variables`, `activation schedule`, `Does it meet the schedule?`) están presentes, habilitados y correctamente cableados en AMBOS workflows — confirmado por lectura completa del grafo de conexiones el 2026-07-29: `Resolve Business → Variables → Incoming Message? → activation schedule → Does it meet the schedule? → [true] Agent? / [false] No Operation, do nothing4`. Este pendiente queda cerrado.
- [x] **Prueba en vivo del kill switch: hecha y cerrada** (confirmado por Dirección, 2026-08-03): mensaje real con el bot apagado → cero respuesta; encendido → responde normal.
- [ ] **Endurecimiento defensivo (no urgente, único pendiente real de esta sección)**: reemplazar el cálculo de zona horaria en `activation schedule` (`new Date(new Date().toLocaleString(...))`) por `Intl.DateTimeFormat(...).formatToParts()`, determinista. Se verificó que el cálculo actual da resultados correctos en los 6 casos probados (incluida la franja que cruza medianoche), así que no es un fallo — es robustez ante runtimes que no parseen bien el formato intermedio en-US. La UI ya usa la versión determinista (`computeServiceHoursLiveStatus`).

### Horario por día individual (2026-07-30)

El horario agrupaba lunes-viernes en un solo bloque; se pidió granularidad de los 7 días (deshabilitar un día puntual, horario distinto por día), válido para citas y reuniones.

- [x] Migración `20260730120000_service_hours_per_day.sql` — `bre.service_hours` gana `monday_enabled/start/end` … `friday_enabled/start/end` (aditivo, 0 filas en producción, sin backfill). Las columnas legacy `weekday_*` se conservan hasta que n8n deje de leerlas.
- [x] `onboarding-bre-api` (`get_bot_settings`/`update_service_hours`) migrado a los 7 días individuales. Desplegado.
- [x] `ServiceHoursForm.tsx` rediseñado: switch + rango de horas por cada uno de los 7 días, botón "Copiar horario del lunes a Lun-Vie". Desplegado.
- [x] **UI reestructurada (2026-07-30)**: el cliente notó que meter el horario como una pestaña más junto a "Agenda" (que tiene su propio "horario semanal" conversacional, sin relación) confundía los dos conceptos. Ahora "Bot activo" + el horario de atención viven en un bloque propio **"Disponibilidad del bot"**, separado de **"Configuración del asistente"** (versión + los 8 módulos, incluida Agenda). El bloque muestra un estado en vivo ("Ahora mismo son las HH:MM del `<día>` — el bot está/no está respondiendo"), calculado con `computeServiceHoursLiveStatus()` — misma lógica día-por-día que `activation schedule` en n8n, para que nunca diverja de lo real.
- [x] **n8n aplicado y verificado (2026-08-03)**: `Resolve Business` (los 7 días individuales, sin `weekday_` legacy), `Variables` (campo `service_hours` con los 7 días) y `activation schedule` (lookup por día vía `DAY_KEYS`) en AMBOS workflows. Aplicado **por API** —se descubrió que sí se puede: la API rechaza *incluir* `binaryMode` en el body, pero omitirlo lo preserva; ver `N8N_WORKFLOW.md` §0— con respaldo previo, `citas` primero y verificación por `GET`: `settings` intacto, mismo nº de nodos/conexiones/nodos deshabilitados, `active` sin cambios.
- [x] **Verificado funcionalmente**: con un horario de prueba en Test 1 (martes 14:00-20:00, miércoles cerrado) se ejecutó el código real del nodo `activation schedule` sobre 6 casos (dentro/fuera de rango, día cerrado, fin de semana, bot apagado) — los 6 correctos. También se comprobó que `Resolve Business` devuelve lo configurado y no los valores por defecto de las columnas legacy. El horario de prueba se borró al terminar.

## Campañas de seguimiento: se decidió que NO viven en Ajustes (2026-08-05)

El primer diseño ponía las campañas de seguimiento como una tercera pestaña de Ajustes → Bot, junto a
"Disponibilidad del bot" y "Configuración del asistente". Se descartó: una campaña no es un ajuste del
asistente, es un módulo con su propia entrada de menú, su propio historial de envíos y su propia
auditoría — y además ya tenía sitio reservado en el sidebar («Campañas», hasta entonces
"Próximamente") y spec propia en `docs/outbound/`.

Vive en **`/campanas`**. Ajustes → Bot no cambia. La única relación es que las campañas **respetan el
horario de atención y el kill switch** que se configuran en "Disponibilidad del bot", así que el
formulario de campañas lo dice explícitamente para que nadie busque ese control dos veces.

Manual: [`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`](../campaigns/CAMPANAS_DE_SEGUIMIENTO.md).

## Riesgos abiertos

- ~~View-as de platform_admin no cubre la sección Bot.~~ Superado: la ruta Asistente de Ventas trata `isAdminViewingAs` como administración y usa el tier efectivo del negocio; los clientes/funciones compatibles ya honran el contexto view-as.
- ~~La API pública de n8n obliga a editar estos workflows a mano.~~ **Corregido el 2026-08-03**: la API rechaza con 400 *incluir* `settings.binaryMode`/`availableInMCP` en el body, pero un `PUT` que los **omite** funciona y los preserva intactos. El cambio de horario por día se aplicó así en ambos workflows. Receta y verificación en `N8N_WORKFLOW.md` §0.

## Siguiente hito

1. ~~Aplicar la migración `20260723150000`~~ ✅ aplicada (2026-07-23) — falta QA manual de `/ajustes` con los 3 roles.
2. ~~Rollout Fase D~~ ✅ completo: migración `20260723170000` + backfill verificado, `onboarding-bre-api` desplegada, cambio manual de la query en n8n aplicado y verificado en ambos workflows (2026-07-29).
3. Pendiente real: verificación end-to-end de publicar/rollback desde `/ajustes` con un negocio real (nunca se ha hecho, porque hasta el 2026-07-29 no tenía efecto), y prueba en vivo del kill switch/horario de atención.
