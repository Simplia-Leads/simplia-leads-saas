# SimpliaLeads · Implementación del módulo de Cobranzas MVP

| Campo | Detalle |
|---|---|
| Código | SL-PMO-007 |
| Versión | 1.2 |
| Fecha | 29 de diciembre de 2026 |
| Estado | Política v2 en producción (`suspension_v2_enabled`, avisos encendidos, sin ensayo). v1.2: «ya puedes pagar» el día del cierre, avisos con fechas, plazo a la vista, textos de cada pausa según el estado real del servicio, un pago con tarjeta no cobrado se rechaza con avisos que hablan de la tarjeta (a una tarjeta no se le pide información), y «suspendido» (pantalla y `COB-08`) solo con la suspensión hecha |
| Fuente canónica | Este archivo Markdown |
| Producto | SimpliaLeads |
| Zona operativa | `America/Guayaquil` |
| Perfiles | Cliente propietario/administrador; Simplia Finanzas, Operaciones y `platform_admin` |
| Rieles | Transferencia y tarjeta de un solo pago (Cajita de PayPhone con sesión, `payphone_box_member_enabled`); botón mensual sin sesión desactivado; tokenización no autorizada |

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
se evalúa a las 08:00 locales (`billing-send-reminders`, `0 13 * * *` UTC). El mes cierra
a las 05:10 UTC (`billing-close-due-periods`): ese día ya se puede pagar el monto final.

Los días salen de `billing_settings.recurring_dunning` (`preventive_days_before`,
`past_due_after_days`, `suspend_after_days`, `timezone`), nunca del código. La tabla usa los
valores vivos: 7/3/1, 1 y 8. La app, los correos y el plazo de cada período los calculan
con la misma función pura (`monthlyPaymentSchedule`, `src/domain/billing/` ↔ `_shared/`).

| Momento | Transferencia y tarjeta de un solo pago (vigente) | Tarjeta tokenizada, cuando se habilite |
|---|---|---|
| D-7 | Aviso con valor aproximado, fecha de cierre y desde cuándo se paga (`COB-01`) | Aviso de próximo débito estimado |
| D-3 | Igual, con los días que faltan (`COB-02`) | Recordatorio preventivo |
| D-1 | Igual, «tu mes termina mañana» (`COB-03`) | Aviso final previo al débito |
| Primera corrida después del cierre (D0, o D+1 si el mes cerró después de las 08:00) | «Ya puedes pagar»: monto final, tarjeta o transferencia y último día (`COB-04`), una sola vez | Primer intento |
| D+1 | Suscripción `past_due`. Sin correo propio: lo cubre `COB-04` | Reintento solo para rechazo blando |
| D+3 | Recordatorio con el último día (`COB-06`) | Segundo reintento blando |
| D+5 | Último aviso: último día, fecha y efecto de la suspensión (`COB-07`) | Último reintento blando |
| D+7 | Último día para pagar | Igual |
| D+8 | Suspensión por cobranza (barrido de las 00:25): el asistente deja de responder y el equipo no entra, salvo a Facturación y Ayuda. Ya suspendido, sale «Servicio suspendido» (`COB-08`) | Igual |
| D+15 | Caso interno de seguimiento | Igual |
| D+30 | Revisión manual de posible cancelación | Igual |

**Por qué «ya puedes pagar» ocupa el lugar de D+1 (2026-12-28).** El mes de un negocio cierra
a la hora en que se activó (Metrovalores, a las 14:06), y el barrido de avisos corre a las
08:00. Con la regla anterior, `COB-04` solo salía si el barrido caía el mismo día del cierre:
casi nunca. Al día siguiente salía «Tu pago lleva 1 día pendiente» sin que nadie hubiera dicho
que ya se podía pagar. Ahora, hasta D+2, la primera corrida después del cierre manda `COB-04`
una sola vez, y ninguna manda `COB-05` si ya salió `COB-04` o `COB-05` en ese ciclo
(`enqueue_billing_dunning_events`, migración `20261228150000`; espejo puro en
`recurringDunning.ts`). `COB-05` queda en el catálogo para mostrar y reintentar envíos
anteriores. La suspensión sigue en D+8.

**«Suspendido» solo con el estado real (2026-12-29, Codex en el PR #169).** La fecha de
suspensión no suspende nada: lo hace `suspend_overdue_subscriptions`, un barrido diario a las
00:25 que mira solo el período impago más antiguo y no lo toca si tiene una pausa. Facturación,
el aviso de arriba de la app y «Servicio suspendido» (`COB-08`) decían «suspendido» por la
fecha: entre las 00:00 y las 00:25 de D+8 a todo negocio atrasado, a una mensualidad más nueva
con la más antigua en revisión, y si el barrido no corría. Ahora dicen «suspendido» solo si la
suscripción está `suspended` (`periodDeadline`/`pendingPaymentBanner` miran el estado que trae
el servidor; `enqueue_billing_dunning_events`, migración `20261229090000`, manda `COB-08` solo
con la suspensión hecha y, mientras tanto, nada). Con la fecha vencida y el servicio activo,
la pantalla dice «El plazo para pagar terminó el {día}. Paga cuanto antes: el servicio se puede
suspender en cualquier momento».

**Límite conocido, sin cambio:** con `suspension_v2_enabled` apagado, la suspensión usa los días
de `recurring_dunning.legacy_policy` (5 y 15), pero Facturación y los correos siguen mostrando
los de la política v2. Nadie lee «suspendido» sin estarlo, pero el plazo mostrado sería más
corto que el real. En producción está encendido desde octubre; si se apaga, hay que enseñarle
ese interruptor a `monthlyPaymentPolicyFrom`.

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

### 2.0 Pagar por adelantado: descartado por ahora (2026-12-28)

El dueño pidió que el cobro «aparezca desde antes». Se eligió **ver antes y pagar al cierre**:
desde 7 días antes, Facturación muestra el valor aproximado, la fecha de cierre, desde cuándo
se puede pagar y hasta cuándo («Cómo funciona tu cobro mensual» y la nota del plan), pero el
pago se habilita el día del cierre, con el monto final.

Pagar antes (un saldo a favor que se descuenta al cerrar) se descartó porque cambia el cierre
del mes y los comprobantes: el monto final depende del consumo (SQLs extra) hasta el último
día, un prepago menor o mayor deja saldos que hoy no existen en `organization_billing_periods`
ni en `tax_documents`, y cada comprobante tendría que conciliar varios pagos. Si se retoma,
empieza por definir ese saldo y su comprobante, no por la pantalla.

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
| COB-01 | Preventivo, primer día de `preventive_days_before` (7) |
| COB-02 | Preventivo, segundo día (3) |
| COB-03 | Preventivo, tercer día o más cercano (1) |
| COB-04 | «Ya puedes pagar»: primera corrida después del cierre, una vez |
| COB-05 | Gestión D+1. Ya no se programa (lo reemplaza `COB-04`); se conserva para los envíos anteriores |
| COB-06 | Gestión D+3 |
| COB-07 | Último aviso D+5 |
| COB-08 | Suspensión, ya hecha (desde D+8; nunca solo por la fecha) |
| COB-09 | Comprobante recibido |
| COB-10 | Información adicional requerida |
| COB-11 | Comprobante rechazado, o pago con tarjeta no aprobado (variante de tarjeta) |
| COB-12 | Pago confirmado |
| COB-13 | Pago confirmado y servicio reactivado |

Las plantillas viven en `supabase/functions/_shared/billing-emails.ts`, con la identidad
Brand V2. **Dicen fechas, nunca «D+8»**: `COB-01`…`COB-08` calculan el cierre, desde cuándo
se paga, el último día y la suspensión con `monthlyPaymentSchedule` y la política que
`send-billing-reminders` lee de `recurring_dunning`. Ofrecen la tarjeta solo si
`payphone_box_member_enabled` está encendido. No piden responder el correo: el comprobante se
sube en Facturación (ver §5). Prueba: `tests/features/billingDunningEmailCopy.test.mjs`. La
variante de rechazo duro no promete otro intento y solicita cambiar el medio.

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

COB-10 y COB-11 piden **cargar en Facturación** un comprobante nuevo, nunca responder el correo:
`inbound_proof_enabled = false` y nadie lee el `reply-to`, así que una respuesta se perdía y la
pausa vencía igual (corregido el 2026-12-29).

Un pago con tarjeta también pasa por `pending_review` cuando el servidor no logra comprobarlo con
PayPhone («En verificación»), y deja la cobranza en pausa igual que un comprobante. **Si PayPhone no
lo cobró, Simplia lo rechaza**: sin decidirlo, la pausa no se suelta y la deuda queda congelada
(Codex, PR #171). Su rechazo manda COB-11 en la variante de tarjeta («No pudimos aprobar tu pago con
tarjeta… puedes pagarlo en Facturación, con tarjeta o por transferencia», `cardPayment`), y la pausa
de 24 horas lleva `card_payment`, así que Facturación dice «vuelve a pagar», nunca «corrige el
comprobante». **A una tarjeta no se le pide información** (Codex, PR #169): el negocio no tendría
cómo responder, porque Facturación solo carga comprobantes de transferencia y cargar uno cancelaba
la tarjeta. `reviewPayment` lo rechaza y `/admin` no ofrece «Pedir info» para ella, así que COB-10
siempre habla de un comprobante. Cada caso: `docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md` §6.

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

**La ruta por correo está apagada** (`billing_collection_features.inbound_proof_enabled =
false`): el `reply-to` tokenizado sigue en los correos, pero nadie lee esas respuestas. Por eso
ningún correo pide «responder con el comprobante» desde el 2026-12-28; antes lo pedían y el
archivo se perdía.

Recibir un archivo después de la suspensión no reactiva. La aprobación sí reactiva, pero
solo si la suspensión fue creada por el motor (`metadata.billing_dunning=true`) y **no queda
otra deuda**: `suspend_overdue_subscriptions` reactiva solo si no hay ninguna mensualidad
pendiente (aunque todavía no venza) ni un cobro único (`organization_one_time_charges`,
pendiente o en revisión) con `past_due_after_days` de vencido. Por eso el correo de la
aprobación lo decide `paymentConfirmationTemplate` (`_shared/billing-emails.ts`) con el
estado leído **después** de reconciliar, en los tres sitios que aprueban (mensualidad, cuota
y conciliación desde `/admin`): «Tu servicio está activo nuevamente» (`COB-13`) solo si de
verdad se reactivó; si sigue suspendido, `COB-12` agrega «Tu servicio sigue suspendido porque
todavía tienes otro pago pendiente…». `COB-08` dice «Apenas se confirme el pago de todo lo
pendiente, todo vuelve a funcionar».

**Pendiente de decisión:** que una mensualidad que todavía no vence impida reactivar a quien ya
pagó todo lo vencido es una consecuencia de la regla, no una decisión. Solo pasa si se paga lo
atrasado después del cierre del mes siguiente. Las pantallas y los correos lo dicen tal cual
(«paga también la otra mensualidad pendiente»). Cambiarlo toca el motor de suspensión de todos
los negocios.

El SLA humano es un día laborable. `requires_information` concede 48 horas y un rechazo
24 horas para corregir. Al vencer se retoma la etapa real; el calendario no vuelve a D0.

## 6. Experiencia de cliente y administración

### 6.1 `/facturacion`

La página (`/ajustes/facturacion`) muestra lo de abajo. En el entorno de pruebas (2026-12-28, hasta «a producción»)
va por módulos, «Plan y consumo», «Pagos», «Facturas» y «Datos de facturación», y abre en «Pagos» cuando hay algo
que pagar. El resumen de lo pendiente queda arriba de los módulos, y los correos de cobro abren `?modulo=pagos`
(`docs/ajustes/README.md` §«Módulos de cada sección»).

- «Cómo funciona tu cobro mensual» (`MonthlyPaymentGuide`): los cinco pasos con las fechas
  reales del ciclo (avisos con el monto aproximado, cierre, último día, suspensión y
  reactivación), en lenguaje simple;
- saldo pendiente consolidado con el plazo («Tienes hasta el 3 de enero…») y «Ir a pagar»;
- monto aproximado del próximo cobro y, desde 7 días antes, «Se acerca tu cobro» con desde
  cuándo y hasta cuándo se paga. Solo con la suscripción `active` o `past_due`, las únicas a
  las que `close_due_billing_periods` les cierra el mes;
- en cada período pendiente, el plazo y su consecuencia (`periodDeadline`): «Tienes hasta…»,
  «Hoy es el último día…» o «El servicio está suspendido desde…»;
- pagar con tarjeta (Cajita de PayPhone) o por transferencia con comprobante;
- estado de revisión y hold, en el mismo recuadro del plazo (`heldPaymentMessage`). Cada pausa
  dice lo suyo: «Estamos revisando tu pago» (`proof_pending`), «Necesitamos más información…
  envíala antes del {día} a las {hora}» (`requires_information`), «Tu comprobante fue rechazado:
  corrígelo antes del…» (`rejected_correction`; si era un pago con tarjeta, «No pudimos aprobar tu
  pago con tarjeta: vuelve a pagar antes del…», con el botón «Pagar») o «La cobranza está pausada» con su motivo
  (`manual_admin`). Una pausa congela la suspensión pero **no reactiva** un servicio ya
  suspendido (`suspend_overdue_subscriptions` solo sube de estado), así que con la suscripción
  `suspended` el texto dice «El servicio sigue suspendido hasta que se confirme el pago», nunca
  «sigue activo». Con la suscripción suspendida por otro cobro vencido, el período no ofrece un
  plazo que ya no aplica. **Pagar una mensualidad solo promete reactivar si es lo único que
  falta** (§5): con otra mensualidad pendiente o un cobro vencido de «Cobros por pagar», el
  recuadro dice «Para reactivarlo hay que pagar esta mensualidad y también…» con lo que falta
  (`periodDeadline` recibe todas las mensualidades y los cobros únicos). **Una suscripción
  `canceled` no se reactiva al pagar**
  (`suspend_overdue_subscriptions` no la toca): lo pendiente se sigue debiendo y se puede pagar,
  pero el texto dice «pagarla no reactiva el servicio» y remite a Ayuda → Soporte;
- «Avisos de cobro que te enviamos»: cada correo del ciclo con un nombre claro y su estado
  («Enviado», «Programado», «No hizo falta enviarlo», «No se pudo enviar»), incluidos los
  avisos previos, que el servidor une al período por `cycle_due_at`.

Arriba de toda la app, el propietario y los administradores ven «Tu mensualidad está
pendiente: puedes pagarla hasta el {día}…» con «Pagar» (`PendingPaymentBanner`). Con una pausa
muestran el texto de esa pausa y su botón («Ver el pago», «Enviar», «Corregir»), con el estado
de la suscripción que trae el servidor junto con los períodos (también al entrar como
administrador, donde el de `AuthContext` es el del administrador). Con el servicio
suspendido, el aviso nombra todo lo que hay que pagar para reactivarlo («…paga en Facturación
la mensualidad y también el cobro vencido de «Cobros por pagar»»). Quien no paga nunca ve
botones de pago: en una suspensión ve que el propietario o un administrador debe pagar
(`resolveBlockScreen`).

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

| Tema | v1.1 | v1.2 (2026-12-28) |
|---|---|---|
| D0/D+1 | `COB-04` solo si el barrido caía el día del cierre; `COB-05` en D+1 | `COB-04` en la primera corrida después del cierre, una vez; ocupa el lugar de `COB-05` |
| Avisos previos | Días fijos en el código | `preventive_days_before`, con los días en el correo |
| Correos | «D+8», «responde este correo» | Fechas reales, tarjeta cuando está encendida, comprobante en Facturación |
| Pantalla | Línea de tiempo con códigos | Nombres claros, plazo y consecuencia, guía del cobro, aviso para quien paga |
| Pago anticipado | Sin definir | Descartado por ahora (§2.0) |

## 13. Estado de cierre

Código y documentación están listos para validación local y revisión de migración. No se
considera “producción activa” hasta completar DNS/Resend, rotación del token, despliegue
Supabase, dry-run, piloto interno y edición verificada de n8n. PayPhone recurrente
automático permanece explícitamente fuera del estado habilitado.
