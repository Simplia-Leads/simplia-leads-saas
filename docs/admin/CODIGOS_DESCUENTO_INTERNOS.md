# Códigos de descuento internos: SIMPLIA100, PRODESEG4 y FUNDADOR100

**Versión 1.4, 2026-11-26.** Migraciones `20261026150000_recurring_discounts_gross_net.sql`, `20261026170000_remove_organization_discount.sql`, `20261125120000_fundador100_discount.sql`, `20261125130000_fundador100_match_fundador15.sql`, `20261126120000_terms_document_fundador100_v1_2.sql`, `20261126130000_onboarding_fee_overrides.sql` y `20261126140000_terms_document_fundador100_v1_3.sql`.

## Para qué existen

Todos los negocios que había el 2026-10-26 eran de prueba o test, salvo PRODESEG, y ninguno debía pagar. Aun así, cada cobro tiene que quedar **facturado** con su precio real, una línea «Descuento <código>» y un total de $0. Así no se distorsionan las métricas de `/admin`.

| Código | Descuento | Hasta | Para |
|---|---|---|---|
| `SIMPLIA100` | 100 % del total del periodo (plan + extras de SQL y WhatsApp) | Sin fin | Todos los negocios salvo PRODESEG, incluidas las pruebas gratuitas cuando pasen a pago |
| `PRODESEG4` | 100 % del total del periodo | Periodos que **empiezan** antes del 2027-02-26 | PRODESEG: su historial más los periodos del 17-nov, 17-dic, 17-ene y 17-feb. **Desde el 17-mar-2027 paga el precio real** |
| `PAYPHONE1` (2026-10-27) | Primer pago: **cobro real de $1,00**. Mensualidades: 100 % del total | Sin fin y sin límite de usos | Probar PayPhone en producción con una tarjeta real |
| `FUNDADOR100` (2026-11-25) | Onboarding USD 300 (single) o 2×$150 + **15 % permanente en base del plan** + Starter cuenta 100 SQLs incluidos en lugar de 30 + contrato propio sin permanencia mínima | Sin fin | Clientes fundadores en plan Starter |

Los dos primeros códigos dejan también en $0 el pago inicial (onboarding + primer mes), porque tienen `onboarding_price_usd = 0`.

**FUNDADOR100** es igual a FUNDADOR15 en los montos de onboarding y el 15 % permanente en la base del plan, con dos diferenciadores: en el plan Starter, `included_qualified_leads` pasa de 30 a 100 vía `plan_leads_overrides` (el excedente se cobra al precio del plan, $2.50/SQL; en Growth y Scale no aplica, el JSONB solo tiene la clave `"starter"`); y FUNDADOR100 tiene su **propio contrato** (`simplialeads-fundador100`, §«Dos modalidades de onboarding…» abajo) con una condición que **no** comparte con FUNDADOR15: sin permanencia mínima (cancela cuando quiera, mes a mes), frente a los 3 meses de SL-LEGAL-001 v1.1 que sí aplican a FUNDADOR15.

### Dos modalidades de onboarding seleccionables, por código (2026-11-26)

`billing_settings.onboarding_fee_options` sólo tiene **2 modalidades** para todos los negocios sin descuento (se quitó la de 12 cuotas): `single` (1 pago de $800 + IVA) y `two_payments` (2 pagos de $450 + IVA cada uno, inicio + entrega MVP). Cada pago de onboarding se cobra por separado de las mensualidades: la primera cuota se cobra junto al mes 1 en el checkout; si hay una segunda cuota, se cobra después, aparte (no hay automatización de ese segundo cobro — igual que siempre, es seguimiento manual).

`billing_discounts.onboarding_fee_overrides` (jsonb, nueva columna): mapa `{fee_option_code: monto_por_cuota_antes_de_iva}`. Cuando un descuento lo trae y no está vacío, **sólo** esos códigos quedan seleccionables en el checkout y cada uno cobra ese monto por cuota en vez del de lista — a diferencia del viejo `onboarding_price_usd` (un solo valor, que sólo podía forzar UNA modalidad vía `onboarding_fee_option_code`). FUNDADOR15 y FUNDADOR100 quedan con `{"single": 300, "two_payments": 150}`: onboarding de $300 en un pago, o dos cuotas de $150 cada una. `onboarding_fee_option_code` se les dejó en `null` para que ambas modalidades queden elegibles (antes forzaba `single`). PAYPHONE1 no usa este mecanismo: su `onboarding_price_usd=0.87` ya converge a los mismos $1,00 totales con cualquier modalidad (el override es menor que el monto de lista de las dos que quedan), así que nunca dependió de forzar una sola.

Espejo TS en `src/domain/billing/checkoutPricing.ts` (`CheckoutDiscount.onboardingFeeOverrides`, resuelto por `OnboardingFeeTerms.code`) y en `getCheckoutCatalog`/`createCheckoutIntent` de `payments-onboarding-api`. El Resumen del checkout (`CheckoutPage.tsx`) muestra el precio del plan, el de la cuota de onboarding (antes/con IVA) y cada descuento por separado (del plan, del onboarding, y el clásico % /monto fijo de SIMPLIA100/PRODESEG4/PAYPHONE1), no solo un total combinado.

### Contrato propio de FUNDADOR100 (2026-11-26)

FUNDADOR100 es el único código con su **propio documento de Términos y Condiciones**, independiente del contrato general: `public.terms_documents.code = 'simplialeads-fundador100'`, fuente controlada `docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.3.md` (v1.2 queda archivada en el repo, nunca se borra), generado (nunca a mano) con `node scripts/legal/build-terms-migration.mjs`, que ahora itera `TERMS_DOCUMENTS` (`scripts/legal/terms-source.mjs`) y regenera **ambos** documentos (el general y el de FUNDADOR100) en una sola corrida. `tests/features/termsDocumentParity.test.mjs` corre las mismas comprobaciones sobre los dos.

`payments-onboarding-api` elige cuál mostrar/aceptar con `resolveCheckoutTermsCode(discountCode)`: si el código resuelto para ese checkout es exactamente `FUNDADOR100`, usa `simplialeads-fundador100`; cualquier otro caso (incluido FUNDADOR15) usa `simplialeads-mvp`. `getCheckoutCatalog` lo resuelve con el `?discount=` de la URL; `acceptTerms` lo vuelve a resolver con `checkout_intents.discount_snapshot.code` (el código que quedó fijado al crear ESE checkout), nunca con la URL actual, para que ambos siempre coincidan aunque el cliente recargue `/checkout` sin el parámetro.

El contrato de FUNDADOR100 declara, entre otras cosas: mensualidad USD 126,65 IVA incluido (15 % permanente sobre $149), 100 SQLs incluidos por ciclo sin acumulación, SQL extra a USD 2,50, leads/usuarios/registro manual de ventas ilimitados, y **sin permanencia mínima** (mes a mes, cancela cuando quiera).

**v1.3 (2026-11-26) corrigió el párrafo de pago de onboarding.** La v1.2 describía dos modalidades a elección del Cliente (pago único de $300+IVA o 2 cuotas de $150+IVA, igual que el checkout). El dueño del producto pidió que el contrato diga en cambio que el onboarding de FUNDADOR100 **siempre** se paga en 2 cuotas de $150+IVA cada una (sin mencionar la opción de un solo pago); la mensualidad se paga completa desde el primer ciclo. Es el único párrafo que cambió frente a v1.2.

**⚠️ Inconsistencia conocida y aceptada a propósito:** el checkout **sigue ofreciendo ambas modalidades** de onboarding para FUNDADOR100 (`onboarding_fee_overrides = {"single": 300, "two_payments": 150}`, sin cambios — ver arriba). El contrato ya no menciona la opción de pago único, pero no se restringió el checkout porque así se decidió explícitamente (2026-11-26): solo se pidió corregir el texto legal, no el comportamiento. No lo "corrijas" sin que el dueño lo pida de nuevo.

**Cómo da PAYPHONE1 exactamente $1,00** (migración `20261027120000_discount_payphone1.sql`):
- el plan del primer periodo queda al 100 %;
- el onboarding queda a $0,87;
- las tres opciones de onboarding llevan IVA del 15 %, así que el IVA es $0,13 y el total $1,00 con cualquier plan, ciclo y forma de pago.

El comprobante sale con el precio real, la línea de descuento y total $1,00. Las mensualidades quedan en $0 («Sin costo») a propósito: si quedaran en $1 serían periodos `pending`, que entran a cobranza y a suspensión, porque el cobro recurrente no está automatizado. **Si alguna vez cambia el IVA o una opción de onboarding deja de llevar IVA, el total deja de ser $1,00 exacto; hay que ajustar `onboarding_price_usd`.**

## Cómo funciona

- **`billing_discounts`**:
  - `recurring_discount_scope`: `base` descuenta solo el plan (es el caso de FUNDADOR15, que no cambia); `total` descuenta plan + extras.
  - `recurring_ends_at`: el descuento aplica a los periodos que empiezan antes de esa fecha. Sin fecha, aplica para siempre.
  - `plan_leads_overrides` (desde 2026-11-25): JSONB `{plan-code: SQLs}`. Cuando está presente, `close_due_billing_periods()` usa ese valor como `included_leads` en lugar del catálogo del plan. Espejado en `_shared/recurring-discount.ts` → `resolveIncludedLeads()`. Hoy solo lo usa FUNDADOR100 con `{"starter": 100}`.
  - `onboarding_fee_overrides` (desde 2026-11-26): JSONB `{fee_option_code: monto_por_cuota}`, solo para el checkout inicial (no entra al snapshot recurrente). Ver §«Dos modalidades de onboarding seleccionables, por código» arriba.
- **`organization_assigned_discounts`** guarda el código de cada negocio. Se asigna con `public.apply_discount_to_organization(org, código, nota)`, que solo puede llamar `service_role`. La función copia el descuento a `organization_subscriptions.discount_snapshot`.
- **Periodos.** `close_due_billing_periods()` guarda tres montos:
  - el bruto, en `list_total_usd`;
  - el descuento, en `discount_amount_usd` y `discount_code`;
  - el neto, en `base_price_usd` y `total_amount_usd`, como siempre.
- **Un neto 0 por descuento nace `waived`**, con `paid_at` y la nota «Descuento X: sin costo.». La cobranza y la suspensión solo miran periodos `pending`, así que nunca lo tocan.
- **Comprobante.** `create_invoice_for_billing_period()` arma las líneas con el plan a precio de lista, los extras y una línea negativa «Descuento X» (`kind: "discount"`).
  - Subtotal, IVA y total van sobre el neto, porque el CHECK `total = subtotal + tax` lo exige.
  - En el pago inicial, el descuento queda en `tax_documents.metadata.discount`.
- **Avisos previos al cobro.** El trigger `skip_zero_total_upcoming_notice` descarta los avisos `upcoming_*` cuando el próximo periodo saldría en $0 por un código vigente con alcance `total`.
- **La regla está en dos sitios.** Uno es `close_due_billing_periods` (SQL). El otro es `_shared/recurring-discount.ts`, que usan el estimado del mes y las métricas; sus pruebas están en `tests/features/recurringDiscount.test.mjs`. Si se cambia uno, hay que cambiar el otro.

## Registrar un negocio que no paga nada

En `/checkout`:

1. Elige cualquier plan, mensual o anual, y cualquier forma de pago del onboarding.
2. Escribe `SIMPLIA100` en el código de descuento. El total baja a $0 y el paso de pago muestra «No hay nada que pagar».
3. Pulsa «Confirmar sin pago». La acción `confirm_zero_total_checkout` (`payments-onboarding-api`) comprueba en el servidor que el total sea 0 y que haya un código aplicado. Después aprueba igual que un pago revisado a mano (`approveCheckoutPayment`): llega el correo de acceso y se genera el comprobante con el precio real y la línea de descuento.
4. Las mensualidades siguientes salen igual: precio real, descuento, total $0 y estado «Sin costo».

Una prueba gratuita con un código asignado lo usa sola al convertirse a pago, sin escribirlo (`createCheckoutIntent` lo busca en `organization_assigned_discounts`).

**Incidencia del 2026-10-29 («Acción desconocida: confirm_zero_total_checkout»).** Al pulsar «Confirmar sin pago» con `SIMPLIA100` desde Ajustes → Elegir plan, el servidor respondía que no conocía la acción. La acción estaba programada, pero **no figuraba en `PUBLIC_ACTIONS`** de `payments-onboarding-api`, la lista que el servidor consulta antes de despachar; además la función desplegada (v100) era anterior al código. Corregido y redesplegado (v102); `tests/features/paymentsActionsRegistry.test.mjs` compara en adelante todas las acciones despachadas con las listas permitidas. Verificado: la base acepta el registro de pago de $0 (probado dentro de una transacción revertida) y el total de la pantalla por código es el esperado: **SIMPLIA100, PRODESEG4 y FREETRIAL = $0** en todos los planes y ciclos (van por «Confirmar sin pago»); **FUNDADOR15** cobra con su descuento y **PAYPHONE1** cobra $1 (van por pago normal). La página pública `/checkout` y Ajustes → Elegir plan usan la misma pantalla y la misma lógica.

## Reescritura del historial (2026-10-26)

La migración dejó en $0 todo lo que ya existía:

- periodos;
- comprobantes de periodo y de pago inicial;
- `payment_intents` y `checkout_intents`.

Las cifras originales quedan en `metadata.original_amounts`; en los periodos, dentro de `plan_snapshot`. Además se borra `pdf_storage_path`, para que el PDF se regenere con la línea de descuento.

Antes de cambiar nada, la migración se detiene si hay algún documento ya emitido en el SRI: con número o autorización, o en estado `issued`/`sent`. Ese día no había ninguno.

## Verificación hecha

Simulación en `begin … rollback` contra producción:

- La reescritura dejó 4 periodos `waived` en $0, con un bruto de $999 cada uno.
- El cierre de noviembre de Test 3 y de PRODESEG generó periodos `waived` con las líneas plan +999 y descuento −999.
- Con el fin de PRODESEG4 ya vencido, el periodo salió en $999, `pending` y sin línea de descuento.

## Asignar o quitar un código desde /admin

En **/admin → Empresas → Suscripciones**, al abrir un negocio, la sección **«Código de descuento»** muestra:
- el código asignado, con su porcentaje, su alcance y su fecha de fin;
- una solicitud pendiente, si la hay.

**Asignar o cambiar:**
1. Pulsa «Asignar código» (o «Cambiar código»).
2. Elige uno de los códigos activos con descuento mensual. Se crean en Finanzas → Planes → Descuentos.
3. Escribe el motivo y confirma con tu código 2FA.

**Quitar:** pulsa «Quitar código», escribe el motivo y confirma con 2FA. Desde el próximo periodo, el negocio paga el precio real.

Ninguna de las dos acciones se ejecuta al momento: crea una solicitud que **otra persona** aprueba en **Seguridad → Aprobaciones** (maker/checker, como crear o editar un descuento). Mientras siga pendiente, no se puede pedir otra para el mismo negocio.

Por debajo:
- Acciones `admin_get_organization_discount` (lectura) y `admin_set_organization_discount` (solicitud) en `organization-integrations-api`.
- El ejecutor `set_organization_discount` llama a `apply_discount_to_organization` o a `remove_discount_from_organization`.
- Quitar un código borra la asignación y deja la parte recurrente del snapshot en 0 %. Los periodos ya cerrados no cambian, porque son historial facturado.
- La solicitud y su ejecución quedan en `audit_events` (`organization.discount_change_requested`, `organization.discount_assigned`, `organization.discount_removed`).
