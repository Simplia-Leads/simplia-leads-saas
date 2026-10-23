# Guía Operativa de Pagos y Facturación — Equipo Simplia

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-005 |
| Versión | 1.0 |
| Fecha | 2026-07-20 |
| Estado | Guía operativa |
| Propietario | Operaciones / Finanzas |
| Audiencia | Equipo Simplia (operaciones, finanzas, soporte) |
| Documentos relacionados | SL-PMO-002 (§10 transferencia, §11 conciliación, §12 datos, §16/§17 SRI) · SL-PMO-003/004 (PayPhone) · PROJECT_STATUS §13 |
| Confidencialidad | Uso interno Simplia |

---

## 1. Propósito

Explicar al equipo, en lenguaje operativo, **qué hacer con cada pago**: cómo entra, qué revisar, cómo aprobarlo, **dónde queda registrado cada dato**, cómo se **factura**, y **cómo se cobra el mes siguiente**. Cubre los dos métodos de pago (transferencia y PayPhone) y contempla todos los casos, para operar con trazabilidad completa.

Todo lo que hace el equipo ocurre en el **portal interno `/admin`** (solo para `platform_admin` de Simplia). El negocio nunca ve `/admin`.

---

## 2. Panorama — dos momentos de cobro, dos métodos

Hay **dos momentos** en la vida de un cliente:

1. **Pago inicial** (para arrancar): primer mes + fee de onboarding. Se paga **antes** de tener cuenta, en el checkout público (`/checkout`). Puede ser por **transferencia** (comprobante) o por **PayPhone** (tarjeta).
2. **Cobro recurrente** (cada mes siguiente): la mensualidad. **Hoy es manual** (no hay cobro automático de tarjeta).

**Regla de oro de trazabilidad:** sin importar el método, todo pago aprobado genera **un `payment_intents` aprobado + un `tax_document` (factura por registrar)**. Facturar es siempre el mismo procedimiento.

---

## 3. CASO A — Pago inicial por Transferencia bancaria (comprobante)

**Cómo entra:** el prospecto, en `/checkout`, elige plan, acepta T&C, llena sus datos fiscales (RUC validado), elige "Transferencia", **sube el comprobante** (máx. 3 archivos) y lo envía a revisión.

**Qué hace el equipo — en `/admin` → Activaciones → "Revisión de pago":**

1. Abrir la solicitud (cada fila es un negocio esperando aprobación).
2. **Revisar:**
   - El/los **comprobante(s)** (se abren con un enlace seguro temporal de 10 min — nunca público).
   - Que **aceptó los T&C** (queda registrada la versión, fecha, IP).
   - Los **datos fiscales**: razón social, RUC (ya validado), dirección, correo — que coincidan con el comprobante.
   - Que el **monto** transferido cuadre con el total del checkout.
3. **Decidir** (botones del diálogo):
   - **Aprobar** → desbloquea al cliente (ver "Qué pasa al aprobar").
   - **Rechazar** → el pago queda rechazado con un comentario visible; el cliente puede reintentar con un nuevo comprobante.
   - **Pedir información** → se le solicita algo (p. ej. comprobante ilegible); el cliente reenvía.

Si se pidió información por error y el comprobante existente sí sirve, usar **Reabrir revisión** con un motivo. El pago vuelve a `pending_review` y el archivo a `under_review`, pero **no queda aprobado**: todavía hay que solicitar y completar la aprobación maker/checker. Si la solicitud era correcta pero el correo no llegó, usar **Reenviar correo**; los correos transaccionales de esta acción funcionan de forma independiente a los recordatorios automáticos de mora.

**Qué pasa al aprobar:** el sistema, en un solo paso:
- Marca el `payment_intent` como **`approved`** y el checkout como **`approved`**.
- Crea **1 `tax_document`** en estado **`pending_issue`** (la factura, con los datos y montos listos).
- Envía el correo **"Crear cuenta"** al cliente → recién ahí puede registrarse y entrar al onboarding.

> Re-aprobar el mismo pago está **bloqueado** (no se duplica factura ni correo).

---

## 4. CASO B — Pago inicial por PayPhone (tarjeta)

**Cómo entra:** el prospecto, en `/checkout`, elige "Tarjeta", paga en el recuadro seguro de PayPhone (la "Cajita") y el pago **se aprueba solo** — sin intervención del equipo.

**Qué hace el equipo:** normalmente **nada** para aprobar (es automático). Pero como hoy operamos en modo puente (ver SL-PMO-003/004), el equipo debe **verificar** que el pago sea real:

1. Entrar a **PayPhone → Transacciones** y confirmar que la transacción del cliente esté **aprobada (check verde)** y **no se haya reversado** (un "reloj" morado significa autorizado-pero-no-capturado → se reversa a los ~5 min → ese pago **no** cuenta).
2. En `/admin` → Facturas / Revisión de pago, confirmar que quedó el `payment_intent` **`approved`** y su `tax_document`.

> **Trazabilidad idéntica a la transferencia:** una vez aprobado, el pago con tarjeta tiene **exactamente el mismo registro** que uno por comprobante (mismo `payment_intents`, mismo `tax_document`, mismo correo). La factura se emite igual (§5). La única diferencia fue **cómo entró** el pago.

**Nota de seguridad (modo puente):** mientras no exista el proxy (SL-PMO-003), el servidor confía en la confirmación del navegador. Por eso, **hasta que Dirección apruebe el proxy, el equipo debe cruzar cada pago con tarjeta contra el panel de PayPhone** antes de dar el servicio por pagado. Con el proxy, este cruce manual deja de ser necesario.

---

## 5. Registrar la factura SRI (aplica a AMBOS métodos)

Al aprobarse cualquier pago, queda un `tax_document` en **`pending_issue`** ("factura por emitir"). El procedimiento para el equipo:

1. En `/admin`, abrir el pago → sección **"Facturación SRI"** del diálogo.
2. El diálogo **muestra todo lo necesario para facturar a mano**: razón social, RUC, dirección, correo de facturación, concepto, y el desglose **subtotal / IVA / total**.
3. **Emitir la factura en el portal del SRI** (o con el contador) usando esos datos. *(El sistema NO emite la factura electrónica automáticamente — es registro manual; la emisión automática vía Dátil/Contífico es fase futura.)*
4. Volver al diálogo e **ingresar el número de factura + la fecha de emisión** y marcar el documento como **`issued`**. Esto cierra la trazabilidad pago↔factura.

> En el alcance actual el diálogo solo pide **número + fecha**. Los campos **clave de acceso SRI** y **N° de autorización** están **visibles pero deshabilitados** (se activarán cuando se automatice la emisión SRI).

---

## 6. Cobro del MES SIGUIENTE (recurrente)

**Cómo funciona hoy:**
- El sistema **cierra automáticamente** cada período de facturación en su fecha de renovación (crea un registro en `organization_billing_periods` con el detalle: base del plan + excedentes de leads/WhatsApp).
- **PERO no cobra nada automáticamente** — no hay débito de tarjeta recurrente. El cierre es solo contable.

**Qué hace el equipo cada mes (manual):**
1. Revisar en `/admin` → **Facturas** los períodos que cerraron (pendientes de pago).
2. **Contactar al cliente** y **recibir el pago** — por **transferencia** (no hay cobro recurrente con tarjeta online todavía).
3. Verificado el pago, en `/admin` → Facturas → **"Marcar pago"**: elegir **`paid`** (pagado), **`pending`** (pendiente) o **`waived`** (condonado) y agregar una **nota**.
4. **Emitir y registrar la factura** de ese período (mismo procedimiento SRI del §5).

> **Actualización 2026-07-21 (cobro recurrente completo):** el recurrente **ya tiene flujo de cobro**, no solo el marcador. Ahora:
> - **Recordatorios automáticos por correo** al negocio (días 0/3/7/12 desde el cierre) con monto + datos de transferencia (cron `billing-send-reminders`).
> - El negocio **paga en la app**: `/facturacion` → sube el comprobante de la transferencia → el equipo lo revisa/aprueba en `/admin → Facturas` (igual que el pago inicial) → el período queda `paid` + se crea el `tax_document`.
> - **Auto-suspensión por impago** (cron `billing-suspend-overdue`): impago ≥ 5 días → `past_due`; ≥ 15 días → `suspended` (dashboard bloqueado). Al marcar/aprobar el pago, la suscripción **se reactiva automáticamente**. Parámetros en `billing_settings.recurring_dunning`.
> - "Marcar pago" (paid/pending/waived) sigue existiendo como **override manual** del equipo.
>
> **Lo único aún manual/pendiente:** el **cobro automático con tarjeta** (tokenización) — bloqueado por habilitación PayPhone + proxy; ver `SL-PMO-006`. Detalle técnico de todo lo anterior en `docs/payments-qa/RECURRING_BILLING_IMPLEMENTACION.md`.

---

## 7. Casos especiales

| Caso | Qué hace el equipo |
|---|---|
| **Comprobante ilegible / faltan datos** | "Pedir información" → el cliente reenvía; no se aprueba hasta que esté correcto. |
| **Se pidió información por error** | "Reabrir revisión" con motivo → reutiliza el comprobante existente y lo devuelve a revisión; luego se procesa la aprobación normal. |
| **El correo de corrección no llegó** | "Reenviar correo"; no hace falta cambiar otra vez el estado ni duplicar la solicitud. |
| **Pago rechazado** | "Rechazar" con comentario visible; el cliente puede volver a intentar (se crea un nuevo intento de pago). |
| **Pago con tarjeta reversado** (reloj morado en PayPhone) | No cuenta como pagado; el sistema lo expira/cancela solo. El cliente debe volver a pagar. |
| **Cliente no paga la mensualidad** | La suscripción pasa a `suspended`/`canceled` → el sistema **bloquea el acceso al dashboard** automáticamente hasta regularizar. |
| **Reembolso** | No hay flujo automático: se gestiona **manual** (reembolso en el panel de PayPhone o transferencia inversa) y se deja **nota** en el registro. |

---

## 8. ¿Dónde vive cada dato? (trazabilidad de punta a punta)

| Dato | Dónde se guarda | Aplica a |
|---|---|---|
| Intención de contratación (plan, montos, datos fiscales, estado) | `checkout_intents` | Ambos |
| El pago en sí (método, monto, estado, id de transacción) | `payment_intents` | Ambos |
| Comprobante subido (archivo) | Bucket privado `payment-proofs` (URL firmada 10 min) | Transferencia |
| Notificación cruda de PayPhone | `provider_webhook_events` | PayPhone |
| Decisión de Simplia (aprobar/rechazar/pedir info + comentarios) | `payment_reviews` | Ambos |
| T&C aceptados (versión, fecha, IP) | `terms_acceptances` | Ambos |
| Factura (número, fecha, montos, estado issued/pending) | `tax_documents` | Ambos |
| Período recurrente cerrado (base + excedentes + estado de pago) | `organization_billing_periods` | Recurrente |
| Suscripción del negocio (plan, estado, renovación) | `organization_subscriptions` | Ambos |

---

## 9. Glosario de estados

- **`pending_review`** — el cliente envió comprobante y espera revisión de Simplia.
- **`approved`** — pago aprobado; el cliente ya puede crear su cuenta.
- **`rejected` / `requires_information`** — Simplia rechazó o pidió más datos; el cliente reintenta.
- **`pending_issue`** (factura) — aprobado el pago, falta emitir/registrar la factura.
- **`issued`** (factura) — factura ya emitida y registrada.
- **`paid` / `pending` / `waived`** (período recurrente) — marcador manual de si el mes se pagó, está pendiente o se condonó.

---

Confidencial — Uso interno Simplia
