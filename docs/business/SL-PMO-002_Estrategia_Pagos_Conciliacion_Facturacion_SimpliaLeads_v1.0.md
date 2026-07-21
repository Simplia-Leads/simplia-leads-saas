# Estrategia integral de pagos, conciliación y facturación electrónica para SimpliaLeads MVP

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-002 |
| Versión | 1.2 |
| Fecha | 2026-07-17 |
| Estado | Actualizado con hallazgos de pruebas end-to-end: pago inicial online BLOQUEADO por geo-restricción de PayPhone y tokenización RECHAZADA por PayPhone |
| Propietario | Producto y Operaciones |
| Aprobador sugerido | Dirección Simplia |
| Audiencia | Dirección, Producto, Tecnología, Operaciones, Finanzas y Contabilidad |
| Documento relacionado | SL-PMO-001 Plan Maestro Integral SimpliaLeads MVP |
| Confidencialidad | Uso interno Simplia |

### Historial de versiones

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-07-09 | Emisión inicial: comparación de proveedores y estrategia recomendada. PayPhone figuraba como puente futuro no elegido. |
| 1.1 | 2026-07-14 | Reconciliación con la realidad del repositorio: el gate de pago ya está construido (checkout público, comprobantes, revisión admin) y **PayPhone quedó elegido e integrado para el pago inicial online** (Botón por redirección + Confirm) tras aprobarse su Notificación Externa. Ver §3 (estado actual reescrito) y §30 (nueva sección de estado de implementación e integración PayPhone). |
| 1.2 | 2026-07-17 | Hallazgos de las pruebas end-to-end contra la cuenta real de PayPhone: (a) el pago inicial online quedó **implementado y probado en código pero BLOQUEADO en producción** — el Botón/Prepare de PayPhone responde HTTP 500 ("Runtime Error" de su servidor) ante peticiones desde la IP de nube del backend (AWS us-east-1, EE.UU.), mientras que **el mismo payload exacto responde 200 OK desde una IP de Ecuador** → geo-restricción/antifraude del lado de PayPhone, escalada a su soporte; (b) PayPhone **rechazó formalmente** la solicitud de tokenización (ticket DOC-867) → el cobro recurrente pasa a ser **por link mensual (asistido)**, no automático. Además se documentó que el Botón exige una app de **tipo “Web”** (no “Api”). Ver §30.2, §30.3 y la nueva §30.6. |

## 1. Propósito del documento

Este documento define la estrategia recomendada para pagos, cobros, conciliación, facturación electrónica y control financiero de SimpliaLeads como SaaS. Su objetivo es permitir que Dirección pueda decidir con claridad entre transferencia bancaria, PayPhone, Kushki, Stripe y el proveedor denominado internamente como PPM, entendiendo impactos comerciales, técnicos, operativos, tributarios y de escalabilidad.

El documento no implementa código ni modifica producción. Es una base de decisión para definir el alcance funcional antes de iniciar desarrollo.

## 2. Conclusión ejecutiva

La decisión no debe formularse como “Stripe vs PayPhone vs Kushki” de forma aislada. La decisión correcta depende de dos preguntas previas:

1. ¿Desde qué entidad legal va a cobrar Simplia: Ecuador o un país soportado por Stripe?
2. ¿Qué se quiere automatizar primero: solo el pago inicial o todo el ciclo mensual de suscripción SaaS?

La recomendación es una arquitectura híbrida:

| Horizonte | Recomendación | Razón |
|---|---|---|
| MVP inmediato | Transferencia bancaria + comprobante + aprobación manual | Es lo que ya piden los documentos actuales. Permite cobrar al primer cliente sin esperar contrato de pasarela. |
| Primer pago online local | PayPhone o Kushki Smartlink, según negociación | Permite botón/link de pago para onboarding sin rediseñar todo el SaaS. |
| SaaS recurrente local Ecuador | Kushki como candidato principal | Tiene documentación de Ecuador para pagos recurrentes, transferencias, links y webhooks. |
| SaaS internacional/Europa/LatAm con tarjetas | Stripe, si Simplia puede operar con entidad en país soportado | Es la plataforma más madura para Billing, suscripciones, reintentos, portal de cliente, webhooks y automatización con herramientas externas. |
| Facturación electrónica Ecuador | Integración con proveedor fiscal/API, recomendación: Dátil API-first o Siigo Contífico accounting-first | SRI exige comprobantes electrónicos firmados y autorizados; construir todo directo contra SRI es posible pero no recomendable al inicio. |

La opción de negocio más robusta sería:

> Mantener transferencia bancaria como método operativo del MVP, preparar una capa `PaymentProvider`, evaluar Stripe si existe o se puede crear estructura legal en país soportado, y usar Kushki como opción principal si Simplia cobra desde Ecuador. PayPhone queda como puente rápido para cobros únicos y pago inicial, no como motor completo de recurrencia SaaS.

## 3. Estado actual según los documentos y el repositorio

> **Nota de la v1.1 (2026-07-14):** la v1.0 describía un estado previo. Entre el 2026-07-09 y hoy el equipo **construyó el gate de pago** y **eligió e integró PayPhone** para el pago inicial online. Esta sección refleja el estado real; el detalle técnico de la integración PayPhone y de lo que falta está en la **§30 (nueva)**.

### 3.1 Lo que YA está construido (no solo documentado)

Gate de pago previo al registro (checkout público, migración `20260710120000_payments_onboarding_gate.sql`):

- Checkout público **antes** del registro (`/checkout`, `CheckoutPage.tsx`): el negocio contrata, acepta T&C versionados y paga **antes** de que exista cuenta/organización. El registro (`/register/:token`) sólo se habilita cuando el pago queda `approved`.
- **Métodos de pago seleccionables**: transferencia bancaria (comprobante 1–3 + revisión manual) y **PayPhone** (tarjeta, aprobación automática — ver §30).
- Comprobantes privados en Storage, revisión manual desde `/admin` (Activaciones → “Revisión de pago”), aprobación/rechazo/solicitud de información auditable, reintento con nuevo `payment_intent`.
- Bloqueo server-side: `ProtectedRoute` niega dashboard/onboarding hasta `paymentGateSatisfied` (`PaymentRequired.tsx`).
- Ledger interno con referencia única (`payment_intents.provider_reference` = `SLxxxxxxxxxxxx`), `checkout_intents`, `payment_proofs`, `payment_reviews`, `terms_documents`/`terms_acceptances`, `provider_webhook_events`, `tax_documents`.
- Aceptación de T&C con **versión pineada (`terms_document_id`), `ip_address`, `user_agent` y timestamp** (ver §30 para la brecha de `document_hash`).

Base de facturación/suscripción (previa):

- Planes `Starter`, `Growth`, `Scale`; RUC ecuatoriano validado en frontend y trigger; suscripción por organización; períodos por aniversario; metering de SQLs y WhatsApp; cierre de períodos con snapshots (`organization_billing_periods`, con marcador manual `payment_status` `pending`/`paid`/`waived`); portal `/admin` con Suscripciones, Facturas, Planes, Activaciones; estados `active`/`past_due`/`suspended`/`canceled`.

### 3.2 Proveedor de pago online elegido

- **PayPhone** quedó **elegido e integrado para el pago inicial** (cobro único de onboarding + primer período). Su **Notificación Externa fue aprobada** para el endpoint de producción `payments-onboarding-api?action=NotificacionPago` (respuesta `{"Response":true,"ErrorCode":"000"}`), con StoreID `fb0c0adb-…` y RUC `1793224254001`. *(El Token de autenticación es secreto de backend, no se transcribe aquí.)*
- Kushki y Stripe siguen como evaluación futura para el SaaS recurrente a escala; PPM sigue sin definir.

### 3.3 Brechas que aún faltan

- **Cobro recurrente automático**: no existe. Los períodos se cierran solos pero nadie cobra; hoy se marca el pago a mano en Facturas. La ruta elegida es **tokenización de PayPhone**, hoy **bloqueada** (ver §30.3).
- **Facturación electrónica SRI real**: `tax_documents` se crea como `pending_issue` al aprobar, pero **no** emite XML/clave de acceso/autorización ante el SRI. Sigue siendo registro, no emisión.
- **Conciliación bancaria/proveedor**: `provider_webhook_events` registra los eventos PayPhone, pero no hay run/UI de cuadre ni importación de extractos.
- **Dunning/suspensión automática por no pago** y **avisos previos/posteriores al cobro recurrente**: definidos aquí (§18–§19) pero aún no implementados.

## 4. Principios de diseño

La solución debe respetar estos principios:

1. **No activar servicio sin pago aprobado o excepción autorizada.**
2. **La plataforma no debe depender de validación visual del frontend.**
3. **Todo cobro debe tener un ID único interno.**
4. **Todo pago debe reconciliarse contra banco o proveedor.**
5. **La factura electrónica debe tener trazabilidad hacia el pago y la suscripción.**
6. **El cliente debe ser avisado antes de cobros, vencimientos, suspensión y cambios de plan.**
7. **El equipo interno debe poder operar manualmente sin romper la trazabilidad.**
8. **La arquitectura debe permitir cambiar o sumar proveedores.**
9. **Supabase debe ser la fuente operativa del SaaS; la pasarela no debe ser la única fuente de verdad.**
10. **La información sensible de pasarelas, tokens o llaves no debe ir al frontend.**

## 5. Comparación de alternativas de cobro

### 5.1 Transferencia bancaria manual

Es el método base del MVP.

| Criterio | Evaluación |
|---|---|
| Disponibilidad | Inmediata |
| Costo financiero | Bajo o nulo, depende del banco |
| Costo operativo | Alto si no se automatiza conciliación |
| Experiencia cliente | Media; requiere salir del sistema, transferir y subir comprobante |
| Riesgo | Comprobantes falsos, errores de monto/referencia, demora de verificación |
| Recomendación | Usar en Sprint 1 como gate comercial obligatorio |

Debe soportar:

- Banco destino de Simplia.
- Tipo de cuenta.
- Número de cuenta.
- Titular.
- RUC/identificación.
- Monto exacto.
- Concepto sugerido.
- Referencia única generada por SimpliaLeads.
- Subida de comprobante.
- Declaración de banco origen, fecha, monto, referencia y comentario.

### 5.2 PayPhone

PayPhone es atractivo para cobros rápidos en Ecuador. Tiene API Link, botón/cajita de pagos, notificación externa y tokenización.

Puntos relevantes de documentación pública:

- PayPhone indica una tarifa de 5% más IVA sobre esa comisión por cada cobro con tarjeta.
- API Link permite generar links de pago con monto, referencia, `clientTransactionId`, `storeId`, vencimiento y uso único.
- En API Link, PayPhone advierte que el cliente recibe comprobante, pero no hay retorno directo hacia el sistema por el link; para automatizar confirmación se requiere notificación externa.
- La notificación externa requiere autorización previa del comercio.
- La tokenización permite guardar un `cardToken`, pero PayPhone aclara que eso no es un sistema automático de pagos recurrentes: el comercio debe implementar la lógica de cobro periódico.
- La tokenización requiere autorización previa y puede exigir políticas de riesgo, como retención de parte del saldo.

| Criterio | Evaluación |
|---|---|
| Mejor uso | Pago inicial, onboarding, cobros únicos, links rápidos |
| Recurrente SaaS | Posible, pero la lógica recurrente la debe construir Simplia |
| Complejidad | Media |
| Estimación inicial | 2 semanas para botón/link + registro + conciliación auto-manual, sin recurrencia completa |
| Riesgo | Autorizaciones previas, conciliación, tokenización no equivale a Billing SaaS |
| Recomendación | Buena opción puente; no escogerla como motor final de suscripciones si se busca SaaS robusto |

### 5.3 Kushki

Kushki es el candidato más fuerte si Simplia cobra desde Ecuador y necesita una pasarela local/regional con recurrencia.

La documentación de Kushki Ecuador muestra:

- Pagos únicos con tarjeta.
- Pagos recurrentes con tarjeta.
- Pagos calendarizados.
- Pagos OneClick.
- Pagos con transferencia bancaria.
- Smartlinks.
- Webhooks para pagos únicos, transferencias, efectivo, recurrentes, botón de pago y smartlinks.

| Criterio | Evaluación |
|---|---|
| Mejor uso | Cobros recurrentes Ecuador/LatAm, tarjetas, transferencia, webhooks |
| Recurrente SaaS | Sí, mejor candidato local |
| Complejidad | Media-alta |
| Estimación inicial | 3 a 5 semanas según afiliación, sandbox, webhooks, conciliación y reglas de suspensión |
| Riesgo | Tarifas y medios habilitados dependen de afiliación/riesgo; requiere gestión comercial |
| Recomendación | Opción principal si Simplia cobra desde Ecuador y quiere recurrencia real |

### 5.4 Stripe

Stripe es la mejor plataforma para SaaS en términos de Billing, suscripciones, webhooks, dunning, portal de cliente, invoices, métodos de pago internacionales y ecosistema de herramientas. Además, muchas herramientas externas, como MCPs de Claude o integraciones no-code, suelen tener soporte más maduro para Stripe que para pasarelas locales.

La limitante crítica es la disponibilidad para el comercio. Stripe permite vender globalmente una vez que el negocio está en un país soportado, pero Ecuador no aparece en la lista oficial de países soportados para abrir cuenta de Stripe.

| Criterio | Evaluación |
|---|---|
| Mejor uso | SaaS global, clientes Europa/LatAm con tarjeta, suscripciones, automatización avanzada |
| Recurrente SaaS | Excelente |
| Complejidad | Media si ya existe entidad soportada; alta si hay que crear estructura legal |
| Estimación inicial | 2 a 3 semanas si la cuenta está lista; más si hay estructura legal/tributaria pendiente |
| Riesgo | No disponible directamente para empresa ecuatoriana; impuestos/facturación local deben resolverse aparte |
| Recomendación | Primera opción estratégica si Simplia puede operar legalmente desde país soportado |

### 5.5 PPM

El proveedor llamado internamente “PPM” debe aclararse antes de tomar decisión. No se debe documentar como proveedor seleccionado hasta confirmar:

- Nombre legal/comercial.
- Países soportados.
- Métodos de pago.
- Soporte de recurrencia.
- Webhooks.
- APIs.
- Tarifas.
- Tiempos de liquidación.
- Conciliación.
- Contracargos.
- Integración con facturación electrónica.

En este documento PPM queda como alternativa pendiente de evaluación formal.

## 6. Recomendación por escenario de negocio

| Escenario | Recomendación |
|---|---|
| Necesitamos cobrar ya al primer cliente ecuatoriano | Transferencia bancaria + comprobante + revisión manual |
| Queremos botón de pago rápido para onboarding | PayPhone o Kushki Smartlink |
| Queremos suscripción mensual automática en Ecuador | Kushki |
| Queremos SaaS internacional para LatAm/Europa | Stripe si existe entidad en país soportado |
| Queremos usar Claude/MCP para operación de pagos | Stripe es el mejor ecosistema, pero no resuelve la limitación legal en Ecuador |
| Queremos minimizar dependencia de proveedor | Capa `PaymentProvider` + ledger interno en Supabase |
| Queremos facturar electrónicamente en Ecuador | Proveedor fiscal API o sistema contable conectado al SRI |

## 7. Estrategia recomendada final

La estrategia recomendada tiene cuatro capas:

### Capa 1 — MVP operativo

- Transferencia bancaria.
- Subida de comprobante.
- Revisión manual.
- Bloqueo de dashboard/proyectos.
- Auditoría.
- Notificaciones básicas.

### Capa 2 — Botón de pago online

- PayPhone o Kushki Smartlink para pago inicial.
- Cada intento genera un `payment_intent` interno.
- Cada intento tiene referencia única corta para pasarela.
- Se registran respuesta, comprobante, webhook o conciliación.

### Capa 3 — Suscripción SaaS recurrente

- Si Stripe es viable legalmente: Stripe Billing.
- Si Stripe no es viable: Kushki recurrente.
- Dunning y avisos en SimpliaLeads, no solo en la pasarela.
- Estados de suscripción sincronizados con Supabase.

### Capa 4 — Facturación electrónica y contabilidad

- Factura electrónica SRI generada tras pago confirmado o según regla contable.
- Nota de crédito si hay reverso, anulación o devolución.
- Registro de XML, RIDE/PDF, clave de acceso, autorización, ambiente y estado.
- Integración con proveedor fiscal o sistema contable.

## 8. Cuentas bancarias recomendadas para Ecuador

Para cobros por transferencia local, Simplia debería tener al menos una cuenta bancaria empresarial dedicada a cobros SaaS. Idealmente no mezclarla con gastos operativos.

### Recomendación práctica

| Prioridad | Banco recomendado | Motivo |
|---|---|---|
| 1 | Banco Pichincha | Alta penetración local, presencia nacional, ecosistema Deuna!, clientes empresariales y personales. |
| 2 | Banco Guayaquil o Produbanco | Buena cobertura digital; sirve como alternativa para clientes que prefieren otro banco. |
| 3 | Banco Bolivariano / Internacional / Pacífico | Opcional según perfil de clientes B2B y facilidad operativa del equipo contable. |

No es necesario abrir una cuenta en todos los bancos al inicio. Para MVP:

- Una cuenta principal: Banco Pichincha.
- Una cuenta secundaria: Banco Guayaquil o Produbanco.
- Una cuenta contable dedicada a recaudación.

La cuenta debe estar a nombre de la razón social que emite la factura. Si se cobra con cuenta personal y se factura como empresa, aparecen riesgos contables, tributarios y de conciliación.

### Datos que debe mostrar SimpliaLeads al cliente

| Campo | Ejemplo |
|---|---|
| Banco | Banco Pichincha |
| Tipo de cuenta | Corriente / Ahorros |
| Número de cuenta | Definido por Finanzas |
| Titular | Razón social Simplia |
| RUC | RUC de Simplia |
| Correo para comprobante | pagos@simplia... |
| Monto exacto | Según plan/onboarding |
| Concepto sugerido | `SL-202607-000123` |
| Advertencia | El acceso se habilita solo después de validación |

### Qué bancos origen aceptar

Se debe aceptar transferencia desde cualquier banco ecuatoriano mientras el monto y referencia sean verificables. No conviene limitar el pago solo a clientes que tengan el mismo banco que Simplia. La experiencia mejora si Simplia tiene Pichincha y un segundo banco grande, porque algunos clientes prefieren transferencia interna por velocidad o costo.

## 9. Referencia única de pago

Todo intento de cobro debe tener una referencia interna única. Esta referencia es el puente entre:

- SimpliaLeads.
- Banco.
- PayPhone.
- Kushki.
- Stripe.
- Factura electrónica.
- Conciliación.
- Auditoría.

Formato recomendado:

`SL-{AAAA}{MM}-{SEQ}`

Ejemplo:

`SL-202607-000123`

Para proveedores con límite de caracteres, como `clientTransactionId`, se debe usar una versión corta:

`2607A00123`

Regla:

- La referencia visible al cliente debe ser simple.
- La referencia técnica puede ser más corta.
- En Supabase se guarda la relación entre ambas.
- Nunca se debe reutilizar una referencia.

## 10. Flujo de transferencia bancaria manual

```mermaid
flowchart TD
    A["Cliente se registra o inicia pago"] --> B["Sistema crea payment_intent"]
    B --> C["Sistema muestra bancos y referencia única"]
    C --> D["Cliente transfiere desde su banco"]
    D --> E["Cliente sube comprobante"]
    E --> F["Estado: payment_pending_review"]
    F --> G["Finanzas/Simplia revisa banco"]
    G --> H{"¿Pago confirmado?"}
    H -->|Sí| I["Aprobar pago"]
    H -->|No| J["Rechazar o pedir información"]
    I --> K["Activar acceso / avanzar onboarding"]
    I --> L["Emitir factura electrónica según regla"]
    J --> M["Cliente corrige o sube nuevo comprobante"]
```

### Estados mínimos

| Estado | Descripción | Acceso cliente |
|---|---|---|
| `payment_required` | Debe pagar para continuar | Solo pantalla de pago |
| `bank_details_shown` | Vio instrucciones bancarias | Solo pago/soporte |
| `proof_uploaded` | Subió comprobante | Solo estado/soporte |
| `pending_review` | En cola de revisión | Bloqueado |
| `requires_information` | Falta información | Puede corregir |
| `approved` | Pago validado | Acceso habilitado según etapa |
| `rejected` | Pago no válido | Puede reintentar |
| `expired` | Intento vencido | Crear nuevo intento |
| `refunded` | Devuelto | Según caso |
| `disputed` | Pago en disputa | Acceso restringido o revisión |

## 11. Cuadre y conciliación

Conciliación significa comparar lo que el sistema cree que pasó contra lo que realmente pasó en el banco o proveedor.

En SimpliaLeads debe existir una conciliación diaria, aunque al inicio sea auto-manual. Auto-manual significa:

- El sistema genera todos los intentos de cobro.
- Finanzas descarga archivo del banco/proveedor.
- El sistema importa CSV/XLSX o registro manual.
- El sistema propone matches.
- Una persona aprueba los casos dudosos.

### Fuentes de conciliación

| Fuente | Ejemplo |
|---|---|
| Ledger interno | `payment_intents`, `payment_transactions` |
| Banco | Extracto de Banco Pichincha / Guayaquil |
| PayPhone | Reporte de ventas / notificación externa / API |
| Kushki | Webhook / consola / reporte |
| Stripe | Webhooks / Balance transactions / invoices |
| Facturación | Facturas autorizadas SRI |

### Resultados posibles del cuadre

| Resultado | Significado | Acción |
|---|---|---|
| Cuadra en ambos | Sistema y proveedor/banco coinciden | Marcar conciliado |
| Proveedor pagado, sistema pendiente | El cliente pagó pero SimpliaLeads no lo registró | Actualizar estado, investigar webhook/importación |
| Sistema pagado, proveedor no | SimpliaLeads activó sin evidencia real | Bloquear/suspender, investigar aprobación manual |
| Monto distinto | Pago parcial o error de valor | Solicitar diferencia o ajustar con aprobación |
| Duplicado | Dos pagos para una misma referencia | Aplicar a saldo futuro o devolver |
| Sin referencia | Pago recibido no identificable | Cola de pagos no identificados |
| Reverso/chargeback | Pago antes aprobado fue reversado | Suspender o abrir incidente |
| Factura sin pago | Se emitió factura sin cobro confirmado | Revisar política contable |
| Pago sin factura | Se cobró pero no se emitió comprobante | Emitir factura o regularizar |

### Proceso diario recomendado

| Hora sugerida | Actividad | Responsable |
|---|---|---|
| 08:30 | Descargar reportes de banco/proveedor del día anterior | Finanzas |
| 09:00 | Importar archivo a SimpliaLeads | Operaciones / Finanzas |
| 09:15 | Ejecutar match automático por referencia, monto y fecha | Sistema |
| 09:30 | Revisar excepciones | Finanzas |
| 10:30 | Aprobar/rechazar cambios de estado | Finanzas / Operaciones |
| 11:00 | Generar facturas pendientes o revisar errores SRI | Contabilidad |
| 11:30 | Enviar avisos a clientes | Sistema |
| 12:00 | Cerrar conciliación diaria | Finanzas |

## 12. Modelo de datos recomendado en Supabase

La base de datos debe conservar el ledger interno aunque se use Stripe, PayPhone o Kushki. La pasarela informa eventos, pero SimpliaLeads decide acceso y operación.

### Tablas sugeridas

| Tabla | Propósito |
|---|---|
| `payment_providers` | Catálogo: manual_bank, stripe, payphone, kushki, ppm |
| `payment_methods` | Métodos disponibles por organización/cliente |
| `bank_accounts` | Cuentas bancarias de Simplia para recibir transferencias |
| `payment_intents` | Intentos de cobro creados por SimpliaLeads |
| `payment_transactions` | Eventos reales de pago, webhook, aprobación o reverso |
| `payment_proofs` | Comprobantes subidos por cliente |
| `payment_reviews` | Revisión manual, aprobación, rechazo y comentarios |
| `provider_webhook_events` | Eventos crudos recibidos de Stripe/Kushki/PayPhone |
| `bank_statement_imports` | Archivos importados del banco |
| `bank_statement_lines` | Movimientos bancarios normalizados |
| `reconciliation_runs` | Ejecuciones de conciliación |
| `reconciliation_items` | Matches y excepciones |
| `billing_invoices` | Facturas/proformas comerciales internas |
| `tax_documents` | Facturas electrónicas SRI, notas crédito/débito, retenciones |
| `subscription_change_requests` | Cambios de plan, cancelaciones, upgrades/downgrades |
| `dunning_events` | Avisos de cobro, mora y suspensión |
| `financial_audit_logs` | Auditoría financiera crítica |

### Campos mínimos de `payment_intents`

| Campo | Descripción |
|---|---|
| `id` | UUID |
| `organization_id` | Organización SaaS |
| `subscription_id` | Suscripción relacionada |
| `provider` | manual_bank, stripe, payphone, kushki |
| `purpose` | onboarding_fee, subscription_base, usage_overage, adjustment |
| `amount_total` | Monto total |
| `currency` | USD |
| `tax_amount` | IVA u otros impuestos |
| `reference_code` | Código visible al cliente |
| `provider_reference` | Código corto enviado a pasarela |
| `status` | payment_required, pending_review, approved, failed, etc. |
| `due_at` | Fecha de vencimiento |
| `paid_at` | Fecha de pago confirmado |
| `approved_by` | Usuario interno |
| `created_at` | Auditoría |
| `updated_at` | Auditoría |

### Campos mínimos de `tax_documents`

| Campo | Descripción |
|---|---|
| `organization_id` | Cliente |
| `payment_intent_id` | Cobro relacionado |
| `document_type` | factura, nota_credito, nota_debito, retencion |
| `sri_environment` | pruebas, producción |
| `access_key` | Clave de acceso SRI |
| `authorization_number` | Número de autorización |
| `authorization_at` | Fecha autorización |
| `status` | draft, sent, authorized, rejected, canceled |
| `xml_storage_path` | XML firmado/autorizado |
| `ride_storage_path` | PDF/RIDE |
| `recipient_ruc` | RUC cliente |
| `subtotal` | Subtotal |
| `tax_amount` | IVA |
| `total` | Total |
| `provider` | sri_direct, datil, contifico, other |
| `provider_document_id` | ID externo |
| `error_message` | Error SRI/proveedor |

### Seguridad y RLS

- El cliente solo puede ver sus propios intentos, comprobantes, facturas y estados.
- El cliente no puede aprobar pagos.
- El cliente no puede modificar comprobantes ya aprobados.
- Solo `platform_admin` o roles internos autorizados pueden aprobar/rechazar.
- Los archivos de comprobantes deben estar en Storage privado.
- Los webhooks deben entrar por Edge Function con firma/verificación.
- Los tokens de tarjetas y llaves de proveedor no deben exponerse al frontend.
- Toda función `SECURITY DEFINER` debe estar justificada, limitada y auditada.

## 13. Stripe en el contexto de SimpliaLeads

Stripe es la opción más fuerte para SaaS si la estructura legal lo permite.

### Ventajas

- Suscripciones reales.
- Reintentos automáticos.
- Manejo de estados `incomplete`, `active`, `past_due`, `unpaid`, `canceled`.
- Webhooks maduros.
- Portal de cliente.
- Checkout hospedado.
- Payment Links.
- Invoices.
- Ecosistema de reportes y automatización.
- Soporte fuerte en herramientas MCP/Claude.

### Limitante principal

Ecuador no aparece como país soportado para abrir cuenta de Stripe. Esto no significa que un cliente ecuatoriano no pueda pagar con tarjeta en Stripe; significa que Simplia, como comercio, necesita operar desde una entidad legal/bancaria soportada por Stripe.

### Decisión requerida

Dirección debe responder:

- ¿Simplia tiene o quiere crear entidad en país soportado por Stripe?
- ¿Dónde se declararán impuestos?
- ¿Qué banco recibirá liquidaciones?
- ¿Cómo se emitirá factura electrónica ecuatoriana si el cobro entra por Stripe fuera de Ecuador?
- ¿Cómo se manejarán pagos de clientes ecuatorianos que prefieren transferencia local?

### Recomendación si se elige Stripe

Usar Stripe para:

- Tarjetas internacionales.
- Clientes Europa.
- Clientes LatAm que pueden pagar con tarjeta internacional.
- Suscripción mensual.
- Portal de método de pago.
- Reintentos y dunning base.

Mantener transferencia bancaria local como fallback para Ecuador.

## 14. Kushki en el contexto de SimpliaLeads

Kushki debe evaluarse como principal alternativa local si Simplia cobra desde Ecuador.

### Ventajas

- Ecuador soportado en documentación.
- Pagos recurrentes.
- Transferencias bancarias.
- Smartlinks.
- Webhooks.
- Puede cubrir clientes sin tarjeta mediante transferencias.

### Riesgos

- Tarifas no deben asumirse; se negocian o se confirman con el área comercial.
- Los medios disponibles pueden variar por riesgo y afiliación.
- Implementación más pesada que un simple link de pago.

### Recomendación si se elige Kushki

Usarlo para:

- Pago inicial con tarjeta.
- Suscripción mensual.
- Transferencias bancarias integradas.
- Webhooks de pago.
- Reconciliación contra reporte Kushki.

Mantener ledger interno en Supabase y no depender solo del estado de Kushki.

## 15. PayPhone en el contexto de SimpliaLeads

PayPhone puede ser el puente más rápido para cobrar online en Ecuador.

### Ventajas

- Conocido localmente.
- Links de pago.
- Tarjetas.
- QR/cobro por canales.
- API Link relativamente rápida.
- Buen candidato para onboarding.

### Limitaciones

- Comisión pública alta frente a Stripe: 5% + IVA sobre comisión.
- API Link por sí sola no da retorno directo al sistema.
- Notificación externa requiere autorización previa.
- Tokenización no es recurrencia automática.
- Para SaaS mensual, Simplia debe construir lógica de cobro periódico.

### Recomendación

Usar PayPhone para pago inicial si:

- Se quiere salir rápido.
- Se acepta comisión mayor.
- Se acepta conciliación diaria.
- Se acepta que la recurrencia automática vendrá después o con otro proveedor.

## 16. Facturación electrónica SRI

SRI indica que la facturación electrónica es una forma de emisión de comprobantes que cumple requisitos legales y reglamentarios, y que incluye firma electrónica del emisor. Los documentos electrónicos tienen validez legal cuando contienen firma electrónica.

### Requisitos SRI relevantes

Según la página oficial de SRI:

- Firma electrónica.
- Software que genere comprobantes electrónicos, propio o herramienta gratuita.
- Conexión a Internet.
- Clave de acceso a SRI en Línea.

Documentos que se pueden emitir electrónicamente:

- Facturas.
- Liquidaciones de compras.
- Notas de crédito.
- Notas de débito.
- Comprobantes de retención.
- Guías de remisión.

El SRI también ofrece:

- Facturador SRI web.
- Facturador Electrónico Gratuito.
- Esquema técnico Off-line.
- Ambiente de pruebas.
- Ambiente de producción.

### Recomendación para SimpliaLeads

No recomiendo construir facturación electrónica directa contra SRI como primer paso, salvo que el equipo tenga una razón fuerte. Para MVP financiero robusto conviene:

| Opción | Cuándo usar |
|---|---|
| Facturador SRI gratuito | Si el volumen inicial es bajo y la emisión puede ser manual |
| Dátil | Si se quiere API-first, facturación electrónica integrada y automatización desde SimpliaLeads |
| Siigo Contífico | Si se prioriza contabilidad, cartera, conciliación bancaria y operación contable completa |
| Integración directa SRI | Fase futura, si Simplia quiere control total y acepta mantener normativa/técnica |

### Recomendación final de facturación

Para SimpliaLeads:

1. **MVP:** emitir facturas manualmente desde SRI gratuito o sistema contable elegido, pero guardar registro en Supabase.
2. **Fase 2:** integrar proveedor API de facturación electrónica. Recomendación API-first: Dátil. Recomendación contable/operativa: Siigo Contífico.
3. **Fase 3:** automatizar emisión al confirmar pago y notas de crédito ante reembolsos.

## 17. Cuándo emitir factura

La política exacta debe validarse con contabilidad, pero operativamente se recomienda:

| Caso | Recomendación operativa |
|---|---|
| Pago inicial por transferencia | Emitir factura cuando Finanzas aprueba el pago |
| Pago por tarjeta exitoso | Emitir factura cuando webhook/conciliación confirme pago capturado |
| Suscripción mensual | Emitir factura al confirmar cobro o al cierre del período según política contable |
| Pago fallido | No emitir factura definitiva; emitir proforma/orden de pago si aplica |
| Pago parcial | No activar completo; emitir según regla contable o esperar saldo total |
| Reembolso | Emitir nota de crédito si corresponde |
| Cambio de plan | Facturar prorrateo o ajustar en próximo ciclo según política |

## 18. Avisos al cliente

SimpliaLeads debe avisar antes de cobrar y antes de suspender.

| Evento | Cuándo | Canal |
|---|---|---|
| Pago inicial pendiente | Inmediato tras registro | Email / pantalla |
| Comprobante recibido | Al subir comprobante | Email / pantalla |
| Pago aprobado | Al aprobar | Email / pantalla |
| Pago rechazado | Al rechazar | Email / pantalla |
| Próximo cobro mensual | 7, 3 y 1 días antes | Email |
| Pago exitoso | Inmediato | Email + factura |
| Pago fallido | Inmediato | Email |
| Mora | Día 1, 3, 5 | Email / WhatsApp operativo |
| Suspensión próxima | Día 5 o política definida | Email |
| Suspensión aplicada | Al suspender | Email / pantalla |
| Reactivación | Al pagar | Email / pantalla |

## 19. Política de suspensión recomendada

| Día | Estado | Acción |
|---|---|---|
| D0 | Vence pago | Aviso de vencimiento |
| D1-D3 | `past_due` | Mantener acceso, mostrar banner |
| D4-D7 | `past_due_warning` | Limitar acciones críticas opcionalmente |
| D8 | `suspended` | Bloquear dashboard operativo |
| Pago recibido | `active` | Reactivar |

Para clientes estratégicos, Dirección puede aprobar excepción manual con fecha de vencimiento y responsable.

## 20. Contratos y autorizaciones

Antes de pagos online y suscripciones, Simplia debe tener:

- Términos y condiciones versionados.
- Política de privacidad.
- Política de reembolsos.
- Política de suspensión por no pago.
- Autorización de cobro recurrente si aplica.
- Aceptación de que el cliente recibirá facturas electrónicas.
- Consentimiento para guardar identificadores/token de método de pago si aplica.
- Tratamiento de datos personales y financieros.
- Condiciones de uso de OpenAI/Meta/Chatwoot según modelo SaaS.

Cada aceptación debe guardar:

- Versión del documento.
- Fecha/hora.
- Usuario.
- Organización.
- IP.
- User agent.
- Hash del documento.

## 21. Backlog recomendado

### Sprint 0 — Decisión y diseño

- Confirmar proveedor estratégico: Stripe si hay entidad soportada; Kushki si Ecuador.
- Confirmar bancos destino.
- Confirmar proveedor de factura electrónica.
- Confirmar política de suspensión.
- Confirmar política de factura vs pago.
- Confirmar PPM o eliminarlo de evaluación.
- Confirmar responsabilidades de Finanzas.

### Sprint 1 — Transferencia manual y gate

- Crear intentos de pago.
- Mostrar datos bancarios.
- Generar referencia única.
- Subir comprobantes.
- Cola de revisión.
- Aprobar/rechazar.
- Bloquear acceso server-side.
- Auditar.
- Notificar.

### Sprint 2 — Conciliación auto-manual

- Importar extractos CSV/XLSX.
- Normalizar movimientos.
- Match por referencia/monto/fecha.
- Cola de excepciones.
- Reporte diario de cuadre.
- Estados de reconciliación.

### Sprint 3 — Proveedor online

Ruta A: Stripe.

- Checkout/Billing.
- Webhooks.
- Portal cliente.
- Sincronización de estados.

Ruta B: Kushki.

- Pago inicial.
- Recurrente.
- Webhooks.
- Reportes.

Ruta C: PayPhone puente.

- API Link.
- Notificación externa si aprobada.
- Conciliación diaria.

### Sprint 4 — Facturación electrónica

- Elegir Dátil/Siigo/SRI.
- Guardar facturas en Supabase.
- Subir XML/RIDE.
- Estados SRI.
- Factura automática post-pago.
- Nota crédito por devolución.

## 22. Matriz de decisión

| Criterio | Peso | Transferencia | PayPhone | Kushki | Stripe |
|---|---:|---:|---:|---:|---:|
| Disponible para Ecuador | 20% | 5 | 5 | 5 | 1 |
| SaaS recurrente | 20% | 1 | 2 | 4 | 5 |
| Velocidad MVP | 15% | 5 | 4 | 3 | 3 |
| Automatización | 15% | 1 | 3 | 4 | 5 |
| Ecosistema/MCP | 10% | 1 | 1 | 2 | 5 |
| Experiencia cliente | 10% | 2 | 4 | 4 | 5 |
| Costo operativo | 10% | 2 | 3 | 4 | 5 |
| Resultado ponderado | 100% | 2.75 | 3.65 | 4.15 | 3.95* |

`*` Stripe tendría 4.95 si Simplia ya tuviera entidad legal en país soportado. Su puntuación baja no es por producto, sino por restricción de disponibilidad para Ecuador.

## 23. Recomendación para presentar a Dirección

Texto sugerido:

> Para el MVP, recomendamos mantener transferencia bancaria con comprobante y aprobación manual porque es la opción que permite cobrar al primer cliente sin bloquear el proyecto por contratos de pasarela. Sin embargo, no recomendamos que esta sea la solución final. Para el SaaS recurrente, la mejor plataforma sería Stripe si Simplia puede operar legalmente desde un país soportado, por su madurez en suscripciones, webhooks, reintentos, portal de cliente y automatización con herramientas externas. Si Simplia cobrará desde Ecuador, recomendamos evaluar Kushki como proveedor principal para recurrencia local y dejar PayPhone como opción puente para cobros únicos o pago inicial. En todos los casos, SimpliaLeads debe mantener un ledger interno en Supabase, conciliación diaria, auditoría, facturación electrónica y control de acceso por estado de pago.

## 24. Preguntas que Dirección debe responder

1. ¿La entidad que cobra será ecuatoriana o extranjera?
2. ¿Se puede o se quiere abrir estructura para Stripe?
3. ¿Qué banco será la cuenta principal de recaudación?
4. ¿Se abrirá una cuenta dedicada solo para cobros SaaS?
5. ¿Se acepta comisión aproximada de PayPhone para pago inicial?
6. ¿Kushki ya fue contactado comercialmente?
7. ¿Qué es exactamente PPM?
8. ¿Quién emite las facturas electrónicas: contador, SRI gratuito, Dátil, Siigo u otro?
9. ¿La factura se emite al pago aprobado o al cierre del período?
10. ¿Cuántos días de gracia tendrá un cliente antes de suspensión?
11. ¿Quién puede aprobar excepciones?
12. ¿Qué clientes legacy quedan exentos de gate inicial?

## 25. Fuentes consultadas

| Fuente | Uso |
|---|---|
| Stripe Global Availability — https://stripe.com/global | Confirmar países soportados y limitación de Ecuador |
| Stripe Pricing — https://stripe.com/pricing | Referencia pública de tarifas estándar de Stripe |
| Stripe Subscriptions — https://docs.stripe.com/billing/subscriptions/overview | Ciclo de vida de suscripciones y estados |
| PayPhone Developers — https://docs.payphone.app/ | APIs, tarifa pública y productos |
| PayPhone API Link — https://docs.payphone.app/api-link | Links de pago, `clientTransactionId`, limitaciones |
| PayPhone Notificación Externa — https://docs.payphone.app/notificacion-externa | Webhook/notificación de pagos aprobados |
| PayPhone Tokenización — https://docs.payphone.app/tokenizacion | Tokenización y aclaración sobre recurrencia |
| Kushki Ecuador Docs — https://docs.kushki.com/ec/ | Pagos Ecuador, recurrentes, transferencias, smartlinks, webhooks |
| SRI Facturación Electrónica — https://www.sri.gob.ec/facturacion-electronica | Requisitos, documentos, ambientes y facturador |
| Dátil — https://datil.com/ | Proveedor autorizado y automatización de facturación electrónica |
| Siigo Contífico — https://www.siigo.com/ec/ | Facturación, contabilidad, cartera, conciliación y planes |
| Repositorio SimpliaLeads | Estado actual de suscripciones, RUC, metering y admin |

## 26. Anexo A — Checklist operativo para pago manual

- [ ] Cliente tiene organización creada.
- [ ] Existe `payment_intent`.
- [ ] Existe referencia única.
- [ ] Se mostró banco correcto.
- [ ] Cliente aceptó T&C.
- [ ] Cliente subió comprobante.
- [ ] Archivo quedó en Storage privado.
- [ ] Finanzas revisó movimiento bancario real.
- [ ] Monto coincide.
- [ ] Fecha coincide o es razonable.
- [ ] Beneficiario coincide.
- [ ] Referencia coincide o se justificó excepción.
- [ ] Se aprobó o rechazó con comentario.
- [ ] Se registró auditoría.
- [ ] Se notificó al cliente.
- [ ] Se actualizó suscripción/acceso.
- [ ] Se emitió o programó factura electrónica.

## 27. Anexo B — Checklist para proveedor de pagos

- [ ] País del comercio soportado.
- [ ] Países de clientes soportados.
- [ ] Tarjetas soportadas.
- [ ] Transferencias soportadas.
- [ ] Recurrencia soportada.
- [ ] Webhooks disponibles.
- [ ] Sandbox disponible.
- [ ] Reportes descargables.
- [ ] Identificador único soportado.
- [ ] Liquidación a banco ecuatoriano o extranjero.
- [ ] Tarifas confirmadas por contrato.
- [ ] Contracargos y reembolsos documentados.
- [ ] Conciliación posible por API o archivo.
- [ ] Cumplimiento PCI/3DS.
- [ ] Soporte técnico disponible.
- [ ] Contrato revisado.
- [ ] Tratamiento de datos revisado.

## 28. Anexo C — Checklist para facturación electrónica

- [ ] Firma electrónica vigente.
- [ ] Clave SRI.
- [ ] Ambiente de pruebas validado.
- [ ] Ambiente producción habilitado.
- [ ] Proveedor elegido.
- [ ] Secuenciales definidos.
- [ ] Productos/servicios creados.
- [ ] IVA configurado.
- [ ] Datos de cliente obligatorios definidos.
- [ ] XML guardado.
- [ ] RIDE/PDF guardado.
- [ ] Clave de acceso guardada.
- [ ] Autorización guardada.
- [ ] Notas de crédito definidas.
- [ ] Reintentos ante error SRI definidos.
- [ ] Proceso manual de contingencia definido.

## 29. Glosario

| Término | Definición |
|---|---|
| Payment intent | Intento interno de cobro creado por SimpliaLeads |
| Payment transaction | Evento real de pago, aprobación, fallo, reverso o ajuste |
| Cuadre | Comparación de registros esperados vs reales |
| Conciliación | Proceso formal para confirmar que sistema, banco, proveedor y factura coinciden |
| Dunning | Secuencia de avisos y acciones ante cobro fallido o vencido |
| RIDE | Representación impresa de documento electrónico |
| Clave de acceso | Identificador exigido en comprobantes electrónicos SRI |
| Webhook | Notificación HTTP enviada por proveedor a SimpliaLeads |
| Pasarela | Proveedor tecnológico que procesa pagos |
| Recurrente | Cobro periódico automático o calendarizado |
| Ledger interno | Libro de registros financieros propio del SaaS |

\pagebreak

## 30. Estado de implementación e integración PayPhone (SimpliaLeads) — v1.2

Esta sección aterriza la estrategia general (§1–§29) en lo que **realmente está construido** en el repositorio y en la **decisión concreta sobre PayPhone**, separando lo terminado de lo pendiente. Regla de oro que se respetó en la integración: **ninguna aprobación de pago confía en el payload crudo del webhook; siempre se Confirma contra PayPhone**, y todo secreto vive solo en el backend.

### 30.1 Decisión PayPhone (dos integraciones)

El negocio pidió dos integraciones distintas, alineadas con lo que PayPhone permite (sin inventar reglas):

1. **Pago inicial (onboarding + primer período)** — cobro único con tarjeta. **Estado: IMPLEMENTADO Y PROBADO EN CÓDIGO, BLOQUEADO EN PRODUCCIÓN** por una geo-restricción de PayPhone (responde 500 desde la IP de nube del backend; ver §30.2 y §30.6). El pago por **transferencia bancaria + revisión manual** sí opera hoy y es el método vigente mientras se levanta el bloqueo.
2. **Cobro recurrente mensual** — **Estado: la tokenización fue RECHAZADA por PayPhone** (ticket DOC-867). La ruta pasa a **cobro por link mensual (asistido)**, reutilizando el mismo Botón cuando se levante el bloqueo del §30.6 (ver §30.3).

**Producto elegido para el pago inicial: “Botón de Pago por redirección” + Confirm**, NO la Cajita client-side. Motivo: el flujo de redirección mantiene el **Token de PayPhone 100 % en el backend** (principio §10). La Cajita exigiría publicar el Token en el navegador. La experiencia es equivalente: el cliente pulsa “Pagar con PayPhone”, va a la página segura hospedada por PayPhone y regresa al checkout.

### 30.2 Integración 1 — Pago inicial (implementado y probado en código; BLOQUEADO en producción — ver §30.6)

Flujo técnico (todo en la Edge Function `payments-onboarding-api` + `CheckoutPage.tsx`/`CheckoutStatusPage.tsx`):

1. En `/checkout`, el cliente elige **PayPhone**, acepta T&C y pulsa pagar.
2. El backend crea un `payment_intent` (`provider='payphone'`, referencia única corta = `clientTransactionId`) y llama a **`POST /api/button/Prepare`** con el Token en `Authorization` (server-side). PayPhone devuelve una URL de pago hospedada (`payWithCard`).
3. El frontend redirige el navegador a esa URL. El cliente paga con tarjeta en la página de PayPhone.
4. PayPhone redirige de vuelta a `/checkout/status/:token?id=..&clientTransactionId=..`.
5. La página de estado llama `confirm_payphone_payment`, que ejecuta **`POST /api/button/V2/Confirm`**. Si `statusCode=3` (Approved), se aprueba el pago con la **misma ruta de desbloqueo que la aprobación manual** (`approveCheckoutPayment`): `payment_intent`→`approved`, `tax_document` `pending_issue`, correo con enlace de registro.
6. **Respaldo (Notificación Externa aprobada):** si el cliente cierra la pestaña antes de volver, PayPhone POSTea a `?action=NotificacionPago`; el backend registra el evento y **reconcilia igual** (Confirm + aprobación), **idempotente** por estado del intent (un intent ya `approved` no se reprocesa → no duplica factura ni correo). Responde `{"Response":true,"ErrorCode":"000"}`.
7. Red de seguridad manual: acción admin `reconcile_payphone_payment` para forzar la reconciliación de un evento.

**Qué se guarda (persistencia):** `payment_intents` (proveedor, referencia, `external_transaction_id` = id de transacción PayPhone, montos, `approved_at`, `metadata.payphone_confirm` con la respuesta de Confirm), `provider_webhook_events` (payload + headers crudos de cada notificación, con estado `received`/`processed`/`error`), `payment_reviews` (traza de la aprobación automática), `tax_documents` (factura a emitir). Los montos se envían a PayPhone en **centavos** con la descomposición IVA (`amount = amountWithoutTax + amountWithTax + tax`).

**Estado de despliegue (2026-07-17):** ya se hicieron los secretos (`PAYPHONE_TOKEN`/`PAYPHONE_STORE_ID`), la activación del método en el catálogo (`billing_settings.active_payment_provider.online = ["payphone"]`), el despliegue de la función, y la creación de la app **tipo Web** + probador en el ambiente de **pruebas** de PayPhone. El flujo se validó de punta a punta **excepto el paso final**: el Botón/Prepare responde **HTTP 500 desde la nube** (ver §30.6), lo que impide completar el cobro. El frontend con el botón "Tarjeta de crédito o débito" vive en la rama `feat/payphone-payments` y **no se mergea a `main` hasta levantar el bloqueo** (para no exponer a clientes reales un botón que aún no cobra). **Aprendizaje:** el Botón exige una app PayPhone de **tipo “Web”**, no “Api” (una app “Api” devuelve 401 “su tipo de aplicación no puede acceder a este recurso”).

### 30.3 Integración 2 — Cobro recurrente (tokenización RECHAZADA → link mensual asistido)

**PayPhone rechazó formalmente la tokenización** (ticket DOC-867, 2026-07). Motivos citados por PayPhone: el comercio debe (a) contar previamente con Botón/Cajita **funcional en producción**, y (b) cumplir estándares estrictos de seguridad, regulación y control de riesgo para almacenar métodos de pago, que evaluaron que el sitio aún no cumple. Alternativas que PayPhone sí ofrece hoy: Cajita y Botón de pago (no tokenizado).

**Decisión (v1.2): el cobro recurrente se hace por LINK MENSUAL (asistido), no por tokenización automática.** Cada mes, al cerrar el período (`organization_billing_periods`), el sistema genera un **link/Botón de pago** por el monto y lo envía al cliente (correo/WhatsApp) con recordatorios; el cliente paga con un clic — **misma infraestructura Prepare/Confirm/webhook del §30.2** (por tanto, también depende de que se levante el geo-bloqueo del §30.6). El webhook marca el período `paid` y mantiene el acceso; si no paga → dunning (§19). Respaldo mientras tanto: transferencia + marcado manual en Facturas (ya existe). Ventaja adicional: operar por link **genera el historial de transacciones reales que PayPhone exige para eventualmente aprobar la tokenización**.

**Requisitos para reintentar la tokenización a futuro** (si se quisiera recobro 100 % automático): Botón operando en producción, historial de transacciones, política de privacidad + T&C con autorización de cobro recurrente + política de reembolsos publicadas, y re-solicitud formal a PayPhone. El diseño técnico del recobro tokenizado (captura de `cardToken` con consentimiento, Vault por organización `set_organization_secret(org,'payphone_card_token',…)`, cron de recobro sobre `close_due_billing_periods`, dunning, avisos Resend) queda como referencia para esa fase futura.

### 30.4 Brechas transversales que siguen abiertas

| Brecha | Estado | Nota |
|---|---|---|
| Facturación electrónica SRI real | Pendiente | `tax_documents` registra pero no emite XML/clave/autorización. Ruta: Dátil (API-first) o Contífico. |
| Conciliación/cuadre | Parcial | `provider_webhook_events` guarda eventos PayPhone; falta importación de extractos y UI de cuadre (§11). |
| `document_hash` de T&C | Menor | `terms_acceptances` fija versión (`terms_document_id`) + ip + user_agent + fecha, pero no guarda hash del contenido aceptado (§20 lo sugiere). |
| Pago inicial online (PayPhone) | **Bloqueado en producción** | Geo-restricción de PayPhone: el Botón/Prepare responde 500 desde la nube. Ver §30.6. |
| Cobro recurrente | Redefinido | Tokenización **rechazada** por PayPhone; ruta = **link mensual asistido** (§30.3), depende del §30.6. |
| Dunning/suspensión automática | Pendiente | Definido §18–§19, no implementado. |

### 30.5 Seguridad (recordatorio operativo)

- `PAYPHONE_TOKEN`/`PAYPHONE_STORE_ID` y el futuro `payphone_card_token`: solo backend/Vault; jamás en el frontend ni en documentos. Si el Token se compartió por un canal no seguro, **rotarlo**.
- Confirmar siempre contra PayPhone antes de aprobar; idempotencia por transacción; el webhook nunca es fuente única de verdad (§4, §9).

### 30.6 Bloqueo crítico: geo-restricción de PayPhone (hallazgo 2026-07-17)

El pago inicial online está terminado en código, pero **no se pudo completar ni una sola transacción de prueba**: el Botón/Prepare de PayPhone **crashea (HTTP 500, página “Runtime Error” de ASP.NET) ante peticiones desde el servidor**, mientras que la **misma petición exacta funciona (200 OK) desde una red en Ecuador**.

**Evidencia (aislada de forma controlada):**

| Origen de la petición | Resultado |
|---|---|
| Backend en la nube (Supabase Edge Function, IP **AWS us-east-1 `52.91.52.84`**, EE.UU.) | **HTTP 500** — "Runtime Error" (excepción no controlada de PayPhone) |
| PowerShell desde una red en **Ecuador**, mismo token/store/monto/payload | **HTTP 200** — devuelve `paymentId`/`payWithCard` correctamente |

Antes de llegar a esta conclusión se descartó todo lo propio: token correcto (app tipo Web), StoreID válido, monto y desglose de IVA, largo de la URL de retorno, headers y tipo de app. El único diferencial es la **IP de origen**. Conclusión: **PayPhone aplica una restricción geográfica/antifraude por IP** y, en vez de rechazar con un 403 limpio, su servidor responde con una excepción no controlada (bug de su lado).

**Acción y confirmación:** se escaló a soporte de PayPhone y **PayPhone CONFIRMÓ el bloqueo por geolocalización** (ticket **DOC-870**, 2026-07): recomienda *"alojar la integración en una región no sujeta a estas restricciones"* y ofrece una vía de revisión/whitelist escribiendo a `requests.docs@payphone.app` con la IP de origen, país y evidencia. **Hasta resolverlo, el pago online por tarjeta no puede operar**; el método vigente es transferencia bancaria + revisión manual, que sí funciona. La solución exige un **proxy de salida con IP fija/ecuatoriana** — Supabase no da IP de salida fija (limitación documentada), así que no basta con pedir que habiliten "nuestra IP". **Las opciones concretas (proxy en Ecuador vs. IP foránea + whitelist vs. cobro client-side), con costos, riesgos y recomendación para decisión de Dirección, están en el documento de decisión `SL-PMO-003`.**
