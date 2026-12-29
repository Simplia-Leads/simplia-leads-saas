# Estado y pendientes: Ajustes y Asistente de Ventas

**Corte:** 29 de diciembre de 2026
**Diseño:** [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md)

## Qué hay

- **Ajustes** (`/ajustes/{cuenta|actividad|notificaciones|elegir-plan|facturacion|equipo}`), con gating por rol, estado, plan y view-as. `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot` redirigen conservando query y hash (`navigationReorganization`).
- **Cada sección va por módulos** (2026-12-28; en producción desde el 2026-12-29): un tema a la vez, con el módulo en `?modulo=`. Cuenta, Actividad (un tema por módulo, 20 por página), Notificaciones, Facturación (abre en «Pagos» si hay algo que pagar) y Equipo. Detalle en [README.md](./README.md) §«Módulos de cada sección».
- **Asistente de Ventas** (`/asistente-de-ventas`, `src/features/sales-assistant/`): módulo propio, con contratos técnicos `bot_*` intactos.
- **Campañas** viven en `/campanas`, no en Ajustes: son un módulo con historial y auditoría propios. Respetan el horario y el apagado de «Disponibilidad del bot». Manual: [`CAMPANAS_DE_SEGUIMIENTO.md`](../campaigns/CAMPANAS_DE_SEGUIMIENTO.md).

## Cuenta

Nombre del negocio editable, y cambio de contraseña con reautenticación. **Cambio de correo:** `updateEmail()` con reautenticación; `Secure email change` está activo, así que el cambio exige confirmar desde las dos direcciones.

La configuración del embudo no vive aquí: se decidió sacarla y sigue solo para Simplia en el dashboard.

## Configuración del asistente

Módulos editables con recompilado determinístico: los bloques no editados quedan idénticos, y se genera un `candidate` que entra en vigor al publicar.

- **Publicar y restaurar:** publicar archiva la versión publicada y los borradores anteriores. `compare_prompt_versions` compara bloque a bloque. Comprobado de punta a punta con la batería (`ajustes/publicar-cambia-el-prompt`, `ajustes/rollback-vuelve-atras`).
- **`compiled_prompt` no sale del servidor** (`BLOQUES_INTERNOS`): ocultarlo solo en la UI lo dejaría legible desde las herramientas de desarrollo. Para mostrarlo hay que tocar el backend.
- **«Bloques afectados»:** `computeChangedBlocks` compara contra la versión publicada. Sin versión publicada devuelve todos, y el texto de la UI lo explica.
- **FAQs:** una por línea, con `parseFaqEntries` y `serializeFaqEntries` (`botFaqEntries`). El backend las une con `", "` al leer y las separa por salto de línea al compilar: guardar sin ese serializador colapsaría todas en una.
- **Plantillas:** se editan con saltos reales; el API decodifica `\\n` al leer y lo canonicaliza al guardar. Validación anti-`{{ }}` en el servidor.
- **El modelo «corregía» plantillas:** el compilador exige copiar carácter por carácter, porque el texto del negocio manda. Para probar si obedece, cambia una frase entera; deformar el nombre del negocio compite con sus otras menciones.
- **Configuración del asistente = el onboarding (2026-12-21, Bloque 6).** Mismo orden y mismos nombres, con un componente compartido por paso (`src/shared/ui/…`, presentación pura) que usan el onboarding y Ajustes: **Datos del negocio** (todo lo que dejó el scraper, módulo `business_context`: solo cambia valores de `context_fields` ya existentes, sin reabrir el onboarding, y salen tono, FAQs y restricciones porque tienen el suyo) → **Tus números de venta** (`SalesNumbersEditor`; módulo `internal_data`, antes llamado «Datos del negocio») → **Productos** (`CatalogWorkspace`: cómo funciona, tus productos y servicios, importar un documento) → **Objetivo operativo** (`ObjectiveSwitchCard`, con su confirmación y efectos de siempre; en la prueba gratuita, donde esta pantalla está bloqueada, se queda en «Cuenta y objetivo») → **Reglas de tiempo** (`AgendaRulesEditor`) → **Tono y emojis** (`ToneAndEmojiPicker`, antes «Comportamiento»; el texto libre del tono queda debajo) → **Qué preguntar antes** → **Restricciones** (`RestrictionsEditor`: un campo por regla con vista previa de chat; se guarda como siempre, una regla por línea) → FAQs, Plantillas y Datos del lead. **«Filtros» ya no es una pestaña, para nadie** (decisión del dueño, 2026-12-28; del 2026-12-22 a esa fecha solo la veía Simplia en «Entrar como administrador»). Son reglas que el sistema arma solo al generar el asistente, desde «Qué preguntar antes» y «Datos del lead»: al negocio lo confundían y editarlas a mano podía romperlas. Por dentro no cambia nada: la generación vuelve a escribir `bre.filter_rules`, `filters_block` se sigue compilando (en «Bloques afectados» se llama «Reglas automáticas del asistente») y la acción `filters` de `onboarding-bre-api` sigue existiendo. Un `?modulo=filters` viejo abre el primer módulo. `?modulo=objective` abre un módulo; `?tab=cuenta` sigue abriendo la clave de OpenAI y el costo.
- **Restricciones, vista previa honesta:** no existe una plantilla propia para un tema restringido; el prompt solo lleva el texto de «Restricciones comerciales generales» y el asistente redacta con sus palabras. La vista previa usa `PLANTILLA_NO_AYUDA` (la del prompt para «el negocio no puede ayudar directamente», o la editada por el negocio) y lo dice. Prueba: `restrictionsPreview` en `appIgualOnboarding.test.mjs` la compara con el compilador.
- **Plantillas:** primero LOPDP, bienvenida, no aplica, no interés, tiene dudas, lenguaje ofensivo, equivocación de chat, agradecimiento útil y limitado (`domain/bre/templateOrder.ts`); después el resto; al final la sección «FAQs», una por cada FAQ. «Cuándo la usa el asistente» de una FAQ sale de la pregunta guardada (`describeFaqTemplateUsage`); `get_bot_settings` ahora la devuelve en `templates[].question`.
- **Los datos de una plantilla son una sola pieza** (pedido del dueño, 2026-12-28; editor `TemplateVariableEditor`, reglas en `src/domain/bre/templateVariables.ts`):
  - `[nombre]`, `[fecha]` o `{listado_agencias_con_formato}` se ven como pastillas;
  - «Borrar» o «Supr» junto a uno lo quitan entero, y Ctrl+Z lo devuelve; con el teclado del celular también, porque el editor revisa cada cambio del texto y no la tecla (`repairTemplateEdit`);
  - el cursor no puede quedar dentro de un dato;
  - los botones ponen un dato donde está el cursor: «Nombre del cliente» siempre, y además cada dato que esa plantilla ya usa.

  Si la plantilla usa el nombre, «Así lo verá el cliente» muestra el mensaje en dos versiones: si ya dio su nombre y si todavía no, porque en ese caso el asistente quita el dato y su coma. Detalle en [CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md](./CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md) §«Datos de una plantilla».
- **Costo estimado:** en centavos mientras sea menos de una unidad («0,24 centavos»), con coma decimal (`domain/bre/costDisplay.ts`, app y onboarding). La fuente sigue siendo `estimate_bot_cost`.
- **Trato de tú o de usted (2026-12-21, Bloque 7).** El negocio lo elige en «Tono y emojis», con la conversación de Clínica Buena Vida como vista previa en vivo; se guarda en `bre.style_preferences.address_form` y **un negocio que no eligió sigue de usted**. Un solo catálogo (`_shared/address-form.ts` ↔ `src/domain/bre/addressForm.ts`) traduce plantillas, textos del motor y nodos de n8n; una plantilla editada a mano no se toca y la app avisa cuáles quedaron en el otro trato. Detalle: `docs/ajustes/TRATO_DE_TU_O_DE_USTED.md`.
- **LTV y CAC:** opcionales, no bloquean ningún paso y ya no entran al prompt (`formatInternalDataForPrompt` solo lleva ticket promedio y modelo). Los valores guardados se conservan y siguen editables. Un negocio publicado no cambia hasta volver a publicar.

## Disponibilidad del bot

`bre.projects.bot_enabled` y `bre.service_hours` son de runtime, fuera del ciclo de versiones. El horario es por día (`monday_*` a `sunday_*`); **nadie escribe `weekday_*`**. `computeServiceHoursLiveStatus()` usa la misma lógica que `activation schedule` en n8n. Se separó de «Configuración del asistente» porque se confundía con el horario semanal de Agenda.

## Pendiente

- [ ] QA manual de `/ajustes` con los roles operador, administrador y `platform_admin`, en pruebas: cada módulo, un `?modulo=` compartido y el regreso de PayPhone en Facturación con otro módulo abierto.
- [ ] Endurecer la zona horaria de `activation schedule`: cambiar `new Date(new Date().toLocaleString(...))` por `Intl.DateTimeFormat(...).formatToParts()`. No es un fallo (6 casos correctos), es robustez ante otros runtimes. La UI ya usa la versión determinista.
