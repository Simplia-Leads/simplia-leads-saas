# Facturación al cliente: comprobante de cobro y factura

| Campo | Valor |
| --- | --- |
| Módulo | `/ajustes/facturacion` → "Facturas", `/admin` → Facturas |
| Estado | Desplegado a producción 2026-08-06; rediseño Brand V2 + acceso admin + correo del pago inicial 2026-08-19 |
| Decisión de producto | `docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md` |
| Migración | `supabase/migrations/20260807140000_customer_invoice_documents.sql` |

## 1. Qué es y qué no es

El documento que ve el cliente **no es una factura del SRI**. Es un comprobante de cobro propio de
SimpliaLeads, con su propio número (`INV-000001`, `INV-000002`...), generado automáticamente al cerrar
cada período de facturación — antes de que el cliente pague, como el "Amount due" de una factura de
OpenAI (el modelo visual de referencia para este documento).

Cuando Simplia efectivamente emite la factura en el portal del SRI, un admin registra ese número
(`document_number`, formato libre tipo `001-001-000000123`) y opcionalmente la clave de acceso y el
número de autorización, sobre el **mismo registro**. En ese momento el documento pasa de titularse
"Comprobante de cobro" a "Factura" — nunca se crean dos documentos distintos para un mismo período.

```
public.tax_documents
  invoice_number          -- INV-000001... (propio, siempre presente, generado al crear el registro)
  document_number         -- 001-001-000000123 (del SRI, null hasta que un admin lo registra)
  sri_authorization_number
  status                  -- pending_issue | issued | sent | failed | voided
```

`src/domain/billing/invoice.ts`'s `resolveInvoiceStage()` (espejo Deno en
`supabase/functions/_shared/invoice-model.ts`) es la única fuente de verdad de esa transición: título
"invoice" si `document_number` o `sri_authorization_number` no están vacíos, "receipt" en cualquier otro
caso. No se codifica esa decisión en ningún otro lugar.

## 2. Cuándo se genera

`public.create_invoice_for_billing_period(p_period_id)` se llama **de forma síncrona dentro de
`close_due_billing_periods()`** (el cron diario de las 05:10 UTC que cierra los períodos vencidos), no
después del pago. Está envuelta en su propio bloque `begin … exception when others then raise notice` —
un perfil de facturación faltante o inválido nunca debe revertir el cierre del período: un comprobante
que falta lo recupera el barrido de las 05:20; una suscripción cuyo `next_renewal_at` no avanzó, no.

La función es idempotente (se apoya en el índice parcial único `tax_documents_billing_period_uidx`, ya
existente desde `20260719120000_billing_hardening.sql`): llamarla dos veces para el mismo período
devuelve el mismo `id`, nunca crea un segundo documento.

Para el pago inicial (checkout, no un período recurrente), el documento se sigue creando en
`approveCheckoutPayment`/`approve_trial_conversion_payment`, igual que antes de este módulo — ese camino
no cambió, solo ganó las columnas nuevas (`invoice_number`, `seller_snapshot`, etc.).

## 3. Numeración

```sql
create sequence public.tax_document_number_seq start with 1;
-- invoice_number default: 'INV-' || lpad(nextval(...)::text, 6, '0')
```

Mismo patrón que `support_ticket_number_seq` (`SUP-000001`, `20260722120000_help_center_support.sql`).
Es una secuencia global, no por organización — no hay expectativa de correlativos por negocio.

## 4. IVA por país

El precio que paga el cliente **nunca cambia por su país** — los planes ya incluyen IVA para Ecuador. Lo
que cambia es cómo se desglosa ese mismo total en el documento:

- **`tax_id_country = 'EC'`**: se desglosa 15% de IVA. El cálculo es `subtotal = total / 1.15` y
  `tax = total - subtotal` (nunca `subtotal * 0.15`) — calcularlo así es lo que garantiza que
  `subtotal + tax` reconstruye el total dentro de la tolerancia de medio centavo que exige
  `tax_documents_total_identity_check`.
- **Cualquier otro país**: `subtotal = total`, `tax = 0`, sin línea de IVA, con la nota "Exportación de
  servicios — operación no gravada con IVA en Ecuador."

Esta lógica vive en `resolveTaxTreatment()` (`src/domain/billing/invoice.ts` ↔
`supabase/functions/_shared/billing-math.ts`), y en SQL dentro de `create_invoice_for_billing_period()`.
**El texto legal de esa nota y el tratamiento fiscal para clientes fuera de Ecuador no han sido
revisados por un contador** — es responsabilidad de negocio confirmarlo antes de que un cliente real no
ecuatoriano reciba uno de estos documentos.

## 5. El PDF: dónde y por qué se renderiza en el servidor

El PDF se genera **una sola vez, del lado del servidor** (`supabase/functions/_shared/pdf/`), nunca en
el navegador. Dos razones:

1. Tiene que poder adjuntarse a un correo enviado por un cron (`generate_pending_invoices`), donde no
   hay navegador.
2. Si existieran dos renderizadores (uno en el navegador para "ver/descargar" y otro en el servidor para
   el correo), terminarían divergiendo tarde o temprano — el PDF descargado y el que llega por correo
   mostrarían números distintos para el mismo documento.

`pdfPrimitives.ts` es un **fork portado** (no reimplementado desde cero) de la técnica de
`src/infrastructure/report/reportFileWriters.ts` — el mismo escritor de PDF 1.4 crudo sin dependencias,
con las fuentes Helvetica/Helvetica-Bold y codificación WinAnsi. `invoicePdf.ts` arma el layout
específico de la factura (banda de marca, bloques De/Para, monto destacado, tabla de líneas, totales,
pie) sobre esas primitivas.

**Gotcha heredado, no "arreglar"**: el filtro final de texto (`[^\x20-\x7E\xA0-\xFF]`) conserva
Latin-1 — así sobreviven `á é í ó ú ñ ¿ ¡ ·` — porque la fuente declara `/WinAnsiEncoding`. Cambiarlo a
UTF-8 rompería el renderizado en vez de mejorarlo. `tests/features/invoicePdf.test.mjs` prueba
explícitamente el viaje de ida y vuelta de "Razón · ñ · ¿".

El PDF se guarda en el bucket privado `tax-documents` (no se reutiliza `payment-proofs`, cuyo job de
limpieza borra objetos de ahí) y se entrega solo por URL firmada, minteada bajo demanda por
`ensureInvoicePdf` (`payments-onboarding-api/index.ts`). La expiración es parametrizable — 10 minutos por
defecto (`get_my_invoice_pdf`, `admin_get_invoice_pdf`, el caso normal de "ver/descargar"), 48 horas para
el correo del pago inicial (§11), porque ahí el cliente puede no abrir el correo de inmediato y todavía no
tiene cuenta desde la cual volver a pedir el link. **Nunca `window.open(await …)`** — rompe la cadena de
gesto del usuario y el navegador bloquea el popup en silencio (el mismo gotcha ya documentado para
adjuntos de soporte en `PANEL_DE_CONVERSACION.md`); el frontend resuelve la URL con antelación
(`InvoiceDetailDialog.tsx`, `PaymentReviewDialog.tsx`) y renderiza un `<a href>` real.

### 5.1 Rediseño Brand V2 y corrección de 3 bugs de branding (2026-08-19)

Un comprobante real (Coriesgos, plan Scale) mostró tres problemas simultáneos, todos corregidos en la
misma sesión:

1. **Paleta vieja**: `PDF_COLORS` (`pdfPrimitives.ts`) usaba los colores prohibidos por `CLAUDE.md`
   (`#152252`/`#203885`/`#f8c630`). Reemplazada por la paleta Brand V2 real (`#F5F5F8`, `#071D4F`,
   `#000B3A`, `#773AFB`, `#DFDDED`, `#5F6F8C`) — mismos valores que `resend.ts`, convertidos a fracciones
   0–1 para los operadores `rg`/`RG` del PDF crudo. Espejo aplicado en `InvoiceDetailDialog.tsx` (el
   `text-amber-400` de "Leads" pasó a `#773AFB`).
2. **Nombre del vendedor hardcodeado**: tanto el PDF (`invoicePdf.ts`) como el diálogo React
   (`InvoiceDetailDialog.tsx`) tenían el string literal `"Simplia Consulting"` en la banda del header,
   desconectado del `seller_snapshot` real y capaz de divergir de él. Eliminado — el header queda solo
   con el wordmark "SimpliaLeads"; el nombre legal fiscal sigue intacto en el bloque "De".
3. **RUC/dirección en blanco pese a estar configurados**: `invoiceViewModelFromDocRow` solo caía a los
   defaults de `invoiceSellerSnapshot()` cuando el objeto `seller_snapshot` completo estaba vacío
   (`{}`) — un snapshot con claves presentes pero valores vacíos (documentos creados antes de que
   `billing_settings.invoice_seller` tuviera datos completos) nunca activaba el fallback. Ahora se
   completa **campo por campo** (`sellerFromSnapshot`, `_shared/invoice-seller.ts`).
   **El emisor congelado manda sobre el de hoy** (2026-12-28, Codex en el PR #167): el pago inicial y la
   segunda cuota lo guardan en camelCase (`legalName`, `taxId`…), y las mensualidades
   (`create_invoice_for_billing_period()`) copian la fila `invoice_seller` en snake_case (`legal_name`…).
   Hasta ese día la forma snake_case se ignoraba y una mensualidad mostraba los datos fiscales de Simplia del
   día en que se abría, no los de cuando se creó; y la factura de la segunda cuota quedaba con `{}`. Ahora se
   leen las dos formas y la segunda cuota congela el emisor (`20261228140000`). Solo lo que el congelado no
   tiene se completa con el de hoy.
4. **Monto destacado en `USD 0.00` para un documento ya pagado**: `INVOICE_AMOUNT_LABELS.receipt` era
   siempre "Monto a pagar", y cuando `paymentStatus !== "pending"` el monto destacado se forzaba a `0`
   — un comprobante ya cobrado se veía como una factura de $0. `InvoiceViewModel` ganó dos campos nuevos,
   `headlineLabel`/`headlineAmountUsd` (deliberadamente **no** se reinterpretó `amountLabel`/
   `amountDueUsd`, que siguen significando "saldo pendiente" — `tests/features/invoiceModelParity.test.mjs`
   ya tenía un caso que depende de eso, "waived payment — amountDueUsd is zero"): con el documento pagado,
   el label pasa a "Monto pagado" y el monto destacado muestra el total, igual al patrón "Amount paid" vs
   "Amount due" de OpenAI que el propio código dice imitar.

Documentos ya generados quedan con el PDF viejo cacheado (`pdf_storage_path` no se re-renderiza solo) —
tras desplegar, se corrió una vez:
```sql
update public.tax_documents set pdf_storage_path = null where pdf_storage_path is not null;
```

## 6. El cron de las 05:20 UTC

`billing-generate-invoices` corre 10 minutos después de `billing-close-due-periods` y llama a la acción
`generate_pending_invoices` de `payments-onboarding-api`. **No genera documentos** (eso ya pasó de forma
síncrona al cerrar el período) — solo:

1. Renderiza y sube el PDF de cualquier documento que todavía no lo tenga (`pdf_storage_path is null`),
   en lotes de 25 por corrida.
2. Envía el correo COB-14 ("Comprobante de cobro disponible") a los documentos ligados a un período que
   todavía no se hayan notificado (`emailed_at is null`).

Está deliberadamente separado del cierre de período: una caída del correo nunca debe bloquear que un
período cierre y la suscripción avance a su siguiente ciclo.

## 7. Runbooks

**Regenerar el PDF de un documento** (por ejemplo, tras corregir manualmente un dato):
```sql
update public.tax_documents set pdf_storage_path = null where id = '<id>';
```
La próxima vez que se pida (`get_my_invoice_pdf` o el barrido de las 05:20) se vuelve a renderizar.

**Registrar la factura del SRI** (pasa el documento de "Comprobante de cobro" a "Factura"): desde
`/admin` → Facturas → abrir el pago → sección "Facturación SRI" → número de factura + fecha de emisión
(clave de acceso y autorización quedan deshabilitados hasta que exista integración automática con el
SRI). Esto llama a `admin_mark_tax_document_issued`, que además limpia `pdf_storage_path` para forzar el
re-render con el título nuevo — y **no** reenvía el correo COB-14, porque el cliente ya tiene el
comprobante.

**Anular un documento**: no hay una acción dedicada todavía; se actualiza `status = 'voided'` a mano vía
SQL. Si esto se vuelve frecuente, conviene una acción `admin_void_tax_document` explícita.

**Comprobar que ningún período se quedó sin su documento**:
```sql
-- INV-26 en supabase/scripts/whitebox_billing_invariants.sql
select p.id from public.organization_billing_periods p
where p.created_at < now() - interval '24 hours'
  and not exists (select 1 from public.tax_documents t where t.billing_period_id = p.id);
```

## 8. Verificación end to end (guion manual)

1. `/ajustes/facturacion` → "Facturas" lista los documentos existentes, título "Comprobante de cobro" en
   los que no tienen número del SRI.
2. Abrir el detalle: bloques De/Para, monto destacado, tabla de líneas, subtotal/IVA/total. Descargar el
   PDF y comparar cifra por cifra con la pantalla — deben coincidir al centavo porque comparten el mismo
   view model.
3. `/admin` → Facturas → "Facturación SRI" → registrar número + fecha → recargar `/ajustes/facturacion`:
   el mismo documento ahora dice "Factura" y muestra ambos números. `select count(*) from tax_documents`
   no debe cambiar.
4. `select public.close_due_billing_periods();` y luego invocar `generate_pending_invoices` dos veces
   seguidas → sin duplicados; la segunda corrida no encuentra nada pendiente.
5. `\i supabase/scripts/whitebox_billing_invariants.sql` → cero filas.

## 9. Correos de facturación Brand V2

Las variantes de cobranza `COB-01`…`COB-14` y consumo `CON-01`…`CON-04` usan el renderer compartido
Brand V2 y conservan sin cambios montos, vencimientos, gracia, suspensión, reactivación, documentos,
outbox e idempotencia. La fuente editorial y operativa uno-a-uno es
`docs/email/email-catalog.json`; el manual visual y sus evidencias están en
`docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md` y `.docx`. Cualquier cambio de texto o
CTA exige regenerar catálogo, evidencias y manual, además de ejecutar las pruebas de Brand V2.

## 10. Acceso del portal `/admin` al PDF (2026-08-19)

Hasta el 2026-08-19, `/admin` solo veía datos tabulares de `tax_documents` (concepto, estado, total) —
nunca el PDF en sí, a diferencia de `payment_proofs`, que ya traía URL firmada. Se agregó la acción admin
`admin_get_invoice_pdf` (`ADMIN_ACTIONS`, gateada `platform_admin`), que reutiliza el mismo
`ensureInvoicePdf` que ya usa el cliente vía `get_my_invoice_pdf` — sin el filtro por
`organization_id`, porque un `platform_admin` puede ver el comprobante de cualquier negocio. Frontend:
`PaymentsOnboardingClient.adminGetInvoicePdf(taxDocumentId)`, consumido desde
`PaymentReviewDialog.tsx` → `TaxDocumentRow` con un botón "Ver PDF" resuelto por `useQuery` de antemano
(mismo patrón anti-popup-bloqueado que el resto del módulo, ver §5).

## 11. Correo del comprobante en el pago inicial (2026-08-19)

Antes de esta fecha, aprobar el pago inicial (checkout, antes de que exista la cuenta) solo enviaba el
correo `PAY-INITIAL-APPROVED` ("Pago aprobado, crea tu cuenta") — sin mencionar el comprobante en
absoluto. El correo `COB-14` ("Comprobante de cobro disponible") no cubre este caso porque está
gateado a documentos con `billing_period_id`, y el pago inicial nunca tiene uno.

**Decisión de producto explícita (2026-08-19): correo separado, no combinado con "crea tu cuenta".**

Se agregó `renderInitialPaymentReceiptEmail` (`_shared/billing-emails.ts`), mismo copy/estilo que
`COB-14` pero con el CTA apuntando **directo al PDF** (signed URL de 48h vía `ensureInvoicePdf`, ver §5)
en vez de a `/ajustes/facturacion` — el cliente todavía no puede loguearse en este punto del flujo.
Enviado con `sendBestEffortRenderedEmail` (fire-and-forget, sin outbox/auditoría), **no** con
`sendAuditedBillingEmail`: en el pago inicial `checkout.organization_id` suele venir vacío (la
organización todavía no existe — el cliente recién va a crear su cuenta), y
`billing_notification_deliveries.organization_id` es `NOT NULL`, así que el flujo auditado de cobranza
no aplica aquí. Mismo patrón (best-effort, sin outbox) que el propio `PAY-INITIAL-APPROVED` al que
acompaña.

Cableado en dos puntos de `approveCheckoutPayment` (`payments-onboarding-api/index.ts`), inmediatamente
después de cada correo existente:
- Flujo normal (checkout inicial): después de `PAY-INITIAL-APPROVED`.
- Flujo de conversión de trial (`checkout.checkout_kind === "trial_conversion"`, que llama al RPC
  `approve_trial_conversion_payment` — ese RPC **sí** crea su propio `tax_documents`): después de
  `PAY-TRIAL-CONVERSION-ACTIVE`. Aquí la organización ya existe (viene de un trial en curso), pero se
  mantuvo el mismo envío best-effort por consistencia con el correo anterior de esa misma rama.

Ambos puntos son no bloqueantes (`try/catch` con `console.error`, igual que el resto de correos
best-effort de este archivo): un fallo al generar/enviar el comprobante nunca debe revertir la
aprobación del pago ya confirmada.

## 12. Segunda cuota del onboarding (2026-12-15)

La segunda cuota de la modalidad «2 pagos» genera su propio `tax_documents` al aprobarse el pago (`tax_documents.one_time_charge_id`, concepto «Onboarding SimpliaLeads - Segunda cuota (entrega de MVP)»). Sigue la misma regla de siempre: «Comprobante de cobro» hasta que se registra el número SRI. No lleva `billing_period_id`, así que `COB-14` («comprobante disponible») no sale para ella; el negocio lo ve en «Facturas» con su estado de pago. Cobro, tarjeta y mora: `docs/payments-qa/SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md`.
