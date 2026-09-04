# Centro de Ayuda, soporte y videos

Paquete documental canónico de la experiencia de ayuda de SimpliaLeads.

**Fecha de corte:** 4 de septiembre de 2026 (actualiza el corte del 29 de julio de 2026)  
**Estado general:** infraestructura desplegada; FAQs publicadas; soporte híbrido (tickets + WhatsApp) en producción; catálogo ampliado de 20 a 26 videos; pipeline de producción de video construido y piloto del Video 1 producido — ver [PRODUCCION_DE_VIDEOS.md](./PRODUCCION_DE_VIDEOS.md)  
**Ruta cliente:** `/ayuda`  
**Ruta interna:** `/admin` > `Soporte`

## Fuente de verdad

El orden de autoridad para este alcance es:

1. Código, migraciones y configuración productiva.
2. [ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md](./ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md).
3. [IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md](./IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md).
4. [OPERACION_SOPORTE_SLA_Y_CANALES.md](./OPERACION_SOPORTE_SLA_Y_CANALES.md) — runbook de SLA, pausas y WhatsApp por empresa.
5. [OPERACION_APROBACION_PUBLICACION_CONTENIDO.md](./OPERACION_APROBACION_PUBLICACION_CONTENIDO.md).
6. Plan editorial en [Markdown](./Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md) y [Word](./Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.docx).
7. Registro de decisión [SL-PMO-009](../business/SL-PMO-009_Revision_Funcional_Control_Cambios_Soporte_SimpliaLeads_v1.0.md) — por qué el plan cambió de MVP a v2.

El Word y el Markdown del plan se generan desde:

`scripts/docs_generation/create_help_center_video_plan_docx.py`

Los guiones no deben corregirse solo en Word. Se edita el Markdown y se regenera el Word con ese script para evitar versiones divergentes.

## Documentos

| Documento | Propósito | Estado |
|---|---|---|
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md` | Plan completo, catálogo de 20 videos, fichas, guiones (incluido el Video 18 aprobado por jefatura) y FAQs candidatas. | Vivo, pendiente de aprobación editorial |
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.docx` | Versión formal para revisión y aprobación de jefatura. | Vivo, pendiente de aprobación editorial |
| `IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md` | Arquitectura implementada, rutas, datos, API, permisos, seguridad, despliegue y pruebas. | Vivo |
| `OPERACION_SOPORTE_SLA_Y_CANALES.md` | Runbook: matriz de SLA, reglas de pausa/cierre, proceso del grupo de WhatsApp por empresa, escalamiento. | Vivo |
| `OPERACION_APROBACION_PUBLICACION_CONTENIDO.md` | Flujo de aprobación, grabación, Loom, QA, publicación y mejora continua. | Vivo |
| `ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md` | Qué está terminado, qué está parcial, qué falta, responsables y siguiente hito. | Vivo |
| `PRODUCCION_DE_VIDEOS.md` | Cómo se compila un video desde su ficha (`scripts/video/`): narración por IA, láminas Brand V2, capturas reales de la app, hospedaje en R2. | Vivo |

`Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.md`/`.docx` fueron retirados el 29 de julio de 2026 — su contenido de soporte (WhatsApp exclusivo sin tickets) quedó superado por la decisión híbrida registrada en SL-PMO-009.

## Experiencia aprobada

### Sidebar autenticado

| Ítem | Ruta | Visibilidad |
|---|---|---|
| Dashboard | `/` | Todos los roles autorizados |
| Ayuda | `/ayuda` | Todos los roles autorizados |
| Ajustes | `/ajustes` | Todos; Cuenta para todos y navegación administrativa según plan/estado |
| Asistente de Ventas | `/asistente-de-ventas` | Propietario y administradores |
| Integraciones | `/integraciones` | Propietario y administradores |
| Campañas | `/campanas` | Propietario y administradores |

Facturación (`/ajustes/facturacion`), Equipo (`/ajustes/equipo`) y Elegir plan (`/ajustes/elegir-plan`) viven dentro de Ajustes y no ocupan entradas principales.

`Onboarding` no aparece en el sidebar. `ProtectedRoute` lo presenta automáticamente solo cuando el negocio todavía debe completarlo. En Ayuda permanece como categoría educativa.

### Centro de Ayuda

La pantalla cliente tiene exactamente tres pestañas:

1. `Videos guía`.
2. `Preguntas FAQ`.
3. `Soporte` (Contactarnos).

Estado actual de cada una (dos interruptores independientes, `faqs_enabled`/`videos_enabled`):

- Videos guía muestra un catálogo visual de categorías marcado `Próximamente` — apagado hasta que existan los 12 Loom del lanzamiento.
- Preguntas FAQ ya está **activa**: 23 FAQs `published`, filtradas por rol y categoría.
- Soporte funciona en modo híbrido: botón de WhatsApp (si el negocio tiene un grupo activo) + formulario con categoría/adjuntos + "Mis solicitudes" para seguir el caso.

Cuando se active también Videos guía:

- Solo llegan al cliente videos con estado `published`.
- Los resultados se filtran por rol.
- Los videos se reproducen en un modal responsive de Loom.
- El buscador y los filtros usan las categorías administrables.

## Regla de comunicación al cliente

La interfaz cliente no debe mostrar:

- Dirección de correo interna.
- Nombre del responsable interno.
- Que el canal es temporal.
- Que WhatsApp podría activarse después.
- Estados `draft`, `future` o `archived`.
- Cantidades pendientes de videos o FAQs.
- Decisiones de MVP.
- Flujo interno de ticketing, escalamiento o SLA.

El cliente solo necesita saber qué puede hacer, completar el formulario y recibir confirmación de que su solicitud fue registrada.

## Estado de contenido

| Activo | Cantidad | Estado actual |
|---|---:|---|
| Videos planificados | 20 | Guion técnico preparado; registros productivos en `draft` |
| Videos mínimos para lanzamiento | 12 | Pendientes de aprobación, grabación y URL de Loom |
| FAQs candidatas del plan | 24 | Base de referencia editorial |
| FAQs publicadas en producto | 23 | `published`; cobertura mínima cumplida en las 6 categorías exigidas |
| Interruptor de FAQs | 1 | **Activo** |
| Interruptor de videos | 1 | Desactivado |

La activación del interruptor de videos está protegida en backend: exige el mínimo configurado de videos publicados con URL válida de Loom. La de FAQs exige al menos 2 FAQs publicadas por cada categoría mínima (ya cumplido).

## Soporte vigente

El modelo es híbrido — ver el detalle completo en [OPERACION_SOPORTE_SLA_Y_CANALES.md](./OPERACION_SOPORTE_SLA_Y_CANALES.md).

El cliente, por WhatsApp (si su empresa tiene grupo activo) o por formulario:

1. Selecciona módulo y categoría.
2. Selecciona urgencia.
3. Describe lo ocurrido. Si la categoría es `Error técnico`, debe adjuntar al menos una captura/evidencia inicial.
4. Envía la solicitud (o el agente la registra si llegó por WhatsApp).
5. Recibe/ve un código `SUP-XXXXXX`, visible después en "Mis solicitudes" con estado, respuesta y opción de reabrir.

Internamente:

1. Se crea el ticket antes de enviar cualquier correo.
2. Se registra la actividad del ticket.
3. Se registra el evento de contacto sin guardar el texto libre en telemetría.
4. `support-api` intenta notificar por Resend al destino configurado.
5. Si el correo falla, el ticket se conserva y recibe una nota interna de error.
6. En `/admin` > `Soporte`, Resumen y Tickets comparten filtro de rango de fechas sobre `created_at`.
7. Un cron (`support_sla_sweep`, cada 30 min) aplica recordatorios y cierre administrativo según la matriz de SLA.

El destinatario de notificación interna vigente es `justin.gomezcoello@simpliaconsulting.com`. Este dato es interno, administrable y no aparece en la pantalla cliente. El grupo de WhatsApp es por empresa, no un canal general.

## Próximo hito

La infraestructura de soporte (tickets + WhatsApp + Mis solicitudes) y de FAQs ya está desplegada y en producción. El siguiente hito es exclusivamente de contenido audiovisual:

1. Revisar exactitud técnica de los 20 guiones (v2, sin jerga "BRE").
2. Convertirlos a tono comercial.
3. Obtener aprobación de jefatura.
4. Grabar los 12 videos de lanzamiento.
5. Subirlos a Loom privado.
6. Cargar URLs y estados desde `/admin`.
7. Ejecutar QA de contenido.
8. Activar el interruptor de videos.
