# Cobros

> **Estado desde 2026-10-12: Próximamente.** La integración `/integraciones?tab=cobros` está deshabilitada para nuevas conversaciones y nuevas intenciones de anticipo. La migración `20261012110000_pause_cobros_en_el_chat.sql` pone `organization_payment_settings.enabled=false` y evita reactivarla; el workflow de citas omite la compuerta y las instrucciones antiguas de anticipo. Webhooks y revisión siguen disponibles para los cobros ya iniciados. Este cambio **no afecta** el checkout, PayPhone ni las transferencias de la suscripción que el negocio paga a Simplia. La historia de construcción que sigue documenta el estado anterior a la pausa.

Todo lo relativo a **cobrar al cliente final por cuenta del negocio**: dentro de la conversación del bot, con el dinero yendo directo a la cuenta del negocio.

> **No confundir con la facturación de Simplia.** En este producto hay dos flujos de dinero opuestos:
>
> | Concepto | Dirección | Dónde vive |
> |---|---|---|
> | **Facturación** | El negocio le paga a Simplia | `/ajustes/facturacion`, `/admin` → Revisión de pago, `docs/billing/` |
> | **Cobros** | El cliente final le paga al negocio | Esta carpeta |
>
> Mezclarlos es la confusión más costosa posible en este dominio, y por eso las tablas llevan prefijos distintos (`payment_*` frente a `lead_payment_*`).

---

## Estado actual

**La construcción real de SL-PMO-016 (Servicios) empezó el 9 de septiembre de 2026, en producción, contra Test 3 Leads SaaS.** Decisión explícita: como hoy todos los negocios del SaaS son de prueba, no hay cliente real en riesgo — se decidió construir y desplegar directamente contra producción en vez de mantener un entorno paralelo. La consulta legal de §19.1 sigue pendiente, pero solo bloquea **cobrar dinero real a un consumidor real**, no construir/probar el módulo.

| Documento | Qué responde | Estado |
|---|---|---|
| [SL-PMO-016 · Cobros en el Chat (Servicios)](../business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md) | Cobrar un anticipo antes de confirmar una cita o reunión | **En construcción — Fases 1-6 desplegadas en producción (9/10/16-sep-2026), citas únicamente.** La compuerta `PAYMENT_GATE` ya está viva en `citas.json`, el bot genera un link PayPhone real o los datos bancarios dentro de la conversación, y el dashboard ya tiene pantalla de revisión (Por revisar/Esperando pago/Historial); falta la cadena de visión para comprobantes de transferencia (`submit_proof` sin consumidor en n8n) y el workflow `Cobros` de recordatorios — ver la corrección de Fase 6 más abajo. Reuniones sin tocar. Consulta legal de §19.1 sigue pendiente antes de cobrar a un cliente real |
| [SL-PMO-017 · Venta de Productos en el Chat](../business/SL-PMO-017_Venta_de_Productos_en_el_Chat_v1.0.md) | Vender productos físicos con carrito e inventario | Diseñado. **No recomendado para ahora** |
| [SL-PMO-018 · Recordatorios de Pago](../business/SL-PMO-018_Recordatorios_de_Pago_v1.0.md) | Recordar un pago pendiente sin cruzar a cobranza | Diseñado. **Fase 2 — pospuesto en su totalidad** (ver decisión del 9-sep en el propio documento) |

### Fase 1 — datos (LISTA, verificada en vivo el 9-sep-2026)

Migración `20260909120000_lead_payments_services_phase1.sql`, aplicada directamente al proyecto de producción (`imfgvtcqisknzuyzhsur`):

- 6 tablas nuevas: `organization_payment_settings`, `lead_payment_intents`, `lead_payment_proofs`, `lead_payment_events`, `lead_payment_webhook_events`, `lead_sales_documents` — todas con RLS (`is_organization_member(...) OR check_is_platform_admin()` para lectura; las mutaciones de estado financiero van por la función de borde de la Fase 3 con `service_role`, no por PostgREST autenticado).
- Motor de reclamo `claim_due_lead_payments`/`release_lead_payment_claim` + tabla `n8n_lead_payments_sent`, calcado del patrón ya probado de `claim_due_followups` (Postgres decide, n8n solo ejecuta; `INSERT ... ON CONFLICT DO NOTHING` como garantía de entrega como máximo una vez).
- Bucket privado `lead-payment-proofs` (5 MB, png/jpeg/pdf — mismo tope que `payment-proofs`).
- `scheduled_appointments`: nuevo estado `pending_payment` en el CHECK, y el índice único parcial `scheduled_appointments_activa_unica` reconstruido **con la expresión CASE real** (`'c:'||contact_id` / `'v:'||conversation_id`, verificada contra la base viva, no contra la versión simplificada que tenía el documento) extendida para incluir `pending_payment` — sin esto, dos leads podrían pagar el mismo cupo mientras uno está a medio pagar.
- Verificado en vivo tras aplicar: las 7 tablas, las 3 funciones, el bucket, el constraint y el índice existen exactamente como se diseñaron. `npm run check` completo (typecheck, funciones, tests unitarios, build) pasa sin regresiones.
- **Pendiente, no bloqueante todavía**: regenerar `supabase/functions/_shared/database.types.ts` con las tablas nuevas — diferido a la Fase 3 (Edge Function), que es la primera vez que código realmente las usa; regenerarlo ahora vía MCP habría requerido fusionar a mano un archivo de tipos que ese camino solo genera para el esquema `public`, arriesgando romper los alias `BreInsert`/`CwInsert` que dependen de `bre`/`cw` en el archivo committeado.

### Fase 2 — dominio puro (LISTA, verificada el 9-sep-2026)

`src/domain/payments/leadPayments.ts` + espejo Deno `supabase/functions/_shared/lead-payments-model.ts` (Deno no puede importar de `src/`, por eso la duplicación es deliberada — mismo patrón que `invoice-model.ts`), con paridad forzada por `tests/features/leadPaymentsModelParity.test.mjs`:

- Máquina de estados completa (§6): `canTransitionLeadPayment`/`isOpenLeadPaymentStatus`.
- Cálculo de monto (§5.4): `computeExpectedAmountCents` para los tres modos (fijo, porcentaje, precio de catálogo).
- Clasificación de comprobante (§5.7/§8.3): `classifyProofCheck` — separa lo determinístico e inequívoco (cuenta ajena, moneda equivocada, comprobante repetido → auto-rechazo) de lo ambiguo (monto parcial/de más → siempre revisión humana), sin violar nunca RN-02 (la IA nunca aprueba). Testeado exhaustivamente: ninguna combinación de chequeos produce un veredicto de auto-aprobación.
- Ventana de pago (§7.1/§7.2): `isPaymentWindowExpired`, `computePaymentExpiresAt`, `nextDueReminderStepIndex` (espejo puro y testeable de lo que decide `claim_due_lead_payments` en SQL).
- Referencia corta (§11.5): `generateShortReference`, ≤15 caracteres, determinística.
- No-retroactividad (calcada de Campañas): `isLeadPaymentEligibleForSettings`.

`npm run check` completo pasa con los 11 casos de paridad en verde.

**Comprobante de cobro / factura al cliente final (§15), listo el mismo día**: `src/domain/payments/leadSaleDocument.ts` + espejo Deno `lead-sale-document-model.ts` + `tests/features/leadSaleDocumentParity.test.mjs`. Reutiliza EXACTAMENTE el mismo modelo que ya usa `/ajustes/facturacion` para la facturación de planes de Simplia: un solo registro con dos títulos posibles — **"Comprobante de cobro"** hasta que se registra un número fiscal SRI real, momento en que el MISMO registro pasa a **"Factura"** (nunca dos documentos). La diferencia es quién es el emisor: aquí es **el negocio**, nunca Simplia (RN-01/§15.12) — parametrizado, no fijo como en la facturación de Simplia. Cubre: partición de IVA para Ecuador (subtotal+impuesto reconstruye el total exacto), la nota de "exportación de servicios" para el resto de países, y la regla de consumidor final (§15.8: sin identificación fiscal, el documento NO puede emitirse a menos que el país lo permita — pero eso **nunca bloquea el servicio ya pagado**, solo el documento). Reutiliza el validador de identificación fiscal país-agnóstico ya existente (`../billing/taxId`), sin duplicarlo. Deliberadamente NO importa nada de `billing/invoice.ts` — mismo modelo, implementación desacoplada, misma razón que separa `lead_payment_*` de `payment_*`.

**Renderizador de PDF, listo el mismo día**: `supabase/functions/_shared/pdf/leadSaleDocumentPdf.ts`, mismo layout que `invoicePdf.ts` (banda de marca → De/Para → monto destacado → tabla de líneas → escalera de totales → pie + aviso legal), con dos diferencias reales: la banda de marca muestra el nombre **del negocio**, nunca "Simplia Leads", y las líneas no llevan cantidad/precio unitario — un cobro es un concepto, un monto. 8 casos de test cubren estructura PDF 1.4 válida, round-trip WinAnsi de acentos, el cambio de título receipt↔invoice, y que "Simplia Leads" nunca aparece como emisor.

### Fase 3 — función de borde (DESPLEGADA en producción, 9-sep-2026, verificada en vivo)

`supabase/functions/lead-payments-api/index.ts` — dos formas de llamada: máquina-a-máquina desde n8n (secreto compartido `x-lead-payments-secret`, mismo patrón que `x-bre-worker-secret` de `onboarding-bre-api`) y el webhook público de PayPhone (sin JWT, sin firma verificable — riesgo aceptado explícitamente solo para pruebas). Acciones:

| Acción | Quién la llama | Qué hace |
|---|---|---|
| `create_intent` | n8n | Calcula el monto (`computeExpectedAmountCents`), reserva una referencia corta real (secuencia `lead_payment_short_ref_seq` en base 36 — no un recorte de UUID), crea la fila en `draft` → `awaiting_method` |
| `select_bank_transfer` | n8n | Entrega la cuenta bancaria configurada, arranca la ventana de pago |
| `create_payphone_link` | n8n | Llama a `POST /api/Links` de PayPhone con las credenciales **por negocio** (`payphone_link_token`/`payphone_link_store_id` en el vault — nunca las globales de Simplia) |
| `payphone_webhook` | PayPhone (público) | Registra el evento crudo siempre; corrobora el monto contra lo esperado antes de mover a `paid` — una discrepancia va a revisión humana, nunca se auto-aprueba |
| `submit_proof` | n8n (tras su cadena de visión) | Aplica `classifyProofCheck`: auto-rechazo solo en lo inequívoco, todo lo ambiguo a revisión humana (RN-02, nunca auto-aprueba) |
| `admin_decide_review` | Dashboard (JWT de negocio o platform_admin) | Único camino humano hacia `paid` desde un comprobante ambiguo |
| `issue_sale_document` | n8n, después de `paid` | Genera el PDF del comprobante/factura (§15), lo sube a `lead-sales-documents`, devuelve una URL firmada de 30 días |

**Verificado end-to-end en producción real** (no solo `deno check`): una llamada HTTP real a la función desplegada escribió una fila real en `lead_payment_webhook_events` — confirmado por SQL, luego limpiado. 24/24 funciones pasan `deno check` estricto tras este despliegue (incluida esta, sin usar `Database` — ver nota abajo).

**Dos correcciones reales encontradas construyendo esto, contra el propio diseño de la Fase 1**: (1) `lead_payment_short_ref_seq` nunca se había creado de verdad (se perdió al reescribir la migración tras un bloqueo del gate) — corregido con una migración aparte antes de poder usarla; (2) `lead_payment_intents.provider` se había declarado `not null`, incompatible con que `draft`/`awaiting_method` (§6.1) existan precisamente ANTES de elegir método — corregido a nullable. Ambas ya reflejadas en el archivo de Fase 1 y verificadas en vivo.

**`database.types.ts` sigue sin regenerarse a propósito**: pesa 359 KB, demasiado para desplegar inline sin el CLI (que necesita un token de gestión no disponible en este entorno). La función usa un cliente de Supabase sin el genérico `<Database>` — mismo patrón de "deuda heredada" que ya toleran `payments-onboarding-api`/`billing-email-webhook` en el ratchet de tipos.

### Cerrado el mismo día: token de gestión disponible, tres hallazgos reales

Con el token de gestión de Supabase (provisto por el usuario) se cerraron los tres pendientes de arriba:

1. **`LEAD_PAYMENTS_WORKER_SECRET` fijado** vía `supabase secrets set`.
2. **`database.types.ts` regenerado** con las 7 tablas de Cobros — reaplicados a mano los dos parches de nulabilidad que la regeneración de rutina siempre borra (ver `tests/features/databaseTypesRpcNullability.test.mjs`); 24/24 funciones pasan `deno check` estricto.
3. **[VERIFICADO EN VIVO el 9-sep-2026, contra Test 3, con credenciales reales de PayPhone en modo Prueba]**: `POST /api/Links` **NO** devuelve un objeto con un campo — el cuerpo entero es un string JSON plano con la URL corta (`"https://ppls.me/2xglsjrTi1VnVnYHA2Yhg"`). El parseo defensivo original (buscar `paylink`/`payWithPayPhone`/etc.) nunca iba a encontrar nada porque la respuesta ni siquiera es un objeto; corregido para comprobar primero si el cuerpo entero es un string, dejando los nombres de campo como red de seguridad por si otro modo de la API sí envuelve en objeto. Prueba real completa: `create_intent` → `create_payphone_link` → link real generado y guardado (`awaiting_payment`, `pay_url` poblado) → intención de diagnóstico borrada al terminar.

**Dos bugs reales más, encontrados haciendo esta prueba real (no hipotéticos)**:
- La lista blanca de `organization_integration_secrets.secret_key` no incluía `payphone_link_token`/`payphone_link_store_id` — sin ampliarla, `set_organization_secret` fallaba con un error de CHECK constraint. Corregido en una migración (`20260910010000_payphone_link_secret_keys.sql`).
- `assertOrganizationIsPaid` llamaba a `organization_plan_tier` con el nombre de parámetro equivocado (`organization_id` en vez de `p_organization_id`, la firma real verificada contra `pg_proc`) — PostgREST no daba error visible, simplemente `data` volvía `null`, así que **todo negocio pagado era rechazado como si fuera de prueba**. Corregido y verificado: Test 3 (plan pagado) ya puede crear cobros.

Configurar `payphone_link_token`/`payphone_link_store_id` por negocio en el vault sigue pendiente de una UI (Fase 4) — Test 3 ya las tiene fijadas a mano para seguir probando, y `organization_payment_settings` de Test 3 quedó `enabled = true` (modo `fixed`, USD 1.00) como base de pruebas continuas.

### Fase 4 — pantalla de configuración (código listo, sin desplegar al Worker todavía)

`/integraciones → Cobros`, tercera pestaña junto a Canales y Meta Ads y CAPI. El negocio activa Cobros, elige qué métodos ofrece (transferencia, link de PayPhone — Datafast/DeUna/Kushki quedan en el CHECK de la base para cuando se implementen, pero el formulario todavía no los ofrece), define el monto (fijo o porcentaje), agrega sus cuentas bancarias, y pega sus propias credenciales de PayPhone Links.

- `src/domain/payments/paymentSettingsForm.ts` — espejo de los CHECK reales de `organization_payment_settings`, validación antes de mandar la petición.
- `src/infrastructure/supabase/LeadPaymentSettingsClient.ts` — lectura/escritura DIRECTA por PostgREST (mismo patrón que `CampaignSettingsClient.ts`: la RLS de la Fase 1 ya trae el candado de plan pagado dentro de la propia policy).
- `src/infrastructure/supabase/PayphoneCredentialsClient.ts` + dos acciones nuevas en `lead-payments-api` (`save_payphone_credentials`/`get_payphone_credentials_status`) — las credenciales SÍ van por la función de borde porque `set_organization_secret` solo lo puede ejecutar `service_role` (verificado contra la base viva), nunca el navegador directo.
- `src/features/integrations/ui/CobrosTab.tsx`, detrás de `PlanLockedOverlay` igual que Meta Ads y CAPI — el candado real sigue siendo la RLS, esto es solo la vista.

**`npm run check` completo pasa** (typecheck, funciones, tests — incluida la corrección de `integrationsTabs.test.mjs`, que asumía "exactamente dos pestañas"). **No se probó interactivamente en un navegador real** (clics reales, no solo carga) — el patrón replica exactamente `CampaignSettingsClient`/`MetaCapiConfigCard`, ya probados en producción, pero eso no sustituye una prueba visual interactiva real, que queda pendiente.

**Desplegado al Worker de Cloudflare y verificado en el dominio real, 9-sep-2026**: `npm run build` (con el `.env` local, que ya trae `VITE_GRAFANA_FARO_URL`/`VITE_TURNSTILE_SITE_KEY` — verificado que ambos quedaron en el bundle, la comprobación que `CLAUDE.md` pide explícitamente) + `wrangler deploy` con el token de Cloudflare. Verificado con una petición HTTP real a `https://leads.simpliaconsulting.com/assets/IntegrationsPage-BW3unRPc.js`: HTTP 200, el archivo contiene la palabra "Cobros" — la pestaña nueva está en vivo, no solo commiteada.

**Aviso de "hace falta regenerar" + botón, añadido y desplegado el 10-sep-2026 (a pedido explícito del usuario)**: `CobrosTab` solo lee/escribe `organization_payment_settings` directo por PostgREST — no toca el prompt del bot en absoluto. Eso significa que encender/apagar Cobros o cambiar los métodos activos (lo único de esta pantalla que el compilador realmente consume, ver Fase 5 §"El fetch de organization_payment_settings...") no llega al bot hasta que alguien regenera y publica el prompt en Ajustes → Bot (Asistente de Ventas) — exactamente el mismo patrón, ya existente, del árbol de preguntas filtro y el catálogo. Como no había ninguna forma de disparar esa regeneración sin entrar a editar un módulo no relacionado (el truco que usó la verificación de la Fase 5), se añadió:

- **`regenerate_bot_settings`**, acción nueva en `onboarding-bre-api` (dentro de `settingsActions`, mismo candado de rol que el resto de Ajustes → Bot) — llama exactamente al mismo `createSettingsCandidate()` que `update_bot_settings_module` ya usa, sin editar ningún módulo. **Nunca auto-publica**: el candidate resultante sigue exigiendo "Publicar" en Asistente de Ventas, con el mismo diff de siempre.
- `src/infrastructure/supabase/LeadPaymentSettingsClient.ts` ganó `regenerateBotPrompt()`, que llama a esa acción vía `invokeAuthenticatedFunction` — deliberadamente NO se puso en `sales-assistant/infrastructure/BotSettingsClient.ts` para no violar la regla de FSD de "una feature no importa de otra feature".
- `CobrosTab.tsx` compara `enabled`/`enabledMethods` justo antes y después de cada guardado (lo único que de verdad cambia el bloque compilado); si difieren, muestra una tarjeta ámbar: "Encendiste, apagaste o cambiaste los métodos de Cobros — el bot todavía no lo sabe", con un botón "Actualizar el asistente ahora" y un enlace a Asistente de Ventas para revisar y publicar. **Editar cuentas bancarias o credenciales de PayPhone deliberadamente NO dispara este aviso** — esos datos no forman parte del prompt compilado en absoluto (solo `{enabled, methods}` se lee), y en Fase 6 (n8n) se resolverán en vivo en cada mensaje, exactamente como ya se decidió arriba para que un negocio que cambia de cuenta bancaria no siga mostrando la vieja hasta un "Generar".
- **Costo y clave de OpenAI, tal como pidió el usuario**: recompilar por Cobros es determinístico (sin IA) en el 100% de los casos reales, salvo que el negocio ADEMÁS tenga sedes con geoenriquecimiento pendiente en Ajustes → Sedes — ese único camino con costo real ya usaba, desde antes de esta fase, la clave `openai_api_key_app` **del propio negocio** (SL-PMO-010), nunca la de Simplia. El aviso en pantalla lo dice explícitamente.
- Verificado: `npm run check` completo en verde; desplegado (`onboarding-bre-api` vía CLI, frontend vía `wrangler deploy`) y confirmado en vivo con una petición HTTP real al chunk `IntegrationsPage-*.js` de `leads.simpliaconsulting.com` — contiene el texto "Actualizar el asistente ahora".

### Fase 5 — bloque de prompt conectado al compilador real (LISTA, verificada en vivo el 9/10-sep-2026)

`supabase/functions/_shared/lead-payments-prompt-block.ts` — `buildPaymentBlock()` con las once plantillas `PLANTILLA_PAGO_*` de §5.7-bis (texto verificado byte a byte contra el documento) + las reglas de compuerta blanda de §5.6. Registrado en las cuatro bandas de paridad (CHECK de `bre.prompt_blocks`, `BrePromptBlockKey`, `PROMPT_BLOCK_LABELS`, `promptBlockKeysParity.test.mjs`).

**Ahora SÍ conectado a `buildAppointmentCompiledPrompt`/`buildMeetingCompiledPrompt`** — las dos funciones que arman el prompt real que recibe el modelo. Investigando cómo `qualifying_tree_block` (el bloque más parecido) se conecta, se había encontrado que su contenido se referencia en **más de 8 puntos distintos** dentro de esas dos funciones, incluida la numeración del "ORDEN FINAL OBLIGATORIO DEL FLUJO" — la misma superficie que ya produjo el bug documentado en `CLAUDE.md` (una plantilla de bienvenida que contradecía el árbol de preguntas hacía que el bot se lo saltara la mitad de las veces). Con esa lección en mente, `payment_block` se insertó en el MISMO patrón de ausencia condicional que el árbol: sin `organization_payment_settings.enabled` (o sin métodos implementados), `paymentBlockContent` es `null` y el prompt queda byte a byte igual a como estaba antes de esta fase — verificado, no solo asumido (ver la prueba de abajo). Cambios concretos en ambas funciones:

- El bloque completo se inserta justo antes de `PLANTILLA_CONFIRMACION`/`PLANTILLA_CONFIRMACION_REUNION`, en la sección "6. CONFIRMACIÓN FINAL", cuya frase de gate ahora añade "...y el pago del anticipo esté confirmado (ver sección COBROS)" cuando el bloque existe.
- El `ORDEN FINAL OBLIGATORIO DEL FLUJO` numerado gana un paso condicional ("Si Cobros está activo, verificar que el pago del anticipo esté confirmado...") justo antes de "Confirmar con PLANTILLA_CONFIRMACION" — el punto exacto que en el bug de `qualifying_tree_block` no bastó por sí solo, así que aquí se combinó con el cambio de la sección 6 en vez de depender solo de esto.
- Se encontró (y deliberadamente NO se tocó) una tercera copia hardcodeada del "ORDEN FINAL..." dentro del contenido de `faq_products_block` — confirmado que es solo de exhibición en el editor de Ajustes, no forma parte del `compiledPrompt` real; ya tenía un bug de staleness preexistente y no relacionado (pasos fijos "Producto o necesidad"/"Filtros comerciales" en vez de calculados), que se dejó igual para no mezclar dos correcciones distintas.
- El fetch de `organization_payment_settings` se resuelve vía `integration_project_ids` (igual que `record_appointment_status_event`, porque `bre_project_id` no es 1:1 con `organization_id`) dentro de `loadBotSettingsData()`, así que **Ajustes → Bot ya lo recoge en cualquier regeneración determinística** (`update_bot_settings_module`, sin costo de IA). **Deliberadamente NO conectado a `generate_bot_version`** (el asistente de IA del onboarding inicial, que sí llama al modelo): Cobros solo se puede configurar desde `/integraciones`, que exige el negocio ya activado con Chatwoot — en la práctica `generate_bot_version` nunca puede ver `organization_payment_settings.enabled=true`, así que conectarlo sería código muerto. Si algún día Cobros se vuelve configurable antes de la activación, hay que revisar esta decisión.

**Verificado en vivo contra Test 3 Leads SaaS, sin gastar ni un token de OpenAI**: se desplegó la función actualizada (`supabase functions deploy onboarding-bre-api --no-verify-jwt`) y se llamó `update_bot_settings_module` (módulo `behavior`, con el MISMO tono que ya tenía — recompilación puramente determinística) autenticado como el `company_admin` real de Test 3 (mismo mecanismo de `scripts/regenerate_bot_version.mjs`: magiclink emitido y canjeado vía Auth Admin API, sin contraseña, sin tocar la sesión real). El candidate resultante (`versión 73`) se comparó con `compare_prompt_versions` (solo lectura): `payment_block` aparece como bloque **nuevo**, con el contenido íntegro de las once plantillas, y es el **único** bloque de contenido que cambió (además de `compiled_prompt`, que cambia siempre que cambia cualquier otro bloque).

**Publicado el 10-sep-2026 (14:09:32 UTC), con autorización explícita del usuario**: la versión 73 pasó de `candidate` a `published` (`publish_prompt_version`, mismo mecanismo de sesión). **El bot en vivo de Test 3 usa este prompt desde el siguiente mensaje que reciba** — es la primera vez que `payment_block` llega a una conversación real, aunque Fase 6 (n8n) todavía no existe, así que el bot puede mencionar Cobros en su respuesta pero **no hay ningún workflow que sepa ejecutar `create_intent`/`create_payphone_link` todavía** — eso es exactamente lo que falta en Fase 6.

### Prueba real de punta a punta, sin IA, contra Chatwoot real de Test 3 (9-sep-2026)

**Primera verificación completa del pipeline contra infraestructura real**, usando el inbox "Claude API Test" (id 5, `Channel::Api`) que ya existía en la cuenta 4 de Chatwoot de Test 3 — deliberadamente sin pasar por n8n ni por ningún modelo de IA, así que costó **USD 0 en OpenAI**, cumpliendo la instrucción explícita de probar sin gastar tokens.

Contacto y conversación reales creados por API (`contact_id 69`, `conversation_id 60`, dejados intactos, no se borra nada — instrucción explícita del usuario). Secuencia completa:

1. `create_intent` → `draft` → `awaiting_method` (referencia `P4`).
2. `create_payphone_link` → link real de PayPhone generado (`https://ppls.me/...`) → `awaiting_payment`.
3. `payphone_webhook` simulado (mismo payload que enviaría PayPhone de verdad) → `paid`, monto confirmado exacto.
4. **Primera verificación real de `sendChatwootMessage`**: el mensaje de confirmación apareció de verdad en la conversación 60 de Chatwoot (`message id 2838`, texto exacto, `message_type: outgoing`, no privado) — confirmado leyendo los mensajes reales de vuelta desde la API de Chatwoot, no solo la respuesta JSON de la función.
5. `issue_sale_document` → PDF real generado, subido y descargado (`COB-4.pdf`, 2739 bytes, cabecera `%PDF-1.4` válida, HTTP 200 en la URL firmada).

Estado final en la base, verificado por SQL: `status=paid`, `amount_confirmed_cents=100` (coincide con lo esperado), 3 eventos de auditoría, documento `COB-4` con el total correcto. **Nada falló** — no hizo falta ningún ciclo de corrección.

Esta prueba cierra la duda pendiente de si `sendChatwootMessage` funcionaba de verdad contra un negocio real (antes solo se había probado el camino de datos, nunca la entrega real del mensaje).

### Fase 6 (parcial) — cumplimiento posterior al pago para citas, backend listo (10-sep-2026)

`docs/business/SL-PMO-016_...md` §13.17 dejaba dos piezas por decidir: dónde vive el detalle de la cita mientras se paga, y qué la convierte en real cuando el pago se aprueba. Implementada la **opción recomendada** del documento — para citas, no para reuniones todavía (ver abajo):

- **`create_intent` ahora acepta `appointmentSnapshot`** y, si viene, reserva el cupo de inmediato: inserta la fila en `scheduled_appointments` con `status='pending_payment'` — el MISMO índice único parcial de la Fase 1 (`scheduled_appointments_activa_unica`) es la garantía real de que nadie más puede quedarse con ese horario mientras el cliente paga. Si el insert choca (código Postgres `23505`), `create_intent` revierte la intención recién creada (nada sobrevive a medias) y responde 409 para que el bot ofrezca otra fecha.
- **`scheduled_appointments.lead_payment_intent_id`** (migración `20260910130000`, columna nueva + índice parcial) enlaza la reserva con su cobro — sin esto, "pasar a `scheduled` cuando el pago se apruebe" habría exigido adivinar la fila por `(bre_project_id, fecha, hora, contacto)`.
- **`fulfillLeadPayment()`** — nueva función interna, llamada automáticamente desde `payphone_webhook` y `admin_decide_review` en el momento en que un cobro llega a `paid` (también expuesta como acción `fulfill_lead_payment` para reintentos manuales desde n8n). Pasa la cita a `scheduled` e intenta enviar dos correos — al cliente y al negocio — reutilizando EXACTAMENTE el patrón ya documentado en `N8N_WORKFLOW.md` §24: intercambia el `google_oauth_refresh_token` del propio negocio por un `access_token` (`POST oauth2.googleapis.com/token`) y llama a `POST gmail/v1/users/me/messages/send` con un MIME armado a mano — nunca la clave global de Simplia, nunca un cliente de terceros nuevo. **Es best-effort a propósito**: si Google no está conectado o el envío falla, se degrada sin romper nada — un correo que no sale no puede deshacer un pago ya confirmado.
- **Reuniones queda deliberadamente sin implementar** — exige un cliente de Google Calendar dentro de Edge Functions (el primero del repositorio), que es más trabajo y no bloquea probar el flujo completo contra Test 3 (citas).

**Hallazgo real en el camino: `CLAUDE.md`'s "drift del ledger de migraciones" tiene un caso gemelo a nivel de columnas.** El primer intento de este cambio usó `location_name` como nombre de columna, copiado de la migración original de `scheduled_appointments` (`20260630120000`). La tabla viva no tiene esa columna — tiene `agency` (confirmado contra `citas.json`, nodo `create new appointment`), además de `product`/`identification`/`age`/`city` como columnas dedicadas que tampoco aparecen en esa migración. Ninguna migración local documenta cuándo se agregaron: llegaron por un `apply_migration` de MCP que nunca se commiteó como archivo — la misma clase de drift que este documento ya describe para el ledger de versiones, esta vez en el propio esquema de una tabla. Corregido antes de desplegar; **no verificado si hay más columnas de `scheduled_appointments` en la misma situación** — quien vuelva a tocar esta tabla debería confirmar contra `information_schema.columns` en vivo, no contra el archivo de migración.

**Verificado en vivo contra Test 3, sin tocar el bot real, sin costo de OpenAI ni de ningún otro proveedor**: conversación sintética (`verify-fase6-<timestamp>`, nunca pasó por Chatwoot) → `create_intent` con `appointmentSnapshot` → cupo reservado en `pending_payment` → `create_payphone_link` (link real de PayPhone) → `payphone_webhook` simulado con el monto exacto → `paid` → `fulfillLeadPayment` automático → cita pasó a `scheduled`. Todo correcto, limpiado al terminar.

**Primer intento: el envío de correo no se pudo verificar** — el `google_oauth_refresh_token` de Test 3 devolvió `invalid_grant: Token has been expired or revoked` al intentar renovarlo (confirmado con una llamada directa a `oauth2.googleapis.com/token`), un estado de conexión a renovar, no un defecto del código; el manejo de ese error (degradar sin romper el pago) funcionó exactamente como se diseñó. **Causa real encontrada**: una vez `integration_project_ids.metadata.status = 'connected'`, ni el backend (`organization-integrations-api`) ni la UI (`GoogleCalendarIntegrationCard`) vuelven a ofrecer "Conectar con Google" — el botón y el minteo del `oauthStateToken` firmado están condicionados a `!googleCalendarConnected`, así que un refresh_token que expira en silencio queda sin ninguna vía de autoservicio para reconectarlo. Corregido puntualmente marcando ese `metadata.status` como `disconnected` (reflejando la realidad; no se tocó el refresh_token viejo ni ninguna otra fila) para reactivar el botón, y el usuario completó el consentimiento de Google de verdad como dueño de Test 3 — el único paso que ningún script puede hacer por tratarse de un login humano real. **Reconectado y reverificado el 10-sep-2026: `payphone_webhook` → `fulfillLeadPayment` → los DOS correos (cliente y negocio) salieron de verdad por el Gmail de Test 3** (`sent: true` de la API de Gmail para ambos, entregados a `justin.gomezcoello@simpliaconsulting.com`). Fase 6 (citas) queda con su backend 100% verificado de punta a punta, incluida la entrega real de correo. **Pendiente separado, no bloqueante**: no existe hoy una forma de autoservicio para que un negocio reconecte Google si su token expira — hay que hacerlo a mano (como aquí) hasta que se construya un botón "Reconectar" que no dependa de `!googleCalendarConnected`.

**Datos de Cobros resueltos en vivo en `citas.json` (10-sep-2026)**: `Resolve Business` y `Variables` ganan 8 campos `payment_*` (`payment_enabled`, `payment_methods`, `payment_currency`, `payment_amount_mode`, `payment_fixed_amount_cents`, `payment_percentage_bps`, `payment_bank_accounts`, `payment_window_hours`) leídos de `organization_payment_settings` en cada mensaje — mismo patrón ya probado con Meta CAPI y Google Calendar/Gmail, nunca horneado en el prompt. Aplicado con `scripts/n8n_add_cobros_fields.mjs` (respaldo automático, nunca a mano), **deliberadamente sin ninguna rama de conversación nueva todavía** — cero riesgo real porque ningún negocio ve un campo nuevo usado en ningún lado. Verificado sin gastar en IA: la consulta SQL modificada se probó de forma directa contra la base real (account_id de Test 3) antes de dejarla desplegada, y `npm run verify:n8n` pasa el 100% de sus comprobaciones en `citas`/`reuniones`/`campañas` después del cambio. Reuniones queda sin tocar (N8N_WORKFLOW.md §0: primero citas, verificar, después reuniones).

**Corrección 2026-09-14 — esta sección quedó desactualizada frente a lo que ya está en vivo.** La compuerta de pago SÍ está construida y desplegada en `citas.json` desde el 10-sep-2026 (commits `6246cf7`/`efd6598`/`b2ed515` — el último solo puso al día el archivo versionado con lo ya aplicado en vivo vía MCP, sin re-aplicar nada): el nodo `PAYMENT_GATE` (IF sobre `payment_enabled`) se conecta justo después de `TRIAL_PERSIST_GATE` y antes de `create new appointment`; su rama verdadera encadena 8 nodos `COBROS_*` (`COBROS_CHECK_EXISTING` → `COBROS_NOT_YET_FULFILLED` → `COBROS_BUILD_INTENT_BODY` → `COBROS_CREATE_INTENT` → `COBROS_DECIDE_METHOD` → `COBROS_CREATE_PAYPHONE_LINK`/`COBROS_SELECT_BANK_TRANSFER` → `COBROS_BUILD_MESSAGE` → `COBROS_SEND_MESSAGE`) que sí llaman `create_intent`/`create_payphone_link`/`select_bank_transfer` reales y responden al lead con el link o los datos bancarios, dentro de la conversación real. `npm run verify:n8n` §34 comprueba la alcanzabilidad de `create new appointment` desde la rama pagada de `TRIAL_PERSIST_GATE` (a través de `PAYMENT_GATE`, con un helper `alcanza()` en vez de exigir un salto directo), y pasa en verde. `reuniones.json` sigue sin ningún nodo de Cobros — deliberado, ver arriba (necesita el cliente de Google Calendar en Edge Functions que todavía no existe).

### Pantalla de revisión en el dashboard (LISTA, verificada en vivo el 16-sep-2026)

`/integraciones → Cobros` gana una sección "Cobros — actividad" debajo del formulario de configuración (`CobrosReviewSection.tsx`), con tres pestañas: **Por revisar** (`under_review`/`proof_submitted`, con badge de conteo), **Esperando pago** (`draft`/`awaiting_method`/`awaiting_payment`/`partially_paid`) e **Historial** (`paid`/`rejected`/`expired`/`canceled`/`refunded`) — el agrupamiento vive en un único punto de verdad (`src/domain/payments/leadPaymentIntent.ts`, `groupLeadPaymentIntentsBySection`), nunca reinventado por pantalla. Lectura DIRECTA por PostgREST (`LeadPaymentIntentsClient.ts`, misma RLS de Fase 1 que ya trae el candado de plan pagado); solo la decisión y la imagen del comprobante pasan por `lead-payments-api`, que ganó una acción nueva `get_proof_signed_url` (bucket privado sin policies propias, igual patrón que `issue_sale_document`). El diálogo de revisión reutiliza `admin_decide_review` tal cual (único camino humano a `paid` desde un comprobante ambiguo — la IA nunca aprueba, RN-02).

**Bug real encontrado y corregido construyendo esto**: `requireOrgAccess` verificaba membresía llamando a `is_organization_member()`/`check_is_platform_admin()` por RPC con el cliente `service_role` — esas funciones leen `auth.uid()`, que PostgREST resuelve del JWT de la petición ACTUAL, y como la petición la hace el propio backend (no el usuario), siempre era `NULL`. Resultado: **ningún `company_owner`/`company_admin` pudo jamás usar `save_payphone_credentials`/`get_payphone_credentials_status`/`admin_decide_review` por HTTP real** — las verificaciones anteriores de esta fase que "funcionaron" habían escrito directo a la base (`set_organization_secret` por SQL), nunca ejercitado el camino HTTP real con un JWT de negocio. Corregido consultando `organization_members`/`user_profiles` directo con el `userId` ya verificado por `getUser(jwt)`, sin depender de `auth.uid()` dentro de un RPC — y de paso se encontró que `organization_members` no tiene columna `id` (PK compuesta), un segundo error que habría fallado en silencio si no se hubiera comprobado el `error` de la consulta explícitamente. `adminDecideReview` se refactorizó para reusar `requireOrgAccess` en vez de duplicar el chequeo roto.

Verificado en vivo contra Test 3 con una intención y un comprobante sintéticos (nunca una conversación real de Chatwoot, borrados al terminar): la URL firmada del comprobante abre en HTTP 200 y `admin_decide_review` mueve el estado a `paid` correctamente. `npm run check` y `typecheck:functions:full` en verde; desplegado (`lead-payments-api` + frontend) y confirmado en `leads.simpliaconsulting.com`.

**Lo que SÍ sigue faltando, y es la pieza real pendiente**: la cadena de imagen/visión para comprobantes de transferencia. Un lead que elige transferencia bancaria recibe los datos de la cuenta por el bot, pero no existe ningún paso conversacional que reciba su comprobante y llame a `submit_proof` — esa acción ahora SÍ tiene consumidor de revisión en el dashboard, pero sigue sin consumidor en n8n (confirmado por grep en `n8n/workflows/`). **Solo el camino PayPhone Link queda end-to-end automatizado ahora mismo.** Tampoco existe el workflow nuevo `Cobros` (~20 nodos) para recordatorios/vencimientos (`claim_due_lead_payments()` construido en Fase 1, sin ningún llamador todavía). **Ambas piezas solo se pueden verificar de verdad con una conversación real, que gasta el `openai_api_key_bot` del negocio** — la regla de aprobación de costo de `CLAUDE.md` exige un "aprobado" explícito para esa corrida específica antes de ejecutarla; construirlas sin verificarlas así sería repetir exactamente la clase de bug más cara que este repositorio ya documentó (la plantilla de bienvenida que contradecía el árbol de preguntas, §27).

### Próximas fases (SL-PMO-016 §21)

Fase 6 (n8n: `citas`/`reuniones` + workflow nuevo `Cobros`, primer consumidor real de `lead-payments-api`) → Fase 7 (dashboard, tab "Cobros") → Fase 8 (prueba en vivo contra Test 3, sujeta a la regla de aprobación de costo de `CLAUDE.md`). Fases 1-5 completas y verificadas en producción — ver arriba.

Cada uno existe también en `.docx`, generado desde el `.md`. **El Markdown es la fuente canónica**: se edita el `.md` y se regenera el Word con

```
python scripts/docs_generation/generate_sl_pmo_cobros_docx.py
python scripts/docs_generation/generate_sl_pmo_cobros_docx.py --only 016
```

---

## En esta carpeta

| Archivo | Para qué |
|---|---|
| [CONTRATO_API_NEGOCIO_PRODUCTOS.md](CONTRATO_API_NEGOCIO_PRODUCTOS.md) | **Entregable a clientes.** El contrato HTTP que un negocio debe implementar para vender productos con garantía de stock. Autocontenido a propósito: se puede compartir sin el resto |
| [GUIA_PAYPHONE_PARA_NEGOCIOS.md](GUIA_PAYPHONE_PARA_NEGOCIOS.md) | **Entregable a clientes y guía interna de prueba.** Paso a paso, campo por campo, para crear una aplicación en PayPhone Developers y obtener las credenciales de link de pago. Verificado contra el flujo real del portal el 9-sep-2026 |

**Todavía no hay runbook operativo.** `COBROS_EN_EL_CHAT.md` se creará cuando el módulo exista y haya algo que operar; escribirlo antes sería inventar procedimientos para un sistema que no está construido.

---

## Los cuatro hallazgos que hay que conocer antes de opinar

Están desarrollados en los documentos, pero condicionan cualquier conversación sobre este tema.

**1. El valor no es que ahora se pueda vender.** Es que alrededor de **1 de cada 4 citas agendadas no se presenta**, y hoy el producto agrava ese problema porque es muy eficaz llenando la agenda. Pedir anticipo baja la inasistencia del 12-18 % al 5-7 %, y se puede demostrar con datos que el producto ya tiene. (SL-PMO-016 §1, §3.3)

**2. En Ecuador la revisión humana de comprobantes no es una preferencia, es la única opción.** No existe equivalente al CEP mexicano: el Banco Central opera transferencias en tres lotes diarios sin portal de consulta pública, así que **ningún tercero puede verificar que una transferencia ocurrió**. Eso cambia cuando entre el riel instantáneo cuyo estándar es obligatorio desde el 30 de noviembre de 2026. (SL-PMO-016 §5.8, §5.9)

**3. Una API de catálogo de solo lectura no puede manejar inventario.** El negocio tiene que exponer **reservar, confirmar y liberar**, no un `GET`. Shopify, WooCommerce y VTEX lo hacen así; el estado `committed` de Shopify no es siquiera escribible por API. (SL-PMO-017 §1.2, §4, §5)

**4. Meta prohíbe la cobranza de deudas en WhatsApp**, textualmente y sin importar las licencias que el negocio tenga. Lo que sí es legítimo son recordatorios de pago de primera parte en categoría utility, que además son 6,5 veces más económicos. (SL-PMO-018 §1)

---

## Qué hay que resolver antes de escribir código

Ninguno de los tres se desbloquea programando.

| # | Qué | Quién | Documento |
|---|---|---|---|
| 1 | **¿Un SaaS que genera links de pago es una "pasarela de pagos" en Ecuador?** La pregunta exacta a formular está escrita | Abogado ecuatoriano de regulación financiera | SL-PMO-016 §19.1 |
| 2 | **¿Meta aprueba plantillas utility de recordatorio de pago?** | Enviar 3 plantillas a revisión. Días de costo | SL-PMO-018 §10.1 |
| 3 | **¿Tres clientes reales pueden exponer los tres verbos de reserva?** | Comercial más técnico del cliente | SL-PMO-017 §19 |
| 4 | ¿Catálogo y carrito de WhatsApp funcionan en una cuenta ecuatoriana? | Prueba de campo | SL-PMO-017 §3.5 |
| 5 | ¿El organismo fiscal permite emisión por terceros? | Contador o abogado tributario | SL-PMO-016 §15.12 |

**El punto 2 es el más rentable: cuesta días y puede ahorrar un módulo entero.**

---

## Convención de evidencia en estos documentos

| Marca | Significa |
|---|---|
| **[VERIFICADO]** | Comprobado contra fuente primaria: documentación oficial, texto legal, o código de este repositorio |
| **[VENDOR]** | Publicado por una empresa que se beneficia de la conclusión. Se cita con atribución y **no** se usa como base de ninguna decisión |
| **[NO VERIFICADO]** | No se pudo confirmar. Se dice qué se intentó, qué impacto tiene si sale mal y quién puede resolverlo |

La distinción importa: las tasas de recuperación publicadas por proveedores en este espacio van del **8 % al 40 % para la misma métrica**, y esa dispersión es en sí el hallazgo.
