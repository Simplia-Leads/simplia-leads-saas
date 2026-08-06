# Facturación al cliente: comprobante de cobro y factura

| Campo | Valor |
| --- | --- |
| Módulo | `/ajustes/facturacion` → "Facturas" |
| Estado | Desplegado a producción 2026-08-06 |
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
limpieza borra objetos de ahí) y se entrega solo por URL firmada de 10 minutos, minteada bajo demanda por
`get_my_invoice_pdf`. **Nunca `window.open(await …)`** — rompe la cadena de gesto del usuario y el
navegador bloquea el popup en silencio (el mismo gotcha ya documentado para adjuntos de soporte en
`PANEL_DE_CONVERSACION.md`); el frontend resuelve la URL con antelación (`InvoiceDetailDialog.tsx`) y
renderiza un `<a href>` real.

## 6. El cron de las 05:20 UTC

`billing-generate-invoices` corre 10 minutos después de `billing-close-due-periods` y llama a la acción
`generate_pending_invoices` de `payments-onboarding-api`. **No genera documentos** (eso ya pasó de forma
síncrona al cerrar el período) — solo:

1. Renderiza y sube el PDF de cualquier documento que todavía no lo tenga (`pdf_storage_path is null`),
   en lotes de 25 por corrida.
2. Envía el correo COB-14 ("Comprobante de cobro disponible") a los documentos ligados a un período que
   todavía no se hayan notificado (`emailed_at is null`).

Está deliberadamente separado del cierre de período: una caída de Resend nunca debe bloquear que un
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
