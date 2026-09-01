# Estado de go-live de PayPhone (producción) — handoff

| Campo | Valor |
|---|---|
| Fecha | 2026-07-21 (última actualización operativa: 2026-08-19) |
| Estado | **Smoke test con tarjeta real de $1 hecho y verificado (2026-08-19)** — ver §3 "Dónde ver la plata real". Pendiente: registrar cuenta bancaria en PayPhone Business (no hay ninguna cargada todavía). |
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

## ✅ Smoke test con TARJETA REAL — hecho (2026-08-19)

Se hizo un pago real de **$1.00** en `/checkout` (código de descuento temporal `SMOKETEST1USD` para bajar el monto del plan más barato a $1) usando una tarjeta real. Aprobado, sin reversión, cuenta + suscripción provisionadas. Durante esta prueba se encontraron y corrigieron 2 bugs de producción reales (fallo silencioso de `tax_document` por asimetría del clamp de descuento, y un gap de seguridad en la confirmación de la Cajita que no comparaba el monto pagado contra el esperado) — ver `SL-PMO-003`/`SL-PMO-006` para el detalle.

## 3. Dónde ver la plata real (dos portales distintos de PayPhone — no confundir)

PayPhone tiene **dos portales separados** con URLs y propósitos distintos:

- **PayPhone Developers** (gestión de apps/tokens/StoreID — donde se configuran las credenciales que usa el backend). Su sección **"Probadores" → "Transacciones"** (título de página: "Transacciones de pruebas") es el histórico de **certificación/pruebas** — se confirmó cruzando una fila visible ahí (`Transacción# 89253927`) contra el post-mortem documentado en `PROJECT_STATUS.md §13.8` (esa transacción se reversó por no confirmarse, del smoke test de julio). **El pago real de $1 de agosto NO aparece ahí.**
- **PayPhone Business** (`appstore.payphonetodoesposible.com`) — el portal real de ventas/liquidación de la tienda. Aquí es donde efectivamente se ve la plata:
  - **Gestión de Saldo → Saldo → Estado de cuenta**: cada movimiento real de la billetera. El $1 del smoke test aparece ahí como `Crédito $1.00, PAGOS WEB, referencia "SimpliaLeads Lukas Strahl"`, con un `Débito -$0.06` de comisión de PayPhone (**6% sobre el monto**), dejando un saldo de **$0.94**.
  - **La plata NO cae directo a una cuenta bancaria** — se acumula en una **billetera interna de PayPhone** ("Saldo PayPhone"). Es dinero disponible, pero todavía dentro de PayPhone.
  - **Gestión de Saldo → Cuentas bancarias**: a fecha 2026-08-19, **0 cuentas registradas** ("No se encontraron resultados"). Sin esto no hay forma de sacar la plata del saldo.
  - **Gestión de Saldo → Retiro**: la acción para mover el saldo de la billetera a una cuenta bancaria ya registrada. **No verificado todavía** si es instantáneo o toma días hábiles — pendiente de probar una vez se registre una cuenta.

**Pendiente real**: registrar una cuenta bancaria en PayPhone Business (`Cuentas bancarias → Registrar cuenta bancaria`) antes de que se acumule más saldo sin salida configurada, y luego probar un `Retiro` para confirmar tiempos de acreditación.

### Confirmar panel de PayPhone (app de producción)
- **Dominio web** = `https://leads.simpliaconsulting.com` — **con `https://`**. El panel valida el campo como URL completa y rechaza el dominio pelado con *"Ingrese una url válida Ej. https://midominio.com"* (verificado en vivo 2026-09-01). Este documento decía antes `simplia-leads-saas.gerencia-49f.workers.dev` sin esquema, lo que inducía al error; `SL-PMO-004` §28 sí lo tenía bien.
- **Url de respuesta** = `https://leads.simpliaconsulting.com/checkout/status`
- **Durante la convivencia de dominios**: el campo admite **varios dominios autorizados**. Conviene dejar también `https://simplia-leads-saas.gerencia-49f.workers.dev` mientras el dominio viejo siga activo — si alguien llega al checkout por un enlace antiguo (correo ya enviado, marcador), PayPhone rechazaría el pago desde un dominio no autorizado.
- (Probablemente ya está por ser la misma tienda; confirmar. Si el dominio no está autorizado, PayPhone no deja completar el pago.)

## 🔴 Kill-switch (si algo sale mal)
Poner `active_payment_provider.online = []` (SQL en `billing_settings`) → apaga la tarjeta al instante; queda solo transferencia bancaria (que nunca deja de operar). No requiere desplegar.

## 🔑 Seguridad
El token de producción se manejó en una sesión de chat el 2026-07-21 → **rotar el `PAYPHONE_TOKEN`** (y regenerar el `SUPABASE_ACCESS_TOKEN` usado) cuando sea posible.

## Nota de seguridad del modelo (concesión Cajita)
Mientras no exista el **proxy** (SL-PMO-003), el backend **no re-verifica** cada pago (geo-bloqueo del Confirm) y confía en lo que reporta el navegador. Es aceptable para volumen bajo **revisando cada pago a mano en el panel de PayPhone**. Migrar al proxy (~USD 9–15/mes) cuando se cumpla un disparador de SL-PMO-003 §7-bis (primer cliente real con tarjeta, volumen, etc.).

## Cobro recurrente (ambos métodos)
No hay cobro recurrente automático (ni transferencia ni PayPhone). Los períodos cierran solos (`close_due_billing_periods`) pero **nadie cobra automáticamente**; se marca el pago a mano en `/admin → Facturas`. PayPhone no entrega token de tarjeta reutilizable en este flujo (tokenización = fase futura, SL-PMO-002 §30.3). Detalle operativo en `SL-PMO-005`.
