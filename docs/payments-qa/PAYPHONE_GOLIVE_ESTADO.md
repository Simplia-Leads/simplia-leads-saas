# Estado de go-live de PayPhone (producción) — handoff

| Campo | Valor |
|---|---|
| Fecha | 2026-07-21 (última actualización operativa: 2026-12-29) |
| Estado | **Smoke test con tarjeta real de $1 hecho y verificado (2026-08-19)** — ver §3 "Dónde ver la plata real". Pendiente: registrar cuenta bancaria en PayPhone Business (no hay ninguna cargada todavía), y el checklist de activación del cobro **recurrente** de §6 (VPS/proxy pendiente). |
| Camino elegido | **Cajita client-side (gratis, SIN VPS)** para el pago **inicial**. El proxy/VPS solo hace falta para el cobro **recurrente** automático (§6) — es un upgrade OPCIONAL, deliberadamente pospuesto (ver SL-PMO-003 §1-bis / §7-bis). |
| Runbook completo | `SL-PMO-004_Paso_a_Produccion_PayPhone` (docs/business) |
| Guía operativa (recurrente, ambos métodos) | `SL-PMO-005_Guia_Operativa_Pagos_Facturacion` (docs/business) |
| Checklist de activación del cobro recurrente | **§6 de este documento** — léelo ANTES de montar el proxy/VPS o de tocar `billing_collection_features`, para no encender solo una mitad del sistema. |
| Si un pago con tarjeta falla | [`PAGOS_CON_TARJETA_QUE_FALLAN.md`](PAGOS_CON_TARJETA_QUE_FALLAN.md): caso por caso en el primer pago, la segunda cuota y la mensualidad, y el plan para el checkout. |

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
- **Dominio web** = `https://simplialeads.com`, `https://www.simplialeads.com`, `https://leads.simpliaconsulting.com` y el `.workers.dev`, los cuatro autorizados (panel revisado el 2026-11-06) — **con `https://`**. El panel valida el campo como URL completa y rechaza el dominio pelado con *"Ingrese una url válida Ej. https://midominio.com"* (verificado en vivo 2026-09-01). Este documento decía antes `simplia-leads-saas.gerencia-49f.workers.dev` sin esquema, lo que inducía al error; `SL-PMO-004` §28 sí lo tenía bien.
- **Url de respuesta** = `https://simplialeads.com/checkout/status`. El dueño confirmó un pago real con tarjeta con esta configuración
- **Durante la convivencia de dominios**: el campo admite **varios dominios autorizados**. Conviene dejar también `https://simplia-leads-saas.gerencia-49f.workers.dev` mientras el dominio viejo siga activo — si alguien llega al checkout por un enlace antiguo (correo ya enviado, marcador), PayPhone rechazaría el pago desde un dominio no autorizado.
- (Probablemente ya está por ser la misma tienda; confirmar. Si el dominio no está autorizado, PayPhone no deja completar el pago.)

## 🔴 Kill-switch (si algo sale mal)
Poner `active_payment_provider.online = []` (SQL en `billing_settings`) → apaga la tarjeta al instante; queda solo transferencia bancaria (que nunca deja de operar). No requiere desplegar.

## 🔑 Seguridad
El token de producción se manejó en una sesión de chat el 2026-07-21 → **rotar el `PAYPHONE_TOKEN`** (y regenerar el `SUPABASE_ACCESS_TOKEN` usado) cuando sea posible.

## Nota de seguridad del modelo (concesión Cajita)
Sin el **proxy** (SL-PMO-003), el servidor **intenta** comprobar cada pago con PayPhone, y lo logra: el pago real de $1 del 2026-08-19 quedó comprobado por el servidor. Si no lo logra, el checkout todavía **aprueba con lo que reporta el navegador**, mientras que la tarjeta con sesión (§7) deja el pago «En verificación». Es aceptable para volumen bajo **revisando cada pago a mano en el panel de PayPhone**. El plan para cerrar esa concesión y los otros huecos del checkout está en `PAGOS_CON_TARJETA_QUE_FALLAN.md` §5. Migrar al proxy (~USD 9–15/mes) sigue atado a un disparador de SL-PMO-003 §7-bis (primer cliente real con tarjeta, volumen, etc.).

## 6. Cobro recurrente (renovación mensual) — checklist de activación

**No confundir con el pago inicial** (checkout/onboarding, §§1-5 de este documento): es un sistema aparte, con su propio interruptor. Lo que está apagado a propósito es el **cobro automático** de la renovación (Botón de Pago por redirección o tarjeta guardada, §6.3). La mensualidad la paga el negocio, por transferencia o con la tarjeta con sesión (§7), y los recordatorios de §6.2 están encendidos.

### 6.1 Los dos correos son sistemas DISTINTOS — no confundirlos

| Correo | ¿Cuándo sale? | ¿Depende de `notifications_enabled`? |
|---|---|---|
| **Confirmación/comprobante del pago inicial** (`PAY-INITIAL-APPROVED`/`PAY-INITIAL-RECEIPT`, `approveCheckoutPayment` en `payments-onboarding-api`) | Al aprobar el primer pago del negocio — **por transferencia o por PayPhone, da igual** | **No** — sale siempre, sin importar el flag. Es lo que ya viste funcionar (el smoke test de $1, la activación de Test 3, etc.) |
| **Recordatorios/mora de la renovación mensual** (COB-01 a COB-08, ver §6.2) | Según el calendario de días de §6.2, cuando un período de `organization_billing_periods` sigue sin pagar | **Sí**, y está **encendido** para todos los negocios (`notifications_enabled = true`, sin ensayo, política v2). Llega igual para transferencia que para tarjeta: el calendario no sabe cómo va a pagar el negocio, solo mira si el período ya está `paid`. |

### 6.2 Calendario de recordatorios (encendido)

El calendario y sus textos los manda **SL-PMO-007 §2** (`docs/business/SL-PMO-007_Implementacion_Modulo_Cobranzas_MVP_v1.2.md`), con los días de `billing_settings.recurring_dunning` (política v2): avisos con el monto aproximado 7, 3 y 1 día antes del cierre (COB-01/02/03), «ya puedes pagar» en la primera corrida después del cierre (COB-04), recordatorios a los 3 y 5 días (COB-06/07), suspensión desde el día 8 (COB-08, solo cuando el servicio ya quedó suspendido, nunca solo por la fecha) y casos internos de cobranza a los días 15 y 30 (`billing_collection_cases`, `escalation_d15` y `cancellation_review_d30`). El cron `billing-send-reminders` corre todos los días con `notifications_enabled = true` y sin ensayo. No se copia aquí para que no haya dos calendarios.

### 6.3 Por qué PayPhone recurrente está apagado (no es un bug)

Empezar un pago con el Botón de Pago de la mensualidad (`prepareRecurringPayphonePayment`, `payments-onboarding-api`) exige `billing_collection_features.payphone_single_charge_enabled = true` **y** las variables `PAYPHONE_PROXY_URL`/`PAYPHONE_PROXY_SECRET` — ninguna de las dos está puesta. Confirmarlo (`confirmRecurringPayphonePayment`) exige solo el proxy: el interruptor frena los pagos nuevos, no la confirmación de uno ya pagado. La razón es técnica y real: PayPhone geo-bloquea las llamadas de confirmación (`/api/button/V2/Confirm`) que le llegan desde servidores fuera de Ecuador, y las Edge Functions de Supabase corren en AWS. Se necesita un **proxy físicamente en Ecuador** (~USD 9-15/mes) que reciba la llamada y la reenvíe — el código de ese proxy YA EXISTE (`infra/payphone-proxy/server.ts`, ver `docs/payments-qa/RECURRING_BILLING_IMPLEMENTACION.md` §2), pero nunca se desplegó a un VPS real. Es una decisión deliberada, documentada desde el diseño (SL-PMO-003 §7-bis): esperar a tener el primer cliente real con volumen antes de pagar y mantener ese servidor.

**Nota**: PayPhone tampoco entrega un token de tarjeta reutilizable en este flujo — un cobro tokenizado (cargar la tarjeta guardada sin que el cliente vuelva a intervenir) es una fase futura aparte, diseñada pero dormida (`SL-PMO-006`, bloqueada por lo mismo — habilitación de PayPhone + el proxy).

### 6.4 Checklist — cuando exista el VPS/proxy, en este orden

1. Desplegar `infra/payphone-proxy/server.ts` al VPS de Ecuador (el código ya está listo, solo falta el servidor real).
2. Configurar `PAYPHONE_PROXY_URL`/`PAYPHONE_PROXY_SECRET` como secretos de las Edge Functions (`supabase secrets set`).
3. Probar el proxy de forma aislada antes de tocar ningún flag (una llamada de prueba al proxy, no todavía al flujo real de cobro).
4. Recién ahí, `update public.billing_settings set value = jsonb_set(value, '{payphone_single_charge_enabled}', 'true') where key = 'billing_collection_features';` — esto habilita el botón de PayPhone para la renovación mensual.
5. `notifications_enabled` ya está encendido (§6.2): los recordatorios salen con o sin el proxy, así que no hay nada que encender aquí.
6. Probar el ciclo completo con un negocio de prueba antes de dejarlo andando para negocios reales: período vence → correo preventivo real → pago real por PayPhone → confirmación automática → sin intervención humana.
7. Actualizar este documento (§6) y `docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md` si cambia algo del flujo de detección de "3er mes pagado" del programa de partners (hasta 2026-11-09 era el 2º mes — ver §9 de ese documento) — esa lógica lee la misma columna `organization_billing_periods.payment_status`, así que no necesita ningún cambio propio, pero vale la pena confirmarlo cuando se active de verdad.

Detalle operativo completo (ambos métodos): `SL-PMO-005_Guia_Operativa_Pagos_Facturacion` (docs/business). Implementación técnica del cobro recurrente: `docs/payments-qa/RECURRING_BILLING_IMPLEMENTACION.md`.

## 7. Pago con tarjeta de los negocios con sesión (en producción desde el 2026-12-29)

Además del pago inicial (checkout público) y del cobro recurrente tokenizado (§6, apagado), hay un tercer camino: **el negocio con sesión paga con la Cajita desde Facturación**, la segunda cuota del onboarding y las mensualidades (`prepare_member_payphone_cajita` / `confirm_member_payphone_cajita`, interruptor `payphone_box_member_enabled`, que frena solo los pagos nuevos). Lo que **no** cambia: sigue sin proxy, así que el servidor intenta confirmar con PayPhone y, si el geo-bloqueo se lo impide, el pago queda **«En verificación»** y Simplia lo comprueba a mano en el panel de PayPhone antes de aprobar (el aviso lleva el número de transacción). Un monto distinto al esperado nunca se aprueba solo. Detalle, tabla de decisiones y límites: `SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md`. Qué pasa en cada caso en que un pago falla, comparado con el checkout: `PAGOS_CON_TARJETA_QUE_FALLAN.md`. **Falta el smoke test con tarjeta real de $1 en un negocio de prueba.**
