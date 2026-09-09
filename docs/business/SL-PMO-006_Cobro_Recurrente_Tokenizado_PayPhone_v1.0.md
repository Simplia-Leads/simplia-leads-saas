# Cobro recurrente automático con tarjeta (tokenización PayPhone)

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-006 |
| Versión | 1.1 |
| Fecha | 2026-07-21 · actualizado 2026-09-09 |
| Estado | **Compuerta #1 (habilitación de PayPhone) APROBADA 2026-08-07** (ticket DOC-923, Anexo A). Funcionalidad sigue **dormida**: falta la compuerta #2 (proxy/VPS, SL-PMO-003 §9, aún sin decisión de Dirección) + construir §4 (consentimiento, vault, cron). **Actualización 2026-09-09**: se verificó en vivo que `POST /api/Links` (usado por el módulo de Cobros, SL-PMO-016, dirección de dinero opuesta a esta) NO tiene geo-bloqueo. **`POST /api/transaction/web` — el endpoint que este documento necesita — NO se ha probado** y sigue asumiéndose bloqueado, porque probarlo exige antes construir la captura del `cardToken` (§4, punto 1, todavía sin código) y mueve dinero real dos veces (obtener el token + probar el cargo). No vale la pena probarlo suelto: se prueba naturalmente al construir §4 de una vez. Ver también §4-bis (política de reintentos, cerrada 2026-09-09). |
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

## 4-bis. Qué pasa si el cargo automático falla (política de reintentos, cerrada 2026-09-09)

Esto no estaba especificado — el §4 solo decía "reintentos/dunning" sin números. Queda así:

**Reintentos automáticos: dos, y se detienen ahí.**

```
Día 0 (vencimiento)  → intento automático #1 con el cardToken guardado
Día 1                → intento automático #2 con el mismo token
   ├─ APRUEBA → periodo pagado, listo
   └─ FALLA DE NUEVO → se deja de intentar cobrar la tarjeta sola
```

**Por qué exactamente dos y no más:** las redes de tarjetas (Visa/Mastercard) penalizan a los comercios que reintentan cargos rechazados de forma repetida y automática — puede marcar la cuenta comercial de Simplia ante PayPhone como de riesgo. Un segundo intento al día siguiente cubre el caso típico de fondos insuficientes pasajeros; segundo un fallo, seguir insistiendo solo es mala práctica de la industria de pagos, no una decisión de producto.

**Después de los dos intentos fallidos, entra la política de cobranza que YA EXISTE** (`recurring_dunning_v2`, avisos a 1/3/5 días después del vencimiento, suspensión a los 8 días, escalamiento a los 15) — la tokenización no la reemplaza, solo le agrega un primer intento automático delante. Si el cargo funciona, nadie hace nada. Si falla, el negocio recibe los mismos avisos y plazos que ya recibiría hoy por no haber pagado a mano.

**La pregunta que faltaba responder: si el cliente recarga fondos después de los dos intentos fallidos, ¿cómo se le cobra?** No reintentando la tarjeta a ciegas por más días — eso es justo lo que se acaba de descartar. **Cada correo de cobranza (1, 3 y 5 días) lleva un link de pago nuevo**, generado con la misma API de Links que ya se verificó libre de geo-bloqueo (§2, actualización de estado arriba). El cliente decide el momento y hace clic cuando tenga fondos, en vez de que el sistema adivine cuándo reintentar. Opcionalmente, el propio tablero puede ofrecer un botón "Reintentar mi tarjeta guardada" — que es distinto de un reintento automático del comercio, porque aquí es el cliente quien lo pide.

## 4-ter. Plan de prueba diferido: cómo eliminar el VPS de esta compuerta, cuando se decida retomarlo

**Diferido a propósito el 2026-09-09** — no porque no importe, sino porque no vale la pena probarlo suelto (mueve dinero real dos veces y exige código que hoy no existe). Queda aquí completo para que, cuando se diga "probemos esto", no haya que volver a pensarlo desde cero: con qué, por qué, y qué haría.

**La pregunta que responde esta prueba:** ¿el endpoint de cobro con tarjeta guardada (`POST /api/transaction/web`) sufre el mismo geo-bloqueo que el Botón de Pago, o se comporta como la API de Links, que se verificó libre de bloqueo el 2026-09-09 (ver Estado, arriba)? La respuesta decide si el VPS (~USD 17–24/mes, SL-PMO-003) es obligatorio para el cobro recurrente o si se puede eliminar por completo.

**Por qué no se sabe todavía:** son dos endpoints distintos de PayPhone. Que uno no esté bloqueado no dice nada del otro — son productos diferentes con validaciones propias. Solo se sabe probando.

### Qué se necesita antes de poder probar

1. **Un `cardToken` real.** Hoy no existe ningún camino para conseguirlo: se verificó que el checkout actual no envía ningún parámetro que le pida a PayPhone generar un token. Hace falta agregar temporalmente ese parámetro a una llamada real de Prepare/Cajita.
2. **Una tarjeta real de prueba** (de la empresa, no de un cliente) para completar ese primer pago.
3. **Capacidad de reversar el mismo día antes de las 20:00**, por si el segundo paso (la prueba de cargo con token) sale aprobada — ver la restricción de reversión de PayPhone ya documentada en SL-PMO-016 §12.2.

### Los pasos, en orden

```
Paso 1 — Conseguir el token
   Agregar el parámetro de tokenización a una llamada real de Prepare/Cajita.
   Completar un pago real y pequeño (ej. USD 1) con una tarjeta de la empresa.
   → PayPhone devuelve el cardToken en el Confirm (client-side, vía Cajita,
     así que este paso NO pasa por el geo-bloqueo — ya se sabe que funciona).

Paso 2 — Probar el cargo con ese token
   Desplegar una función de borde temporal (mismo patrón que la prueba de
   Links del 2026-09-09: secretos fuera del código, se borra al terminar)
   que llame a POST /api/transaction/web con el cardToken del paso 1,
   directamente desde Supabase — sin proxy.

Paso 3 — Leer el resultado
   ├─ Responde con un estado (aprobado o rechazado, no importa cuál)
   │    → la petición SÍ llegó a PayPhone → NO hay geo-bloqueo →
   │      el VPS deja de ser necesario para el cobro recurrente
   └─ Falla la conexión antes de obtener respuesta HTTP
        → geo-bloqueo confirmado → el VPS sigue siendo obligatorio,
          tal como está diseñado hoy en este documento

Paso 4 — Si el paso 2 aprobó el cargo
   Reversar antes de las 20:00 del mismo día (PayPhone, monto total,
   sin opción parcial). Si no se reversa a tiempo, ese dinero queda
   cobrado de verdad — de ahí la importancia de correr esto temprano
   en el día, no en la tarde.

Paso 5 — Limpieza
   Borrar la función de borde temporal y los secretos, igual que se
   hizo con la prueba de Links.
```

**Qué se gana si sale bien:** se elimina el VPS (~USD 17–24/mes) para siempre en este flujo, y §4 de este documento se construye directo contra PayPhone, sin capa intermedia — igual que ya se simplificó el módulo de Cobros (SL-PMO-016) para el flujo de links.

**Qué se gana si sale mal:** una confirmación real, no una suposición, de que el VPS es indispensable — y entonces la decisión de Dirección de SL-PMO-003 §9 deja de estar pendiente por falta de información y pasa a ser una decisión de costo pura.

## 5. Checklist de activación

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
