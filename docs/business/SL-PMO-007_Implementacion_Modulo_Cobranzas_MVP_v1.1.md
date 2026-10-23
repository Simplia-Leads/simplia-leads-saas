# SimpliaLeads · Implementación del módulo de Cobranzas MVP

| Campo | Detalle |
|---|---|
| Código | SL-PMO-007 |
| Versión | 1.1 |
| Fecha | 25 de julio de 2026 |
| Estado | Implementado en repositorio; despliegue gradual pendiente |
| Fuente canónica | Este archivo Markdown |
| Producto | SimpliaLeads |
| Zona operativa | `America/Guayaquil` |
| Perfiles | Cliente propietario/administrador; Simplia Finanzas, Operaciones y `platform_admin` |
| Rieles | Transferencia operativa; PayPhone mensual preparado pero desactivado; tokenización no autorizada |

> Principio rector: comunicar y auditar automáticamente, suspender solo por reglas
> explícitas y reversibles, y no ejecutar un cobro de tarjeta que no haya superado
> consentimiento, infraestructura y confirmación server-side.

## 1. Alcance y objetivo

Este documento consolida la especificación funcional, técnica y operativa del ciclo de
cobranzas recurrentes de SimpliaLeads. Reemplaza la versión 1.0 recibida y refleja la
arquitectura real del repositorio:

- React/TypeScript para `/facturacion` y `/admin`.
- Supabase Postgres, RLS, Storage privado, `pg_cron` y Edge Functions.
- Resend para salida, entregabilidad y recepción de correo.
- PayPhone para pago inicial y, solo después de sus compuertas, pago mensual.
- n8n externo para el bot; el repositorio expone el gate de suscripción, pero la edición
  de los workflows se despliega por separado.

El MVP cubre avisos preventivos, cobranza por transferencia, carga web e inbound de
comprobantes, revisión humana, suspensión/reactivación, observabilidad y preparación
segura de PayPhone. Pagos parciales, saldos a favor, distribución entre períodos,
cancelación automática y eliminación de datos quedan fuera.

## 2. Política oficial v2

Los tiempos financieros son días calendario en `America/Guayaquil`. El envío programado
se evalúa a las 08:00 locales.

| Momento | Transferencia | Tarjeta tokenizada, cuando se habilite |
|---|---|---|
| D-7 | Aviso con valor estimado y fecha de corte (`COB-01`) | Aviso de próximo débito estimado |
| D-3 | Recordatorio preventivo (`COB-02`) | Recordatorio preventivo |
| D-1 | Último preventivo actualizado (`COB-03`) | Aviso final previo al débito |
| D0 | Monto definitivo, banco y comprobante (`COB-04`) | Primer intento |
| D+1 | Recordatorio; suscripción `past_due` (`COB-05`) | Reintento solo para rechazo blando |
| D+3 | Segundo recordatorio (`COB-06`) | Segundo reintento blando |
| D+5 | Aviso final antes de suspensión (`COB-07`) | Último reintento blando |
| D+8 | Suspensión por cobranza (`COB-08`) | Igual |
| D+15 | Caso interno de seguimiento | Igual |
| D+30 | Revisión manual de posible cancelación | Igual |

Reglas invariantes:

1. El período impago más antiguo gobierna el estado de la suscripción.
2. El correo consolida todos los períodos pendientes para no duplicar mensajes.
3. D-7/D-3/D-1 son estimaciones con fecha de corte; D0 usa exclusivamente el snapshot
   definitivo de `organization_billing_periods`.
4. `paid`, `waived` o comprobante aprobado detienen outbox, holds e intentos futuros.
5. Un hold vigente impide correo, reintento y suspensión sin reiniciar el calendario.
6. D+8 no elimina datos ni cancela la cuenta.
7. D+30 abre una decisión humana urgente y envía alerta interna; nunca cancela ni borra
   automáticamente.
8. Cada pago liquida un período completo.

### 2.1 Clasificación de rechazos de tarjeta

| Clase | Ejemplos | Tratamiento |
|---|---|---|
| `soft` | Fondos insuficientes, banco temporalmente fuera de línea, timeout confirmado | D+1, D+3 y D+5 |
| `hard` | Tarjeta robada, expirada, inválida, alerta de seguridad | No reintentar; solicitar otro medio |
| `unknown` | Código sin clasificación o confirmación ambigua | No reintentar; caso interno |

El navegador nunca decide que un pago fue exitoso. La aprobación requiere Confirm
server-side directo desde PayPhone.

## 3. Modelo de datos y motor

La migración canónica es
`supabase/migrations/20260725160000_recurring_dunning_v2.sql`.

| Objeto | Responsabilidad |
|---|---|
| `billing_settings.recurring_dunning` | Política v2, zona, cadencia y ventanas |
| `billing_settings.billing_collection_features` | Kill switches independientes y simulación |
| `organization_billing_periods.dunning_policy_version` | Congela v1/v2 por ciclo |
| `billing_notification_deliveries` | Outbox, auditoría, entregabilidad e idempotencia |
| `billing_inbound_messages` | Deduplicación y trazabilidad de correo recibido |
| `billing_dunning_holds` | Pausas por comprobante, información, corrección o administración |
| `billing_collection_cases` | Casos D+15/D+30, destinatario faltante o entrega fallida |
| `billing_collection_case_notes` | Notas internas auditables |
| `billing_charge_attempts` | Intentos PayPhone, clasificación y referencias sin datos de tarjeta |

`organization_billing_periods.reminders_sent` queda como dato legacy. No participa en la
idempotencia v2.

### 3.1 Atomicidad e idempotencia

- `enqueue_billing_dunning_events()` decide el evento y hace `INSERT ... ON CONFLICT`.
- La unicidad por organización, ciclo, evento y destinatario bloquea duplicados.
- Cada fila tiene una `idempotency_key` durable, independiente de la ventana de 24 horas
  del proveedor.
- `claim_billing_notification_deliveries()` reclama lotes con `FOR UPDATE SKIP LOCKED`.
- Un claim abandonado vuelve a `failed` después de 15 minutos.
- El dispatcher revalida período, hold, suscripción y renovación justo antes del envío.
- Aprobaciones y documentos fiscales tienen índices de unicidad financiera.

### 3.2 Compatibilidad de despliegue

Al aplicar la migración, todos los períodos ya existentes quedan con
`dunning_policy_version=1`; los nuevos toman v2. Si `suspension_v2_enabled=false`, incluso
un período v2 conserva temporalmente los umbrales legacy. Esto evita suspensiones
retroactivas durante el rollout.

## 4. Correo y plantillas

### 4.1 Identidad

| Uso | Valor |
|---|---|
| Nombre visible | `SimpliaLeads Facturación` |
| Remitente | `facturacion@notificaciones.simpliaconsulting.com` |
| Atención humana | `facturacion@simpliaconsulting.com` |
| Respuesta por período | `pago+<token-opaco>@recepcion.simpliaconsulting.com` |

El subdominio de salida debe validarse con SPF, DKIM y DMARC. El subdominio de recepción
usa MX independiente y no modifica el correo raíz de Google Workspace.

### 4.2 Catálogo versionado

| Código | Evento |
|---|---|
| COB-01 | Preventivo D-7 |
| COB-02 | Preventivo D-3 |
| COB-03 | Preventivo D-1 |
| COB-04 | Vencimiento D0 o resultado de intento |
| COB-05 | Gestión D+1 |
| COB-06 | Gestión D+3 |
| COB-07 | Gestión D+5 |
| COB-08 | Suspensión D+8 |
| COB-09 | Comprobante recibido |
| COB-10 | Información adicional requerida |
| COB-11 | Comprobante rechazado |
| COB-12 | Pago confirmado |
| COB-13 | Pago confirmado y servicio reactivado |

Las plantillas viven en `supabase/functions/_shared/billing-emails.ts`; reutilizan la
identidad navy/ámbar de SimpliaLeads. La variante de rechazo duro no promete otro
intento y solicita cambiar el medio.

### 4.2.1 Alertas internas de Simplia

Además de los correos al cliente, `payments-onboarding-api` y `send-billing-reminders`
notifican internamente a los destinatarios de `billing_settings.admin_notification_email`
(`email` y/o `emails`) en estos momentos:

- comprobante inicial recibido y enviado a revisión;
- comprobante recurrente recibido y enviado a revisión;
- pago inicial confirmado por admin o por PayPhone confirmado server-side;
- pago recurrente confirmado por admin o por PayPhone confirmado server-side;
- caso interno D+15 (`escalation_d15`);
- caso interno D+30 (`cancellation_review_d30`).

Las alertas internas son `best-effort`: una falla de Resend no revierte ni bloquea una
aprobación de pago. PayPhone sólo dispara alerta de pago confirmado cuando el Confirm
server-side aprueba; rechazos, cancelaciones, intents expirados o pagos no verificables no
se anuncian como dinero recibido. Los casos D+15/D+30 se marcan en
`billing_collection_cases.metadata.internal_alert_sent_at` para evitar repetir el aviso en
cada corrida del cron.

### 4.3 Entregabilidad

`sendResendEmail` admite `replyTo`, tags, encabezados e idempotency key, y devuelve el ID
tipado de Resend. `billing-email-webhook` verifica el body crudo con los encabezados
Svix antes de procesar:

- `email.sent`
- `email.delivered`
- `email.delivery_delayed`
- `email.bounced`
- `email.complained`
- `email.failed`
- `email.received`

Un rebote intenta el correo alternativo del `company_owner`; si no existe, crea caso
urgente. Un rebote no cambia la fecha de vencimiento.

Referencias operativas:

- [Idempotency keys de Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)
- [Verificación de webhooks](https://resend.com/docs/webhooks/verify-webhooks-requests)
- [Eventos de webhook](https://resend.com/docs/webhooks/event-types)
- [Recepción de correos](https://resend.com/docs/knowledge-base/how-can-i-receive-emails-with-resend)

## 5. Comprobantes por portal y correo

Ambas rutas crean o reutilizan un `payment_intent` recurrente y terminan en la misma
revisión de `/admin`:

```text
/facturacion o email.received
        ↓
payment_intent + payment_proofs (bucket privado)
        ↓
pending_review + hold proof_pending + COB-09
        ↓
approve | requires_information | reject
        ↓
COB-12/13 | COB-10 (48 h) | COB-11 (24 h)
```

Validaciones:

- Hasta 5 archivos.
- PNG, JPEG o PDF.
- 10 MB por archivo y 20 MB totales.
- Extensión/MIME y firma binaria real.
- Deduplicación por evento, `Message-ID` y hash de contenido.
- El token de respuesta es HMAC, de un solo propósito, se guarda solo como hash y vence
  60 días después del ciclo.
- Una dirección inválida queda en cuarentena.
- Un correo sin adjunto recibe instrucciones y no abre revisión.
- Un procesamiento inbound fallido queda `error` y puede reanudarse con el mismo evento.

Recibir un archivo después de la suspensión no reactiva. La aprobación sí reactiva, pero
solo si la suspensión fue creada por el motor (`metadata.billing_dunning=true`).

El SLA humano es un día laborable. `requires_information` concede 48 horas y un rechazo
24 horas para corregir. Al vencer se retoma la etapa real; el calendario no vuelve a D0.

## 6. Experiencia de cliente y administración

### 6.1 `/facturacion`

La página muestra:

- banner persistente para próxima renovación, mora o suspensión;
- monto estimado con corte y monto definitivo de cada período;
- saldo pendiente consolidado;
- datos bancarios;
- carga múltiple de comprobantes;
- estado de revisión y hold;
- línea de tiempo de comunicaciones;
- PayPhone solo cuando el flag mensual esté habilitado.

`/facturacion` y `/ayuda` permanecen accesibles durante suspensión. Las rutas operativas
del dashboard continúan protegidas por `ProtectedRoute`.

### 6.2 `/admin`

- Activaciones solicita `origin=initial`; nunca muestra recurrentes.
- Facturas conserva una fila por período y enlaza su intento/comprobante vigente.
- `PaymentReviewDialog` adapta contexto inicial/recurrente y muestra comunicaciones,
  entregabilidad, holds e intentos.
- Pausa y reanudación exigen motivo; una pausa administrativa vence en máximo 30 días.
- La cola de casos muestra D+15/D+30, entrega fallida y destinatario faltante; permite
  tomar, anotar, resolver o descartar.
- Conciliar `paid` o `waived` libera holds, suprime avisos, cancela intentos y ejecuta la
  reconciliación de suscripción.

## 7. Suspensión de automatizaciones

D+8 suspende el acceso operativo, no la conservación de datos:

| Componente | Durante suspensión |
|---|---|
| Dashboard cliente | Bloqueado |
| Facturación y Ayuda | Disponibles |
| Bot y follow-ups n8n | Detenidos |
| Meta CAPI originado por bot | Detenido |
| Reportes programados | Detenidos |
| Mensajes entrantes Chatwoot | Se reciben y conservan |
| Historial | Se conserva |
| Acceso `platform_admin` | Disponible |

`send-scheduled-reports` consulta la suscripción antes de generar o enviar.
`can_run_organization_automation()` es el gate de base para ambos workflows n8n.
La modificación externa exacta y su smoke test están en `N8N_WORKFLOW.md`.

## 8. PayPhone por compuertas

### Fase 1 — vigente

Transferencia y comprobante web están implementados. Inbound queda detrás de flag y
requiere DNS/webhook. No hay débito automático.

### Fase 2 — botón mensual no tokenizado

El backend expone `prepare_recurring_payphone_payment` y
`confirm_recurring_payphone_payment`, pero
`payphone_single_charge_enabled=false`. Solo se habilita después de:

1. proxy/VPS ecuatoriano productivo;
2. credenciales productivas;
3. transacción real de bajo monto;
4. Confirm obtenido directamente por el servidor;
5. conciliación idempotente navegador/webhook verificada.

### Fase 3 — tokenización y cobro automático

`payphone_tokenized_enabled=false` hasta cumplir todo:

- autorización formal de tokenización;
- consentimiento explícito, versionado y auditable;
- `ctoken` cifrado en Vault; UI solo marca y últimos cuatro;
- proxy/VPS productivo;
- smoke real aprobado;
- catálogo de códigos clasificado `soft|hard|unknown`.

Solo entonces se habilitan D0 y D+1/D+3/D+5 para fallos blandos. Pago, exoneración,
comprobante en revisión, cancelación o rechazo duro cancelan intentos futuros.

Referencia: [tokenización PayPhone](https://docs.payphone.app/tokenizacion) y
[catálogo de errores](https://docs.payphone.app/catalogo-de-errores).

## 9. Seguridad y aislamiento

- Ningún PAN, CVV o token de tarjeta se guarda en las tablas de intentos.
- Los comprobantes viven en bucket privado y se leen con URL firmada.
- RLS limita comunicaciones, holds e intentos a `company_owner`/`company_admin` de la
  organización; inbound y casos internos son `platform_admin`.
- Las escrituras financieras del admin ocurren por Edge Function con `service_role`.
- La firma del webhook se valida antes de parsear efectos.
- Los tokens de respuesta no contienen organización ni período.
- Los secretos se configuran en Supabase; no se copian a código, migraciones o docs.

El token de gestión de Supabase compartido durante el diseño se considera comprometido:
debe revocarse y rotarse antes de cualquier despliegue. Esta implementación no lo usa.

## 10. Feature flags y despliegue

**Estado productivo (2026-10-23).** Se completaron las compuertas de correo, outbox,
heartbeats, acceso durante suspensión y corte de automatizaciones n8n. La migración
`20261023180000_enable_billing_collections_automation.sql` habilita recordatorios/mora/
suspensión (`notifications_enabled=true`, `suspension_v2_enabled=true`, `dry_run=false`).
La activación se hizo después de un dry-run productivo con cero candidatos y cero períodos
pendientes, por lo que no provocó envíos ni suspensiones retroactivas. Inbound por correo,
PayPhone recurrente y tokenización siguen apagados porque dependen de infraestructura externa.

Valor inicial:

```json
{
  "notifications_enabled": false,
  "suspension_v2_enabled": false,
  "inbound_proof_enabled": false,
  "payphone_single_charge_enabled": false,
  "payphone_tokenized_enabled": false,
  "dry_run": true
}
```

Orden:

1. Rotar el token de gestión expuesto.
2. Aplicar migración con flags apagados.
3. Desplegar `send-billing-reminders`, `billing-email-webhook`,
   `payments-onboarding-api`, `organization-integrations-api` y
   `send-scheduled-reports`.
4. Configurar `RESEND_API_KEY`, `BILLING_FROM_EMAIL`, `BILLING_REPLY_DOMAIN`,
   `BILLING_REPLY_TOKEN_SECRET`, `RESEND_WEBHOOK_SECRET` y `APP_BASE_URL`.
5. Validar SPF/DKIM/DMARC, MX y firma con una organización interna.
6. Ejecutar dry-run y revisar candidatos.
7. Activar salida; después inbound.
8. Aplicar v2 solo a ciclos nuevos y observar siete días.
9. Desplegar/validar el gate de ambos workflows n8n.
10. Activar suspensión v2.
11. Mantener PayPhone apagado hasta superar sus compuertas.

## 11. Pruebas y observabilidad

Cobertura mínima:

- matriz D-7/D-3/D-1/D0/D+1/D+3/D+5/D+8/D+15/D+30;
- límites UTC/Ecuador, `paid`, `waived`, hold y múltiples períodos;
- estimado frente a definitivo;
- rechazo soft/hard/unknown y éxito tardío;
- webhooks duplicados y concurrencia;
- portal/inbound, adjuntos inválidos, token vencido, reenvío y hash duplicado;
- información, rechazo, aprobación y reactivación;
- suspensión manual protegida;
- outbox/cron/Resend idempotentes;
- rebote, queja y fallback;
- RLS entre dos organizaciones;
- navegación suspendida y automatizaciones detenidas;
- `npm run check`, validación SQL/RPC y E2E de transferencia.

Métricas:

- edad y profundidad de outbox;
- envíos fallidos, rebotes y quejas;
- comprobantes sin revisar >1 día laborable;
- cuentas próximas a D+8;
- intentos PayPhone por clase;
- reactivación >5 minutos;
- casos D+15/D+30 abiertos.

## 12. Changelog frente al documento recibido v1.0

| Tema | v1.0 recibida | v1.1 canónica |
|---|---|---|
| Cadencia | D-5/D-1; suspensión D+1 | D-7/D-3/D-1; suspensión D+8 |
| Reintentos | 2 dentro de 24 h | D+1/D+3/D+5 solo soft |
| Estados | Estados conceptuales separados | `active → past_due → suspended`; comunicación en outbox |
| Remitente | `soporte@...` | Identidad dedicada de Facturación |
| Comprobantes | Portal/correo como requisito | Ambas rutas unificadas e implementadas |
| Límites | No consolidados | 5 × 10 MB, 20 MB total y magic bytes |
| Entregabilidad | Fase 2 | Webhook firmado, rebote/fallback y auditoría |
| Suspensión | Corte general | Preserva Ayuda, Facturación, Chatwoot e historial |
| Cancelación | Revisión futura | Caso manual D+30; nunca automática |
| PayPhone | Tokenización descrita como próxima | Separada por flags y compuertas no cumplidas |
| Idempotencia | No especificada | Outbox, `SKIP LOCKED`, claves y unicidad financiera |
| Arquitectura | Documento agnóstico | Mapea tablas, funciones, UI y n8n reales |

## 13. Estado de cierre

Código y documentación están listos para validación local y revisión de migración. No se
considera “producción activa” hasta completar DNS/Resend, rotación del token, despliegue
Supabase, dry-run, piloto interno y edición verificada de n8n. PayPhone recurrente
automático permanece explícitamente fuera del estado habilitado.
