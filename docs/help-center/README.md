# Centro de Ayuda, soporte y videos

Paquete documental canónico de la experiencia de ayuda de SimpliaLeads.

**Fecha de corte:** 23 de julio de 2026  
**Estado general:** infraestructura desplegada; videos y FAQs pendientes de aprobación y publicación  
**Ruta cliente:** `/ayuda`  
**Ruta interna:** `/admin` > `Soporte`

## Fuente de verdad

El orden de autoridad para este alcance es:

1. Código, migraciones y configuración productiva.
2. [ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md](./ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md).
3. [IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md](./IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md).
4. [OPERACION_APROBACION_PUBLICACION_CONTENIDO.md](./OPERACION_APROBACION_PUBLICACION_CONTENIDO.md).
5. Plan editorial en [Markdown](./Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.md) y [Word](./Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.docx).

El Word y el Markdown del plan se generan desde:

`scripts/docs_generation/create_help_center_video_plan_docx.py`

Los guiones no deben corregirse solo en Word. Se modifica el generador y se regeneran ambos formatos para evitar versiones divergentes.

## Documentos

| Documento | Propósito | Estado |
|---|---|---|
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.md` | Plan completo, catálogo de 20 videos, fichas, guiones y FAQs candidatas. | Vivo, pendiente de aprobación editorial |
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.docx` | Versión formal para revisión y aprobación de jefatura. | Vivo, pendiente de aprobación editorial |
| `IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md` | Arquitectura implementada, rutas, datos, API, permisos, seguridad, despliegue y pruebas. | Vivo |
| `OPERACION_APROBACION_PUBLICACION_CONTENIDO.md` | Flujo de aprobación, grabación, Loom, QA, publicación, soporte y mejora continua. | Vivo |
| `ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md` | Qué está terminado, qué está parcial, qué falta, responsables y siguiente hito. | Vivo |

## Experiencia aprobada

### Sidebar autenticado

| Ítem | Ruta | Visibilidad |
|---|---|---|
| Dashboard | `/` | Todos los roles autorizados |
| Ayuda | `/ayuda` | Todos los roles autorizados |
| Facturación | `/facturacion` | Propietario y administradores |
| Equipo | `/team` | Propietario y administradores |
| Campañas | Sin ruta | Propietario y administradores; deshabilitado como `Próximamente` (módulo Outbound, ver `docs/outbound/`) |
| Integraciones | Sin ruta | Propietario y administradores; deshabilitado como `Próximamente` (conexión de canales: WhatsApp, Instagram, TikTok, Facebook, Telegram, página web) |
| Ajustes | `/ajustes` (en construcción) | Todos los roles; deshabilitado como `Próximamente` hasta que se habilite el módulo (diseño en `docs/ajustes/`) |

`Onboarding` no aparece en el sidebar. `ProtectedRoute` lo presenta automáticamente solo cuando el negocio todavía debe completarlo. En Ayuda permanece como categoría educativa.

### Centro de Ayuda

La pantalla cliente tiene exactamente tres pestañas:

1. `Videos guía`.
2. `Preguntas FAQ`.
3. `Soporte`.

Mientras el contenido editorial está apagado:

- Videos guía muestra un catálogo visual de categorías marcado `Próximamente`.
- Preguntas FAQ muestra preguntas de ejemplo con respuestas pendientes.
- Soporte funciona y permite enviar solicitudes reales.

Cuando se active el contenido:

- Solo llegan al cliente videos y FAQs con estado `published`.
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
| FAQs candidatas del plan | 24 | Pendientes de depuración editorial |
| FAQs sembradas en producto | 17 | `draft`; deben revisarse antes de publicar |
| Interruptor global | 1 | Desactivado |

La activación está protegida en backend: exige el mínimo configurado de videos publicados con URL válida de Loom y al menos una FAQ publicada.

## Soporte vigente

El cliente:

1. Selecciona módulo.
2. Selecciona urgencia.
3. Describe lo ocurrido.
4. Envía la solicitud.
5. Recibe un código `SUP-XXXXXX`.

Internamente:

1. Se crea el ticket antes de enviar cualquier correo.
2. Se registra la actividad del ticket.
3. Se registra el evento de contacto sin guardar el texto libre en telemetría.
4. `support-api` intenta notificar por Resend al destino configurado.
5. Si el correo falla, el ticket se conserva y recibe una nota interna de error.

El destinatario vigente es `justin.gomezcoello@simpliaconsulting.com`. Este dato es interno, administrable y no aparece en la pantalla cliente. Los canales de WhatsApp están archivados.

## Próximo hito

El desarrollo estructural está terminado. El siguiente hito es de contenido:

1. Revisar exactitud técnica de los 20 guiones.
2. Convertirlos a tono comercial.
3. Obtener aprobación de jefatura.
4. Grabar los 12 videos de lanzamiento.
5. Subirlos a Loom privado.
6. Revisar y aprobar FAQs.
7. Cargar URLs y estados desde `/admin`.
8. Ejecutar QA de contenido.
9. Activar el interruptor global.

