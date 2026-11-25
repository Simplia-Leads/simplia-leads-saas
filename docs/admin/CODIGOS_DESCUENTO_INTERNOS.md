# Códigos de descuento internos: SIMPLIA100, PRODESEG4 y FUNDADOR100

**Versión 1.2, 2026-11-25.** Migraciones `20261026150000_recurring_discounts_gross_net.sql`, `20261026170000_remove_organization_discount.sql` y `20261125120000_fundador100_discount.sql`.

## Para qué existen

Todos los negocios que había el 2026-10-26 eran de prueba o test, salvo PRODESEG, y ninguno debía pagar. Aun así, cada cobro tiene que quedar **facturado** con su precio real, una línea «Descuento <código>» y un total de $0. Así no se distorsionan las métricas de `/admin`.

| Código | Descuento | Hasta | Para |
|---|---|---|---|
| `SIMPLIA100` | 100 % del total del periodo (plan + extras de SQL y WhatsApp) | Sin fin | Todos los negocios salvo PRODESEG, incluidas las pruebas gratuitas cuando pasen a pago |
| `PRODESEG4` | 100 % del total del periodo | Periodos que **empiezan** antes del 2027-02-26 | PRODESEG: su historial más los periodos del 17-nov, 17-dic, 17-ene y 17-feb. **Desde el 17-mar-2027 paga el precio real** |
| `PAYPHONE1` (2026-10-27) | Primer pago: **cobro real de $1,00**. Mensualidades: 100 % del total | Sin fin y sin límite de usos | Probar PayPhone en producción con una tarjeta real |
| `FUNDADOR100` (2026-11-25) | Onboarding USD 300 (single) + **15 % permanente en base del plan** + Starter cuenta 100 SQLs incluidos en lugar de 30 | Sin fin | Clientes fundadores en plan Starter |

Los dos códigos dejan también en $0 el pago inicial (onboarding + primer mes), porque tienen `onboarding_price_usd = 0`.

**FUNDADOR100** es idéntico a FUNDADOR15 en todo (onboarding $300, modalidad `single`, 15 % permanente en la base del plan) con un único diferenciador: en el plan Starter, `included_qualified_leads` pasa de 30 a 100 via `plan_leads_overrides`. El excedente sobre 100 SQLs se cobra al precio del plan ($2.50/SQL). En Growth y Scale no aplica el override (el JSONB solo tiene la clave `"starter"`).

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
