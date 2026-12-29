# Segunda cuota del onboarding y pago con tarjeta de los negocios

| Campo | Valor |
| --- | --- |
| Estado | **En producción desde el 2026-12-29**, por pedido del dueño (la mensualidad de Metrovalores debía poder pagarse con tarjeta), con el arreglo de «entrar como administrador» que sobrevive al viaje a PayPhone. En pruebas desde el 2026-12-21 (PR #115) |
| Migración | `supabase/migrations/20261215121000_onboarding_second_installment_charge.sql`, `20261228140000_cobro_unico_aprobar_solo_servicio.sql` (la guarda de `service_role` dentro de la aprobación y el emisor congelado en la factura) y `20261228141000_reabrir_pago_con_tarjeta_apartado.sql` («Reabrir revisión» acepta una tarjeta que PayPhone pudo cobrar y quedó fuera de la revisión: apartada por otro pago, o sin respuesta de PayPhone) |
| Función | `payments-onboarding-api` (acciones nuevas) y `send-billing-reminders` (recordatorios COB-15) |
| Correo | `COB-15` («Segunda cuota de tu onboarding, por entrega de MVP»), catálogo en `docs/email/` |
| Relacionado | `PAYPHONE_GOLIVE_ESTADO.md`, `PAGOS_CON_TARJETA_QUE_FALLAN.md` (qué pasa si un pago con tarjeta falla, también en el checkout), `docs/billing/FACTURACION_AL_CLIENTE.md`, `docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md` |

## 1. Qué resuelve

1. **Cobrar la segunda cuota del onboarding.** La opción «2 pagos» del checkout (`billing_settings.onboarding_fee_options`, `payments = 2`) cobra la primera cuota al contratar y la segunda **cuando Simplia entrega el MVP**. Antes no había ningún camino para cobrarla. Ahora Simplia la envía a cobrar desde `/admin` y el negocio la paga en Facturación.
2. **Pagar con tarjeta estando dentro de la app.** El negocio ya podía pagar por transferencia; ahora puede pagar con tarjeta (Cajita de PayPhone) **tanto la segunda cuota como las mensualidades**.

## 2. Modelo de datos

- Tabla `organization_one_time_charges`: un cobro único por negocio (`kind = 'onboarding_installment'`, `installment_number`). Estados `pending`, `in_review`, `paid`, `void`. El «Vencida» **no se guarda**: se deriva de `due_at` (`oneTimeChargeDisplayState`).
- Un solo cobro vivo por negocio, tipo y número (índice único parcial `status <> 'void'`): enviar dos veces es idempotente.
- `payment_intents` ahora tiene **tres orígenes** (`checkout_intent_id`, `billing_period_id`, `one_time_charge_id`) y el CHECK exige **exactamente uno** (`num_nonnulls(...) = 1`). Un índice único parcial permite **un solo intento abierto por cobro**.
- `billing_notification_deliveries.one_time_charge_id` y `tax_documents.one_time_charge_id` enlazan correos y comprobante de cobro.
- El importe sale **siempre del servidor**: `resolveSecondInstallment` (`_shared/onboarding-installment.ts`) lee la foto del checkout (`onboarding_fee_snapshot`), y suma IVA solo si la opción lo lleva. El navegador nunca manda un monto.

## 3. Recorrido

### 3.1 /admin (Suscripciones → detalle del negocio → «Segunda cuota de onboarding»)

- «Enviar a cobrar»: diálogo con subtotal, IVA, total, plazo (7 días) y a qué correo se avisa. Pide **2FA** (step-up `send_onboarding_second_installment`) y queda en la auditoría de Simplia (`onboarding_installment.issued`) y del negocio (`issue_onboarding_second_installment`).
- Si el correo falla, **el cobro queda creado igual** y la pantalla lo dice.
- Estados visibles: Pendiente, En revisión, Pagada, Vencida, Anulada.
- «Anular cobro» (step-up `void_one_time_charge`, motivo obligatorio): cancela los intentos abiertos y los avisos en cola. **Un cobro pagado no se anula, y uno con una tarjeta en verificación tampoco** (primero se resuelve ese pago). Después de anular se reevalúa la suspensión (`suspend_overdue_subscriptions`), así un negocio bloqueado solo por esa cuota se reactiva. Anular no cierra un formulario de PayPhone que el negocio ya tenía abierto: si paga después, la tarjeta no se aprueba (la base no aprueba ni reabre un cobro anulado), queda cerrada con su evidencia y la marca `voided_target_payment`, Simplia recibe una sola vez «Cobro anulado: devuelve la tarjeta» y el negocio lee «Este cobro fue anulado, así que este pago con tarjeta no se aplicó». Hasta el 2026-12-28 ese retorno fallaba en cada reintento y nadie se enteraba de que había que devolver el dinero (Codex, PR #167).
- La revisión de pagos (Activaciones → Pagos) muestra el origen «Segunda cuota de onboarding». Aprobar y rechazar pasan por maker/checker como siempre; rechazar pausa los recordatorios 24 h, pedir información 48 h.

### 3.2 Facturación del negocio

- Arriba, la tarjeta **«Cobros por pagar»** (`PendingChargesSection`), con «Pagar con tarjeta» y «Pagar por transferencia».
- Ese mismo bloque (`MemberPaymentBlock`) paga también las mensualidades de «Pagos e historial».
- Solo el propietario y el administrador del negocio pagan con la app (`requireBillingManager`); un administrador de Simplia «entrando como administrador» también.
- Un pago con tarjeta que el servidor no pudo comprobar muestra: «Recibimos tu pago con tarjeta. Lo estamos verificando y te avisamos por correo».
- **De tarjeta a transferencia:** si el negocio abrió la Cajita, la cerró sin pagar y elige «Pagar por transferencia», esa ventana de tarjeta se cancela y la reemplaza la transferencia (`transferStartPlan`, `_shared/member-card-confirmation.ts`). Antes se reusaba el intento de tarjeta y el comprobante se rechazaba («Este pago es con tarjeta; no admite comprobantes»). Si esa tarjeta se pagó igual, su retorno la rescata (fila «revive» de la tabla de §4). Un pago con tarjeta **en verificación** bloquea la transferencia hasta que Simplia lo revise. Un comprobante solo cuelga de una transferencia, sea mensualidad o cuota.
- **Qué impide pagar con tarjeta:** solo un pago en revisión (`proof_uploaded` o `pending_review`: un comprobante o una tarjeta sin confirmar), porque lo decide Simplia. Cualquier otro intento abierto (`created`, `awaiting_payment`, `requires_information`, `rejected`) lo cancela la tarjeta nueva y ocupa su lugar; la cancelación lleva condición de estado, así que nunca pisa un intento que se aprobó entretanto. Es una sola regla en el servidor (`CARD_START_BLOCKING_STATUSES` y `UNPAID_CARD_INTENT_STATUSES`, `_shared/member-card-confirmation.ts`), y entre las dos listas cubren todos los estados abiertos del índice único de un pago por período. La pantalla la repite en los dos botones de tarjeta, la Cajita y la redirección (`blocksNewCardPayment`). Hasta el 2026-12-29 el botón de redirección se escondía con cualquier pago abierto: con la Cajita apagada, una ventana de PayPhone cerrada sin pagar dejaba el período sin tarjeta. Además, su servidor no buscaba `requires_information` ni `rejected` (el alta chocaba con el índice) y cancelaba el intento anterior sin mirar su estado (Codex, PR #167).

## 4. El pago con tarjeta con sesión

Acciones `prepare_member_payphone_cajita` y `confirm_member_payphone_cajita`. El interruptor `billing_settings.billing_collection_features.payphone_box_member_enabled` (la migración lo deja en `true`) frena solo los pagos nuevos: apagado, una Cajita que ya estaba abierta y se paga se sigue registrando, porque el navegador ya confirmó con PayPhone y el webhook no registra pagos de miembros. Hasta el 2026-12-29 la confirmación también lo exigía, y ese cobro quedaba sin rastro (Codex, PR #167).

1. **Preparar:** el servidor crea el intento (proveedor `payphone`, vigencia 1 h), cancela los anteriores sin pagar y devuelve la configuración de la Cajita. `responseUrl` = `/ajustes/facturacion`.
2. **El navegador paga y confirma** contra PayPhone (esquiva el geo-bloqueo) y le cuenta el resultado a `confirm_member_payphone_cajita`.
3. **El servidor decide** con `decideMemberCardConfirmation` (`_shared/member-card-confirmation.ts`, función pura probada):

| Caso | Resultado |
| --- | --- |
| El servidor preguntó a PayPhone, aprobado y **monto exacto** (±1 centavo) | Se aprueba. |
| El servidor preguntó y el monto no coincide | **Nunca se aprueba:** queda «En verificación» y se avisa a Simplia con el monto cobrado. |
| El servidor **no pudo preguntar** y el navegador dice «aprobado» | «En verificación»: pago en revisión, aviso a Simplia con el número de transacción. |
| Lo anterior, pero el intento ya estaba `canceled`/`expired`/`rejected` | **Se revive** a «En verificación» para no perder el dinero; aviso una sola vez. |
| El cobro ya estaba pagado por otra vía, antes o mientras se le preguntaba a PayPhone | Solo el aviso «posible pago doble» y la marca `possible_double_payment`; el negocio lee «Este cobro ya estaba pagado, así que este pago con tarjeta no se aplicó». **Nunca se aprueba dos veces.** |
| Simplia anuló la cuota y la tarjeta se cobró igual | Nunca se aprueba: marca `voided_target_payment`, aviso «Cobro anulado: devuelve la tarjeta» una sola vez y el negocio lee «Este cobro fue anulado…». |
| Repetir el retorno | No cambia nada ni repite avisos. |

4. En /admin, un pago con tarjeta sin confirmar muestra el **número de transacción** y «Verifica este pago en tu panel de PayPhone antes de aprobar».

Si la Url de respuesta estática del panel de PayPhone (`/checkout/status`) recibe el retorno, `CheckoutLookupPage` lo reenvía a Facturación cuando la entrada guardada en el navegador es de un miembro (`kind: "member"` en `pp_cajita_tx_*`). El webhook de PayPhone ignora estos intentos (`unverifiable`): los confirma el retorno con sesión.

**Por eso el retorno no puede perderse.** Cuando PayPhone vuelve, el cobro a la tarjeta ya se hizo, y solo el aviso del navegador lo registra. `runMemberCajitaConfirm` guarda el número de transacción **antes** de preguntarle a PayPhone (`unansweredCardReport`, una respuesta sin contestar que nunca se reusa), lo reemplaza con la respuesta de PayPhone (`report`: transacción, código, estado y autorización) **antes** de avisar al servidor, y borra la entrada solo cuando el servidor respondió. Así, recargar la pestaña a mitad de la consulta a PayPhone tampoco pierde el cobro. Si el aviso falla (red, sesión vencida), Facturación muestra «No pudimos registrar tu pago con tarjeta… no vuelvas a pagar» con «Reintentar el registro del pago», y al volver a abrir Facturación en esa pestaña lo reintenta sola (`pendingMemberCajitaReports`). Al reintentar se reusa la respuesta guardada solo si fue definitiva (aprobada o rechazada); si el navegador no logró preguntar o PayPhone todavía no decidía, pregunta de nuevo. Repetir es seguro: el servidor decide igual y no repite avisos. Hasta el 2026-12-28 la entrada se borraba antes de avisar, y un fallo de red dejaba un cobro hecho sin registrar (Codex, PR #167).

**Cuando nadie sabe si se cobró** (`undetermined`: ni el navegador ni el servidor recibieron respuesta de PayPhone), el servidor guarda la evidencia en el intento (número de transacción, `undetermined_return`) y avisa a Simplia una sola vez («Pago con tarjeta sin respuesta de PayPhone»), y el navegador **conserva** el retorno (`keepsCardReturnForRetry`): Facturación muestra «Todavía no sabemos si PayPhone cobró tu tarjeta… No vuelvas a pagar» con «Reintentar». Si el Confirm del navegador llegó a PayPhone y solo se perdió la respuesta, la tarjeta ya se cobró y el reintento lo registra; si no llegó, PayPhone reversa sola a los 5 minutos. **Vale igual si el intento ya estaba cerrado** (cancelado por otra ventana de tarjeta, vencido o rechazado): antes ese caso respondía «cerrado» sin guardar nada y el navegador borraba el retorno, aunque PayPhone pudo cobrar (Codex, PR #167). Solo un rechazo de PayPhone al navegador deja un intento cerrado como está. Si nadie vuelve a Facturación, Simplia busca el pago en /admin → Pagos (filtro por estado: «Esperando pago», «Cancelado» o «Expirado»; también desde la ventana de otro pago del mismo cobro), mira la transacción en el panel de PayPhone y, si se cobró, usa **«Reabrir revisión»** (`admin_reopen_payment_review_state`, migración `20261228141000`): acepta un intento de PayPhone con número de transacción en `canceled`, `expired`, `created` o `awaiting_payment`, y la ventana muestra el aviso «Nadie recibió la respuesta de PayPhone».

**Cuando la tarjeta cobrada choca con otro pago del mismo cobro.** El negocio abre la tarjeta (A), después empieza otro pago (otra ventana de tarjeta o una transferencia, B) y al final A sí se cobra. Solo puede haber un intento abierto por cobro (índices `payment_intents_*open*`), así que A no puede pasar a revisión mientras B ocupe el lugar. `recordCardPaymentForReview` lo resuelve igual en los dos caminos que dejan una tarjeta «en revisión» (`verifying` y `amount_mismatch`), con la regla pura `cardReviewConflictPlan`:

- si B no tiene nada pagado (`created`, `awaiting_payment`, `requires_information`, `rejected`, los mismos que reemplaza una ventana de tarjeta nueva), B se cancela y A pasa a revisión con la cobranza en pausa;
- si B ya tiene un comprobante en revisión (`proof_uploaded`, `pending_review`), B no se toca. A guarda su evidencia (`competing_payment_intent_id`) y queda cancelada, la cobranza queda en pausa igual y Simplia recibe una sola vez «Pago con tarjeta y comprobante a la vez». Simplia decide B primero. Si lo aprueba, devuelve la tarjeta en PayPhone. Si lo rechaza, abre A desde la ventana de B (**«Otros pagos de este cobro» → «Abrir»**) y usa «Reabrir revisión». Desde `20261228141000`, `admin_reopen_payment_review_state` acepta una tarjeta cancelada con número de transacción (la transacción hace de comprobante), cancela lo que quede sin pagar en ese cobro y no la reabre si la mensualidad ya está pagada.

Hasta el 2026-12-28, A quedaba cancelada sin pausa de la cobranza, el navegador borraba su retorno y Simplia no tenía cómo aprobarla: una tarjeta cobrada no saldaba la deuda (Codex, PR #167). El camino del monto distinto, además, ignoraba el error y dejaba A sin evidencia.

**Cómo llega Simplia a cada intento de un cobro.** /admin → Pagos lista el pago inicial, la segunda cuota **y las mensualidades** (hasta el 2026-12-28 no listaba mensualidades, y Facturas muestra un solo intento por período, así que A quedaba fuera de alcance; Codex, PR #167). Además, la ventana de cualquier pago de una mensualidad o de la segunda cuota muestra **«Otros pagos de este cobro»** (`relatedPayments` de `admin_get_payment_detail`), con su estado, la transacción de PayPhone si la hay, un aviso si es una tarjeta que puede estar cobrada (`relatedPaymentNote`) y «Abrir». La regla de «tarjeta fuera de la revisión» es una sola, `isCardOutsideReview` (`src/features/admin/model/cardPaymentReview.ts`), y su lista de estados (`CARD_REOPENABLE_STATUSES`) se compara en `oneTimeChargeUi.test.mjs` con la de la migración `20261228141000`.

**Si otro pago gana mientras se confirma la tarjeta.** El servidor lee el cobro antes de preguntarle a PayPhone, y en ese medio otro pago puede saldarlo (una transferencia que Simplia aprueba, otra tarjeta o el Botón de Pago). `approve_recurring_billing_payment` y `approve_one_time_charge_payment` aprueban solo mientras el cobro sigue sin pagar, con sus filas bloqueadas; si otro pago ya lo saldó, responden «ya aprobado» sin tocar este intento. Hasta el 2026-12-28 esa respuesta se tomaba como éxito: el negocio leía «pago confirmado», no salía el aviso de pago doble y la tarjeta cobrada quedaba sin marca (Codex, PR #167). Ahora `wasSettledByAnotherPayment` relee el intento y, si no quedó `approved`, la tarjeta se trata como posible pago doble, en la Cajita y en el Botón de Pago antiguo, sin correos de «pago aprobado». Y «Aprobar» en /admin responde 409, «Este cobro ya está pagado con otro pago, así que este no se aprobó» (`requireApprovedHere`), en vez de «aprobado».

**Dos retornos de la misma tarjeta a la vez.** Una recarga mientras el primer retorno espera a PayPhone manda un segundo retorno, y PayPhone puede rechazar ese segundo Confirm. Hasta el 2026-12-28, el que no lograba verificar escribía «En verificación» sin mirar el estado y pisaba la aprobación que el otro acababa de hacer: el cobro quedaba pagado con su pago sin aprobar (Codex, PR #167). Ahora toda escritura de `confirmMemberPayphoneCajita`, y el paso a revisión de `recordCardPaymentForReview`, exige que el intento siga en el estado que se leyó. Si cambió, no escribe nada: si quedó aprobado responde «aprobado»; si no, responde 409 y el navegador conserva el retorno y lo reintenta con el estado nuevo. El Botón de Pago de mensualidades solo rechaza lo que no está aprobado, y una segunda aprobación del mismo pago no repite el aviso a Simplia.

**Un pago por redirección que vuelve después de encender la Cajita.** El Botón de Pago antiguo de la mensualidad (`prepare_recurring_payphone_payment`) vuelve a `/ajustes/facturacion?payphone_return=1`. Hasta el 2026-12-28, Facturación solo confirmaba ese retorno mientras siguiera ofreciendo ese botón: un pago iniciado antes de encender la Cajita (la enciende la migración `20261215121000`) volvía sin camino y la mensualidad seguía impaga (Codex, PR #167). Ahora el retorno se confirma siempre, una sola vez por carga, y el botón para pagar de nuevo por redirección sigue detrás del interruptor. La Cajita de miembros vuelve sin `payphone_return`, así que los dos retornos no se confunden. Apagar `payphone_single_charge_enabled` frena los pagos nuevos por redirección, no la confirmación de uno ya hecho: ese pago se registra, en vez de que PayPhone lo reverse a los ~5 minutos (Codex, PR #167).

### El retorno entrando como administrador de Simplia (2026-12-21)

**PayPhone recarga la página**, así que el retorno es una carga nueva de la app. Hasta el 2026-12-21 «Entrar como administrador» vivía solo en memoria: al volver ya no había negocio, la confirmación salía sin los encabezados `x-admin-view-*` y la app del cliente se pintaba vacía (menú de 3 módulos), con el cobro intacto y el intento caducando a la hora. Se vio en Test 4: tres intentos seguidos, los tres `canceled`, ninguna transacción reportada por PayPhone.

Ahora la vista **se guarda por pestaña** (`sessionStorage['sl-admin-view']`, `src/lib/adminViewContext.ts`) y se restaura al cargar, junto con la cuenta y la URL de Chatwoot. Armar la vista sigue exigiendo verificación extra y queda auditado: recargar continúa la vista ya armada, no arma una nueva. Y un `platform_admin` sin vista armada ya no se queda en ninguna ruta del cliente (`isSimpliaPortalRoute` en `ProtectedRoute`): vuelve al portal. Guarda: `tests/features/adminViewSession.test.mjs`.

### Qué exige PayPhone para poder probar (documentación oficial, leída el 2026-12-21)

- **La Cajita está atada al dominio registrado** en la app de PayPhone («Dominio Web», en Configuración): «solo el dominio registrado puede acceder a nuestros botones de pago Payphone. Si intentas abrir desde otro dominio, el acceso será bloqueado» → error «Acceso denegado o dominio no permitido». La documentación **no dice** si un subdominio cuenta como el mismo dominio, ni si se pueden registrar varios. **Para probar en `pruebas.simplialeads.com` hay que registrar ese dominio** en la app de PayPhone cuyas credenciales usa el entorno de pruebas.
- **El modo Prueba no mueve dinero:** «todas tus transacciones serán aprobadas, pero no se conectarán a ningún procesador bancario. Puedes usar tus tarjetas (Visa, Mastercard, Diners Club y Discover válidas) sin que se realice ningún cobro real, o usar datos ficticios que cumplan con los requisitos de cada campo». **No existe una tarjeta de prueba publicada:** valen datos ficticios con formato válido. Las transacciones salen en «Probadores → Transacciones».
- Los **«Probadores»** son opcionales y sirven para simular pagos **desde la app de Payphone** de un usuario personal invitado; no son necesarios para pagar con tarjeta.
- **PayPhone reversa sola la transacción si la confirmación no llega en 5 minutos**, y el formulario caduca a los 10 minutos de cargarse. Nuestro retorno confirma de inmediato, pero un navegador cerrado a mitad de camino acaba en un reverso de PayPhone, no en un pago perdido.

## 5. Mora y recordatorios

- `suspend_overdue_subscriptions` (política v2) ahora considera también la **cuota más antigua pendiente y sin pausa**, con los mismos umbrales (`past_due_after_days`, `suspend_after_days`). Un cobro que **todavía no vence** no bloquea nada ni impide reactivar; solo cuenta una deuda vencida (`pending` o `in_review` con días >= `past_due_after_days`).
- `enqueue_one_time_charge_reminders`: recordatorios COB-15 a los días 1, 3 y 5 de vencida (sin correo extra el día 8). No salen si el cobro está en revisión, pausado, pagado o anulado. Lo llama `send-billing-reminders` junto al barrido de mora, sin que su fallo frene lo demás, y respeta `notifications_enabled`/`dry_run`.
- **Correo rebotado:** si un correo de la segunda cuota rebota y el negocio tiene correo de respaldo, `billing-email-webhook` crea el envío de respaldo con el mismo `one_time_charge_id`. Hasta el 2026-12-28 lo creaba sin el cobro, y `send-billing-reminders` lo tomaba por un aviso de renovación y lo suprimía (`renewal_changed`): el respaldo nunca salía (Codex, PR #167).
- El aviso inmediato al enviar a cobrar y los correos «comprobante recibido / pago confirmado / rechazado» (COB-09 a COB-12) usan el mismo mecanismo transaccional de siempre; en el de pago confirmado (COB-12) «este período» se lee «esta cuota».
- **Los casos de cobranza internos** (`billing_collection_cases`, días 15 y 30) siguen siendo solo de mensualidades: no hay caso para cobros únicos todavía.

## 6. Seguridad y auditoría

- Acciones de /admin con capacidad de finanzas (`PAYMENTS_ADMIN_ACTION_CAPABILITIES`) y step-up atado a acción, recurso y carga.
- Acciones del negocio auditadas en `organization_action_log` (etiquetas en `organizationActionLabels.ts` ↔ `organization-action-labels.ts`).
- La factura que crea la aprobación congela el emisor (`seller_snapshot`, camelCase como el pago inicial): cambiar después los datos fiscales de Simplia no cambia una factura ya creada (`docs/billing/FACTURACION_AL_CLIENTE.md`).
- `void_one_time_charge`, `approve_one_time_charge_payment` e `issue_one_time_charge` son `security definer` solo para `service_role`, y las tres lo comprueban **dentro** (`auth.role() <> 'service_role'` → 42501), además del `grant`: si alguien vuelve a conceder EXECUTE por error, un usuario con sesión igual no marca pagado un cobro. La aprobación no lo comprobaba hasta `20261228140000` (Codex, PR #167); con `auth.role()` nulo (pg_cron o Postgres directo) la llamada sigue, como en sus vecinas. La tabla tiene RLS y solo la leen propietario, administrador de la cuenta y administradores de plataforma.
- La tabla nace con `on delete cascade` desde la organización (cubierta por `organizationPurgeCoverage`), se copia a pruebas (`clone-plan.mjs`) y es evidencia de cobro: clase D en `RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`, nunca se purga por edad.

## 7. Pruebas

- `tests/features/oneTimeChargeSql.test.mjs` (PGlite): emisión idempotente y concurrente, CHECK de tres orígenes, un intento abierto por cobro, aprobación idempotente y solo por el servidor, emisor congelado en la factura, anulación, reabrir una tarjeta apartada (solo después de decidir el comprobante, solo con número de transacción y nunca con la mensualidad pagada), aprobar una tarjeta cuando otro pago ya saldó el cobro (responde «ya aprobado» y no la toca), mora a los días 0/1/7/8/20, reactivación solo sin deuda vencida, recordatorios y negocios sin cobros idénticos a la función original.
- `tests/features/oneTimeChargePure.test.mjs`: cálculo de la cuota y decisiones de la confirmación con tarjeta (incluido revivir un intento cerrado, el posible pago doble y la cuota anulada), el paso de tarjeta a transferencia (`transferStartPlan`), el choque de una tarjeta cobrada con otro pago abierto (`cardReviewConflictPlan`), que cada estado abierto del índice único se reemplace o bloquee al pagar con tarjeta y la lectura del emisor congelado en sus dos formas (`sellerFromSnapshot`).
- `tests/features/oneTimeChargeUi.test.mjs`: textos y reglas de las pantallas, que el step-up de /admin coincida con el del servidor, que la respuesta de PayPhone se conserve hasta que el servidor registra el pago, que /admin explique y deje reabrir una tarjeta apartada o sin respuesta de PayPhone (con la misma lista de estados que la migración), que deje abrir todos los pagos de un mismo cobro, que una aprobación ganada por otro pago se trate como pago doble, que una tarjeta cobrada de una cuota anulada se devuelva, que dos retornos de la misma tarjeta a la vez no pisen una aprobación, que el retorno de un pago por redirección se confirme aunque ya esté encendida la Cajita, que un intento sin terminar no esconda «Pagar con tarjeta» (con la misma lista de estados que el servidor), que apagar la tarjeta frene solo los pagos nuevos y nunca la confirmación de uno ya hecho, y que el respaldo de un correo rebotado conserve la cuota.
- Se ejecutan desde `paymentsActionsRegistry.test.mjs`, que ya está en `npm run test:features`.

## 8. Qué NO se hizo y por qué

- **Pagos con tarjeta reales:** Simplia no hizo ninguno; el primero en producción lo hace un negocio. La Cajita de producción es la misma del checkout, con el dominio autorizado y un pago real de $1 el 2026-08-19 (`PAYPHONE_GOLIVE_ESTADO.md`). Un pago que el servidor no logra confirmar con PayPhone queda «En verificación» y Simplia lo aprueba en `/admin`. Para apagar la tarjeta: `billing_collection_features.payphone_box_member_enabled = false`, con una migración (Facturación vuelve a ofrecer solo transferencia). Frena los pagos nuevos; una Cajita que ya estaba abierta y se paga se sigue registrando.
- **Casos de cobranza de cobros únicos** (días 15 y 30): fuera de alcance.
- **Recarga tokenizada:** sigue sin existir.
- **El checkout inicial no tiene todavía las protecciones de la tarjeta con sesión:** aprueba con lo que dice el navegador si el servidor no logra comprobar, borra el regreso antes de avisar al servidor, cancela sin aviso un monto distinto o una respuesta que nunca llegó, y `confirmPayphoneCajita` y `reconcilePayphoneTransaction` cancelan el intento sin mirar su estado (un «no aprobado» tardío del webhook puede ser un reverso real de PayPhone, y lo correcto, avisar a Simplia sin pisar la aprobación ni ignorarla, está por decidir). Caso por caso y plan (C1–C7): `PAGOS_CON_TARJETA_QUE_FALLAN.md` §3 y §5. Pendiente en `PROJECT_STATUS.md`.

## Comprobado en pruebas (2026-12-21)

Ciclo completo en la base real de pruebas, dentro de una transacción que se deshizo:

| Paso | Resultado |
| --- | --- |
| Enviar a cobrar dos veces | Un solo cobro vivo, con IVA y 7 días de plazo |
| De 1 a 7 días de vencida | Suscripción en «pago vencido» |
| 8 días de vencida | Suscripción bloqueada |
| Anular | Suscripción activa otra vez |

**Transferencia, de punta a punta (`testpayhone`, 2026-12-21):** enviar a cobrar → correo `COB-15` → el negocio sube el comprobante → Simplia aprueba → cobro `paid` ($517,50), intento `approved`, suscripción `active`, comprobante de cobro generado y los correos `COB-09` y `COB-12` en `sent`.

- **Negocios para probar:** `testpayhone` y `Test 4` tienen en pruebas un contrato de 2 pagos ($450 + IVA), puesto a mano para esto. Los demás negocios de pruebas son de pago único: ahí la sección dice que no aplica.
- **Los recordatorios no salen en pruebas:** `billing_collection_features.dry_run` está en `true` allá (solo los calcula) y en `false` en producción. El correo de «Enviar a cobrar» sí sale.
- **En producción** el único contrato de 2 pagos es el de Metrovalores.
**Pago con tarjeta, de punta a punta (Test 4, 2026-12-21, modo Prueba de PayPhone):** entrando como administrador de Simplia, «Pagar con tarjeta» → Cajita → «Pago con tarjeta confirmado. Gracias.». En la base: cobro `paid` ($517,50), intento `approved` con la transacción de PayPhone `95114576`, suscripción `active`, comprobante de cobro generado y correo `COB-12` en `sent`. En el panel de PayPhone la transacción queda con el visto verde.

- **Datos que pasan la validación de la Cajita** (tres intentos murieron antes, en «FieldsValidation»): el **número de tarjeta debe cumplir Luhn** (`4111 1111 1111 1111` o `5555 5555 5555 4444` sirven; `5111 1111 1111 1111` **no**), la **cédula debe tener bien el dígito verificador** y el **teléfono va sin el 0 inicial** cuando el prefijo `+593` ya está puesto (`980267531`, no `0980267531`). No hay tarjeta de prueba publicada por PayPhone: valen datos ficticios con formato válido.
