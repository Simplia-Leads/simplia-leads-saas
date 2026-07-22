# Cobro recurrente automático con tarjeta (tokenización PayPhone)

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-006 |
| Versión | 1.0 |
| Fecha | 2026-07-21 |
| Estado | Diseño + runbook de activación (funcionalidad **dormida** hasta cumplir las compuertas) |
| Propietario | Tecnología |
| Documentos relacionados | SL-PMO-002 §30.3 · SL-PMO-003 (proxy) · SL-PMO-004 (paso a prod) · SL-PMO-005 (operativa) |
| Confidencialidad | Uso interno Simplia |

---

## 1. Propósito
Dejar documentado —y con el "medio código" ya en su lugar— el **cobro recurrente automático con tarjeta** vía tokenización de PayPhone, para poder **activarlo con un flag** cuando se cumplan sus dos compuertas externas. Hoy el recurrente se cobra **manual** (transferencia + comprobante; ver SL-PMO-005 y `RECURRING_BILLING_IMPLEMENTACION.md`).

## 2. Factibilidad (confirmada) y compuertas
PayPhone **sí ofrece tokenización**: en un pago inicial con tarjeta aprobado se obtiene un `cardToken`, y luego se cobra con ese token vía API sin re-pedir la tarjeta. **Dos compuertas externas que NO se resuelven con código:**
1. **Habilitación de PayPhone**: enviar el formulario de autorización de tokenización. Revisión **3–5 días hábiles**. Solo **Visa/Mastercard**. El comercio debe mantener **10% del saldo tokenizado por 6 meses**.
2. **El proxy/VPS es OBLIGATORIO** (SL-PMO-003): el cobro recurrente corre en un **cron sin navegador**, así que la llamada sale del servidor → geo-bloqueo → debe pasar por el proxy de Ecuador. La concesión Cajita client-side NO aplica aquí.

> Mientras falte cualquiera de las dos, el cobro tokenizado queda **dormido**. El recurrente sigue manual.

## 3. API de PayPhone (referencia)
- **Obtener `cardToken`**: el pago inicial (Cajita/botón) debe pedir tokenización y ser **aprobado por el emisor**; el Confirm devuelve `ctoken` (+ `ID`, `ClientTransactionID`, datos del tarjetahabiente). Requiere **consentimiento explícito** del cliente.
- **Cobrar con token**: `POST https://pay.payphonetodoesposible.com/api/transaction/web`
  - Headers: `Authorization: bearer <token>`, `Content-Type: application/json`.
  - Body: `cardToken`, `cardHolder` (nombre **cifrado AES-256-CBC sin IV**), `amount` (centavos), `clientTransactionId`, `currency`, `storeId`, `phoneNumber`, `email`, `documentId`, `order` (`billTo` + `lineItems`).
  - Respuesta: `{cardToken, authorizationCode, status, statusCode, transactionId}` (`statusCode=3`/`Approved` = capturado).

## 4. Diseño para activar (qué falta construir)
Ya en su lugar: el **proxy enabler** (`payphoneFetch` enruta por `PAYPHONE_PROXY_URL`) + el mini-servidor `infra/payphone-proxy/`.

Falta (construir cuando se abran las compuertas):
1. **Consentimiento + captura del `ctoken`** en el pago inicial (`CheckoutPage` + `confirmPayphoneCajita`/redirección): checkbox "guardar tarjeta para cobro automático"; si hay consentimiento, pedir tokenización y capturar `ctoken`.
2. **Guardar el token seguro**: vault por-org (patrón `get_organization_secret`), `payphone_card_token` + `cardHolder` cifrado (helper AES-256-CBC en `_shared/`) + metadata (marca, últimos 4, consentimiento, fecha). Nunca al frontend.
3. **Cron de cobro** `charge_due_tokenized_periods` (edge function invocada por cron): para períodos vencidos con token + `PAYPHONE_PROXY_URL` + flag por-org `tokenization_enabled` → `POST /api/transaction/web` **vía proxy** → aprobado: marca período `paid` + `tax_document` (reusa la ruta de aprobación recurrente); fallo: reintentos/dunning → `past_due` → `suspended`. **Gating triple** (proxy + flag + token) ⇒ no-op si falta cualquiera.

## 5. Checklist de activación
1. Solicitar y obtener la **habilitación de tokenización** de PayPhone (formulario; 3–5 días).
2. Levantar el **proxy/VPS de Ecuador** (SL-PMO-003 Opción A/B): `deno run infra/payphone-proxy/server.ts` con `PAYPHONE_PROXY_SECRET`.
3. `supabase secrets set PAYPHONE_PROXY_URL=... PAYPHONE_PROXY_SECRET=... --project-ref imfgvtcqisknzuyzhsur`.
4. Smoke: un pago inicial con consentimiento → verificar que se guarda el `ctoken`.
5. Construir/activar el cron `charge_due_tokenized_periods` + flag `tokenization_enabled` por-org.
6. Smoke de cobro recurrente con tarjeta real y monto bajo (mismo criterio que SL-PMO-004 §5).

## 6. Kill-switch
Quitar `PAYPHONE_PROXY_URL` (el cobro tokenizado deja de correr; sin proxy es no-op) o apagar el flag `tokenization_enabled`. El recurrente vuelve a manual.

---
Confidencial — Uso interno Simplia
