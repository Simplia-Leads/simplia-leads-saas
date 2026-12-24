# Monitoreo de proveedores e incidentes en SimpliaLeads

**Manual funcional, técnico y operativo**

Versión: 1.0

Fecha: 29 de julio de 2026

Estado: implementado y desplegado en producción

Propietario funcional: Operaciones de Simplia Consulting

Proveedor incorporado en esta fase: Chatwoot Cloud

---

## 1. Propósito del documento

Este manual explica de inicio a fin cómo SimpliaLeads vigila el estado de un
proveedor externo, cómo convierte esa información en una señal operativa útil,
cómo alerta al equipo técnico y cómo permite comunicar una afectación a clientes
sin exponer detalles internos.

Está escrito para cuatro perfiles:

- Una persona no técnica que necesita entender qué significa “Degradado”.
- Un administrador de SimpliaLeads que atiende un incidente.
- Un desarrollador que mantiene o amplía el módulo.
- Un operador de plataforma que despliega, verifica o recupera el servicio.

El documento cubre la implementación real de Chatwoot. La arquitectura queda
preparada para incorporar Supabase, n8n, Resend, Meta o PayPhone, pero esos
adaptadores no forman parte de esta entrega.

## 2. Problema que resuelve

SimpliaLeads depende de Chatwoot para operar conversaciones y canales. Una
incidencia global de Chatwoot puede causar fallos en WhatsApp, Instagram o
Facebook Messenger aunque el Dashboard y la API sigan disponibles.

Sin este control, el equipo podía:

- atribuir a SimpliaLeads un problema que pertenece al proveedor;
- responder tarde porque nadie estaba mirando la página de estado;
- informar “todo está caído” cuando solo fallaba un canal;
- mantener un estado verde antiguo aunque el monitor ya no pudiera verificarlo;
- enviar mensajes distintos o contradictorios a clientes;
- perder evidencia de cuándo se conoció, atendió y resolvió un incidente.

El módulo convierte una fuente pública del proveedor en un proceso interno
trazable: detectar, registrar, alertar, reconocer, asignar, comunicar y cerrar.

## 3. Conceptos fundamentales

### 3.1 Estado actual frente a disponibilidad histórica

El campo `status` responde “¿cómo está el componente ahora?”. El campo
`availability` resume la disponibilidad histórica del periodo mostrado por el
proveedor.

No son equivalentes. Un canal puede mostrar `100%` histórico redondeado y estar
`degraded` en este momento. SimpliaLeads siempre calcula el semáforo actual desde
`status`; la disponibilidad se presenta solo como contexto.

### 3.2 Degradación parcial

`Degraded` no significa caída total. Significa que el servicio funciona
parcialmente: algunas operaciones pueden completarse y otras fallar, responder
con lentitud o no estar disponibles.

Ejemplo real de la entrega: Chatwoot conservó operativo el Core Platform, pero
reportó afectación por permisos de Meta en WhatsApp, Facebook Messenger e
Instagram.

### 3.3 Frescura

Un estado solo es confiable mientras exista una verificación exitosa reciente.
Si `last_success_at` tiene más de 15 minutos, SimpliaLeads muestra
**Sin verificar**, aunque el último valor guardado haya sido “Operativo”.

Esta regla evita convertir un dato viejo en una afirmación actual.

### 3.4 Incidente del proveedor y aviso al cliente

Son objetos distintos:

- El incidente es la publicación original de Chatwoot, conservada como evidencia.
- El aviso es un mensaje manual en español redactado por Simplia para sus clientes.

Resolver el incidente del proveedor no cierra automáticamente el aviso. El
administrador debe confirmar el mensaje final que verá el cliente.

## 4. Estados y traducción visual

| Código interno | Etiqueta | Significado operativo | Color |
|---|---|---|---|
| `operational` | Operativo | Todos los servicios informados funcionan normalmente. | Verde |
| `degraded` | Degradación parcial | Hay funcionamiento parcial o fallos en algunas operaciones. | Ámbar |
| `downtime` | Caído | Existe una interrupción mayor. | Rojo |
| `maintenance` | Mantenimiento | El proveedor ejecuta una ventana de mantenimiento. | Azul |
| `resolved` | Resuelto | El incidente terminó según el proveedor. | Verde |
| `unknown` | Sin verificar | No existe una verificación exitosa reciente. | Gris |

La severidad para ordenar incidentes es: `downtime`, `degraded`, `maintenance`,
`resolved`.

## 5. Experiencia de usuario

### 5.1 Portal interno

El portal `/admin` tiene un sexto módulo de primer nivel llamado **Operación**.
No vive en Planes y no se mezcla con tickets de Soporte.

La cabecera del portal muestra siempre un indicador con el estado efectivo. Al
pulsarlo se abre Operación.

La sección **Estado de servicios** muestra:

- estado global y antigüedad del dato;
- componentes agrupados por Core Platform y Channels;
- estado actual y disponibilidad histórica;
- incidentes activos antes del historial resuelto;
- línea de tiempo original;
- servicios afectados;
- hora UTC y hora de Ecuador;
- enlace a la publicación oficial;
- última ejecución exitosa;
- errores del propio monitor;
- destinatarios técnicos;
- auditoría de correos;
- actualización manual.

### 5.2 Gestión interna

Un `platform_admin` puede:

- reconocer un incidente;
- registrar una nota de impacto;
- asignarlo a otro `platform_admin`;
- activar o desactivar el monitor;
- activar o desactivar correos;
- configurar varios destinatarios;
- enviar un correo de prueba;
- publicar o cerrar un aviso para clientes.

El módulo no crea tickets de Soporte automáticamente.

### 5.3 Banner para clientes

`CustomerAppShell` consulta el aviso activo para la organización resuelta desde
la sesión. El navegador nunca envía un `organization_id` confiable para decidir
el alcance.

El aviso:

- puede cubrir todas las organizaciones o una selección;
- contiene texto manual en español;
- no menciona Chatwoot automáticamente;
- no expone componentes, notas internas ni responsables;
- conserva autor, alcance, publicación y cierre;
- puede publicar un mensaje final de resolución.

## 6. Arquitectura general

```mermaid
flowchart LR
    BS["Chatwoot / Better Stack<br/>index.json"] -->|cada 5 min| CRON["pg_cron + pg_net"]
    CRON -->|JWT service_role en Vault| EDGE["provider-status-api"]
    EDGE --> PARSER["Parser Better Stack"]
    PARSER --> DB["Postgres<br/>estado, incidentes, timeline, auditoría"]
    EDGE --> OUTBOX["Outbox de notificaciones"]
    OUTBOX --> RESEND["Resend + plantilla SimpliaLeads"]
    DB --> ADMIN["/admin → Operación"]
    DB --> NOTICE["Aviso curado"]
    NOTICE --> CUSTOMER["CustomerAppShell"]
```

### 6.1 Componentes técnicos

| Capa | Responsabilidad |
|---|---|
| Better Stack JSON | Fuente oficial de estado global, componentes, incidentes y actualizaciones. |
| `pg_cron` | Dispara el trabajo cada cinco minutos. |
| `pg_net` | Realiza el POST a la Edge Function. |
| Supabase Vault | Protege URL y JWT usados por el cron. |
| `provider-status-api` | Autoriza acciones, sincroniza, persiste, notifica y sirve vistas. |
| Postgres | Conserva estado actual, historia, trazabilidad y avisos. |
| Resend | Envía alertas internas con la plantilla existente. |
| React + TanStack Query | Presenta el estado y ejecuta acciones administrativas. |
| Cloudflare Workers Static Assets | Sirve el SPA productivo y sus deep-links. |

## 7. Fuente oficial y parser

El adaptador consume:

`https://status.chatwoot.com/index.json`

No se raspa HTML, no se interpretan colores y no se automatiza un navegador.
Better Stack documenta el JSON como una vía programática para consultar estado,
disponibilidad e incidentes.

El parser puro vive en:

`supabase/functions/provider-status-api/providerStatusModel.ts`

Responsabilidades:

- tolerar valores ausentes o desconocidos;
- normalizar estado global y de componentes;
- convertir disponibilidad expresada como ratio `0..1` o porcentaje `0..100`;
- reconstruir secciones, componentes, incidentes y relaciones;
- detectar un incidente resuelto por `aggregate_state`, incluso si `ends_at` es nulo;
- ordenar de forma estable;
- conservar `source_payload` para auditoría.

Los comunicados originales no se traducen automáticamente con IA.

## 8. Modelo de datos

Todas las tablas son globales y no tienen `organization_id`, salvo la tabla de
destinos de avisos. RLS está habilitada y `anon`/`authenticated` no reciben
acceso directo. La lectura y escritura se realiza mediante la Edge Function.

### 8.1 `provider_status_sources`

Una fila por fuente monitorizada. Guarda:

- identidad y URLs;
- estado global actual;
- habilitación del monitor y del correo;
- última consulta y última consulta exitosa;
- fallos consecutivos;
- último error;
- bandera de alerta de monitor abierta;
- fecha de bootstrap.

### 8.2 `provider_status_notification_recipients`

Lista técnica independiente de pagos, activaciones y Soporte. Permite múltiples
correos, validación, activación y desactivación.

Valor inicial:

`justin.gomezcoello@simpliaconsulting.com`

### 8.3 `provider_status_components`

Estado actual por componente: sección, nombre público, posición, disponibilidad,
estado y payload original.

La clave natural es el identificador externo de Better Stack dentro de la fuente.

### 8.4 `provider_status_incidents`

Incidentes importados con:

- identificador externo;
- título y tipo;
- estado;
- inicio y fin;
- URL oficial;
- componentes afectados;
- acuse, responsable y nota interna;
- payload original.

Los campos operativos de Simplia no se sobrescriben durante una sincronización.

### 8.5 `provider_status_updates`

Línea de tiempo inmutable. La huella incluye incidente, ID de actualización,
fecha, contenido y componentes afectados. Si Better Stack publica otro contenido
con el mismo ID, se conserva como una nueva versión; una repetición idéntica no
duplica registros.

### 8.6 `provider_status_sync_runs`

Evidencia de cada ejecución:

- origen `cron` o `manual`;
- estado `running`, `success` o `error`;
- inicio, fin y HTTP;
- error;
- contadores.

Se conserva durante 90 días. Esta tabla es la evidencia real; que `pg_cron`
despache un HTTP no demuestra que el proceso haya terminado correctamente.

### 8.7 `provider_status_notification_deliveries`

Outbox y auditoría de correo:

- clave idempotente;
- evento;
- destinatarios congelados;
- payload;
- estado;
- intentos;
- error;
- ID de Resend;
- fecha de envío.

La restricción única de `event_key` evita correos duplicados.

### 8.8 `customer_service_notices`

Aviso curado por Simplia: tipo incidente/resolución, alcance, texto, autor,
publicación y cierre.

### 8.9 `customer_service_notice_targets`

Organizaciones incluidas cuando el alcance es `selected`. La consulta del cliente
usa la organización de la sesión y nunca confía en un ID enviado por el navegador.

## 9. Sincronización e idempotencia

```mermaid
sequenceDiagram
    participant Cron as pg_cron
    participant Edge as provider-status-api
    participant JSON as Chatwoot index.json
    participant DB as Postgres
    participant Mail as Resend

    Cron->>Edge: POST action=sync + service_role JWT
    Edge->>JSON: GET index.json
    JSON-->>Edge: JSON:API
    Edge->>DB: crea sync_run running
    Edge->>DB: upsert componentes e incidentes
    Edge->>DB: inserta solo nuevas huellas de updates
    Edge->>DB: encola eventos no existentes
    Edge->>Mail: procesa outbox con Idempotency-Key
    Edge->>DB: marca sync_run success/error
```

### 9.1 Bootstrap

En la primera sincronización:

1. Se importan componentes, incidentes y actualizaciones históricas.
2. No se envían correos por cada elemento histórico.
3. Si existe un incidente activo, se crea un único `bootstrap_active`.
4. La fuente recibe `initialized_at`.
5. Las siguientes ejecuciones operan por cambios.

### 9.2 Eventos de correo

Se encola un correo por:

- incidente nuevo;
- nueva actualización;
- resolución;
- incidente activo presente durante el bootstrap;
- tercer fallo consecutivo del monitor;
- recuperación posterior;
- prueba solicitada por un administrador.

Asunto:

`[SimpliaLeads][Chatwoot][Estado] Título`

El outbox reintenta hasta tres veces y Resend recibe además una
`Idempotency-Key` derivada de `event_key`.

### 9.3 Fallos del monitor

Cada error incrementa `consecutive_failures`.

- Falla 1: se registra.
- Falla 2: se registra.
- Falla 3: se alerta una sola vez y el dato ya supera el umbral de confianza.
- Fallas posteriores: no repiten la alerta mientras siga abierta.
- Primera recuperación: se envía un correo y se reinicia el contador.

## 10. Contrato de la Edge Function

Endpoint:

`https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/provider-status-api`

| Acción | Actor | Uso |
|---|---|---|
| `sync` | Cron con JWT `service_role` del proyecto | Sincronización automática. |
| `admin_get_dashboard` | `platform_admin` | Vista completa de Operación. |
| `admin_update_settings` | `platform_admin` | Fuente, correo y destinatarios. |
| `admin_manual_sync` | `platform_admin` | Actualización bajo demanda. |
| `admin_acknowledge_incident` | `platform_admin` | Acuse y nota. |
| `admin_assign_incident` | `platform_admin` | Asignación a otro admin. |
| `admin_publish_customer_notice` | `platform_admin` | Publicación de aviso curado. |
| `admin_close_customer_notice` | `platform_admin` | Cierre y resolución opcional. |
| `admin_send_test_email` | `platform_admin` | Validación de la lista técnica. |
| `get_active_customer_notice` | Usuario autenticado | Aviso aplicable a su sesión. |

## 11. Seguridad

### 11.1 Cron

La función se mantiene con `verify_jwt=true`. El gateway de Supabase valida la
firma antes de ejecutar el código. La acción `sync` aplica una segunda
autorización:

- rol `service_role`;
- emisor moderno del proyecto o formato legacy `iss=supabase`;
- `ref` exacto del proyecto en formato legacy.

Un JWT `authenticated`, un JWT de otro proyecto y un token mal formado son
rechazados.

### 11.2 Administración

Las acciones `admin_*` resuelven el usuario desde su JWT y exigen
`user_profiles.role = platform_admin`.

Un `company_admin` no puede:

- leer el dashboard interno;
- cambiar destinatarios;
- reconocer o asignar;
- publicar avisos.

### 11.3 Clientes

La organización se toma de `current_organization_id` o del contexto de view-as
administrativo ya validado. El alcance seleccionado se comprueba en backend.

### 11.4 Base de datos

- RLS activa en todas las tablas.
- `REVOKE ALL` a `anon` y `authenticated`.
- privilegios de servicio exclusivamente para `service_role`.
- funciones de mantenimiento no ejecutables por clientes.
- secretos almacenados en Vault, nunca en el frontend.

## 12. Interfaces TypeScript

Contratos centrales:

- `ProviderAggregateStatus`
- `ProviderIncidentStatus`
- `ProviderStatusDashboard`
- `ProviderComponent`
- `ProviderIncident`
- `ProviderIncidentUpdate`
- `ProviderStatusSyncRun`
- `ProviderStatusDelivery`
- `CustomerServiceNotice`

Ubicación:

`src/features/provider-status/model/types.ts`

La infraestructura Supabase se encapsula en:

`src/infrastructure/supabase/ProviderStatusClient.ts`

Los componentes React no ejecutan `supabase.from(...)` directamente.

## 13. Archivos principales

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/20260729120000_provider_status_monitoring.sql` | Tablas, índices, triggers, seed, RLS, grants y retención. |
| `supabase/migrations/20260729121000_provider_status_cron.sql` | Función idempotente de agenda del cron. |
| `supabase/functions/provider-status-api/providerStatusModel.ts` | Parser y reglas puras. |
| `supabase/functions/provider-status-api/index.ts` | API, sync, outbox y seguridad. |
| `src/features/provider-status/model/types.ts` | Tipos, etiquetas, frescura y orden. |
| `src/infrastructure/supabase/ProviderStatusClient.ts` | Adaptador frontend. |
| `src/features/admin/ui/operations/OperationsTab.tsx` | Consola interna. |
| `src/features/provider-status/ui/CustomerServiceNoticeBanner.tsx` | Banner cliente. |
| `tests/fixtures/chatwoot-status-degraded-2026-07-29.json` | Fixture oficial congelado. |
| `tests/features/providerStatusModel.test.mjs` | Pruebas de parser, reglas y seguridad estructural. |

## 14. Configuración

### 14.1 Datos iniciales

La migración crea la fuente Chatwoot:

- página: `https://status.chatwoot.com`;
- JSON: `https://status.chatwoot.com/index.json`;
- monitor activo;
- correo activo;
- destinatario inicial solicitado.

### 14.2 Vault

Secretos:

- `chatwoot_sync_project_url`
- `cron_service_key` (la `sb_secret_…` del proyecto; la comparten todos los cron)

Nunca se documentan sus valores.

### 14.3 Resend

Reutiliza:

- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL`
- `renderSimpliaEmail`
- `sendResendEmail`

La lista del monitor es independiente de otras listas funcionales.

## 15. Procedimiento de despliegue

### 15.1 Precondiciones

- proyecto Supabase vinculado: `imfgvtcqisknzuyzhsur`;
- Wrangler 4 o superior;
- sesión Cloudflare autorizada;
- `pg_cron` y `pg_net` activos;
- secretos globales de Resend presentes;
- `npm run check` exitoso;
- revisión de cambios concurrentes.

### 15.2 Orden

1. Aplicar `20260729120000_provider_status_monitoring.sql`.
2. Aplicar `20260729121000_provider_status_cron.sql`.
3. Desplegar `provider-status-api` con `--no-verify-jwt`: el cron entra por `verifyServiceCaller` con la llave exacta.
4. Comprobar que Vault tenga `cron_service_key`: sin ella, `schedule_provider_status_cron()` falla.
5. Ejecutar `schedule_provider_status_cron()`.
6. Ejecutar el bootstrap.
7. Revisar `provider_status_sync_runs`.
8. Revisar la entrega Resend.
9. Compilar el frontend.
10. Ejecutar `wrangler deploy --dry-run`.
11. Desplegar Cloudflare.
12. Probar `/admin` y la seguridad.

### 15.3 Por qué no usar `supabase db push` a ciegas

Si el worktree contiene migraciones de otros módulos, `db push` puede desplegar
cambios fuera del alcance. Esta entrega aplicó únicamente los dos archivos del
monitor y registró sus versiones en el historial remoto.

## 16. Operación diaria

### 16.1 Al recibir un correo

1. Abrir Operación.
2. Confirmar frescura y última ejecución.
3. Leer el texto original y los servicios afectados.
4. Abrir la publicación oficial.
5. Reconocer el incidente.
6. Asignar responsable.
7. Añadir impacto interno conocido.
8. Determinar si afecta clientes reales.
9. Publicar aviso curado solo si corresponde.
10. Actualizar el aviso cuando exista información material.

### 16.2 Al resolverse

1. Confirmar `resolved` en el proveedor.
2. Verificar el correo de resolución.
3. Validar internamente los flujos de SimpliaLeads.
4. Cerrar el aviso al cliente.
5. Publicar un mensaje final si el cliente necesita confirmación.
6. Registrar aprendizaje en la nota o en un postmortem cuando aplique.

### 16.3 Si aparece “Sin verificar”

1. Revisar `last_success_at`.
2. Revisar las últimas ejecuciones.
3. Probar el JSON oficial.
4. Ejecutar actualización manual.
5. Revisar logs de la Edge Function.
6. Revisar `cron.job_run_details` y `net._http_response`.
7. Validar Vault sin mostrar secretos.
8. No anunciar “Operativo” hasta recuperar una verificación.

## 17. Consultas de diagnóstico

Estado de la fuente:

```sql
select provider_key, aggregate_status, last_success_at,
       consecutive_failures, last_error
from public.provider_status_sources;
```

Últimas ejecuciones:

```sql
select trigger_type, status, started_at, finished_at,
       http_status, error_message, counters
from public.provider_status_sync_runs
order by started_at desc
limit 20;
```

Cron:

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'provider-status-chatwoot';
```

Correos:

```sql
select event_key, event_type, status, attempts,
       last_error, resend_email_id, sent_at
from public.provider_status_notification_deliveries
order by created_at desc
limit 20;
```

## 18. Recuperación y rollback

### 18.1 Pausar sin borrar datos

Opción preferida:

- desactivar la fuente desde Operación; o
- desactivar el job en `cron.job`.

No se elimina historia.

### 18.2 Reagendar

`schedule_provider_status_cron()` elimina cualquier job previo con el mismo
nombre y crea uno nuevo. Es idempotente.

### 18.3 Rollback frontend

Cloudflare conserva versiones. Se puede volver a la versión anterior con
`wrangler rollback <VERSION_ID>`.

### 18.4 Rollback de función

Volver a desplegar una revisión anterior de `provider-status-api`. Mantener las
tablas es más seguro que borrarlas.

### 18.5 Base de datos

No eliminar tablas como primera medida. Antes:

1. desactivar cron;
2. desactivar fuente;
3. respaldar registros;
4. desplegar función compatible;
5. corregir con una migración hacia adelante.

## 19. Pruebas

Casos automatizados:

- fixture degradado real;
- estado actual distinto de disponibilidad;
- bootstrap sin correos históricos;
- incidente nuevo;
- actualización;
- resolución;
- repetición idempotente;
- contenido cambiado con el mismo incidente;
- mantenimiento;
- valores desconocidos;
- resolución con `ends_at` nulo;
- disponibilidad ratio/porcentaje;
- tercera falla y recuperación;
- frescura de 15 minutos;
- severidad y etiquetas;
- RLS estructural;
- JWT moderno y legacy de servicio;
- rechazo de usuario, proyecto ajeno y token inválido;
- uso correcto de la plantilla Resend.

QA productivo:

- sincronización bootstrap exitosa;
- segunda sincronización con cero novedades;
- cron automático exitoso;
- correo bootstrap enviado;
- JWT no privilegiado rechazado con HTTP 401;
- Edge Function activa con `verify_jwt=true`;
- deep-link `/admin` responde 200;
- asset de la versión actual presente.

## 20. Evidencia del despliegue del 29 de julio de 2026

| Control | Resultado |
|---|---|
| Proyecto Supabase | `imfgvtcqisknzuyzhsur` |
| Migraciones | `20260729120000` y `20260729121000` aplicadas |
| Edge Function | `provider-status-api`, versión 4, `ACTIVE`, `verify_jwt=true` |
| Cron | job 11, `provider-status-chatwoot`, `*/5 * * * *`, activo |
| Estado importado | `degraded` |
| Componentes | 13 |
| Incidentes | 6 |
| Actualizaciones | 24 |
| Repetición idempotente | 0 incidentes nuevos, 0 actualizaciones nuevas |
| Correo bootstrap | `sent`, Resend `c67a212e-ceda-4c7a-9d9e-6a1d115fe899` |
| Destinatario | `justin.gomezcoello@simpliaconsulting.com` |
| Cloudflare Worker | `simplia-leads-saas` |
| Versión Cloudflare | `efe299ea-a60c-44b5-8a29-31a1f347c431` |
| URL Workers | `https://simplia-leads-saas.gerencia-49f.workers.dev` |
| Smoke `/admin` | HTTP 200, SPA y asset vigente confirmados |
| Seguridad cron | JWT no privilegiado rechazado con HTTP 401 |

Horas relevantes:

- Bootstrap: 16:18 UTC / 11:18 Ecuador.
- Correo confirmado: 16:21 UTC / 11:21 Ecuador.

## 21. Extensión a otro proveedor

Para incorporar Supabase, n8n, Resend, Meta o PayPhone:

1. Crear una fila en `provider_status_sources`.
2. Implementar un adaptador que entregue el modelo normalizado.
3. Definir identificadores externos estables.
4. Mapear estados al dominio central.
5. Agregar fixture oficial.
6. Fijar reglas de bootstrap.
7. Crear cron y secreto propios.
8. Mantener la misma outbox.
9. Añadir filtros o agrupación en Operación.
10. Verificar que el estado global no oculte severidades por componente.

No se debe copiar el parser de Better Stack para un proveedor con otro contrato.
Se crea un adaptador separado y se reutiliza el dominio.

## 22. Limitaciones conocidas

- Refleja el estado oficial global, no diagnostica una cuenta concreta.
- No detecta por sí solo credenciales expiradas, webhooks propios o errores del bot.
- La traducción del comunicado no es automática.
- Los avisos a clientes son manuales.
- Esta fase no envía correo o WhatsApp automáticamente a clientes.
- La disponibilidad histórica depende de lo publicado por el proveedor.
- El frontend muestra el indicador solo después de resolver la sesión de admin.

## 23. Glosario

- **Adaptador:** pieza que traduce un contrato externo al dominio interno.
- **Bootstrap:** primera importación controlada.
- **Componente:** servicio específico, como WhatsApp o Dashboard/API.
- **Frescura:** antigüedad desde la última verificación exitosa.
- **Idempotencia:** repetir la misma operación no duplica su efecto.
- **Incidente:** evento publicado por el proveedor.
- **Outbox:** tabla que separa persistencia de eventos y envío de correo.
- **RLS:** políticas de seguridad por fila de Postgres.
- **Service role:** rol de servicio privilegiado, nunca expuesto al navegador.
- **Status page:** página pública oficial del estado de un proveedor.
- **Vault:** almacenamiento cifrado de secretos dentro de Supabase.

## 24. Referencias oficiales

- Chatwoot Status: https://status.chatwoot.com/
- JSON Chatwoot: https://status.chatwoot.com/index.json
- Better Stack, suscripciones y JSON:
  https://betterstack.com/docs/uptime/subscribing-to-status-updates/
- Supabase Cron: https://supabase.com/docs/guides/cron
- Supabase, programar Edge Functions:
  https://supabase.com/docs/guides/functions/schedule-functions
- Supabase Vault: https://supabase.com/docs/guides/database/vault
- Supabase, autorización de Edge Functions:
  https://supabase.com/docs/guides/functions/auth-headers
- Cloudflare Workers Static Assets:
  https://developers.cloudflare.com/workers/static-assets/
- Cloudflare Versions and Deployments:
  https://developers.cloudflare.com/workers/versions-and-deployments/

## 25. Supersesión visual de correos

Desde 2026-08-06 los correos `incident_new`, `incident_update`, `incident_resolved`, `monitor_failure`,
`monitor_recovered`, `bootstrap_active` y `test` usan Brand V2. La lógica del outbox, los tres intentos,
`event_key`, destinatarios, reconocimiento de incidentes y mensajes técnicos no cambian. Este manual
continúa siendo la fuente de operación del monitor; para asunto, preheader, HTML/texto y evidencia
visual vigentes se debe consultar `docs/email/email-catalog.json` y el Manual Integral de
Comunicaciones Brand V2.
