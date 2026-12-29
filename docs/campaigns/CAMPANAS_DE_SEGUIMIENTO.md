# Campañas de seguimiento + manejador de errores de n8n

| Campo | Detalle |
|---|---|
| Módulo | Campañas (`/campanas`) → pestaña «Seguimiento automático» |
| Spec de origen | `docs/outbound/Documentacion_Modulo_Outbound_SimpliaLeads_v2.md` (submódulo «Campañas Activas de Seguimiento») |
| Estado | 🟢 **En producción y verificado de extremo a extremo** el 2026-08-05 (ver §8) |
| Fecha | 5–6 de agosto de 2026 |

## 1. Qué hace

Recupera al lead que se quedó a medias. Cuando alguien deja de responder al asistente:

1. **Primer recordatorio** (20 min por defecto) — un mensaje del negocio en la misma conversación.
2. **Segundo recordatorio** (3 h por defecto) — el último intento automático.
3. **Traspaso a seguimiento humano** (16 h por defecto) — **no envía nada**: pone la etiqueta
   `seguimiento_humano` en Chatwoot y mueve `pipeline_stage`, para que la conversación aparezca en la
   cola de trabajo de la pestaña Seguimiento y la retome una persona.

El reloj arranca en el **último mensaje del lead**, no en el del asistente. Si el lead responde en
cualquier momento, el reloj se reinicia y la campaña deja de aplicar.

Vale igual para negocios de **citas** y de **reuniones**: la elegibilidad sale de `pipeline_stage` y
de las etiquetas de Chatwoot, que son iguales en los dos objetivos, y el texto lo pone cada negocio.

## 2. De dónde viene

Sustituye al workflow n8n **«Campañas follow up 20 min - 3h»**, de la época en que el producto servía
a un solo negocio (Quski Oro). Ese flujo tenía la URL de Chatwoot, los textos de los mensajes y las
etapas del embudo escritos a mano dentro de los nodos, y vive en **otra instancia de n8n**
(`primary-production-e5a3d8`), no en la del SaaS.

> Ojo: en la instancia del SaaS hay **tres copias muertas** de ese flujo (`IsPmHrK3Pq3p40Ac`,
> `AKxT7xhn44rahrFM` y `fTGPXUx2mZ9Ha4q7`, esta última ya renombrada a inglés). **No son trabajo
> previo de este módulo**: son clones single-tenant de Quski/Monte Midas. No reutilizarlas.

## 3. La decisión de arquitectura: Postgres decide, n8n solo envía

Es lo que hace que esto aguante 500 clientes, y merece entenderse antes de tocar nada.

**Cómo lo hacía el flujo viejo.** Su consulta `candidatos mensaje<24h` traía a n8n **todas** las
conversaciones con mensaje humano en las últimas 24 h y las recorría con un `Loop Over Items2`
(`splitInBatches` de 1), es decir estrictamente de una en una, con 5-6 llamadas HTTP/SQL por lead.
Con 500 negocios y ~100 conversaciones activas al día cada uno son ~50 000 items por ejecución: a
~200 ms por llamada, unas **14 horas de trabajo dentro de una ventana de 5 minutos**. Las
ejecuciones se solaparían, se pisarían y mandarían mensajes duplicados.

**Cómo lo hace ahora.**

- `public.claim_due_followups(p_limit)` devuelve **solo lo que vence en este tick**, ya resuelto con
  la URL de Chatwoot del negocio, su token del vault y el texto del mensaje. En régimen los eventos
  diarios son `conversaciones nuevas × 3 pasos`; repartidos entre los 288 ticks del día, con 50 000
  conversaciones/día salen **~520 items por ejecución**, no 50 000.
- **No hay bucle.** Cada nodo procesa todos los items a la vez y n8n despacha las llamadas HTTP en
  paralelo. ~520 items × 2 llamadas ≈ 3,5 req/s repartidas en el tick.
- **Tope duro** (`p_limit = 200`): una ejecución nunca puede pasarse de su ventana. Lo que sobre lo
  recoge el tick siguiente; la ventana de gracia de cada negocio lo hace seguro.
- **El reclamo es atómico** y no depende de que haya una sola ejecución viva: es un
  `INSERT ... ON CONFLICT DO NOTHING` contra el índice único de `n8n_followups_sent`. Si dos
  ejecuciones coinciden, solo una gana la fila; la otra recibe 0 filas y no envía nada. **Por eso el
  sistema escala ejecutando más veces** (cron más frecuente, o workers en queue mode) sin ningún
  riesgo de duplicado.

> **Detalle que hace posible quitar el bucle**: el flujo viejo leía los datos con
> `$('Nodo').first()`, que devuelve siempre el **primer** item del lote. Con eso, procesar varios
> leads a la vez mandaría todos los mensajes a la misma persona. El workflow nuevo usa
> `$('Claim Due Follow-ups').item` (item emparejado), que resuelve el lead correcto para cada rama.
> `npm run verify:n8n` comprueba que nadie lo cambie de vuelta.

## 4. Piezas

### 4.1 Base de datos (`supabase/migrations/20260805120000_followup_campaigns.sql`)

| Objeto | Para qué |
|---|---|
| `public.organization_campaign_settings` | Configuración por negocio: activa/apagada, a qué etapas se escribe, los 2 mensajes, los 3 tiempos, margen de envío tardío y espera anti-interrupción. Va en `public` (no en `bre`) porque es un módulo del producto, no parte del onboarding del bot. |
| `public.set_campaign_enabled_at()` + trigger | Mantiene `enabled_at`, la línea base que impide que encender la campaña actúe sobre conversaciones antiguas. |
| `public.claim_due_followups(int)` | **Toda la lógica.** Devuelve y reclama los seguimientos que vencen ahora. |
| `public.release_followup_claim(uuid, text, text)` | Cierra el reclamo como `sent` / `skipped` / `failed`. |
| `public.service_hours_open_at(uuid, timestamptz)` | ¿Está el negocio en horario de atención en ese instante? |
| `public.n8n_followups_sent` (ampliada) | Bitácora de envíos. Gana `status`, `skip_reason`, `error_message`. |
| `public.log_campaign_settings_change()` + trigger | Escribe `campaign_settings_updated` en `bre.audit_logs`. |

**Los límites viven en la base, no en la interfaz** (CHECK constraints): primer paso ≥ 5 min, los tres
pasos en orden estricto, traspaso ≤ 20 h, margen entre 5 y 60 min, espera entre 0 y 120 min, y
**espera anti-interrupción < primer recordatorio**. El dominio del frontend
(`src/domain/campaigns/followUpCampaign.ts`) los repite **solo** para dar un mensaje entendible antes
de enviar la petición; si divergen, manda la base.

> El último constraint se añadió tras encontrar el fallo montando la prueba en vivo: si la espera
> anti-interrupción alcanza al primer recordatorio (por ejemplo recordatorio a 20 min y espera de
> 30), las dos condiciones se excluyen —«han pasado ya 20 minutos» contra «no escribas si habló hace
> menos de 30»— y **la campaña no envía nunca nada, sin error y sin aviso**: el negocio la ve activa
> y se pregunta por qué no pasa nada. Los valores por defecto (20 y 15) ya lo cumplen.
>
> Ojo al añadir constraints a esta migración: como la tabla se crea con `create table if not
> exists`, los constraints escritos dentro del `CREATE TABLE` **se ignoran en silencio** en una tabla
> que ya existe. Cualquier restricción posterior va en un bloque `do $$ ... alter table ... add
> constraint ... $$` al final. Esto ya mordió una vez el mismo día: la migración devolvía 201 y el
> constraint no estaba.

**Por qué el traspaso se topa en 20 h**: WhatsApp solo permite texto libre dentro de las 24 h
posteriores al último mensaje del cliente. Dejar el paso más tardío en 20 h da margen y evita que un
recordatorio caiga fuera de la ventana. El corte de 24 h se aplica **solo a WhatsApp**; Telegram y el
widget web no tienen esa regla.

### A quién se le escribe: lista de INCLUSIÓN, elegida por el negocio

`eligible_stages` dice a qué etapas del embudo les escribe la campaña. Por defecto **`bienvenida`,
`solicita_informacion` e `interesado`** (desde 2026-11-05: `interesado` quedaba fuera, y son los leads
que más vale la pena recuperar). La campaña no se enciende sola, porque consume mensajes del negocio.
Las seis posibles son las del matcher (`buildMatcherCode` en
`onboarding-bre-api`): `bienvenida`, `solicita_informacion`, `interesado`, `desinteresado`,
`cita_agendada`, `tiene_dudas`. La interfaz avisa si se marca una de las tres últimas, porque son
leads que ya cerraron la conversación en un sentido o en otro.

Es de **inclusión** y no de exclusión a propósito, y no es un detalle cosmético: en cuanto el
traspaso escribe `pipeline_stage = 'seguimiento_humano'`, esa etapa deja de estar en la lista y la
conversación sale sola de la campaña. Con una lista de exclusión habría que acordarse de añadir cada
etapa nueva, y olvidarse significaría seguir escribiéndole a alguien que ya no toca.

Además, un lead queda fuera si la conversación lleva una etiqueta terminal en Chatwoot o si el
contacto tiene marcado `agente` (traspaso manual, `N8N_WORKFLOW.md` §18) — eso se comprueba en el
workflow, contra Chatwoot, porque puede haber cambiado en los segundos entre el reclamo y el envío.

**Canal con el asistente apagado (2026-12-02):** si el negocio apagó el Asistente de Ventas en el
canal de la conversación (Integraciones → Canales, `public.organization_channel_bot_settings`), el
reclamo no la toma: los recordatorios hablan con la voz del asistente. Lo decide `claim_due_followups`
(migración `20261202100000`, marca `CHANNEL_BOT_TOGGLE_2026_12_02`) cruzando el inbox por
`cw.conversations_current_v2`, con el casteo `chatwoot_conversation_id::text`, nunca al revés (§8.ter).
Detalle del interruptor: `docs/integraciones/CANALES_DE_CHATWOOT.md` §5.3.

### Inscribir a un lead del Historial (fase 9, 2026-12-17)

Una persona puede inscribir en el seguimiento automático a un lead que cerró como «solicita información» o «interesado» (casilla en «Resuelto» o botón en la ventana del lead del Historial; `docs/operacion/BANDEJAS_Y_APROBACIONES.md` §5 «Fase 9»). La inscripción vive en `public.followup_enrollments` y **no cambia las reglas de esta campaña**: la pantalla las evalúa y se lo explica a quien inscribe (`_shared/followup-enrollment-rules.ts`):

- solo dentro de la ventana del canal (`campaign_channel_*` ↔ `channelWindows.ts`) y siempre antes de las 24 h del último mensaje del cliente;
- los dos recordatorios se evalúan por separado: el que ya salió (cualquier fila de `n8n_followups_sent` para su llave) nunca se repite, el vencido no se manda y el que cae después de cerrada la ventana no cabe. Si ya salieron los dos, el lead no se puede inscribir; si solo cabe uno, la pantalla lo dice;
- nada retroactivo (`enabled_at`), y nada en un canal con el asistente apagado.

Si el lead responde, vuelve del Historial al Listado y el asistente lo retoma; si no estaba inscrito, vuelve a «Leads por atender».

**El envío desde el Historial está construido y APAGADO** (2026-12-21; no está aplicado en ningún entorno). La llave `billing_settings.followup_enrollment.delivery_enabled` nace en `false`: mientras lo esté, la pantalla explica la elegibilidad pero deshabilita el botón, y el reclamo y el flujo se comportan como siempre. Son tres piezas, y **solo la tercera tiene efecto**:

| # | Pieza | Archivo | Con la llave apagada |
|---|---|---|---|
| 1 | `claim_due_followups` v2: reclama también a los leads con una inscripción `active` y vigente (`followup_enrollments`) y devuelve la columna `enrolled` | `supabase/migrations/20261221180000_followup_delivery_from_history.sql` | Idéntico al de antes (`enrolled = false`, ninguna inscripción entra) |
| 2 | «Lead Still Eligible?»: deja pasar `en_historial` solo cuando el reclamo trae `enrolled = true` | `scripts/n8n_followup_campaigns_workflow.mjs` (generador; nada de editar a mano) | Igual que antes: con el reclamo viejo `enrolled` no existe y `=== true` da falso |
| 3 | La llave | fila `billing_settings` `followup_enrollment` | Es lo que enciende todo, y también el botón de la pantalla (`followup_enrollment_context.delivery_available`) |

Lo que hace el reclamo v2 con la llave encendida:
- lee el último mensaje del cliente de `cw.messages_v2` (no hay `pipeline_stage` de un lead que lleva días en el Historial) y el canal de su inbox (`campaign_channel_kind`), con las mismas exclusiones de siempre: negocio con campaña encendida y `enabled_at`, plan de pago, horario, Chatwoot de prueba caído, lápida de conversación borrada y canal con el asistente apagado;
- manda **solo `step_1` y `step_2`**: un lead del Historial **nunca recibe el traspaso** (`handoff`), que lo mandaría a la Cola de Trabajo con `seguimiento_humano`, aunque además aparezca en `n8n_chat_histories`;
- no escribe después de `expires_at` de la inscripción (24 h del último mensaje del cliente);
- deja `metadata.enrolled = true` en la bitácora `n8n_followups_sent` solo de lo enviado a un inscrito;
- cambia el tipo de retorno (suma `enrolled` al final): la migración hace `drop function if exists public.claim_due_followups(integer)` con su firma viva exacta y `create`, y vuelve a conceder solo a `service_role`.

Guardas: `tests/features/followupDeliveryFromHistorySql.test.mjs` (la migración en PGlite con la inscripción real: llave apagada idéntica, inscrito sí, traspaso nunca, vencida/lápida/canal apagado no, una sola vez, permisos) y `tests/features/followupEnrolledEligibility.test.mjs` (evalúa la expresión real del flujo generado). `campaignConversationMissing.test.mjs` sigue leyendo la ÚLTIMA migración que declara `claim_due_followups`, que ahora es esta: conserva la lápida, el casteo de bigint a text y el `search_path`.

### Encendido, en este orden (pruebas primero)

**Estado (2026-12-29):** hecho en los dos entornos. En **pruebas**, los pasos 1 a 3 y el flujo `BfQRVzHHHIgcBdvi` **encendido** desde el 2026-12-25 (pedido del dueño), con `verify:n8n -- --env=pruebas` en verde y `delivery_enabled = true`. En **producción**, con «a producción» del dueño del 2026-12-29: la migración `20261221180000` y el generador aplicado a `ATNXwyxqaiQCwUWG` (exportado después a `n8n/workflows/campanas.json`, `verify:n8n` en verde), y la llave con la migración `20261229170000`. Falta el humo del paso 4, que hace el dueño.

- **Solo Prodeseg Test tiene la campaña encendida en pruebas** (configurada el 2026-12-24 desde la sesión de su dueño, por la misma escritura con RLS que la pantalla): recordatorios a los 20 min y a las 3 h, pase a `seguimiento_humano` a las 16 h, gracia 10 min, horario silencioso de 15 min, etapas `bienvenida`, `solicita_informacion` e `interesado`, y dos textos de corredora de seguros que no prometen precios. `enabled_at` es 2026-12-24 19:49 UTC: nada anterior recibe recordatorios. El reclamo dentro de `begin … rollback` devolvió 0 filas, como se esperaba. Ningún otro negocio de pruebas tiene fila en `organization_campaign_settings` ni inscripciones, así que encender el flujo no le escribe a nadie más.
- **El flujo de pruebas estaba viejo, aunque el 2026-12-23 parecía igual.** Le faltaban `retryOnFail` en el reclamo y otros parámetros: la comparación de ese día se hizo desde una copia atrasada del repositorio. Se volvió a aplicar el generador el 2026-12-24 (respaldo en `scripts/.n8n_backups/`). El reclamo con `retryOnFail` lo trae el generador desde el 2026-12-25 (§4.4), y llega a pruebas al volver a aplicarlo después de integrar esa rama. **Al comparar, hazlo desde una copia igual a `origin/staging`.**

**Requisitos.** El entorno de pruebas funcionando (Fase 3 de `docs/operacion/ENTORNO_DE_PRUEBAS.md`), `npm run check` en verde y la rama integrada en `staging`. Un negocio de pruebas de pago con la campaña **encendida** (`enabled_at` anterior al último mensaje del lead: nada es retroactivo), el asistente encendido y horario abierto. El flujo de campañas de pruebas (`BfQRVzHHHIgcBdvi`) se enciende por decisión del dueño, aparte de este procedimiento (lo encendió el 2026-12-25).

1. **Migración** (`npx supabase db push` con `--dry-run` primero; debe subir solo `20261221180000`). Comprobar sin consumir nada, porque el reclamo **no es de solo lectura**:
   ```sql
   begin;
   select followup_id, conversation_id, followup_key, enrolled from public.claim_due_followups(200);
   rollback;
   ```
   Debe traer la columna `enrolled` (todas `false`). Después, regenerar tipos con `node scripts/gen-database-types.mjs` (nunca `supabase gen types` a pelo): `claim_due_followups` cambia de forma.
2. **Flujo de n8n** (inerte hasta el paso 3). `node scripts/n8n_followup_campaigns_workflow.mjs --env=pruebas` (ensayo, no escribe: compara con lo vivo y dice «al día» o qué cambiaría) y después `--env=pruebas --apply`. Busca el flujo **por id** y nunca crea uno; respeta si está activo o no. Luego `npm run verify:n8n -- --env=pruebas` y `node scripts/n8n_export_workflows.mjs --check --env=pruebas`: `campanas` seguirá en DRIFT contra lo versionado hasta que producción aplique el generador y se exporte (lo versionado es producción), y es correcto. Lo que dice si pruebas está al día es el ensayo del generador.
3. **La llave**, en pruebas (Postgres directo de `.env.pruebas.local`, o el editor SQL del proyecto de pruebas, a cargo del dueño):
   ```sql
   update public.billing_settings
      set value = jsonb_set(value, '{delivery_enabled}', 'true'::jsonb)
    where key = 'followup_enrollment';
   ```
   Desde ese instante el botón «Inscribir en el seguimiento automático» se habilita y el reclamo toma inscripciones. No hay que redesplegar ninguna función: `lead-workflow-api` lee la llave en cada consulta.
4. **Humo en pruebas, sin gastar un modelo.** Los recordatorios son texto fijo del negocio: no llaman a OpenAI. Hace falta un lead del Historial con `interesado` o `solicita_informacion` y un mensaje del cliente de hace entre `step_1_delay_minutes` y `+ grace_minutes` (20 a 30 min por defecto) que sea posterior a `enabled_at`. Dos formas: (a) un mensaje real al widget de un negocio de pruebas **cuesta un turno del asistente** y exige la plantilla de aprobación de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`; (b) sin modelo, sobre una conversación que ya exista en el Chatwoot de pruebas, escribir en `cw.messages_v2` de pruebas un mensaje `incoming` de hace 25 minutos. Después: resolver el lead con «interesado» (casilla «Inscribir…»), activar el flujo de pruebas, y esperar el siguiente tick de 5 min. Comprobar: una fila `claimed`→`sent` en `n8n_followups_sent` con `metadata.enrolled = true`; el mensaje en esa conversación en Chatwoot; **ninguna fila `handoff`**; y que si el lead responde vuelve al **Listado** con el asistente (`replied`). Desactivar el flujo de pruebas al terminar si estaba desactivado.
5. **Marcha atrás.** Apagar la llave (`'false'::jsonb`) detiene todo al instante: las piezas 1 y 2 son inertes sin ella, no hay que revertirlas.

**A producción** (así se hizo el 2026-12-29, con «a producción» del dueño), con el mismo orden y tres avisos:
- Pull request `staging` → `main`; `db push --dry-run` antes (la migración `20261221180000` y las que haya).
- El generador (`--env=produccion --confirmar-produccion --apply`) aplica **toda** la diferencia entre el flujo vivo `ATNXwyxqaiQCwUWG` y el generador, no solo esto: las etiquetas de otra bandeja y `en_historial` ya están pendientes allá (el flujo versionado en `n8n/workflows/campanas.json` es el viejo). Es lo previsto, pero el dueño debe saberlo antes de aplicar. Después, `node scripts/n8n_export_workflows.mjs` y `npm run verify:n8n`.
- **La llave en producción se cambia con una migración** (producción no se escribe por Postgres directo): `update public.billing_settings set value = jsonb_set(value, '{delivery_enabled}', 'true'::jsonb) where key = 'followup_enrollment';` en un archivo nuevo, solo cuando las piezas 1 y 2 ya estén vivas. No dejarla preparada en `supabase/migrations/`: la próxima `db push` la aplicaría.
- La copia de negocios a pruebas omite `followup_enrollments` en `TABLE_PLAN` (`scripts/pruebas/clone-plan.mjs`): es registro de gestión de clientes reales (`docs/operacion/BANDEJAS_Y_APROBACIONES.md` §5).

**Hallazgos negativos.** No se enciende la llave por negocio: es una sola fila global y el botón y el reclamo la leen; un interruptor por negocio exigiría columna nueva. No se dejó la migración del encendido en `supabase/migrations/` (la aplicaría la primera `db push`). No se tocó el reclamo para que mire las etiquetas de Chatwoot: la inscripción explícita es lo que decide quién recibe el recordatorio. Dejar pasar `en_historial` para todos (sin `enrolled`) escribiría a cualquier lead que una persona cerró: no.

Mientras la llave siga apagada, inscribir deja evidencia y vuelve al Listado si el lead escribe, pero no envía nada.

### Nada retroactivo: `enabled_at`

**Encender la campaña no reescribe el pasado.** Solo se actúa sobre conversaciones cuyo último
mensaje del lead sea posterior a la activación.

Sin esto había un fallo serio: la ventana del traspaso va desde `handoff_delay_minutes` hasta el
corte de 24 h, o sea **8 horas de ancho** con los valores por defecto. Al encender la campaña, toda
conversación cuyo último mensaje cayera en ese rango recibía el traspaso **de golpe**: un negocio
activaba la función y se encontraba media docena de conversaciones marcadas `seguimiento_humano` sin
haber hecho nada. Se detectó preparando la prueba en vivo, donde las 4 conversaciones de Test 2
(entre 13 y 20 horas de antigüedad) entraban todas.

`enabled_at` lo mantiene un trigger, no el cliente: se pone al pasar de apagada a encendida y se
borra al apagarla, así que apagar y volver a encender **empieza de cero** en vez de arrastrar lo de
la etapa anterior.

### 4.2 Candados del plan gratuito (SL-PMO-011): tres, no uno

1. **UI** — `PlanLockedOverlay` sobre la pestaña, con el contenido real detrás.
2. **RLS** — las policies de escritura de `organization_campaign_settings` exigen
   `organization_plan_tier(organization_id) = 'paid'`. **Este es el candado de verdad**: el negocio
   escribe esa tabla directamente por PostgREST, así que uno que viviera solo en la UI se saltaría
   desde las herramientas de desarrollo del navegador.
3. **Motor** — `claim_due_followups` vuelve a comprobar el plan antes de reclamar nada.

### 4.3 Frontend

```
src/domain/campaigns/followUpCampaign.ts          reglas puras + límites
src/infrastructure/supabase/CampaignSettingsClient.ts   PostgREST (lectura y escritura)
src/features/campaigns/ui/CampaignsPage.tsx       2 pestañas
src/features/campaigns/ui/FollowUpCampaignForm.tsx
src/features/campaigns/ui/FollowUpHistoryTable.tsx
```

No hay Edge Function: es configuración de organización y sigue el patrón de
`OrganizationSettingsClient` (`organization_notification_settings`). Las reglas de acceso están en la
RLS y la auditoría en un trigger, así que no dependen de que un cliente se acuerde de mandarlas.

**La página**: este módulo es el primero de `/campanas`, «Seguimiento automático» (`?tab=seguimiento`). Los demás
(«WhatsApp y chats», «Correo» e «Historial») son las campañas puntuales:
[`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §1.

Desde la reorganización del 2026-08-05, Campañas es la **sexta** entrada del sidebar, después de Integraciones. El horario y el kill switch que respeta este módulo se administran en **Asistente de Ventas → Disponibilidad del asistente**.

**Consumo del plan**: cada recordatorio que sale por WhatsApp lo cuenta
`public.count_whatsapp_messages` y se le factura al negocio. El formulario lo dice antes de guardar,
con el número exacto de mensajes que puede consumir un lead que nunca responda.

### 4.4 Workflow de n8n — `Follow-up Campaigns` (`ATNXwyxqaiQCwUWG`)

16 nodos (13 hasta el 2026-09-02; ver §8.ter). Se genera desde el repo con
`scripts/n8n_followup_campaigns_workflow.mjs`.

```
Every 5 Minutes
  → Claim Due Follow-ups           select * from public.claim_due_followups(200)
  → Fetch Conversation State       GET conversations/{id}?include_contact=1
                                   (fullResponse + neverError: expone el código HTTP)
  → Conversation Reachable?        no → Conversation Deleted?
  →                                       ├─ 404/410 → Mark Conversation Missing
  →                                       │              → Close Missing Claim  ('skipped', terminal)
  →                                       └─ resto     → Release Failed Claim   ('failed', reintenta)
  → Lead Still Eligible?           no → Skip Follow-up (queda registrado con su motivo)
  → Route Step
       ├─ reminder → Send Follow-up Message  → Mark Follow-up Sent
       └─ handoff  → Apply Human Handover Label → Update Pipeline Stage → Mark Follow-up Sent
```

Cosas que **no** se pueden cambiar sin romperlo:

- El token de Chatwoot sale **del item** (`$json.chatwoot_api_token`), nunca de una credencial
  compartida. Es lo que lo hace multi-negocio.
- El cuerpo del mensaje se arma con `JSON.stringify(...)`, no con una plantilla de texto: el mensaje
  lo escribe el negocio y puede llevar comillas, saltos de línea o emojis.
- Los parámetros de las consultas van como **array** (`={{ [a, b] }}`), no como lista separada por
  comas: n8n parte la cadena por comas y cualquier valor que lleve una las correría en silencio.
- **El reclamo (`Claim Due Follow-ups`) lleva `retryOnFail`**: un corte pasajero de Postgres no se pierde el tick. Estaba solo en el flujo vivo de producción; el generador lo trae desde el 2026-12-25 (`tests/features/campaignConversationMissing.test.mjs` compara el generador con `n8n/workflows/campanas.json`). Sin él, aplicar el generador se lo quitaba.
- `POST /labels` **reemplaza** todas las etiquetas de la conversación. Es intencional y coincide con
  el resto del producto (una etiqueta por conversación, no el multi-etiqueta de Chatwoot).

## 5. Manejador de errores — `Technical Support Simplia Leads` (`lwvhKbhFCKEPXJth`)

Un **único** workflow de errores para todos los flujos. Se genera con
`scripts/n8n_technical_support_workflow.mjs`.

```
Error Trigger → Build Error Report → Log Error (public.n8n_error_logs)
              → Notify by Email (Gmail) → Notify by WhatsApp (plantilla aviso_crash)
```

**La plantilla `aviso_crash` lleva 3 parámetros: correo, en qué flujo, en qué plataforma.** El
segundo se rellena solo con `$json.workflow.name`, así que **no hay que duplicar este workflow ni
tocar parámetros cuando se añade un flujo nuevo**: basta con apuntarlo en su
`Settings → Error Workflow`. El mensaje que llega es:

> Tu deploy en el correo justin.gomezcoello@simpliaconsulting.com para «\<nombre del flujo\>» en n8n
> acaba de tener un error. VERIFICA CORREO!

Con un solo correo configurado, el mensaje nombra ese correo tal cual. Con varios (ver más abajo), el
WhatsApp **no los recita todos** — solo tiene que decir qué bandeja abrir, no repetir la lista — así
que nombra el primero y cuenta el resto: `correo@simplia.com (y 3 más)`. El correo con el detalle
completo SÍ le llega a todos; solo el resumen del WhatsApp se acorta.

### Quién recibe los avisos: se administra desde `/admin` → Operación

Los destinatarios ya **no** están escritos dentro de los nodos. Viven en
`public.n8n_alert_recipients` (canal `email` o `whatsapp`, destino, etiqueta, activo/pausado) y se
administran desde la tarjeta «Avisos de errores de n8n» del portal. Es una lista de **Simplia**, no
del negocio: el mensaje de un error lleva trazas, nombres de nodo y el payload de la ejecución, por
eso la RLS de esa tabla es `check_is_platform_admin()` y nada más.

El workflow los lee con `public.n8n_alert_targets()`, que devuelve los correos ya unidos por coma
(lo que acepta el nodo de Gmail) y los teléfonos como array. El nodo `Fan Out WhatsApp Recipients`
reparte esa lista en un item por número, porque el nodo de WhatsApp envía a uno por item.

**Nunca se queda mudo**: si alguien vacía la lista o pausa a todo el mundo, tanto la función SQL como
el propio workflow caen a los destinatarios por defecto. Un aviso de más es recuperable; uno que no
llega, no. La interfaz avisa cuando un canal se queda sin nadie, porque quien vació la lista
probablemente creía estar apagando los avisos.

**Gotcha corregido al desplegar la tarjeta (2026-08-06)**: se insertó primero *después* de los
`return` tempranos de `OperationsTab` (que cortan si el monitor de proveedores de Chatwoot está
cargando o falla), así que si ese monitor se caía, no había forma de configurar a quién avisar cuando
algo se rompe — justo la dependencia al revés, porque desaparecería precisamente cuando hace falta.
La tarjeta se renderiza ahora en los tres caminos (cargando, error y normal) y está subida al
principio de la pestaña.

**Gotcha del resumen de correos en WhatsApp**: el `Fan Out WhatsApp Recipients` recorta la lista de
correos a `primero (y N más)` para el parámetro de la plantilla — meter cuatro correos completos
dentro de la frase la vuelve ilegible. El correo con el detalle sigue yendo a todos; solo el aviso de
WhatsApp se resume.

### Lo que estaba roto y ya no

1. **No registraba ni un error.** Escribía en `public."N8N_error_Logs"`, una tabla que **no existe**
   en el proyecto Supabase del SaaS (es de la instancia single-tenant vieja). Ahora escribe en
   `public.n8n_error_logs`.
2. **Los 3 parámetros de WhatsApp estaban fijos** (`Simplia Leads`), así que «en qué flujo falló»
   mentía en cuanto el fallo no era el de ese workflow.
3. **El correo del primer parámetro no coincidía con el destinatario real** del correo: te decía que
   revisaras una bandeja que no recibía nada. En el arreglo original (2026-08-05) los dos salían de
   la misma constante fija; desde que los destinatarios se hicieron configurables (ver arriba) los dos
   siguen saliendo de la misma consulta (`n8n_alert_targets()`), así que la garantía de "no pueden
   apuntar a sitios distintos" se mantiene aunque ya no haya una constante de por medio.
4. **Solo entendía el fallo de una ejecución.** Un fallo de *trigger* (un cron que no arranca) llega
   con otra forma (`$json.trigger.error`, sin `execution`) y habría guardado campos vacíos justo en
   el caso más grave.
5. **Ni `citas` ni `reuniones` tenían `errorWorkflow`.** El manejador existía y estaba activo, pero
   **no lo invocaba nadie**: cuando el bot fallaba, no se enteraba nadie. Cableado el 2026-08-05 con
   `scripts/n8n_set_error_workflow.mjs` (respaldo previo + verificación de que nodos, conexiones,
   `binaryMode` y `active` quedaron idénticos).
6. El lienzo tenía una nota adhesiva con un **token de larga duración de WhatsApp en texto plano**.
   Retirada.
7. **El correo nunca salía.** El nodo apuntaba a la credencial de Gmail `7Se3B6PKG2BmiMxM`, que es una
   **referencia colgada**: n8n responde `Credential ... does not exist`. Como el nodo lleva
   `onError: continueRegularOutput`, la ejecución terminaba en verde igual. Se cambió a
   `cP4ocxbIzELoCphX`, la que usan los otros dos workflows de errores que sí funcionan.
8. **`Log Error` tampoco escribía**, ahora por otro motivo: el CHECK
   `n8n_error_logs_tenant_linkage_required` exigía `organization_id` Y `bre_project_id`. Se escribió
   dando por hecho que todo error pertenece a un negocio, y no es así — un error de sintaxis en un
   nodo o un cron que no arranca son fallos de plataforma. Ahora el CHECK admite las dos formas
   (ambas columnas, o ninguna) y sigue prohibiendo la fila a medias. De paso se cerró una fuga: la
   policy dejaba leer toda fila sin organización a **cualquier** usuario autenticado, y con este
   cambio esas filas pasan a ser justo las internas de Simplia.

`organization_id` y `bre_project_id` quedan `NULL` en `n8n_error_logs` a propósito: el aviso de error
de n8n no dice a qué negocio pertenecía la ejecución. Es preferible un registro honesto a uno
adivinado.

## 6. La regla del horario está escrita tres veces

`activation schedule` (n8n), `computeServiceHoursLiveStatus()` (navegador) y
`public.service_hours_open_at()` (Postgres) responden la misma pregunta en tres runtimes distintos.
Que diverjan es un fallo silencioso: la UI diría una cosa y el bot haría otra — ya pasó
(`N8N_WORKFLOW.md` §9.1).

`tests/domain/serviceHoursParity.test.mjs` fija la equivalencia sobre 9 casos, incluidos los rangos
que cruzan medianoche y el día habilitado sin horas. **Los valores esperados de la parte SQL no son
inventados**: son la salida literal de `service_hours_open_at()` contra producción. Para regenerarlos:

```sql
begin;
update bre.service_hours set /* la configuración del test */ where project_id = '<proyecto>';
select label, public.service_hours_open_at('<proyecto>', at_utc) from (values /* los 9 instantes */) …;
rollback;
```

Caso de borde que hay que respetar en las tres: **sin fila en `bre.service_hours` no hay ninguna
restricción** (devuelve abierto), porque el negocio nunca configuró horario.

## 7. Verificación hecha (2026-08-05)

Todo contra la base de producción, dentro de transacciones revertidas salvo donde se indica.

| Qué | Resultado |
|---|---|
| Ventanas de vencimiento (21 min → paso 1; 3 h 05 → paso 2; 17 h → traspaso) | Correcto |
| Lead que escribió hace 5 min (anti-interrupción) | No se le escribe |
| Lead en `cita_agendada` | Excluido |
| Lead a 45 min (pasada la gracia del paso 1, antes del paso 2) | No se le escribe |
| Lead de hace 30 h (fuera de las 24 h) | Excluido |
| Negocio en prueba gratuita | 0 filas |
| Segunda llamada seguida | 0 filas (no reenvía) |
| `release_followup_claim` `sent` / `skipped` | La fila queda y bloquea reintentos |
| `release_followup_claim` `failed` | Borra el reclamo y el siguiente tick lo vuelve a tomar |
| `claim_due_followups` / `release_followup_claim` como usuario autenticado | Rechazado (42501) |
| Estado inválido en `release_followup_claim` | Rechazado (22023) |
| Admin de negocio pagado guarda su configuración | Permitido |
| Admin escribiendo en OTRO negocio | Bloqueado por RLS |
| Admin borrando su bitácora de envíos | Bloqueado (sin GRANT) |
| **Admin de negocio en prueba activando campañas** | **Bloqueado por RLS (candado de plan)** |
| Trigger de auditoría | Escribe `campaign_settings_updated` |
| `service_hours_open_at` vs `computeServiceHoursLiveStatus` | Coinciden en los 9 casos |
| `npm run verify:n8n` | 15 comprobaciones en verde |

## 8. Prueba de extremo a extremo — SUPERADA (2026-08-05)

Conversación real (`#80`, canal web, cuenta Chatwoot `160227`) con la campaña configurada a tiempos
cortos (5 / 10 / 25 min) para poder ver el ciclo completo en media hora:

| Paso | Vencía | Enviado | Estado |
|---|---|---|---|
| Mensaje del lead | — | 21:43:56 | — |
| Primer recordatorio (5 min) | 21:48:56 | **21:50:02** | `sent` |
| Segundo recordatorio (10 min) | 21:53:56 | **21:55:02** | `sent` |
| Traspaso (25 min) | 22:08:56 | **22:10:02** | `sent` |

Cada uno salió en el primer tick posterior a su vencimiento, dentro de su ventana de gracia. Los dos
mensajes llegaron a Chatwoot con el texto configurado; el traspaso cambió la etiqueta de `bienvenida`
a `seguimiento_humano` y movió `pipeline_stage`. Ninguna ejecución falló, no hubo duplicados, y tras
el traspaso la conversación **salió sola de la campaña** — comprobado: `claim_due_followups` deja de
devolverla, porque `seguimiento_humano` no está en `eligible_stages`.

También quedó probada la protección retroactiva en vivo: la conversación `#79`, de 8,5 h de
antigüedad y con la campaña ya encendida, recibió su traspaso; las 4 conversaciones anteriores al
encendido no se tocaron.

### Lo que sigue pendiente

Solo el **manejador de errores**: provocar un fallo real en un workflow y comprobar la fila en
`public.n8n_error_logs`, el correo y el WhatsApp **con el nombre del flujo correcto** en el segundo
parámetro de la plantilla. La parte de campañas está cerrada.

Recordatorio: `enabled` nace en `false` para todo negocio, así que activar el workflow no hace que
nadie empiece a recibir nada por sorpresa.

## 8.bis Post-mortem: 8 horas sin enviar nada por unas llaves que faltaban

**Síntoma** (2026-08-05, primera prueba en vivo): el workflow se ejecutaba cada 5 minutos, todas las
ejecuciones en `success`, y no llegaba ningún mensaje ni cambiaba ninguna etiqueta.

**Causa.** Las expresiones de las **URLs** y del **header del token** se generaron sin envolver en
`{{ }}`:

```
mal:  =$('Claim Due Follow-ups').item.json.url_chatwootconversations/$('...').item.json.conversation_id
bien: ={{ $('Claim Due Follow-ups').item.json.url_chatwoot }}conversations/{{ $('...').item.json.conversation_id }}
```

El prefijo `=` marca el campo como expresión, pero **dentro** de una expresión el JavaScript tiene que
ir entre `{{ }}`. Sin ellas n8n lo guarda como texto literal — y **no da error al desplegar**. El nodo
respondía `Invalid URL: ...url_chatwootconversations/...`.

**Por qué las ejecuciones salían en verde.** Porque el diseño falló como debía: el nodo tiene
`onError: continueRegularOutput`, el `IF` de "Conversation Reachable?" vio que no había `id` y mandó
el item a `Release Failed Claim`, que **borra** el reclamo. Resultado: nada enviado, nada marcado como
enviado, y reintento en el tick siguiente. La ejecución termina bien porque, desde el punto de vista
de n8n, todo hizo lo que tenía que hacer.

**Lo que sí funcionó desde el primer minuto**: `claim_due_followups` reclamó `step_1` a las 13:05:28
sobre un mensaje de las 12:56:09 — puntual, con la ventana correcta.

**Protección añadida.** `npm run verify:n8n` comprueba ahora que toda expresión (`=…`) que mencione
`$(` la lleve dentro de `{{ }}`. Y el script distingue `claim(campo)` (para usar DENTRO de unas
llaves) de `claimExpr(campo)` (que ya las trae), con la explicación al lado.

**Verificación tras el arreglo** (ejecución 557): reclamo → lectura real de la conversación en
Chatwoot → elegibilidad → etiqueta `seguimiento_humano` aplicada → `pipeline_stage` actualizado →
fila en `sent`. Camino de traspaso completo, de punta a punta.

> Aviso para quien diagnostique esto: **`claim_due_followups` NO es de solo lectura**. Ejecutarla a
> mano "para ver qué saldría" reclama de verdad, y ese reclamo se queda en `claimed` para siempre
> porque no hay ningún workflow que lo cierre, bloqueando ese paso para esa conversación. Si hace
> falta mirar sin tocar, envolver en `begin; … rollback;`.

## 8.ter Una conversación borrada en Chatwoot se reclamaba cada 5 minutos (2026-09-02)

**El fallo.** Dentro de Chatwoot una persona puede borrar una conversación. Cuando eso pasaba,
`claim_due_followups` la seguía eligiendo — lee `public.n8n_chat_histories`, que no se limpia nunca —,
n8n no la encontraba, y el IF mandaba el item a `Release Failed Claim`. Pero `'failed'` **BORRA** la
fila de `n8n_followups_sent` precisamente para poder reintentar, así que el tick siguiente reclamaba
exactamente lo mismo. Para algo definitivo eso no converge: se repetía **cada 5 minutos** hasta
agotar la ventana de gracia del paso (5-60 min), y luego otra vez con `step_2` y otra con el traspaso.

`'failed'` no estaba mal escrito: está pensado para un fallo **transitorio**. Lo que faltaba era
distinguir "no pude leerla ahora" de "ya no existe".

**El arreglo, en dos capas que se cubren entre sí.**

1. **En el workflow.** `Fetch Conversation State` pasa a `fullResponse + neverError` para poder leer
   el `statusCode`; un nodo nuevo `Conversation Deleted?` separa `404/410` del resto; y en ese caso
   `Mark Conversation Missing` escribe `pipeline_stage = 'conversation_missing'`. Como
   `eligible_stages` es una lista de **inclusión** y ese valor no está en su vocabulario, ningún
   negocio puede seleccionarlo: la conversación **sale sola de la campaña**, el mismo cierre
   automático que ya usaba `seguimiento_humano`. Después `Close Missing Claim` cierra el reclamo
   como `'skipped'`.
2. **En SQL** (`20260902120000_campaign_skip_deleted_conversations.sql`). `claim_due_followups` deja
   de elegir conversaciones con lápida en `cw.conversation_source_tombstones`. Cubre lo que la capa 1
   no puede: la conversación borrada **mientras no vencía ningún paso** (nunca hubo 404 que
   detectar) y el caso de que aquella escritura fallara.

**Tres decisiones que no hay que invertir.**

- **`404` sí, `>= 400` no.** Sin el código HTTP, un 404 y un 500 llegan idénticos. Marcar por 5xx
  significaría dar por **borradas conversaciones vivas de todos los negocios a la vez** durante un
  apagón de Chatwoot. Un 401 por token rotado también se trata como transitorio a propósito.
- **`responseFormat` se deja sin fijar.** Con `"json"`, un 404 que devuelva `text/html` revienta al
  parsear, el item llega sin `statusCode` y se clasifica como transitorio: justo lo contrario.
- **El estado terminal es `'skipped'`, no uno nuevo.** `'skipped'` ya significa "conserva la fila
  como evidencia y no reintentes", y el motivo se pinta solo bajo la insignia «Omitido» en
  `/campanas`. Un estado nuevo obligaría a tocar el CHECK y **cinco** archivos de frontend
  (`CampaignSettingsClient` degrada lo desconocido a `'claimed'`, que se muestra como «En curso»: un
  borrado quedaría reportado como *en progreso para siempre*). Además, con `'skipped'` **los dos
  órdenes de despliegue son seguros**; con un estado nuevo, desplegar n8n antes que la migración deja
  el reclamo en `'claimed'` para siempre.

**Hallazgos negativos — lo que se probó y se descartó.**

- **No se replicó el patrón del flujo antiguo mono-negocio**, que marcaba `conversation_missing` al
  fallar el fetch. Ese flujo no miraba el código HTTP, así que una caída de Chatwoot marcaba como
  borradas conversaciones vivas.
- **No se filtra por `cw.conversation_inventory_state.consecutive_missing_scans`.** A 1 es demasiado
  débil (una paginación lenta bastaría para saltarse una conversación viva) y a ≥2 la propia
  `reconcile_conversation_inventory` pone la lápida **y borra esa fila**, así que el contador nunca
  se queda alto. La lápida es el registro duradero; el contador es andamio.
- **No se creó tabla ni columna nueva.** La detección de borrados ya existía desde el 2026-08-20 y ya
  funcionaba: 15 lápidas reales en producción al hacer este cambio.

**Verificación (2026-09-02).** Migración aplicada con `supabase db push` (ledger sin deriva). Sobre
la base real y dentro de `begin; … rollback;`: montando una campaña sobre Test 3 con una conversación
que vencía, **sin lápida reclama 1 y con lápida reclama 0**; comprobado después que la transacción no
dejó residuos (0 ajustes, 0 reclamos, 0 lápidas de prueba). El workflow quedó en 16 nodos, `active =
true` y con su `errorWorkflow` intacto; `npm run verify:n8n` da **9/9** en campañas (las 5 de siempre
más 4 nuevas) y `n8n_export_workflows.mjs --check` no reporta deriva. `npm run test:unit`: 1345
aserciones, 0 fallos.

> Dato que conviene tener presente al leer esto: cuando se hizo el cambio,
> `public.organization_campaign_settings` estaba **vacía** — ningún negocio tenía campañas
> encendidas. El arreglo es **preventivo**; no había nada roto en producción.

## 9. Dónde viven los workflows (y por qué hay que moverlos a mano)

Los dos van en la carpeta **«Simplia Leads SaaS»** (`EfwBITjGggj1DR7f`) del proyecto
**«Gerencia Simplia»** (`cLVRlOpulPpB2VRY`), junto a `citas` y `reuniones`.

**Los scripts no pueden ponerlos ahí.** La API pública de n8n no expone carpetas para escritura
—comprobado el 2026-08-05—, así que un workflow recién creado aparece en la **raíz del proyecto** y
hay que arrastrarlo (o `⋮ → Move to folder`) una sola vez:

| Intento | Resultado |
|---|---|
| `POST /workflows` con campo de carpeta | no existe tal campo |
| `PUT /workflows/{id}` con `parentFolderId` | 400 `must NOT have additional properties` |
| `PATCH /workflows/{id}` | 405 |
| `PUT /workflows/{id}/folder` | 405 |
| `GET /projects/{id}/folders` | 200 (solo lectura) |

**Mover un workflow NO cambia su id**, así que no rompe nada: el `errorWorkflow` de `citas` y
`reuniones`, `verify-n8n.mjs` y los tres scripts de despliegue referencian ids, no rutas. Y volver a
correr un script sobre un workflow que ya existe lo actualiza **en su carpeta actual**: solo hay que
moverlo la primera vez.

> Aviso: la carpeta «Errores» del mismo proyecto cuelga de «FacturasPoint». Es de la operación de
> Point, no de SimpliaLeads — no meter ahí el manejador de errores del SaaS.

## 10. Runbook

```sh
# Ver qué cambiaría (no toca nada; sin --apply es un ensayo): compara con lo vivo y dice «al día» o el plan
node scripts/n8n_followup_campaigns_workflow.mjs

# Actualizar los workflows (siempre con respaldo previo en scripts/.n8n_backups/, y --restore=<respaldo> vuelve).
# El generador NUNCA crea un flujo: busca el suyo por id y, si no existe, se detiene. Se detiene también si lo
# vivo no es lo versionado, una versión anterior suya o ya lo que arma: eso es un cambio a mano. Conserva las
# sticky notes, toma el id de cada nodo de lo versionado (scripts/n8n/generated-workflow.mjs) y relee lo escrito.
# Escribir exige el entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §14); la llave sale de .env.qa
# (producción) o de .env.pruebas.local (pruebas).
node scripts/n8n_followup_campaigns_workflow.mjs --env=pruebas --apply
node scripts/n8n_technical_support_workflow.mjs --env=pruebas --apply
# «a producción»: lo mismo con --env=produccion --confirmar-produccion

# Apuntar los workflows del bot al manejador de errores
N8N_API_TOKEN=... node scripts/n8n_set_error_workflow.mjs --apply

# Comprobar que nadie revirtió nada a mano
npm run verify:n8n                     # producción; en pruebas: npm run verify:n8n -- --env=pruebas
```

**Diagnóstico rápido** cuando un negocio dice que no salen los recordatorios, en este orden:

```sql
-- 1. ¿Tiene campaña activa y con textos?
select * from public.organization_campaign_settings where organization_id = '<org>';
-- 2. ¿Está el bot encendido y en horario?
select p.bot_enabled, public.service_hours_open_at(p.id, now())
from bre.projects p where p.organization_id = '<org>';
-- 3. ¿El plan lo permite y la cobranza está al día?
select public.organization_plan_tier('<org>'), public.can_run_organization_automation('<org>');
-- 4. ¿Qué hizo la campaña?
select * from public.n8n_followups_sent where organization_id = '<org>' order by sent_at desc limit 20;
```

Un `status = 'skipped'` no es un fallo: significa que el lead dejó de ser elegible entre el reclamo y
el envío. Hay dos motivos, y el texto de `skip_reason` los distingue: una persona ya lo estaba
atendiendo, o **la conversación fue borrada en Chatwoot** (§8.ter).

```sql
-- 5. ¿Alguien borró conversaciones en Chatwoot? (las saca de la campaña)
select t.chatwoot_conversation_id, t.detected_at, t.deletion_reason
from cw.conversation_source_tombstones t
where t.organization_id = '<org>' order by t.detected_at desc limit 20;
```
