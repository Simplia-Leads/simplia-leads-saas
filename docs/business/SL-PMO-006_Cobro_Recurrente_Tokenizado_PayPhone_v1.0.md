# Cobro recurrente automático con tarjeta (tokenización PayPhone)

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-006 |
| Versión | 1.0 |
| Fecha | 2026-07-21 |
| Estado | **Compuerta #1 (habilitación de PayPhone) APROBADA 2026-08-07** (ticket DOC-923, Anexo A). Funcionalidad sigue **dormida**: falta la compuerta #2 (proxy/VPS, SL-PMO-003 §9, aún sin decisión de Dirección) + construir §4 (consentimiento, vault, cron). |
| Propietario | Tecnología |
| Documentos relacionados | SL-PMO-002 §30.3 · SL-PMO-003 (proxy) · SL-PMO-004 (paso a prod) · SL-PMO-005 (operativa) |
| Confidencialidad | Uso interno Simplia |

---

## 1. Propósito
Dejar documentado —y con el "medio código" ya en su lugar— el **cobro recurrente automático con tarjeta** vía tokenización de PayPhone, para poder **activarlo con un flag** cuando se cumplan sus dos compuertas externas. Hoy el recurrente se cobra **manual** (transferencia + comprobante; ver SL-PMO-005 y `RECURRING_BILLING_IMPLEMENTACION.md`).

## 2. Factibilidad (confirmada) y compuertas
PayPhone **sí ofrece tokenización**: en un pago inicial con tarjeta aprobado se obtiene un `cardToken`, y luego se cobra con ese token vía API sin re-pedir la tarjeta. **Dos compuertas externas que NO se resuelven con código:**
1. **Habilitación de PayPhone** — ✅ **APROBADA 2026-08-07** (ticket DOC-923, ver Anexo A). Solo **Visa/Mastercard**. El comercio debe mantener **10% del saldo tokenizado por 6 meses**.
2. **El proxy/VPS es OBLIGATORIO** (SL-PMO-003) — ⏳ **pendiente**: el cobro recurrente corre en un **cron sin navegador**, así que la llamada sale del servidor → geo-bloqueo → debe pasar por el proxy de Ecuador. La concesión Cajita client-side NO aplica aquí.

> Con la compuerta #1 cerrada, solo falta la #2 (proxy) para poder construir y activar el cobro tokenizado. El recurrente sigue manual mientras tanto.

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
1. ✅ **Habilitación de tokenización de PayPhone — APROBADA 2026-08-07** (DOC-923, ver Anexo A).
2. ⏳ **Siguiente paso.** Levantar el **proxy/VPS de Ecuador** (SL-PMO-003 Opción A/B): `deno run infra/payphone-proxy/server.ts` con `PAYPHONE_PROXY_SECRET`.
3. `supabase secrets set PAYPHONE_PROXY_URL=... PAYPHONE_PROXY_SECRET=... --project-ref imfgvtcqisknzuyzhsur`.
4. Smoke: un pago inicial con consentimiento → verificar que se guarda el `ctoken`.
5. Construir/activar el cron `charge_due_tokenized_periods` + flag `tokenization_enabled` por-org.
6. Smoke de cobro recurrente con tarjeta real y monto bajo (mismo criterio que SL-PMO-004 §5).

## 6. Kill-switch
Quitar `PAYPHONE_PROXY_URL` (el cobro tokenizado deja de correr; sin proxy es no-op) o apagar el flag `tokenization_enabled`. El recurrente vuelve a manual.

---

## Anexo A — Solicitud de habilitación de tokenización

**✅ APROBADA por PayPhone — 2026-08-07** (ticket **DOC-923**, asunto "Activación de la funcionalidad: Tokenización"). Comentario textual de PayPhone: *"Se procedió con la habilitación del permiso de tokenización de tarjetas para el comercio indicado, permitiendo el uso de esta funcionalidad dentro de su integración de pagos."* Queda autorizado para: generar tokens de tarjetas, utilizar flujos de pago tokenizados, y procesar transacciones con tarjetas previamente tokenizadas.

**Configuración aplicada (según PayPhone):**
- RUC: `1793224254001` — Simplia S.A.S.
- Aplicación: `Simplia Leads Web`
- Permiso: *Permitir generar token de tarjeta*
- Descripción: *Tokenización de tarjeta por botón de pago (webcardtoken)*
- Estado: **Habilitado**
- Contacto para dudas adicionales: `comercial@business.payphone.app`

**Cómo llegó el aviso:** PayPhone respondió el 2026-08-07 al correo de contacto puesto en el formulario (Paolo Bertini, `4paolobertini@gmail.com` — ver datos del formulario abajo); Paolo lo reenvió a Justin el 2026-08-14.

**Historial completo del trámite (por qué costó 4 intentos llegar al canal correcto):**
1. **2026-07-22** — enviado a `support@help.payphone.app` (correo, formato Zendesk). Angie (soporte) respondió indicando reenviar a `requests.docs@payphone.app`.
2. **2026-07-27** — reenviado a `requests.docs@payphone.app` (mismo mensaje, sin editar). Generó el ticket **DOC-909**.
3. **2026-07-30** — PayPhone resolvió el ticket DOC-909 indicando que **ese medio tampoco es válido**: "no es posible procesar su solicitud actual por este medio... es indispensable enviar el requerimiento a través del nuevo formulario oficial" → `https://docs.payphone.app/tokenizacion`.
4. **2026-07-31** — completado y enviado el formulario oficial (ver datos abajo).
5. **2026-08-07** — ✅ **Aprobado** (DOC-923). ~1 semana desde el envío del formulario.

**Siguiente paso:** retomar §4-5 de este documento (consentimiento + vault + cron `charge_due_tokenized_periods`) **en paralelo con** resolver la compuerta #2 (proxy/VPS, SL-PMO-003) — construir el código no depende de tener el VPS ya, pero el cron no podrá cobrar de verdad hasta que el proxy esté levantado (mismo geo-bloqueo que bloqueaba el pago inicial).

**Datos enviados en el formulario oficial (2026-07-31):**
- Razón Social: `Simplia S.A.S.` · RUC: `1793224254001` · Nombre Comercial: `SimpliaLeads`
- Representante Legal / contacto del trámite: **Paolo Bertini** (`4paolobertini@gmail.com`, `+491766107262`)
- Sitio Web y Redes Sociales: `https://simpliaconsulting.com`
- **Términos y Condiciones**: `https://simplia-leads-saas.gerencia-49f.workers.dev/terminos` — página pública nueva, creada el 2026-07-31 específicamente porque este formulario la exige como campo obligatorio (antes los T&C solo se veían en un modal dentro del checkout, sin URL propia). Ver `TermsPage.tsx`.
- Aplicación Payphone a Habilitar: `Simplia Leads Web` · URL de Ambiente: `https://simplia-leads-saas.gerencia-49f.workers.dev`
- Volumen Estimado, Giro Comercial, Uso de la Tokenización, Consentimiento del Cliente y Tecnología de la Aplicación: descripciones del negocio/producto (SaaS de suscripción mensual/anual, tokenización con consentimiento explícito del cliente, stack React/TypeScript + Supabase + Cloudflare).
- Los 3 checkboxes de declaración (veracidad de la información, informar al usuario del uso/cargos, aceptar riesgo de suspensión por uso indebido) marcados.

**Otros canales (quedan como respaldo/seguimiento, ya no como vía primaria):**
- **Formulario "Hablar con un asesor"** en `https://payphone.app/soluciones/funcionalidades-especiales` (sección "Tokenización de tarjetas") — útil para acelerar seguimiento si no hay respuesta en el plazo.
- **Tu ejecutivo de cuenta de PayPhone**, si tienes uno asignado.

**Mensaje original enviado por correo (2026-07-22/27, ya superseded por el formulario — se conserva como referencia histórica):**

```
Asunto: Solicitud de habilitación de tokenización (cardToken) — 1793224254001

Estimado equipo de PayPhone:

Solicitamos la habilitación de la funcionalidad de tokenización (cardToken) para
cobros recurrentes, sobre nuestra integración ya operativa del Botón de Pago /
Cajita de Pagos.

Datos del comercio:
- RUC del comercio: 1793224254001
- Nombre del comercio: Simplia S.A.S.
- Giro del negocio: Servicios de tecnología, desarrollo de software y soluciones
  Software as a Service (SaaS).
- StoreID: fb0c0adb-6472-43c9-afe8-7016e00beaad

Caso de uso:
- SimpliaLeads es un SaaS por suscripción mensual. Hoy el pago inicial se cobra
  con el Botón de Pago / Cajita de Pagos (ya en producción). Buscamos habilitar
  la tokenización para que, con el consentimiento explícito del cliente en el
  primer pago, podamos generar cobros mensuales recurrentes automáticos sin
  pedirle nuevamente los datos de su tarjeta.
- Tarjetas: Visa y Mastercard.
- Entendemos el requisito de mantener el 10% del saldo tokenizado retenido por
  6 meses y lo aceptamos como parte del proceso.

Quedamos atentos a los siguientes pasos (formulario formal, documentación
adicional que requieran, o el enlace de autogestión si existe).

Información de contacto:
- Nombre: Justin Gomezcoello
- Teléfono: 0980267544
- Correo electrónico: justin.gomezcoello@simpliaconsulting.com

Saludos cordiales,
Justin Gomezcoello
Simplia S.A.S.
```

**Al recibir la aprobación:** guardar la confirmación de PayPhone (correo/documento) y avisar para retomar la §4-5 de este documento (construir consentimiento + vault + cron `charge_due_tokenized_periods`) en paralelo con el proxy/VPS.

---
Confidencial — Uso interno Simplia
