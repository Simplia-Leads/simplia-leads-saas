# Estado y pendientes: Ajustes y Asistente de Ventas

**Corte:** 6 de noviembre de 2026
**Diseño:** [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md)

## Qué hay

- **Ajustes** (`/ajustes/{cuenta|actividad|notificaciones|elegir-plan|facturacion|equipo}`), con gating por rol, estado, plan y view-as. `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot` redirigen conservando query y hash (`navigationReorganization`).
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
- **Datos del negocio:** primera pestaña (ticket promedio, LTV, CAC, modelo), sobre la misma `bre.section_answers` del onboarding.

## Disponibilidad del bot

`bre.projects.bot_enabled` y `bre.service_hours` son de runtime, fuera del ciclo de versiones. El horario es por día (`monday_*` a `sunday_*`); **nadie escribe `weekday_*`**. `computeServiceHoursLiveStatus()` usa la misma lógica que `activation schedule` en n8n. Se separó de «Configuración del asistente» porque se confundía con el horario semanal de Agenda.

## Pendiente

- [ ] QA manual de `/ajustes` con los roles operador, administrador y `platform_admin`.
- [ ] Endurecer la zona horaria de `activation schedule`: cambiar `new Date(new Date().toLocaleString(...))` por `Intl.DateTimeFormat(...).formatToParts()`. No es un fallo (6 casos correctos), es robustez ante otros runtimes. La UI ya usa la versión determinista.
