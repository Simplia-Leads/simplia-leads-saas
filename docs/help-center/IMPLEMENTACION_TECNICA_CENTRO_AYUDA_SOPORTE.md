# Implementación técnica del Centro de Ayuda y soporte

**Sistema:** SimpliaLeads  
**Fecha de corte:** 29 de julio de 2026  
**Estado:** implementado y desplegado  
**Contenido público:** FAQs publicadas; Videos guía desactivado hasta aprobación

## 1. Alcance implementado

Se construyó la infraestructura que permite operar el Centro de Ayuda antes de que estén aprobados y grabados los videos, y desde el 29 de julio de 2026 el soporte al cliente es híbrido (tickets + WhatsApp):

- Shell autenticado global con sidebar responsive.
- Ruta protegida `/ayuda`.
- Tres pestañas cliente: Videos guía, Preguntas FAQ y Soporte (Contactarnos).
- Catálogo administrable de videos y FAQs, con dos interruptores independientes (`faqs_enabled`/`videos_enabled`).
- Reproductor responsive: `<video>` para R2 e iframe para Loom.
- Filtros por rol, categoría y estado.
- Formulario de soporte con categoría y adjuntos, que registra tickets y notifica por correo.
- Botón de WhatsApp condicional a un canal `whatsapp_group` activo por organización.
- "Mis solicitudes": el cliente ve estado, respuesta del equipo, adjuntos y puede responder/reabrir un caso, sin ver notas internas.
- Portal interno `/admin` > `Soporte`.
- Ticketing con SLA en horas hábiles (pausa/recordatorio/cierre automático), actividad, adjuntos privados, canales y métricas.
- Cron `support_sla_sweep` (cada 30 min) que aplica recordatorio y cierre administrativo.
- Eventos de autoservicio sin descripción libre.
- Barrera de publicación que exige contenido mínimo (independiente para FAQs y para videos).
- Configuración de canal basada en datos.

No se implementó ni se promete al cliente:

- Chatbot de soporte.
- Cambio de plan o cancelación desde Facturación.
- Pantalla funcional independiente de Asistente de Ventas (`/asistente-de-ventas`); Ajustes agrupa cuenta, notificaciones, plan, facturación y equipo.
- Módulos Campañas e Integraciones (placeholders `Próximamente`, specs en `docs/outbound/`).
- Publicación de videos sin aprobación.
- Un grupo de WhatsApp general o compartido: es siempre uno por empresa.

## 2. Arquitectura

```mermaid
flowchart LR
    U["Usuario autenticado"] --> S["CustomerAppShell"]
    S --> H["/ayuda"]
    H --> Q["TanStack Query"]
    Q --> C["SupportClient"]
    C --> E["support-api"]
    E --> DB["PostgreSQL / Storage"]
    E --> R["Amazon SES"]
    A["Platform admin"] --> AP["/admin > Soporte"]
    AP --> Q
    DB --> E
```

La UI no accede directamente a tablas de Supabase. `SupportClient` usa `invokeAuthenticatedFunction`, y `support-api` aplica autenticación, autorización, validación y acceso con `service_role`.

## 3. Rutas y navegación

### 3.1 Shell cliente

Archivo principal:

`src/components/CustomerAppShell.tsx`

El shell:

- Renderiza la marca, navegación, encabezado y contenido.
- Se colapsa en escritorio.
- Usa panel lateral en móvil.
- Filtra Facturación y Equipo con permisos centralizados.
- Conserva el banner de modo administrativo cuando corresponde.
- Marca la ruta activa.
- Mantiene el orden Dashboard, Ayuda, Ajustes, Asistente de Ventas, Integraciones y Campañas; las tres últimas son administrativas.

### 3.2 Rutas

Definidas en:

`src/app/AppRouter.tsx`

| Ruta | Componente | Protección |
|---|---|---|
| `/` | Dashboard | `ProtectedRoute` + shell cliente |
| `/ayuda` | `HelpCenterPage` | `ProtectedRoute` + shell cliente |
| `/ajustes/*` | `SettingsPage` + secciones | `ProtectedRoute` + gating por rol/estado/tier |
| `/ajustes/facturacion` | `FacturacionPage` | Administración pagada; también durante suspensión/cancelación |
| `/ajustes/equipo` | `Team` | Administración pagada |
| `/ajustes/elegir-plan` | `ActivatePlanPage` | Administración durante trial/pago pendiente/revisión |
| `/asistente-de-ventas` | `SalesAssistantPage` | Administración; configuración avanzada bloqueada en trial |
| `/integraciones` | `IntegrationsPage` | Administración |
| `/campanas` | `CampaignsPage` | Administración |
| `/configuracion-inicial` | `OnboardingBreRoute` | Forzada cuando la configuración inicial está pendiente |
| `/onboarding-bre` (legacy) | `LegacyOnboardingRedirect` | Redirect permanente a `/configuracion-inicial`, preserva `search`/`hash`; no se elimina porque hay correos ya enviados con esta ruta |
| `/admin` | Portal interno | `platform_admin` |

`Onboarding` está deliberadamente ausente de la navegación. `src/components/ProtectedRoute.tsx` redirige al flujo cuando no está terminado y evita reabrir la ruta general una vez completado. Las constantes de ruta viven en `src/app/routes.ts` (`ONBOARDING_PATH`, `LEGACY_ONBOARDING_PATH`).

## 4. Experiencia de `/ayuda`

Archivo:

`src/features/help-center/ui/HelpCenterPage.tsx`

### 4.1 Pestañas

| Pestaña | Estado al 29/07/2026 |
|---|---|
| Videos guía | Apagada: seis grupos visuales `Próximamente` |
| Preguntas FAQ | **Activa**: buscador, categorías y acordeones sobre 23 FAQs `published` |
| Soporte (Contactarnos) | Activa: botón de WhatsApp condicional + formulario con categoría/adjuntos + Mis solicitudes |

### 4.2 Categorías editoriales

- `start`: Empieza aquí.
- `onboarding`: explicación educativa del onboarding.
- `integrations`: Meta Ads Insights, Meta CAPI y Google Calendar.
- `dashboard`: módulos operativos del dashboard.
- `billing`: datos fiscales, pagos y comprobantes.
- `team`: equipo y permisos.
- `settings`: contenido futuro.
- `support`: uso de Ayuda y solicitud de soporte.

### 4.3 Estados de pantalla

La vista contempla:

- Carga.
- Error.
- Contenido global desactivado.
- Búsqueda sin resultados.
- Videos sin URL.
- FAQs sin coincidencias.
- Formulario enviando.
- Error de envío.
- Confirmación con código de ticket.
- Servicio de soporte sin canal activo.

### 4.4 Política de copy

La UI cliente no muestra:

- Destino de correo.
- Nombre del responsable.
- Estrategia temporal del canal.
- WhatsApp futuro.
- Estados editoriales internos.
- Mínimo de publicación.
- Detalle del ticket, SLA o escalamiento.

Esta regla evita convertir decisiones internas en instrucciones confusas para el cliente.

## 5. Dominio y cliente de infraestructura

### 5.1 Tipos y reglas

Archivos:

- `src/domain/support/types.ts`
- `src/domain/support/supportRules.ts`

El dominio define categorías, estados de contenido, prioridades, eventos, canales, tickets, métricas y payloads. Las reglas puras filtran contenido y formatean duraciones.

### 5.2 Adaptador Supabase

Archivo:

`src/infrastructure/supabase/SupportClient.ts`

Responsabilidades:

- Invocar la Edge Function con JWT.
- Mapear respuestas desconocidas a tipos del dominio.
- Exponer operaciones cliente y administrativas.
- Subir adjuntos mediante URL firmada.
- Abrir adjuntos mediante URL temporal.

La UI no contiene `supabase.from(...)`.

## 6. `support-api`

Archivo:

`supabase/functions/support-api/index.ts`

### 6.1 CORS

La función responde `OPTIONS` con HTTP 200 y cabeceras:

- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Headers: authorization, x-client-info, apikey, content-type`
- `Access-Control-Allow-Methods: POST, OPTIONS`

Esto resolvió el fallo de preflight observado desde el dominio de Cloudflare.

### 6.2 Acciones de cliente

| Acción | Propósito |
|---|---|
| `get_help_center` | Devuelve configuración (`faqs_enabled`/`videos_enabled`), contenido publicado permitido y canal WhatsApp resuelto |
| `record_help_event` | Registra un evento permitido con metadata saneada |
| `submit_support_request` | Crea ticket, actividad, evento y notificación por correo |
| `list_my_tickets` | Lista los tickets del usuario (o de toda la organización si es `company_owner`/`company_admin`) |
| `get_my_ticket` | Detalle de un ticket propio, con solo las actualizaciones `is_internal=false`; filtro compuesto por `id` + `organization_id` |
| `reply_to_ticket` | El cliente responde; reabre el ticket si estaba `resolved`/`closed` e incrementa `reopened_count` |
| `create_my_ticket_attachment_upload` / `register_my_ticket_attachment` | Sube y registra un adjunto propio |
| `get_my_attachment_url` | URL firmada temporal de un adjunto propio |

`get_help_center` solo devuelve `published` y filtra `audience_roles`. Con `faqs_enabled`/`videos_enabled` apagados devuelve la configuración necesaria para que la página muestre los mockups correspondientes y mantenga soporte disponible.

### 6.3 Acciones administrativas

| Acción | Propósito |
|---|---|
| `admin_get_support_workspace` | Carga configuración, contenido, tickets, canales, actividad, adjuntos y métricas |
| `admin_update_help_settings` | Cambia interruptor, mínimo de videos y correo |
| `admin_save_help_video` | Crea o actualiza un video |
| `admin_save_help_faq` | Crea o actualiza una FAQ |
| `admin_save_support_channel` | Crea o actualiza un canal |
| `admin_create_support_ticket` | Crea ticket interno |
| `admin_update_support_ticket` | Actualiza estado, prioridad, responsable y clasificación |
| `admin_add_ticket_note` | Agrega nota al historial |
| `admin_create_attachment_upload` | Genera ruta y token de carga |
| `admin_register_ticket_attachment` | Registra el archivo cargado |
| `admin_get_attachment_url` | Genera URL firmada temporal |
| `admin_reply_ticket` | Responde al cliente (`is_internal=false`), marca la primera respuesta, pasa el ticket a `waiting_customer` y notifica por correo — distinta de `admin_add_ticket_note` (nota interna) |
| `support_sla_sweep` | Invocada por el cron cada 30 min con JWT de `service_role`, **antes** de `getAuthProfile`; aplica recordatorio (2 días hábiles) y cierre administrativo (5 días hábiles) |

Todas las acciones `admin_*` requieren `platform_admin`.

## 7. Flujo de soporte por correo

```mermaid
sequenceDiagram
    participant U as Usuario
    participant UI as /ayuda
    participant API as support-api
    participant DB as PostgreSQL
    participant E as Amazon SES
    participant A as Equipo Simplia

    U->>UI: Envía módulo, urgencia y problema
    UI->>API: submit_support_request
    API->>DB: Crea ticket SUP
    API->>DB: Registra actividad
    API->>DB: Registra evento sin texto libre
    API->>E: Intenta enviar notificación
    E-->>A: Correo con contexto del ticket
    API-->>UI: ticket_number + email_sent
    UI-->>U: Confirmación con código SUP
```

### 7.1 Validación

- Módulo debe pertenecer al catálogo permitido.
- Urgencia: Baja, Media, Alta o Crítica.
- Descripción mínima: 8 caracteres.
- Descripción máxima: 4.000 caracteres.
- Usuario debe tener organización activa.

### 7.2 Prioridad

| Urgencia cliente | Prioridad interna |
|---|---|
| Crítica | P0 |
| Alta | P1 |
| Media | P2 |
| Baja | P3 |

### 7.3 Garantía de registro

El ticket se crea antes de enviar el correo. Si el correo falla:

- La solicitud no se pierde.
- La API conserva el ticket.
- Se agrega una nota interna con el error.
- La respuesta incluye `email_sent: false`.
- La UI confirma el código del ticket porque el caso sí quedó registrado.

### 7.4 Destino

El destino se resuelve desde un canal `email` activo. El valor vigente es:

`justin.gomezcoello@simpliaconsulting.com`

Existe un fallback equivalente en la función para evitar perder notificaciones por ausencia accidental de configuración. El dato no se muestra en la interfaz cliente.

## 8. Modelo de datos

Migraciones:

- `supabase/migrations/20260722120000_help_center_support.sql`
- `supabase/migrations/20260723120000_help_center_email_support.sql`
- `supabase/migrations/20260729150000_support_phase2.sql` — pausa/recordatorio/cierre, adjuntos visibles al cliente, `support_sla_automation`
- `supabase/migrations/20260729180000_help_center_faqs_toggle.sql` — `faqs_enabled`/`videos_enabled`, categorías `zero_data`/`sql`, publicación de las 23 FAQs

| Tabla | Propósito |
|---|---|
| `help_center_settings` | Interruptores (`faqs_enabled`/`videos_enabled`), mínimo de videos y correo general |
| `help_videos` | Catálogo global de videos, URL, roles, orden y estado |
| `help_faq_items` | FAQs, categoría, roles, video relacionado y estado |
| `help_center_events` | Telemetría de autoservicio |
| `support_channels` | Canales globales o por organización, incluido `whatsapp_group` por empresa |
| `support_tickets` | Fuente de verdad de casos; `paused_at`/`paused_business_minutes`, `reopened_count`, `closure_reason` |
| `support_ticket_updates` | Historial de actividad; `is_internal` distingue nota interna de respuesta al cliente |
| `support_ticket_attachments` | Metadata de adjuntos privados; `visible_to_customer` |
| `organization_billing_profile_audit` | Auditoría de cambios fiscales |

Bucket privado:

`support-attachments`

Límite: 10 MB. Tipos permitidos: PNG, JPEG, WebP, PDF y MP4.

## 9. Estados y publicación

### 9.1 Contenido

- `draft`: revisión interna.
- `published`: visible para clientes permitidos.
- `future`: guion o tema pendiente de pantalla final.
- `archived`: retirado.

### 9.2 Barrera global

Dos interruptores independientes desde el 29 de julio de 2026. `admin_update_help_settings` no permite activar `videos_enabled` si:

- Hay menos de `minimum_published_videos` videos publicados (mínimo 12).
- Algún video contado no tiene URL válida (Loom o R2).

No permite activar `faqs_enabled` si falta cobertura mínima: menos de 2 FAQs `published` en cualquiera de las 6 categorías exigidas por C08 (`start`, `dashboard`, `zero_data`, `sql`, `billing`, `support`) — `HELP_FAQ_MINIMUM_CATEGORIES` en `support-api`. A la fecha de este documento, `faqs_enabled=true` y `videos_enabled=false`.

### 9.3 URLs de video

Se acepta HTTPS de `videos.simpliaconsulting.com` (R2) o de Loom con ruta `/share/` o `/embed/`: `src/domain/support/helpVideoUrl.ts` ↔ `_shared/help-video-url.ts`. La UI reproduce R2 con `<video>` y convierte `/share/` a `/embed/` para Loom.

## 10. RBAC y aislamiento

- Todos los usuarios autenticados con organización pueden abrir Ayuda.
- Videos y FAQs se filtran por `audience_roles`.
- Facturación y Equipo solo aparecen a perfiles de administración de la empresa.
- El workspace interno de soporte exige `platform_admin`.
- Las tablas tienen RLS activada y no se otorga lectura directa a `authenticated`.
- La Edge Function usa `service_role` después de autenticar y autorizar cada acción.
- Los tickets están asociados a `organization_id`.
- Los adjuntos viven en un bucket privado.

## 11. Telemetría y privacidad

Eventos permitidos:

- `help_center_viewed`
- `tutorial_video_clicked`
- `faq_category_opened`
- `faq_item_opened`
- `support_contact_clicked`

La metadata se sanea y no incluye la descripción libre. El texto del problema se guarda exclusivamente en el ticket protegido, donde es necesario para atender el caso.

## 12. Portal interno

Archivos:

- `src/features/admin/ui/support/SupportTab.tsx`
- `src/features/admin/ui/support/SupportOverview.tsx`
- `src/features/admin/ui/support/SupportTicketsPanel.tsx`
- `src/features/admin/ui/support/SupportChannelsPanel.tsx`
- `src/features/admin/ui/support/HelpContentPanel.tsx`

Subsecciones:

| Subvista | Funciones |
|---|---|
| Resumen | Abiertos, vencidos, críticos, resueltos, tiempos y eventos |
| Tickets | Crear, filtrar, asignar, cambiar estado, notas, adjuntos y cierre |
| Canales | Administrar destino global o por empresa |
| Contenido | Videos, FAQs, estados, URLs, roles, orden e interruptor |

El cierre permite marcar el caso como candidato a FAQ, video, bug o mejora.

## 13. SLA

Ventana hábil: lunes a viernes, 09:00 a 18:00, zona `America/Guayaquil` (1 día hábil = 9 horas).

| Prioridad | Primera respuesta | Resolución |
|---|---|---|
| P0 | 1 hora hábil | 4 horas hábiles |
| P1 | 4 horas hábiles | 9 horas hábiles |
| P2 | 9 horas hábiles | 27 horas hábiles |
| P3 | 18 horas hábiles | 45 horas hábiles |

Corregido el 29 de julio de 2026: antes, P0 tenía `resolutionHours=0` (vencía en el instante de creación) y P2/P3 vencían antes de lo debido. El reloj se pausa en `waiting_customer` y se reanuda al responder el cliente; recordatorio a los 2 días hábiles sin respuesta, cierre administrativo reabrible a los 5 días hábiles. Cron `support_sla_sweep` cada 30 minutos. Detalle completo en `OPERACION_SOPORTE_SLA_Y_CANALES.md`.

## 14. Despliegue verificado

| Elemento | Estado |
|---|---|
| Migración base | Aplicada en producción |
| Migración de soporte por correo | Aplicada en producción |
| Migración de soporte Fase 2 (pausas/adjuntos visibles) | Aplicada en producción (29/07/2026) |
| Migración de interruptores FAQs/videos | Aplicada en producción (29/07/2026) |
| `support-api` | Con acciones de cliente (`list_my_tickets`, `reply_to_ticket`, etc.) y cron `support_sla_sweep` |
| CORS `OPTIONS` | Corregido |
| Frontend Cloudflare | Desplegado |
| Videos | 20 registros `draft` |
| FAQs | 23 registros `published` |
| Interruptor de FAQs | Activo |
| Interruptor de videos | Desactivado |
| Canal email | Activo |
| Canales WhatsApp | Por empresa, capacidad desplegada; ningún negocio real con grupo cargado aún |

## 15. Pruebas ejecutadas

- `npm run check`: aprobado.
- TypeScript: aprobado.
- Tests unitarios: aprobados.
- Build de producción: aprobado.
- Preflight CORS contra `support-api`: corregido.
- Carga de `/ayuda` desde el dominio productivo: verificada.
- Sidebar visible: verificado.
- Mockups de Videos y FAQ: verificados.
- Formulario y copy sin información interna: revisados.

No se envió una solicitud real al correo productivo durante la prueba final para evitar generar un ticket y correo artificial. Ese punto debe ejecutarse como prueba controlada antes del lanzamiento editorial.

## 16. Riesgos y controles

| Riesgo | Control |
|---|---|
| Publicar contenido sin aprobar | Estados `draft` y barrera global |
| Exponer información interna | Política de copy y revisión de UI |
| Perder una solicitud por fallo de correo | Ticket se crea antes del envío |
| Mezclar organizaciones | `organization_id`, autorización y RLS cerrada |
| URL de video inválida | Lista de hosts permitidos en backend |
| Filtrar contenido incorrecto por rol | `audience_roles` en API |
| Guardar problema en telemetría | Metadata saneada |
| Adjuntos públicos | Bucket privado y URL firmada |
| Canal temporal hardcodeado en UI | Destino administrable en base de datos |

## 17. Archivos principales

```text
src/
├── app/AppRouter.tsx
├── components/CustomerAppShell.tsx
├── components/ProtectedRoute.tsx
├── domain/support/
│   ├── supportRules.ts
│   └── types.ts
├── features/help-center/ui/HelpCenterPage.tsx
├── features/admin/ui/support/
│   ├── HelpContentPanel.tsx
│   ├── SupportChannelsPanel.tsx
│   ├── SupportOverview.tsx
│   ├── SupportTab.tsx
│   └── SupportTicketsPanel.tsx
└── infrastructure/supabase/SupportClient.ts

supabase/
├── functions/support-api/index.ts
└── migrations/
    ├── 20260722120000_help_center_support.sql
    └── 20260723120000_help_center_email_support.sql
```

## 18. Pendiente técnico antes de activar Videos guía

- Ejecutar prueba controlada de ticket y correo real (con el correo productivo).
- Revisar que el destinatario configurado sea correcto.
- Poblar el canal `whatsapp_group` de cada negocio real activo.
- Replicar en `support-api` la validación de la UI que impide resolver o cerrar sin nota de resolución (sigue pendiente; no se tocó en la revisión del 29/07/2026).
- Regrabar o retirar los videos 3 a 6.
- Probar roles y responsive con contenido real publicado en un entorno controlado.
- Confirmar telemetría y métricas en `/admin`.
- Como mejora posterior, añadir alerta específica de P0/P1 sin responsable o próximos a vencer.
- Como mejora posterior, agregar métricas agregadas por organización, módulo y categoría.

Ya cerrado (no repetir): cobertura mínima de FAQs por categoría, interruptor de FAQs, jerga "BRE" en textos y ruta.

## 19. Correos de soporte Brand V2

Las ocho variantes activas (`SUP-CUSTOMER-*` y `SUP-INTERNAL-*`) comparten el renderer Brand V2,
mantienen el código `SUP-XXXXXX`, el canal configurado, las reglas de fallback y la idempotencia del
evento. Sus asuntos, cuerpos, audiencia, CTA y evidencias se administran en
`docs/email/email-catalog.json` y el Manual Integral de Comunicaciones. Las capturas versionadas son
renders QA sintéticos; solo deben marcarse como recibidas cuando el manifiesto contenga hash y fechas
obtenidos desde una bandeja QA dedicada.
