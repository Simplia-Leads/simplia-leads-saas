# Estado de go-live de PayPhone (producción) — handoff

| Campo | Valor |
|---|---|
| Fecha | 2026-07-21 |
| Estado | **Credenciales de producción puestas.** Pendiente: smoke test con tarjeta real + confirmar dominio en panel. |
| Camino elegido | **Cajita client-side (gratis, SIN VPS).** El proxy/VPS es un upgrade OPCIONAL para después (ver SL-PMO-003 §1-bis / §7-bis). |
| Runbook completo | `SL-PMO-004_Paso_a_Produccion_PayPhone` (docs/business) |
| Guía operativa (recurrente, ambos métodos) | `SL-PMO-005_Guia_Operativa_Pagos_Facturacion` (docs/business) |

---

## ✅ Hecho (2026-07-21)

1. **Credenciales de PRODUCCIÓN seteadas** en Supabase (proyecto `imfgvtcqisknzuyzhsur`):
   - `PAYPHONE_TOKEN` — token de la app de producción (**cambió**).
   - `PAYPHONE_STORE_ID` = `fb0c0adb-6472-43c9-afe8-7016e00beaad` (**NO cambió** — misma tienda toggleada a producción; confirmado).
   - Secretos actualizados `2026-07-21T23:59Z`. Toman efecto en la siguiente invocación (sin re-desplegar).
2. **Bandera de activación** `billing_settings.active_payment_provider` = `{active:"manual_bank", online:["payphone"], prepared:["payphone"], stripe:"out_of_scope"}` → botón "Tarjeta" encendido.
3. **Verificado (sin tarjeta real):** botón "Tarjeta de crédito o débito" **habilitado** en `/checkout` de prod ("Paga con tarjeta al instante", ya no "Próximamente"). Frontend usa la **Cajita** (`preparePayphoneCajita`, `CheckoutPage.tsx`), que es el camino que esquiva el geo-bloqueo. `APP_BASE_URL` ya seteado.

## ⬜ Pendiente

### 1. Smoke test con TARJETA REAL (siguiente sesión)
> ⚠️ La tarjeta de prueba `4009 3130 0005 3066` **YA NO funciona** en producción. Se necesita una **tarjeta real, monto bajo**.

Pasos:
1. Ir a `https://simplia-leads-saas.gerencia-49f.workers.dev/checkout`, llenar datos, aceptar T&C, elegir **"Tarjeta"**, pagar en la Cajita con tarjeta real.
2. Verificar en **PayPhone → Transacciones**: pago **aprobado (check verde)** y que **NO se reverse** a los ~5 min.
3. Verificar en `/admin` (o BD): `payment_intent` → `approved`, se crea `tax_document` (pending_issue), llega el correo de registro.
4. (Opcional) reembolsar ese pago de prueba desde el panel de PayPhone.

### 2. Confirmar panel de PayPhone (app de producción)
- **Dominio web** = `simplia-leads-saas.gerencia-49f.workers.dev`
- **Url de respuesta** = `https://simplia-leads-saas.gerencia-49f.workers.dev/checkout/status`
- (Probablemente ya está por ser la misma tienda; confirmar. Si el dominio no está autorizado, PayPhone no deja completar el pago.)

## 🔴 Kill-switch (si algo sale mal)
Poner `active_payment_provider.online = []` (SQL en `billing_settings`) → apaga la tarjeta al instante; queda solo transferencia bancaria (que nunca deja de operar). No requiere desplegar.

## 🔑 Seguridad
El token de producción se manejó en una sesión de chat el 2026-07-21 → **rotar el `PAYPHONE_TOKEN`** (y regenerar el `SUPABASE_ACCESS_TOKEN` usado) cuando sea posible.

## Nota de seguridad del modelo (concesión Cajita)
Mientras no exista el **proxy** (SL-PMO-003), el backend **no re-verifica** cada pago (geo-bloqueo del Confirm) y confía en lo que reporta el navegador. Es aceptable para volumen bajo **revisando cada pago a mano en el panel de PayPhone**. Migrar al proxy (~USD 9–15/mes) cuando se cumpla un disparador de SL-PMO-003 §7-bis (primer cliente real con tarjeta, volumen, etc.).

## Cobro recurrente (ambos métodos)
No hay cobro recurrente automático (ni transferencia ni PayPhone). Los períodos cierran solos (`close_due_billing_periods`) pero **nadie cobra automáticamente**; se marca el pago a mano en `/admin → Facturas`. PayPhone no entrega token de tarjeta reutilizable en este flujo (tokenización = fase futura, SL-PMO-002 §30.3). Detalle operativo en `SL-PMO-005`.
