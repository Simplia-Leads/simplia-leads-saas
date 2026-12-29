# Guía de paso a Producción de PayPhone (de modo prueba a cobros reales)

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-004 |
| Versión | 1.1 |
| Fecha | 2026-12-29 |
| Estado | Guía operativa (runbook) |
| Propietario | Tecnología |
| Audiencia | Tecnología / quien opere el despliegue |
| Documentos relacionados | SL-PMO-002 (Estrategia de Pagos) · SL-PMO-003 (Desbloqueo geo-restricción) · PROJECT_STATUS §13.7/§13.8 |
| Confidencialidad | Uso interno Simplia |

---

## 1. Propósito

Explicar, paso a paso y con precisión, **qué hay que cambiar para pasar el cobro con tarjeta (PayPhone) de "modo prueba" a "producción" (cobros reales)**, dónde exactamente se cambia cada cosa, cómo probar que quedó bien, y cómo apagarlo rápido si algo sale mal. También aclara una duda frecuente: **la trazabilidad de un pago por transferencia y uno por PayPhone es idéntica**.

Este documento es un **runbook**: una lista de acciones concretas. No decide la estrategia (eso está en SL-PMO-003).

---

## 2. Qué se maneja HOY (estado de partida)

- **App PayPhone: de PRUEBA.** Los secretos `PAYPHONE_TOKEN` y `PAYPHONE_STORE_ID` corresponden a la aplicación de **pruebas** (usuario "Probador", tarjetas de prueba). Ningún cobro es dinero real.
- **Método de cobro con tarjeta: Cajita client-side** (el pago se confirma desde el navegador del cliente; ver SL-PMO-003 §5.3 y PROJECT_STATUS §13.8). El servidor **no** re-verifica por el geo-bloqueo → concesión de seguridad válida **solo en prueba**.
- **Dominio de la app:** el de Cloudflare (p. ej. `https://simplia-leads-saas.gerencia-49f.workers.dev`), configurado en el secreto `APP_BASE_URL` y en el panel de PayPhone (Dominio web / Url de respuesta).
- **Interruptor:** la bandera `billing_settings.active_payment_provider.online` incluye `"payphone"`, por eso el botón "Tarjeta" aparece en el checkout.

> **Importante:** pasar a producción con la **Cajita tal cual** (sin proxy) significa cobrar dinero real **manteniendo la concesión de seguridad**. Eso solo es aceptable de forma transitoria y con revisión manual de cada pago (ver SL-PMO-003 §7-bis). El estado final seguro requiere el **proxy** (paso 4).

---

## 3. Aclaración clave — la trazabilidad es IDÉNTICA para transferencia y PayPhone

Duda frecuente: *"¿el pago con comprobante y el de PayPhone quedan igual de bien registrados para facturar?"* → **Sí, exactamente igual.** Ambos caminos desembocan en el mismo linaje de datos:

```
Transferencia (comprobante) ─┐
                             ├─► payment_intents ─► approveCheckoutPayment() ─► tax_document (pending_issue) + correo de registro
PayPhone (tarjeta)         ──┘
```

- La **única** diferencia es **cómo entra el pago**: en transferencia el cliente **sube un comprobante** y Simplia lo **aprueba a mano**; en PayPhone el pago **se aprueba solo** (Cajita) — pero de ahí en adelante **todo es igual**: mismo `payment_intents`, misma función `approveCheckoutPayment`, mismo `tax_document`, mismo correo, mismo registro de factura SRI.
- Por eso **no hay que hacer nada especial de facturación** para PayPhone: el equipo registra la factura igual que con transferencia (ver SL-PMO-005).

---

## 4. Checklist de paso a producción (en orden)

### Paso 1 — Credenciales de la app de producción de PayPhone
En el panel de PayPhone, crear/usar la app de **producción** (tipo "Web", no la de prueba) y obtener su **Token** y **StoreID** reales. Luego reemplazar los secretos en Supabase (proyecto `imfgvtcqisknzuyzhsur`):

```
npx supabase secrets set PAYPHONE_TOKEN="<token-produccion>" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set PAYPHONE_STORE_ID="<store-id-produccion>" --project-ref imfgvtcqisknzuyzhsur
```

> Toma efecto en la siguiente invocación (no requiere re-desplegar las funciones). El Token nunca va al frontend.

### Paso 2 — Panel de PayPhone (producción): dominio y URL de respuesta
En la app de producción de PayPhone:
- **Dominio web** = el dominio real de producción de la app (el mismo de `APP_BASE_URL`).
- **Url de respuesta** = `<dominio>/checkout/status`.

> Si el dominio cambia respecto al de prueba, actualizar también el secreto `APP_BASE_URL` (`npx supabase secrets set APP_BASE_URL="https://<dominio-prod>" ...`). PayPhone solo respeta el retorno si el dominio está autorizado aquí.

### Paso 3 — Bandera de activación
Confirmar que `billing_settings.active_payment_provider.online` incluye `"payphone"` (habilita el botón "Tarjeta"). Es un JSON en la tabla `billing_settings`, key `active_payment_provider`, forma:

```json
{ "active": "manual_bank", "online": ["payphone"], "prepared": ["payphone"], "stripe": "out_of_scope" }
```

- Para **prender** la tarjeta: `online` debe contener `"payphone"`.
- Para **apagarla** sin desplegar (kill-switch): dejar `online: []` → el checkout muestra solo transferencia.

### Paso 4 — (Si Dirección aprobó proxy A/B) volver el Confirm a server-side
Este es el paso que **quita la concesión de seguridad** y deja el cobro seguro para dinero real:
- Montar el **servidor puente (proxy)** con IP de Ecuador (Opción A) o foránea con whitelist (Opción B) — ver SL-PMO-003.
- Enrutar las llamadas a PayPhone (`Prepare`/`Confirm`) **a través del proxy**, de modo que el **servidor** vuelva a **verificar cada pago** en vez de confiar en el navegador.
- A partir de ahí, la Cajita client-side deja de ser necesaria como mecanismo de confianza (puede seguir como UI, pero el Confirm autoritativo lo hace el servidor vía proxy).

> **Sin este paso 4**, si el servidor no logra confirmar un pago con PayPhone, el pago queda «En verificación» y Simplia lo revisa a mano en `/admin`. Desde el 2026-12-29 ya no se aprueba con lo que dice el navegador (`docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md` §5).

### Paso 5 — Smoke test (prueba de humo con dinero real)
1. Hacer **un** pago real con **tarjeta propia y monto bajo** en `<dominio>/checkout`.
2. Verificar en **PayPhone → Transacciones** que quede **aprobado (check verde)** y **no se reverse** a los ~5 min.
3. Verificar en `/admin` que el `payment_intent` quede **`approved`**, se genere el **`tax_document`** y llegue el **correo de registro**.
4. (Opcional) reembolsar ese pago de prueba desde el panel de PayPhone.

> **Dónde ver la plata real (encontrado 2026-08-19, ver `PAYPHONE_GOLIVE_ESTADO.md §3`):** el panel "PayPhone Developers" → Probadores → Transacciones es solo el histórico de **certificación/pruebas**, no muestra pagos reales. La plata real se ve en el portal separado **PayPhone Business** (`appstore.payphonetodoesposible.com`) → Gestión de Saldo → Saldo → Estado de cuenta — y no cae directo a un banco, se acumula en una **billetera interna** que hay que retirar a mano (`Cuentas bancarias` + `Retiro`) una vez registrada una cuenta.

### Paso 6 — Rollback / kill-switch (si algo sale mal)
- **Apagar la tarjeta al instante, sin desplegar:** poner `active_payment_provider.online = []` (el checkout vuelve a solo **transferencia bancaria**, que nunca deja de operar).
- Volver a credenciales de prueba si hiciera falta (revertir el Paso 1).

---

## 5. Resumen "dónde se cambia cada cosa"

| Qué | Dónde | Cómo |
|---|---|---|
| Token / StoreID de PayPhone | Secretos de Supabase | `supabase secrets set PAYPHONE_TOKEN / PAYPHONE_STORE_ID` |
| Dominio y URL de retorno | Panel de PayPhone (app producción) + secreto `APP_BASE_URL` | Dominio web + Url de respuesta = dominio prod |
| Prender/apagar tarjeta | Tabla `billing_settings` → `active_payment_provider.online` | `["payphone"]` prende · `[]` apaga |
| Verificación segura (dinero real) | Servidor puente (proxy) | Enrutar Confirm por el proxy (Paso 4, requiere decisión SL-PMO-003) |

---

## 6. Nota sobre el cobro recurrente

Este runbook cubre el **pago inicial** con tarjeta. El **cobro mensual recurrente automático NO existe** (PayPhone, en el flujo actual, no entrega un token de tarjeta reutilizable — SL-PMO-002 §30.3). El recurrente se maneja **manual** (ver SL-PMO-005 §4). Activar el recurrente tokenizado es una fase futura aparte, que requiere una autorización de tokenización distinta de la Notificación Externa.

---

Confidencial — Uso interno Simplia
