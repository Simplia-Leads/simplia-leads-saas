# Operación de Soporte: SLA, canales y ciclo de vida del ticket

**Corte:** 27 de agosto de 2026 (antes: 12 de agosto de 2026)
**Estado:** vigente y desplegado en producción, incluida la automatización de SLA (recordatorio/cierre)
**Relacionado:** `docs/business/SL-PMO-009_Revision_Funcional_Control_Cambios_Soporte_SimpliaLeads_v1.0.md` (registro de decisión), `IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md` (arquitectura), `OPERACION_APROBACION_PUBLICACION_CONTENIDO.md` (contenido editorial), `docs/integraciones/CANALES_DE_CHATWOOT.md` §4 (runbook de los tickets `integraciones:*`)

**Cambio del 2026-08-27:** los tickets de `Error técnico` requieren captura/evidencia inicial y el portal interno de Soporte trabaja con rango de fechas en Resumen/Tickets. El cambio del 2026-08-12 añadió §5.4, el tipo de ticket `integraciones:*` para la conexión asistida de Facebook/Instagram/TikTok (SL-PMO-013).

## 1. Modelo de soporte: híbrido

El ticket es el **registro único** de cada caso. WhatsApp es una **puerta de entrada**, no un canal paralelo: todo lo que llega por WhatsApp también queda como un ticket con su propio código `SUP-XXXXXX`, visible para el cliente en `/ayuda` > "Mis solicitudes".

```mermaid
flowchart LR
    C["Cliente"] -->|Formulario en /ayuda| T["Ticket SUP-XXXXXX"]
    C -->|WhatsApp del grupo de su empresa| A["Agente Simplia"]
    A -->|Registra el caso| T
    T --> Q["Cola en /admin > Soporte"]
    Q --> R["Respuesta al cliente"]
    R -->|Visible en| M["Mis solicitudes"]
    R -->|Si vino por WhatsApp, también responde ahí| C
```

Dos entradas, un solo registro. Esto es lo que cierra el hueco que señalaba la revisión de jefatura: un caso reportado por WhatsApp ya no se pierde ni queda solo en la memoria del agente que lo atendió.

## 2. Canal de WhatsApp: un grupo por empresa

No existe un grupo general compartido entre negocios. Cada negocio tiene su propio grupo, creado en el momento de su activación.

### 2.1 Proceso paso a paso

1. **Cuándo:** en `/admin` > `Activaciones` > `Conexión Chatwoot`, cuando ya existen empresa, contacto y correo del negocio (mismo momento en que se completa el resto de la activación).
2. **Quién:** el operador de Simplia que hace la activación.
3. **Cómo:**
   - Crear el grupo de WhatsApp: `SimpliaLeads · <Nombre del negocio>`.
   - Invitar al contacto principal del negocio y a los agentes de Simplia que darán soporte.
   - Copiar el link de invitación del grupo.
4. **Dónde se registra:** el mismo formulario de activación de `PendingActivationsTab.tsx` tiene el campo para pegar ese link — no hay una pantalla aparte, justamente para que no se olvide configurarlo mientras se hace el resto de la activación.
5. **Qué guarda el sistema:** una fila en `support_channels` con `organization_id` del negocio, `channel_type='whatsapp_group'`, `status='active'`. El índice único parcial de la tabla impide tener dos canales activos del mismo tipo para la misma organización.
6. **Qué ve el cliente:** en `/ayuda` > `Contactarnos`, el botón "Escribir por WhatsApp" solo aparece si existe un canal activo para su organización. Sin canal cargado, el botón simplemente no se muestra — no hay un estado de error ni un placeholder.

### 2.2 Rotar o reemplazar un grupo

1. `/admin` > `Soporte` > `Canales`.
2. Archivar el canal `whatsapp_group` activo del negocio.
3. Crear el nuevo canal con el link actualizado.
4. El índice único garantiza que nunca quedan dos activos a la vez.

### 2.3 Trazabilidad de un caso que llegó por WhatsApp

Este es el flujo que justifica el modelo híbrido: el negocio escribe por WhatsApp, se le resuelve por ahí mismo, y el ticket existe para que quede **registro consultable por ambas partes**.

1. El agente que atiende el grupo abre `/admin` > `Soporte` > `Tickets` > "Nuevo ticket".
2. Selecciona la empresa y, en **"Canal de origen"**, elige **"WhatsApp del negocio"** (`source_channel='whatsapp_group'`).
3. Completa módulo, categoría, prioridad, título y descripción de lo que se atendió.
4. Al crear, el ticket **se abre automáticamente** para poder **adjuntar las capturas** en el mismo momento (los adjuntos solo se pueden subir desde el detalle, y son visibles para el cliente).
5. El sistema registra una entrada visible de apertura ("El equipo de Simplia registró este caso reportado por WhatsApp") y **envía un correo al negocio** avisando que su solicitud quedó registrada.
6. El cliente ve el caso en "Mis solicitudes" con su código SUP, la descripción, los adjuntos y puede responder ahí — aunque nunca haya usado el formulario web.

### 2.4 Estado a la fecha de este documento

Ningún negocio real tiene todavía un grupo cargado — es una capacidad nueva. Se irá completando a medida que se activen negocios nuevos y, para los ya activos, en una pasada de backfill que el equipo de Operaciones debe programar.

## 3. Matriz de SLA

Ventana hábil: **lunes a viernes, 09:00–18:00, zona `America/Guayaquil`** (offset fijo de -5h; Ecuador no tiene horario de verano). Un día hábil equivale a 9 horas.

| Prioridad | Ejemplo | Primera respuesta | Objetivo de resolución |
|---|---|---|---|
| P0 Crítica | Caída total o bloqueo operativo | 1 hora hábil | 4 horas hábiles |
| P1 Alta | Función principal afectada | 4 horas hábiles | 9 horas hábiles (1 día) |
| P2 Media | Problema parcial o de uso | 9 horas hábiles (1 día) | 27 horas hábiles (3 días) |
| P3 Baja | Consulta o mejora | 18 horas hábiles (2 días) | 45 horas hábiles (5 días) |

Implementado en `supabase/functions/_shared/support-sla.ts` (`FIRST_RESPONSE_HOURS`, `RESOLUTION_HOURS`). Antes del 29 de julio de 2026, P0 tenía `resolutionHours = 0` (vencía en el mismo instante de creación) y P2/P3 vencían antes de lo debido — corregido para que coincida exactamente con esta matriz.

La urgencia que elige el cliente en el formulario se traduce a prioridad interna:

| Urgencia que ve el cliente | Prioridad interna |
|---|---|
| Crítica | P0 |
| Alta | P1 |
| Media | P2 |
| Baja | P3 |

## 4. Reglas de pausa, recordatorio y cierre

- **Pausa:** el reloj de SLA se pausa cuando el ticket pasa a `waiting_customer` (se necesita información del cliente para continuar). Se guarda en `paused_at` / `paused_business_minutes`.
- **Reanudación:** se reanuda cuando el cliente responde (`reply_to_ticket`), sumando el tiempo pausado al presupuesto original — los plazos siguen siendo fechas absolutas, nada aguas abajo necesita saber que hubo una pausa.
- **Recordatorio:** a los 2 días hábiles (1080 minutos hábiles) sin respuesta del cliente en estado `waiting_customer`.
- **Cierre administrativo:** a los 5 días hábiles (2700 minutos hábiles) sin respuesta, el ticket se cierra automáticamente con `closure_reason='auto_closed_no_reply'`. El cliente puede reabrirlo respondiendo — `reopened_count` se incrementa y el estado vuelve a `in_review`.
- **Consistencia:** las tres rutas que cambian el estado de un ticket (actualización de un admin, respuesta a un cliente, nota interna) pasan por la misma función `applyStatusTransition()`, para que un cambio de prioridad simultáneo nunca "pierda" la pausa vigente.

### 4.1 Barrido automático

- Cron `support_sla_sweep`, cada 30 minutos.
- Antes de la autenticación normal por JWT de usuario, `support-api` reconoce la invocación por `service_role` (mismo patrón que `cleanup-expired-trials`) — de lo contrario el cron recibiría 401 en silencio.
- Aplica recordatorio y cierre administrativo según los umbrales de la sección anterior.
- **Automatización activada en producción el 30-07-2026** (`billing_settings.support_sla_automation.enabled = true`). Antes corría solo en modo `dryRun` (calculaba candidatos pero no tocaba ningún ticket) desde su despliegue en Fase 2 — quedó pendiente de encender tras una corrida limpia; se encendió en esta revisión porque ya no había negocios de prueba activos que pudieran verse afectados por un cierre automático inesperado.

## 5. Ciclo de vida y estados del ticket

```mermaid
stateDiagram-v2
    [*] --> new: Cliente envía / agente registra
    new --> in_review: Se asigna responsable
    in_review --> waiting_customer: Se pide información
    waiting_customer --> in_review: Cliente responde
    waiting_customer --> closed: 5 días hábiles sin respuesta (auto_closed_no_reply)
    in_review --> escalated_technical: Requiere Tecnología
    in_review --> escalated_commercial: Requiere Comercial/Finanzas
    escalated_technical --> in_review
    escalated_commercial --> in_review
    in_review --> resolved: Se resuelve con nota
    resolved --> closed: Se cierra
    closed --> in_review: Cliente reabre
```

- **Notas internas** (`admin_add_ticket_note`, `is_internal=true`) nunca llegan al cliente.
- **Respuestas al cliente** (`admin_reply_ticket`, `is_internal=false`) marcan la primera respuesta si es la primera, pasan el ticket a `waiting_customer` y notifican al cliente por correo.
- **Resolver o cerrar un ticket también notifica al cliente** (desde 2026-07-30): las "Notas de resolución" — obligatorias en `/admin` al pasar a `resolved`/`closed` — dejan de ser solo un registro interno: se guardan como una actualización `is_internal=false` visible en "Mis solicitudes" y disparan el mismo tipo de correo que una respuesta explícita. Antes de este cambio, un agente podía resolver un caso vía "Guardar cambios" sin que el cliente se enterara nunca (ni por correo ni en pantalla) — solo `admin_reply_ticket` notificaba.
- Los adjuntos que el agente sube desde `/admin` (sección "Adjuntos" del ticket) son visibles para el cliente por defecto — antes quedaban invisibles (`visible_to_customer` nacía en `false` y nada lo cambiaba).
- El cliente solo ve, en "Mis solicitudes", las actualizaciones con `is_internal=false`.
- **El equipo de Simplia también recibe correo cuando el cliente responde o reabre un ticket** (desde 2026-07-30, `reply_to_ticket`): antes, una respuesta del cliente solo quedaba como actualización en la base de datos, sin ninguna notificación — dependía de que un agente revisara `/admin` por su cuenta. Ahora llega un correo al mismo destino configurado en `support_channels` (canal `email`), con asunto distinto si es una respuesta normal ("Cliente respondió") o una reapertura de un caso ya cerrado ("Cliente reabrió el ticket").
- **Un ticket que abre Simplia por el negocio también le avisa y le queda visible** (desde 2026-08-01, `admin_create_support_ticket`): la entrada de apertura se guarda `is_internal=false` (antes caía en el default `true`, o sea invisible) y se envía correo al negocio. Sin esto, un caso registrado desde `/admin` aparecía en la lista del cliente pero sin ninguna entrada en el hilo ni aviso.

### 5.1 Matriz de notificaciones (quién se entera de qué)

| Evento | Se entera el cliente | Se entera Simplia |
|---|---|---|
| Cliente envía solicitud desde `/ayuda` | Código SUP en pantalla + caso en "Mis solicitudes" | Correo al canal `email` |
| Simplia crea el ticket por el negocio (caso de WhatsApp) | Correo + entrada visible en el hilo | Es quien lo crea |
| Simplia responde ("Responder al cliente") | Correo + respuesta visible en el hilo | — |
| Simplia resuelve/cierra ("Guardar cambios") | Correo + nota de resolución visible | — |
| Simplia adjunta un archivo | Visible y descargable en "Mis solicitudes" | — |
| Cliente responde | — | Correo ("Cliente respondió") |
| Cliente reabre un caso cerrado | — | Correo ("Cliente reabrió el ticket") |
| 2 días hábiles sin respuesta del cliente | Correo de recordatorio + entrada visible | — |
| 5 días hábiles sin respuesta | Correo de cierre + entrada visible (reabrible) | — |

Nota interna (`admin_add_ticket_note`) es la **única** vía que no llega al cliente por ningún medio.

### 5.2 Adjuntos dentro de la conversación

Desde el 2026-08-01 se pueden mandar archivos **dentro de un mensaje**, en los tres puntos donde se escribe algo que el cliente va a leer:

Desde el 2026-08-27, la categoría **Error técnico** exige al menos una captura o evidencia inicial al abrir el ticket, tanto desde `/ayuda` como desde `/admin` > `Soporte` > `Tickets`. La descripción del usuario sigue siendo obligatoria y la fecha/hora la registra el sistema con `created_at`. El backend (`support-api`) rechaza la creación si `category='technical_error'` llega sin conteo de adjuntos iniciales, para que la regla no dependa solo de la interfaz.

| Dónde | Quién | Qué pasa |
|---|---|---|
| "Responder" en Mis solicitudes | Cliente | El archivo va colgado de su respuesta y Simplia lo ve en el historial, dentro de ese mensaje |
| "Responder al cliente" en `/admin` | Simplia | El archivo va colgado de la respuesta y el cliente lo ve dentro de ese mensaje |
| "Notas de resolución" en `/admin` | Simplia | El archivo acompaña a la nota de cierre |
| Sección "Adjuntos" en `/admin` | Simplia | Archivo suelto del ticket, sin mensaje asociado |

Límites por mensaje: hasta 3 archivos, 10 MB cada uno, PNG/JPG/WEBP/PDF.

Técnicamente: `support_ticket_attachments.update_id` (migración `20260801140000`) apunta al mensaje que acompaña. `NULL` significa "de la solicitud original" y se muestra en el bloque de archivos del ticket, no dentro de una burbuja. El backend valida que el mensaje pertenezca al mismo ticket antes de vincularlo, y cuando el archivo va dentro de un mensaje **no** genera la entrada suelta "Adjunto agregado" (sería ruido duplicado).

### 5.3 Adjuntos: cómo se ven

Los adjuntos se muestran en una galería (`SupportAttachmentGallery`, compartida por `/admin` > Soporte y `/ayuda` > Mis solicitudes): miniatura para imágenes (con vista ampliada al hacer clic), icono para PDF, más nombre, peso, fecha y dos acciones — **Ver** (pestaña nueva) y **Descargar**.

**Gotcha resuelto el 2026-08-01**: antes el adjunto era un botón que hacía `window.open(await resolveUrl(id))`. El `await` rompe la cadena del gesto del usuario, así que el navegador lo trata como ventana emergente y **lo bloquea en silencio** — el clic no hacía absolutamente nada, en ambos lados. Ahora las URLs firmadas se resuelven al abrir el ticket y se renderizan como enlaces `<a>` reales (que nunca se bloquean y permiten copiar/abrir en pestaña nueva). Por eso la vigencia de la URL firmada subió de 5 minutos a 1 hora: con 5 minutos, un panel abierto un rato dejaba de servir las vistas previas sin ninguna señal.

### 5.4 Tickets de conexión de canales (`integraciones:*`)

Desde 2026-08-12 hay un tipo de ticket que **no es una incidencia sino una tarea operativa**: la conexión asistida de Facebook, Instagram y TikTok (SL-PMO-013).

- Se reconocen porque el campo **`module` empieza por `integraciones:`** (`integraciones:facebook`, `integraciones:instagram`, `integraciones:tiktok`). Categoría `configuration`, prioridad `p3`.
- Los genera el propio negocio desde `/integraciones` con el botón «Solicitar conexión». No hay cola aparte ni tabla nueva: entran por el mismo flujo que cualquier otro ticket, con su número `SUP-…`, su SLA y su aviso por correo.
- **Por qué existen**: la API de Chatwoot no permite crear esos tres canales; requieren un OAuth que solo puede ejecutar Chatwoot con su propia app de Meta. Los conecta un agente de Simplia dentro de la cuenta de Chatwoot del negocio.
- **Runbook paso a paso: `docs/integraciones/CANALES_DE_CHATWOOT.md` §4.** Incluye los requisitos previos que conviene confirmar con el negocio antes de agendar el trabajo (una cuenta de Instagram no profesional o una página sin administrador bloquean el alta a mitad del proceso).
- Mientras el ticket siga abierto, el negocio ve «Solicitud SUP-… en curso» en su tarjeta y no puede volver a pedirlo. **Al resolverlo se le notifica y el botón se rehabilita**, así que conviene resolverlo solo cuando el canal esté realmente conectado y verificado.

### 5 bis. Objeciones de SQL calificado (2026-12-22)

Un negocio puede pedir que se revise un SQL que se le cobró (SL-LEGAL-002 §9). **Entra como un ticket más**, con
prioridad **`p1`**, módulo «Facturación» y los mismos tiempos de la matriz de SLA (§3), pero **no se responde desde
Tickets**: la respuesta se escribe en `/admin` → Soporte → **Objeciones de SQL**, porque desde ahí se puede quitar el
cobro.

> **⚠️ Trampa de la prioridad, y costó un ticket invisible.** `support_tickets.priority` solo acepta `p0|p1|p2|p3`.
> Las tablas vecinas usan otro vocabulario —`billing_collection_cases` acepta `normal|high|urgent`, y los videos y las
> FAQ `critical|high|medium|low`—, así que **«high» es una palabra válida en dos de las tres y letra muerta en esta**.
> La primera versión insertaba `priority: "high"`: el CHECK la rechazaba con `23514`, el error se descartaba sin
> avisar, la objeción se guardaba igual y **el ticket nunca llegaba a Soporte**. Y el mismo valor degradaba el plazo:
> `ticketDueDates` indexa por `p0..p3`, así que caía en el respaldo `?? 9 / ?? 27`, el de un `p2`. Corregido el
> 2026-12-22 y vigilado por `tests/features/supportTicketPriority.test.mjs`, que lee la lista del CHECK de la migración
> —no una copia— y revisa todos los `insert` a `support_tickets` de las funciones. **Un camino nuevo que cree un ticket
> toma su prioridad de esa lista, nunca de la tabla de al lado.**

- **Es una ida y una vuelta**, por decisión del dueño: el negocio escribe una vez, Simplia responde una vez y el caso
  se cierra. No hay dónde seguir conversando dentro de la objeción. Si hace falta hablar más, se sigue por el ticket.
- **Lo que escribas lo lee el cliente tal cual** en su Facturación. No es una nota interna.
- **«Objetar: quitar este SQL del cobro»** lo saca de «SQLs calificados» en el acto y actualiza su facturación del
  período. **«No objetar: el SQL sí cuenta»** no toca nada y le explica por qué.
- **Quién puede responder:** `manage_support` o `manage_finance`. Con solo `agent_support` se ve la lista pero no se
  resuelve, porque aceptar mueve dinero.
- Si el período ya cerró, aceptar no recalcula la factura emitida: el ajuste se aplica en el siguiente.

## 6. Escalamiento y responsables

| Situación | Responsable | Acción |
|---|---|---|
| Caso nuevo sin asignar | Agente de turno | Asignarse y marcar primera respuesta dentro del SLA |
| Requiere cambio de código o infraestructura | Tecnología | `escalated_technical`, nota interna con el diagnóstico |
| Requiere decisión de plan, cobro o cancelación | Comercial / Finanzas | `escalated_commercial` |
| P0/P1 sin responsable pasado el 50% del plazo de primera respuesta | Responsable de Soporte | Reasignar de inmediato |
| Caso cerrado automáticamente por falta de respuesta | Agente original | Confirmar que el cierre fue correcto; si el cliente reabre, retomar con el contexto ya guardado |
| Tres dudas repetidas sobre el mismo tema | Producto / Contenido | Evaluar como candidato a FAQ o video nuevo |
| Ticket `integraciones:*` (conexión de canal) | Agente de turno | Tarea operativa, no incidencia: seguir `docs/integraciones/CANALES_DE_CHATWOOT.md` §4 y resolver solo con el canal ya verificado |

## 7. Aislamiento multi-tenant

- Un cliente solo ve sus propios tickets (`get_my_ticket`/`list_my_tickets` filtran por `organization_id` de su sesión) — pedir el ticket de otra organización devuelve "Ticket no encontrado", nunca un error que confirme que el ticket existe en otra empresa.
- Dentro de una organización: `company_owner`/`company_admin` ven todos los tickets de su negocio; el resto de roles solo ven los propios.
- Una membresía desactivada no conserva acceso a la organización (`getAuthProfile` exige membresía activa).

## 8. Cambiar el destinatario interno de notificaciones

1. Actualizar el canal `email` activo desde `/admin` > `Soporte` > `Canales`.
2. Confirmar que `help_center_settings.support_email` refleja el mismo valor.
3. Enviar un ticket de prueba controlado.
4. Confirmar que el correo nuevo lo recibe.
5. Verificar que la UI cliente no cambió (el destinatario nunca se muestra al cliente).

## 9. Revisión continua

| Actividad | Frecuencia |
|---|---|
| Revisar tickets sin responsable P0/P1 | Diaria |
| Revisar el grupo de WhatsApp de cada negocio activo | Semanal |
| Revisar tickets repetidos como candidatos a FAQ/video | Semanal |
| Revisar destinatario y canal de correo | Mensual |
| Auditar aislamiento multi-tenant con una cuenta de prueba | Trimestral |
