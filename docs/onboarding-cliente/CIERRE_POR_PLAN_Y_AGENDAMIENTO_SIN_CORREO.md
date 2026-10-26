# Cierre del onboarding por plan, agendamiento sin correo y datos en un solo mensaje

| Campo | Valor |
|---|---|
| Versión | 1.0 |
| Fecha | 2026-10-26 |
| Estado | **En producción desde el 2026-10-26**: n8n (citas y reuniones, `verify:n8n` 117/117), las 5 funciones (`qualification-runtime-api` v29, `onboarding-bre-api` v157, `organization-integrations-api` v139 —desplegada por el usuario desde su terminal porque el clasificador de permisos la bloqueaba—, callbacks de Google v54 y Microsoft v9, todas con `verify_jwt = false`) y el frontend (`22b1333`, verificado en `simplialeads.com`). PRODESEG restaurado. |
| Alcance | Onboarding (`ConnectStep`), `/integraciones?tab=correo`, aviso en la app, `request_activation`, regreso de OAuth, motor de calificación (`qualification-runtime-api`), compilador de prompt y workflows `citas`/`reuniones`. |

## 1. Qué cambió para el negocio

**Prueba gratuita.**
- El onboarding termina al generar el asistente.
- Después solo aparece «Antes de terminar», con Telegram y Sitio web, los dos opcionales, y luego la espera de activación.
- No se pide la clave de OpenAI: la pone Simplia al activar, como antes.
- No se piden correos de avisos.
- Correo y calendario quedan **bloqueados**: en la prueba el asistente no agenda de verdad (modo `demo`).
- El bloqueo es doble:
  - en la interfaz, `PlanLockedOverlay`;
  - en el servidor, un 403 en `save_google_calendar_credential` y `save_microsoft_credential`.

**Plan de pago.**
- «Conecta y activa» incluye:
  - **Correo y calendario (opcional)**, con el texto de qué se pierde sin él;
  - **Clave de OpenAI (obligatoria)**;
  - **Correos de avisos** (opcional): solo aparece si ya conectó un correo, porque sin correo no hay cómo enviarlos.
- Telegram y Sitio web ya no se muestran en el onboarding de pago.

**Paso de prueba a pago.** No cambió. Al aprobarse el pago, el bloqueo existente (`customer_openai_bot_key_required` + `ConnectStep`) exige la clave de OpenAI del propio negocio. El correo se desbloquea solo, porque `planTier` pasa a `paid`.

**Servidor.**
- `request_activation` ya no exige correo ni avisos. En pago solo exige la clave de OpenAI.
- `assertTrialActivationReady` tampoco exige correo. Si lo exigiera, ninguna prueba podría arrancar.
- `clientIntegrationsReady` de `/admin` sigue la misma regla.

## 2. Modo de agendamiento

| Modo | Cuándo | Qué hace el asistente |
|---|---|---|
| `real` | Pago, con el correo activo conectado (y en reuniones, también el calendario) | Todo como antes. |
| `no_email` | Pago sin ese correo o calendario | Guarda la cita o reunión en la base igual que hoy, con `metadata.scheduling_mode = 'no_email'`. **No** crea evento ni enlace y **no** envía correos (al cliente, al negocio, avisos). La confirmación no promete invitación ni enlace y dice «Un asesor le compartirá el enlace de la reunión antes de la hora». |
| `demo` | Prueba gratuita | Como `no_email`, y además sin fila en `scheduled_appointments` ni CAPI (`TRIAL_PERSIST_GATE`, igual que antes). Reuniones **ya no crea** el evento en prueba, cosa que sí hacía antes. |

- La regla vive en `src/domain/scheduling/schedulingMode.ts` y en su espejo `_shared/scheduling-integration.ts` (`resolveSchedulingMode`), con paridad en `tests/features/schedulingModeParity.test.mjs`.
- n8n la calcula en SQL dentro de `Resolve Business`, con la misma señal que la app: `integration_project_ids.metadata.status = 'connected'` del proveedor activo.
- Si se cambia la regla, hay que cambiarla en los tres lugares.

**Aviso en la app** (`src/features/integrations/ui/SchedulingModeBanner.tsx`, montado en `CustomerAppShell`, solo para quien administra el negocio):
- en `no_email`: aviso fijo de lo que se pierde, con el botón «Conectar correo»;
- en `demo`: «Modo demostración»;
- al pasar de `no_email` a `real`: «Agendamiento real activo», una sola vez (`localStorage` `sl-scheduling-mode:<org>`).

**Regreso de OAuth.** Los dos callbacks usan `_shared/oauth-return.ts`. Un negocio ya activado (tiene fila en `organization_chatwoot_accounts`) vuelve a `/integraciones?tab=correo`. Antes volvía siempre al onboarding, y ahora lo normal es conectar el correo después.

**Estado al implementarlo (2026-10-26):** los 4 negocios activos (PRODESEG, PRODESEG Test, Test 3 y Test 4) quedan en `real`. El cambio de n8n no altera el agendamiento de ninguno de ellos.

## 3. Datos del lead en un solo mensaje (todos los negocios)

**Cómo se piden.**
- `qualification-runtime-api` ahora pide **todos** los datos pendientes juntos («Para continuar, compártame por favor: • … • …») y nunca dice cuáles son opcionales.
- Se mantiene la acción `ask_field`: `field` es el primer dato, con la pregunta ya agrupada, y `fields` trae la lista. Así n8n no necesitó cambios para mostrarlo.

**Cómo se lee la respuesta.**
- Correo y teléfono se leen sin modelo.
- El resto lo extrae `gpt-4.1-mini` en **una** llamada con la clave del bot del negocio, y solo si quedan datos de texto sin resolver (`_shared/lead-field-grouping.ts`, pruebas en `tests/features/leadFieldGrouping.test.mjs`).
- Cada valor se guarda con su propia clave de idempotencia, `<mensaje>#<dato>`, porque `record_qualification_field_turn` solo admite un dato por id de mensaje.

**Lo que falta.**
- Un obligatorio que falta se vuelve a pedir solo, en un mensaje («Gracias. Para continuar, aún necesito: …»).
- Un opcional que falta se omite (`skip_qualification_lead_field`) y no se vuelve a pedir.
- Se eliminó el mensaje «Es opcional: si prefiere no darlo, escriba "no"».
- Con un solo dato pendiente se sigue el camino de siempre: nombre por partes, teléfono suelto y un reintento si viene mal escrito.

**Dónde más se aplica.**
- **Prompt:** regla nueva en los dos compiladores. Llega a cada negocio cuando genere o publique su próxima versión.
- **Vistas previas:** `LeadFieldsChatPreview` y `QualifyingConversationPreview` muestran una sola burbuja sin «(opcional)».
- **Troceador** (`RESPONSE_CHUNKER_FINAL`): una lista que sigue a una línea terminada en «:» va en el mismo mensaje, mida lo que mida. Antes, una lista de más de 120 caracteres salía separada de su introducción.

## 4. Editor del paso 4

- En «¿Qué datos pedirás para agendar?» se quitó el bloque «¿Esta respuesta necesita los mismos datos extra que otra?…».
- Cada respuesta que va a la agenda se abre y se cierra, con la primera abierta. La frase de resumen se ve aunque esté cerrada.
- `copyExitLeadFields` sigue en el dominio porque lo usa una prueba.

## 5. Verificación hecha

- `npm run check` completo en verde, ESLint limpio en los archivos tocados.
- **Navegador real** (dev server, escrituras bloqueadas por red):
  - Clínica Buena Vida: 3 paneles, el primero abierto y los otros cerrados; se abren al hacer clic; 0 botones de copiar; vista previa agrupada y 0 «(opcional)».
  - Estudio Contable Horizonte (prueba): `?paso=activate.google` redirige a `activate.telegram`; se ve «Antes de terminar»; no aparecen OpenAI ni avisos; aparece el aviso de correo bloqueado.
- **n8n:** `node scripts/n8n_scheduling_mode.mjs` sin `--apply` aplica limpio sobre lo vivo (10 cambios en citas, 13 en reuniones). El SQL del modo se probó contra la base real.

## 5bis. Costo estimado del asistente (2026-10-26)

**Qué ve el negocio.** Una tarjeta «Costo estimado de tu asistente» (`src/shared/ui/integrations/BotCostEstimateCard.tsx`) con:
- el costo **por mensaje**;
- el costo **por lead hasta agendar**, ambos en centavos de dólar;
- qué lo mueve: preguntas filtro y catálogo;
- consejos para bajarlo.

**Dónde aparece:**
- en el resumen ya generado («Revisa y crea»);
- al inicio del cierre del onboarding, que es lo primero que se ve después de generar;
- en Asistente de Ventas → pestaña «Cuenta», junto a la clave de OpenAI.

Nunca se muestra la fórmula.

**El cálculo.** Acción `estimate_bot_cost` de `onboarding-bre-api`, de solo lectura y sin modelo. Recibe `projectId` en el wizard; en la app usa el proyecto de la organización. El cálculo puro está en `_shared/bot-cost-estimate.ts`, con pruebas en `tests/features/botCostEstimate.test.mjs`.
- **Por mensaje:**
  - prompt compilado más reciente (caracteres / 4 = tokens), 90 % desde la caché de OpenAI;
  - más la memoria de la conversación (700 tokens);
  - más el contexto del catálogo, si lo tiene (500 tokens);
  - más la respuesta (180 tokens), a precios de `gpt-4.1-mini`.
- **Flujo:** bienvenida + preguntas filtro + pedido de datos (un mensaje) + horario + «¿Confirmo?» + confirmación.
  - El más corto usa la ruta más corta hasta la agenda.
  - El más largo usa la más larga, y suma una duda de catálogo y un dato obligatorio que se vuelve a pedir.
- **Por lead:** (corto + largo) / 2 × 1,5 × costo por mensaje.

**Parametrizable.** Para cambiar precios, modelo o supuestos (por ejemplo, si el bot de n8n cambia de modelo), se escribe la fila `billing_settings` con la clave `bot_cost_estimate`. Ejemplo: `{"model":"gpt-4.1-mini","inputUsdPerMillion":0.4,"cachedInputUsdPerMillion":0.1,"outputUsdPerMillion":1.6,"leadMultiplier":1.5}`. No hay que redesplegar. Los valores que falten o no sean números válidos usan los de `DEFAULT_BOT_COST_PRICING`.

**Moneda y formato.** El costo se muestra con formato de moneda real: «$0,0026» por mensaje y «$2,60 por cada 1.000 mensajes»; «≈ $0,027» por lead y «$2,73 por cada 100 leads». Ya no se muestran centavos sueltos («0,2 ctv»).
- Hay un selector de moneda: USD, EUR, MXN, COP, PEN, CLP, ARS, GTQ, DOP y BOB. La elección se guarda en el navegador (`sl-cost-currency`).
- Las tasas viajan en la respuesta (`exchangeRates`) y se cambian en `billing_settings.bot_cost_estimate.exchangeRates`, en unidades por 1 USD, sin redesplegar. Para agregar una moneda basta con su código de 3 letras.
- La tarjeta avisa que OpenAI cobra en dólares y que la conversión es aproximada.

**Medido en vivo (2026-10-26):**
- PRODESEG: 0,25 ctv por mensaje y ≈ 3,0 ctv por lead (7 a 9 mensajes).
- Estudio Contable Horizonte: 0,26 ctv y ≈ 2,7 ctv.

## 6. PRODESEG real (2026-10-26)

- El borrador tenía las preguntas desactivadas desde las 16:26 UTC; el árbol estaba en `archived_flow`.
- Placa, Cédula y Valor del vehículo estaban apagados, y «Edades y géneros» sin condición.
- El asistente publicado (v2) nunca se vio afectado.
- Se restauró con `save_qualifying_flow`, usando la sesión del dueño:
  - las 4 preguntas;
  - generales: Nombre, Correo y Ciudad obligatorios; Identificación y Celular opcionales;
  - Placa y Valor obligatorios, y Cédula opcional, en Cotización → Vehicular;
  - Edad obligatoria en Vida, Accidentes y Médico → «Para mí»;
  - Edades y géneros obligatorio en Médico → cónyuge, familia u otra persona.
- Verificado por SQL: archivo limpio y v2 intacta. Llega al bot cuando el negocio genere y publique la v3.

## 7. Pendiente

- **Despliegue, con confirmación:**
  1. `qualification-runtime-api` (`--no-verify-jwt`), `onboarding-bre-api` (`--no-verify-jwt`), `organization-integrations-api`, `google-calendar-oauth-callback` y `microsoft-oauth-callback` (`--no-verify-jwt`). Leer `verify_jwt` en vivo antes de cada una.
  2. `node scripts/n8n_scheduling_mode.mjs --apply`.
  3. Export de n8n.
  4. Frontend.
- **Conversación real:** agendar sin correo y dar los datos en un mensaje. La hace el usuario; exige el «aprobado» de costo.
- El título interno del paso en prueba todavía dice «Conecta tus cuentas»; la parte ya dice «Antes de terminar».
