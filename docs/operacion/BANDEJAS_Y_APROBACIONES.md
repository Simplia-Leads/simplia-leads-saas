# Una etiqueta por conversación, tres bandejas y aprobaciones

| Campo | Valor |
|---|---|
| Documento | Etiquetas, bandejas de Conversaciones y Seguimiento, y aprobaciones del administrador |
| Versión | 0.24 |
| Fecha | 2026-12-29 |
| Estado | 🟢 **En producción desde el 2026-12-29** (fases 1 y 4 a 9, con «a producción» del dueño de ese día; §8 «En producción (2026-12-29)»), incluido el envío del seguimiento automático desde el Historial (`delivery_enabled = true` en los dos entornos: en pruebas desde el 2026-12-23 y en producción desde el 2026-12-29, migración `20261229170000`). El flujo de campañas de pruebas (`BfQRVzHHHIgcBdvi`) está encendido desde el 2026-12-25, con Prodeseg Test como único negocio con seguimiento automático (`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`). **Falta:** la prueba del dueño (el humo de §8) y los P2 (fase 10). **P-4 ya está implementado** en el dashboard (§9). |
| Fuentes | Reglas de negocio y «por implementar» del dueño (2026-12-07), y sus decisiones P-1 a P-4 (2026-12-08, §9) |

### Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 0.24 | 2026-12-29 | «Importar leads», carga masiva en tres pasos (decisión del dueño): primero a quién van los leads (un asesor, repartir entre el equipo parejo como el asistente, o por producto), después la plantilla (sin «Asesor» ni «Equipo», con «Cómo llenarla» y una fila de EJEMPLO que no se importa) y al final el archivo, con el reparto exacto antes de confirmar. Lo que se cargó de un lead importado se lee en las tres ventanas de historial. Migración `20261229190000` (`lead_import_distribution_pool`) y acción `import_pool` de `lead-availability-api`. |
| 0.23 | 2026-12-29 | En producción: §8 «En producción (2026-12-29)» con lo que subió, el envío desde el Historial encendido por migración y las tablas nuevas decididas en `TABLE_PLAN` |
| 0.22 | 2026-12-27 | §8: pruebas al día con `staging` por `scripts/publicar.mjs`: el catálogo de los 4 Chatwoot y las 28 entradas del espejo del Historial, que faltaban. |
| 0.21 | 2026-12-27 | El espejo del Historial tiene script (`scripts/sync_history_mirror.mjs`, §7) con el mismo módulo que la acción (`_shared/lead-history-mirror.ts`): en pruebas nunca se había corrido y quedaban 28 entradas. La subida a producción la calcula `scripts/publicar.mjs` (§8). |
| 0.20 | 2026-12-27 | **Simplia actúa como el administrador que elige** (decisión del dueño, TXT «Acciones dentro del sistema»): «a nombre de» lista solo administradores, viene elegido el Propietario y el servidor rechaza a un asesor; en Aprobaciones Simplia decide a nombre de ese administrador (`decided_actor_user_id` guarda quién pulsó). Se borró el camino «Enviar a aprobación» de Importar leads y la venta manual, muerto desde la 0.17. Migración `20261227120000`. |
| 0.19 | 2026-12-26 | Parte 4 de la presentación (fase 9): «Enviar plantilla» desde la conversación con la ventana de 24 h cerrada, como campaña de un destinatario de origen conversación (§5 «Columna Ventana» y `CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md` §7 ter). Migración `20261226150000`. La parte 3 quedó en pruebas (§8). |
| 0.18 | 2026-12-26 | «Avisarle por correo» al enviarle un lead a un asesor (§5): casilla en los cuatro diálogos que envían a otra persona y en el reparto, configurable en Ajustes → Notificaciones, correo `TEAM-LEAD-ASSIGNED` solo a quien lo recibe, nunca a uno mismo y sin deshacer el envío si falla. El recordatorio suma la línea de la ventana de respuesta. |
| 0.17 | 2026-12-26 | Parte 2 de la presentación: una sola barra de filtros (`LeadFilterBar`) en las tres vistas y en Seguimiento, con canal por logos, campaña **solo del anuncio** (`lead_ad_attributions`), producto del catálogo y etiquetas de la sección; punto verde de no leídos **por persona** (`lead_inbox_reads`, `mark_lead_read`) en la fila y en la pestaña; columna «Ventana» con el orden por cierre y el filtro «Ventana por cerrar» (`leads_to_attend` v5). Migración `20261226130000`. §5 «Presentación» y §9. |
| 0.16 | 2026-12-26 | Decisión del dueño: «Importar leads» y «Registrar venta manual» son **solo de los administradores** y viven una sola vez, en la cabecera del Listado; el asesor los ve con candado y `lead-workflow-api` le responde 403 (ya no crea la solicitud); `cw.save_manual_sale_v2` solo la ejecuta `service_role` (migración `20261226120000`). Las tablas muestran el canal como logo y las mismas celdas; un solo mapa de colores para resultados y botones; la Ficha por bloques; «Resuelto» con botones de color; los filtros sin «Estado» y con las etiquetas de cada sección. §5 «Presentación» y §9. |
| 0.15 | 2026-12-25 | El flujo de campañas de pruebas `BfQRVzHHHIgcBdvi` quedó encendido, con el seguimiento automático configurado en Prodeseg Test. |
| 0.14 | 2026-12-24 | Meta CAPI: la venta la manda `lead-workflow-api` en todos sus caminos, también **al aprobarla** y en la venta manual por Excel; las pantallas ya no la mandan y solo avisan (`metaSale`). Detalle en `META_ADS_Y_CAPI.md` §4ter. |
| 0.13 | 2026-12-23 | Estado real: las fases 7 y 9 ya no son ramas sueltas, están en `staging` y aplicadas en pruebas (migraciones hasta `20261224120000`, local = remoto). Envío desde el Historial encendido en pruebas (§5 «Fase 9»); el flujo de campañas de pruebas sigue apagado. Se borró la rama vieja `feat/una-etiqueta-y-bandejas` (`a7fa8e0a`), superada por `staging`. §8 suma «Estado en pruebas (2026-12-23)». |
| 0.11 | 2026-12-23 | «Qué llega aquí»: cada pestaña de Aprobaciones, cada vista de Conversaciones y cada sección de Seguimiento dice qué entra, desde una sola fuente (`src/domain/lead/inboxDescriptions.ts`, §5 «Módulo Aprobaciones»). |
| 0.10 | 2026-12-16 | Fase 9 construida: el lead extra y el reingreso completos (§6), las campañas de asesor por WhatsApp y correo (`campaigns.advisor_user_id`, `campaign_recipients.advisor_route_*`, `routeCampaignAdvisorReplies`), y la inscripción de un lead del Historial en el seguimiento automático (`followup_enrollments`, acciones `followup_eligibility` y `enroll_followup`, casilla en «Resuelto» y botón en el Historial). El **envío** desde el Historial queda apagado (`billing_settings.followup_enrollment.delivery_enabled = false`) hasta desplegar un cambio mínimo del reclamo y de n8n que se documenta pero NO se aplicó (§5 «Fase 9»). §8 suma 4 funciones y 2 migraciones. |
| 0.9 | 2026-12-16 | Fase 7 construida: «Importar leads» sale de Reportes y vive en Conversaciones (asesor obligatorio, canal en desplegable, teléfono o correo, cruce primero por teléfono y luego por correo, el lead entra a Leads por atender con `gestion_humana`); la venta manual (formulario y Excel) exige responsable del equipo; las dos van por `lead-workflow-api` (acciones `manual_sale` e `import_leads`): el administrador las ejecuta al momento y el asesor las manda a aprobación. `decide_approval` **ejecuta** las dos categorías (una vez, reintentable); la pestaña Aprobaciones muestra su detalle. Migración `20261217140000`. §5 y §8 describen lo construido. |
| 0.8 | 2026-12-15 | Fase 5 construida: pantallas de Conversaciones (Listado, Leads por atender e Historial), el asesor ve el Listado en solo lectura, `EdgeFunctionError.code`, filtro «Sin etiqueta», banda «Viendo los leads de», consulta de citas de otro asesor (`search_human_appointments`). |
| 0.7 | 2026-12-15 | Fase 8 construida: módulo «Aprobaciones» (`/aprobaciones`, pestañas por categoría, contador, paginación contra el servidor) y las solicitudes de apagarse dejan de mandar correo. §5 describe lo construido; §8 suma `lead-availability-api` a lo que se redespliega. |
| 0.6 | 2026-12-15 | Fase 6 construida (pantallas de Seguimiento): Cola de Trabajo Diaria y Citas Agendadas llaman a `lead-workflow-api` por `useFollowupLeadActions`; columna «Campaña» y sin «Número»; `humanSalesQueueTags` pasa a `["cita_agendada"]`; ventana «Resultado de la venta»; «Responsable» como desplegable en `WorkflowField`; pregunta de «a nombre de» ante `acting_for_required`. §5 «Seguimiento» describe lo construido. |
| 0.5 | 2026-12-15 | Fase 4 construida (datos y API, sin pantallas): `lead_history_entries`, `lead_approval_requests`, `leads_to_attend` v4, `lead_history` v2, la migración de datos, la función `lead-workflow-api` con sus 15 acciones, el regreso del lead del Historial en `chatwoot-label-webhook` y el cliente `LeadWorkflowClient`. §5 describe el backend como quedó (y deja por construir solo las pantallas); §7 y §8 listan lo que se aplica y se despliega. |
| 0.4 | 2026-12-15 | P-4 implementado: `ExecutiveOverview.tsx` ya no tiene el selector «Hitos acumulados / Etapa actual»; «Leads calificados» queda fija en acumulado y «Citas agendadas»/«Cierre de ventas» en etapa vigente (`src/features/dashboard/hooks/useDashboardData.ts`). |
| 0.3 | 2026-12-13 | Desplegado en pruebas: 4 funciones, el parche de n8n en citas y reuniones, el generador de campañas, el catálogo de los 4 Chatwoot y las 49 conversaciones de varias etiquetas (§8, «Lo que quedó hecho»). Trampa nueva: el generador de campañas buscaba su flujo por nombre y creó un duplicado. |
| 0.2 | 2026-12-13 | La rama pasa a `feat/una-etiqueta-en-pruebas`, encima de `main` con el entorno de pruebas. §8: el despliegue es en pruebas, con `--env=pruebas` en cada paso y los Chatwoot de prueba prendidos. Los scripts de datos y el parche de n8n adoptaron el marco de entornos. |
| 0.1 | 2026-12-08 | Política de una sola etiqueta, `gestion_humana` y `fuera_de_horario`, atributo `en_historial`, catálogo de Chatwoot y scripts de datos. Especificación de las bandejas y las aprobaciones. |

## 1. Qué cambia

- **Una sola etiqueta por conversación.** El asistente deja de sumar `interesado` a una cita o a una derivación. Ninguna etiqueta del asistente se cobra: el SQL es la cita que agenda ([`DEFINICION_OPERATIVA_SQL_v3.0.md`](../ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md)).
- **Dos etiquetas nuevas:**
  - `gestion_humana`: el árbol o el sistema pasó el lead al equipo.
  - `fuera_de_horario`: el mensaje llegó cuando el asistente no atiende.
- **Tres bandejas en Conversaciones:**
  - **Listado:** lo del asistente.
  - **Leads por atender:** lo humano, con su asesor.
  - **Historial:** lo que cerró una persona.
- **Dos tablas en Seguimiento:** **Cola de Trabajo Diaria** y **Citas Agendadas**.
- **Aprobaciones:** muchas acciones del asesor pasan antes por un administrador.

«Administrador» = Propietario, Administrador y Administrador de proyecto (`isLeadAdminRole`), más Simplia en «Entrar como administrador». El Propietario se incluye porque, en los 9 negocios, es el único administrador.

## 2. Las etiquetas

| Etiqueta | La pone | Dónde vive el lead |
|---|---|---|
| (ninguna), `bienvenida`, `solicita_informacion`, `interesado`, `desinteresado` | El asistente, con la escalera. En el Listado, un administrador puede corregirla entre estas cuatro. | Listado |
| `fuera_de_horario` | El sistema, cuando llega un mensaje fuera del horario del asistente (P-3). Cualquier turno del asistente la reemplaza. | Listado |
| `tiene_dudas` | El asistente, cuando **el cliente** pidió una persona. Eso incluye la frase explícita, el «sí» a «¿le aviso a alguien?», el contacto sin agendar y la promesa del modelo (`human_request`, `model_promised`). | Leads por atender |
| `gestion_humana` | El asistente, cuando **el árbol** pasa al equipo (`configured_option`, `no_match`, «pedir datos antes»). Y el sistema, cuando un lead entra a una bandeja por la Cola, una asignación desde el Listado, un traspaso, una importación, una campaña de asesor o un regreso desde el Historial. | Leads por atender |
| `seguimiento_humano` | Solo el sistema: el paso 3 del seguimiento automático. | Cola de Trabajo Diaria, sin dueño |
| `cita_agendada` | Solo los nodos de reserva del asistente. | Seguimiento → Citas Agendadas |
| `cita_agendada_humano` | Una persona («Resuelto» en Leads por atender). | Historial |
| `venta_exitosa`, `venta_perdida` | Una persona: desde el Historial, desde Citas Agendadas o con una venta manual. | Historial; la conversación se resuelve (P-2) |

La bandeja según la etiqueta sale de `inboxForLabels`. La confirma el dueño del lead en `lead_assignments`.

## 3. La política del asistente (hecha)

Vive en una sola función pura, `decideBotLabels`, en `supabase/functions/_shared/label-policy.ts`. Su copia exacta está en `src/domain/lead/labelPolicy.ts`.

**La aplica el servidor, no n8n.** n8n manda una intención a `qualification-runtime-api` (`apply_bot_labels`). El servidor lee las etiquetas y el atributo `en_historial` **vivos** de Chatwoot justo antes de escribir.

Antes, n8n armaba la lista con las etiquetas del webhook y escribía unos 90 s después. Así podía pisar lo que una persona acababa de cambiar en la app. Nodos e intenciones: [`N8N_WORKFLOW.md`](../../N8N_WORKFLOW.md) §83.

- **Escalera:** `fuera_de_horario` (0) < `bienvenida` (1) < `solicita_informacion` = `desinteresado` (2) < `interesado` (3) < `cita_agendada` (5).
  - Sube, no baja.
  - `desinteresado` reemplaza hasta `interesado`.
  - Si el cliente vuelve y califica, la etiqueta avanza.
- **Congeladas** (`tiene_dudas`, `gestion_humana`, `seguimiento_humano`): el asistente sigue respondiendo, pero la etiqueta solo cambia si reserva. Una derivación saca al lead de `seguimiento_humano`, porque pasa a tener asesor.
- **Intocables:** `cita_agendada_humano`, `venta_exitosa`, `venta_perdida` y toda conversación con `en_historial = true`.
- **Derivación:** solo cuenta el turno en que el motor deriva (`action === 'handoff'`). En los turnos siguientes, la solicitud sigue en `handoff` y el asistente responde con `ensure`. Así no devuelve a «Leads por atender» un lead que un administrador mandó al Listado.
- **Cancelar una cita** la baja a `interesado`, o a `solicita_informacion` si el lead nunca calificó, y el lead vuelve al Listado.
- **Etiquetas del negocio:** Chatwoot reemplaza todo el conjunto en `POST /labels`. Por eso las etiquetas que un negocio creó por su cuenta se conservan detrás de la de la política. Hoy no hay ninguna (comprobado el 2026-12-08).
- **Los demás escritores automáticos usan la misma función:**
  - el despachador de derivaciones (`handoffLabels`);
  - el aviso de fuera de horario (`record_assistant_incident`).
- **Las acciones de una persona** (Resuelto, Registrar venta, Enviar al Listado…) eligen su etiqueta explícitamente, en `lead-workflow-api` (§5). No pasan por la política.

**La asignación sigue a la etiqueta, pero nunca la reparte una etiqueta** (`assignmentEffectForLabels`, `_shared/lead-assignment.ts`).
- `chatwoot-label-webhook` solo **cierra** la asignación cuando entra `seguimiento_humano` (el lead va a la Cola, sin dueño) o `cita_agendada` (el lead va a Citas Agendadas).
- Repartir es cosa de la derivación (`assignLeadOnHandoff`) y de las acciones de §5.

**Seguimiento automático.** `Lead Still Eligible?` (`scripts/n8n_followup_campaigns_workflow.mjs`) excluye toda etiqueta de otra bandeja y `en_historial`. Así, el recordatorio nunca le escribe a un lead que ya atiende una persona.

## 4. Chatwoot: catálogo y atributo `en_historial` (hecho)

- El catálogo de `_shared/chatwoot-provisioning.ts` es la única fuente. Tiene 12 etiquetas con descripción y 22 atributos de contacto con los textos del dueño. `producto` = «producto que le interesa al lead»; `producto_relacionado` = el producto con el que se repartió el lead (`REPARTO_DE_LEADS_POR_PRODUCTO.md` §4). El atributo de conversación nuevo es `en_historial` (checkbox).
- Al conectar un Chatwoot se crea lo que falta y **se reescribe la descripción** que no coincide (`planLabelChanges`, `planAttributeChanges`).
- **`en_historial` es de CONVERSACIÓN, no de contacto** (el TXT proponía de contacto). Si fuera de contacto, el lead extra (una conversación nueva del mismo contacto, §6) nacería marcado como Historial. La verdad vive en Supabase (`lead_history_entries`, §5). Chatwoot guarda un espejo para que n8n lo lea del webhook sin llamadas extra.
- **Los negocios que ya estaban conectados** se ponen al día con `node scripts/chatwoot_catalog_backfill.mjs --env=pruebas`: ensayo por defecto, `--apply` para escribir (y la rama del entorno).
  - Ensayo del 2026-12-08 sobre los 7 negocios de producción con Chatwoot conectado, antes de mudar los 4 a pruebas:
    - en cada uno se crearían `gestion_humana`, `fuera_de_horario` y `en_historial`;
    - se reescribirían las descripciones de 10 etiquetas y 21 atributos.
  - El mismo ensayo informa los inboxes con `lock_to_single_conversation`: en todos es `false`.

## 5. Bandejas, acciones y aprobaciones (backend: fase 4; pantallas: fases 5, 6, 7 y 8)

### Backend construido: `lead-workflow-api` (fase 4)

Función de usuario (`verify_jwt` por defecto; no la llama ningún cron). Está en `ADMIN_VIEW_EDGE_FUNCTIONS` y en `ACTING_FOR_EDGE_FUNCTIONS`, con `x-acting-for-user` en su CORS (`actingForHeaderScope.test.mjs`). Cliente: `src/infrastructure/supabase/LeadWorkflowClient.ts` (`leadWorkflowClient`, puerto `src/application/lead-workflow/ports.ts`); las pantallas lo usarán por un hook, nunca con `supabase.from`.

**Cómo ejecuta cada acción de un lead** (`_shared/lead-workflow-executor.ts`):
1. Lee el lead **vivo** (Chatwoot + base) y decide si va directo o a aprobación (`decideLeadWorkflowRoute`, tabla de abajo) y a nombre de quién cuenta (`decideLeadActorForLead`).
2. Escribe en Chatwoot **primero**: UNA etiqueta explícita (las del negocio se conservan detrás), el espejo `en_historial`, «Seguimiento manual» (`agente`) apagado cuando el lead pasa al Historial, y resolver o reabrir la conversación. Cada paso es idempotente: si falla uno, repetir la acción lo completa.
3. Escribe en la base con funciones internas solo de `service_role` (`lead_workflow_assign`, `lead_workflow_assign_auto`, `lead_workflow_open_history`, `lead_workflow_return_history`, `lead_workflow_release_handoff`). **No reutiliza** `assign_lead_to_member` ni `close_lead_to_history`: leen `auth.uid()`, que con `service_role` es nulo, y la segunda escribe la tabla vieja. Sí reutiliza `assign_lead_to_advisor` (la escalera) y `close_lead_assignment`.
4. Parchea al instante la fila de `cw.conversations_current_v2` (`buildSnapshotUpdate`, la regla de tres fuentes), para que la bandeja cambie antes de que llegue el webhook.
5. Deja su fila en `organization_action_log` (`lead_<acción>`), con el monto y las fechas que el asesor escribió; nunca datos del cliente.

**Acciones** (POST, `body.action`; todas devuelven `{ ok: false, error, code? }` con su estado HTTP si fallan):

| Acción | Entrada | Quién y a dónde |
|---|---|---|
| `send_to_listado` | `conversationId`, `note?` | Leads por atender. Administrador: directo. Dueño asesor: aprobación `send_to_listado`. Suelta el traspaso (`qualified`) y cierra la asignación. Etiqueta `solicita_informacion` |
| `send_to_advisor` | `conversationId`, `targetUserId` | Leads por atender (administrador directo; dueño: aprobación `send_to_advisor`) o Historial con `cita_agendada_humano` (administrador directo; dueño: `history_send_to_advisor`). Etiqueta `gestion_humana` |
| `assign_from_listado` | `conversationId`, `targetUserId` | Solo administrador, desde el Listado |
| `request_lead` | `conversationId` | Listado (asesor: aprobación `listado_request`) o Historial con cita humana (asesor: `history_request`). Un administrador se lo queda |
| `resolve` | `conversationId`, `label` (`solicita_informacion`/`interesado`/`desinteresado`/`cita_agendada_humano`), con cita: `eventDate` (AAAA-MM-DD), `eventTime` (HH:MM), `responsibleUserId`; con `solicita_informacion` o `interesado`, `enrollFollowup?` | Dueño o administrador, directo. Entra al Historial. Solo la cita humana resuelve la conversación. Con `enrollFollowup` evalúa la elegibilidad después de resolver y, si procede, inscribe; la respuesta trae `followup` con el resultado y la explicación (el lead queda resuelto aunque no se pueda inscribir) |
| `followup_eligibility` | `conversationId`, `label?` | Dueño o administrador. **No escribe nada**: explica si el lead se puede inscribir en el seguimiento automático y por qué (§5 «Fase 9»). `label` sirve desde «Resuelto», antes de que el lead esté en el Historial |
| `enroll_followup` | `conversationId` | Dueño del lead o administrador, sobre un lead que ya está en el Historial con `solicita_informacion` o `interesado`. Auditada (`lead_enroll_followup`). Si no procede, 409 con `code: 'followup_not_eligible'` y la explicación |
| `return_to_attend` | `conversationId`, `targetUserId?` | Dueño o administrador, directo. Vuelve con `gestion_humana` y `assigned_by = 'transfer'`; reabre la conversación. Sin dueño activo cae en la escalera y, sin asesores, en el administrador menos cargado |
| `register_sale` | `conversationId`, `amount`, `eventDate`, `responsibleUserId?` | Historial con cita humana (dueño o administrador, directo) o Citas Agendadas (administrador directo; asesor: aprobación `sale_won`). `venta_exitosa`, conversación resuelta |
| `mark_sale_lost` | `conversationId`, `note?` | Igual que la anterior; aprobación `sale_lost`. `venta_perdida`, conversación resuelta |
| `request_follow_up` | `conversationId` | Cola de Trabajo (asesor: aprobación `follow_up_request`; administrador, para sí) |
| `assign_follow_up` | `conversationId`, `targetUserId` | Solo administrador, desde la Cola |
| `send_to_my_tray` | `conversationId` | Solo administrador, desde la Cola: se la queda |
| `manual_sale` | `rows` (1 a 100): `fullName`, `amount`, `saleDate`, `saleOrigin`, `responsibleUserId`, y `cedula?`, `phone?`, `agency?` | **Solo administrador** (2026-12-26): **se guarda al momento** (venta, origen, Historial del responsable, `venta_exitosa`). Cualquier otro rol recibe 403 con «Solo un administrador puede importar leads o registrar una venta manual. Si lo necesitas, pídeselo a uno.», sin guardar ni pedir nada |
| `import_leads` | `rows` (1 a 100): `fullName`, `channel`, `responsibleUserId`, `lastInteraction`, y `phone?`, `email?` (uno de los dos), `cedula?`, `summary?`; `defaultCallingCode?` | Igual: solo el administrador, al momento; los demás, 403. Cada lead entra a Leads por atender del asesor elegido con `gestion_humana` |
| `list_approvals` | `status?` (`pending` por defecto, `all`), `category?`, `limit?` (≤100), `offset?` | Un asesor ve solo lo que pidió; el administrador, todo el negocio. Devuelve `items` (con nombre del lead, del solicitante, destino, monto y fecha; nunca datos del cliente), `total`. Los nombres de personas son **los de su momento** (desde 2026-12-23): quien pidió, el destino y los responsables a la fecha de la solicitud, quien decidió a la de la decisión (`organization_member_identity_history`, [perfiles](PERFILES_DE_ASESOR_EN_LA_APP.md) §1 ter) |
| `approval_counts` | — | `{ scope: 'all' \| 'mine', total, byCategory }`. La categoría `disponibilidad` suma las solicitudes de `lead_availability_requests` |
| `decide_approval` | `requestId`, `decision` (`approve`/`reject`), `reason?` | Solo administrador. Reclama la solicitud, la **revalida** y la ejecuta con el plan de la acción; si el lead cambió queda `obsolete` con su motivo; si la ejecución falla, vuelve a `pending`. Con `manual_sale` o `import_leads` **ejecuta la carga guardada** (ver «Importar leads y Venta manual») y devuelve `{ status: 'approved', summary, problems }` |
| `sync_history_mirror` | `limit?` (≤50) | Solo administrador. Refleja en Chatwoot las entradas migradas (etiqueta, `en_historial`, conversación resuelta) y marca `chatwoot_synced_at` |

Respuesta de una acción de un lead: `{ ok, mode: 'direct', labels, assignedUserId, historyEntryId, conversationResolved, conversationReopened }`, o `{ ok, mode: 'approval', requestId, type, alreadyPending }` (una sola solicitud pendiente por lead y tipo: pedir otra vez devuelve la que ya existe).

**Quién va directo** (`decideLeadWorkflowRoute`, reglas puras en `_shared/lead-workflow-rules.ts` ↔ `src/domain/lead/leadWorkflowRules.ts`, copia exacta salvo la ruta del import): un administrador decide solo. Un asesor va directo solo sobre un lead **suyo** y con las acciones de su bandeja (Resuelto, Regresar, Registrar venta o venta perdida desde el Historial de una cita humana); el resto lo pide. Una acción en la bandeja equivocada es 409; sobre el lead de otro, 403.

**«A nombre de»** (`decideLeadActorForLead`, `_shared/lead-actor.ts`): lo que hace un administrador sobre el lead de un asesor cuenta para ese asesor (`credited` = dueño, `actor` = quien pulsó, y `on_behalf_of` = el dueño si son distintos). Simplia en «Entrar como administrador» sobre un lead con dueño actúa como ese dueño; sin dueño, o con un dueño que ya no es miembro activo, actúa como el administrador elegido en la banda, que viene con el Propietario (2026-12-27); solo si no hay ninguno, 409 `acting_for_required`. Un asesor en el encabezado es 403: «a nombre de» es siempre un administrador (`ACTING_FOR_ROLES`). El encabezado de quien no es Simplia es 403.

**Datos nuevos** (`20261216100000_lead_history_and_approvals.sql`):
- `public.lead_history_entries`: una fila por cierre. Un lead está **una sola vez** abierto en el Historial (índice único parcial `where returned_at is null`; todo `on conflict` lleva ese predicado). Volver marca `returned_at`; una cita que pasa a venta actualiza la MISMA entrada. Guarda etiqueta de salida, origen (`resolved`/`sale`/`lost`/`migration`/`sent_to_history`/`product_change`), monto, fecha y hora, actor y «a nombre de», y la conversación anterior de la misma persona (`previous_conversation_id`, el «lead extra»; `lead_previous_lead()` la devuelve a la Ficha). **`product_change`** (2026-12-20) es la huella de «Cambió de producto»: nace ya devuelta (`returned_at` puesto) y con `product_value` = el producto anterior, así que ningún lector de «¿está en el Historial?» la cuenta; los lectores de «caso cerrado por el equipo» deben ignorarla (`REPARTO_DE_LEADS_POR_PRODUCTO.md` §3 bis).
- `public.lead_approval_requests`: tipo, estado (`pending`/`approved`/`rejected`/`obsolete`), solicitante, actor y «a nombre de», carga y decisión. Una sola `pending` por lead y tipo (índice parcial). `manual_sale` e `import_leads` los **ejecuta `decide_approval`** (fase 7); `availability` no pasa por ahí: se aprueba con el reparto (fase 8). Una carga no es de un lead: su `conversation_id` es nulo, así que el índice de «una sola pendiente por lead y tipo» no la limita, y su `payload` guarda las filas, el total, los responsables y, al aprobarse, el `result` (resumen y filas con problema).
- Las dos son **evidencia** (nunca se purgan por antigüedad), con RLS, sin políticas y sin permisos para `anon`/`authenticated`: se leen por `lead_history`, `lead_previous_lead` y `lead-workflow-api`.
- `leads_to_attend` **v4**: sale de la etiqueta viva (`tiene_dudas` → `asked_for_person`; `gestion_humana` con asignación de un administrador, traspaso o *claim* → `assigned`; el resto → `handed_off`) y de la asignación abierta, con la misma forma de salida que la v3, así que la pantalla actual no cambia. Un asesor solo ve lo suyo (el servidor, `lead_attend_sees_everything`). No lista lo que ya está en el Historial ni lo que la pantalla vieja sacó por `lead_attend_outcomes`. **Fuera de horario y fallas del modelo ya no entran** (P-3). `p_days` se conserva y se ignora: la etiqueta no caduca.
- `lead_history` **v2**: lee las entradas abiertas más lo que `lead_attend_outcomes` siga recibiendo (la pantalla vieja todavía escribe ahí), con etiqueta de salida, origen, monto, fecha y hora. La firma vieja se borró exacta.

**Cuando el lead vuelve a escribir** (§6): `chatwoot-label-webhook` llama a `returnHistoryLeadOnCustomerMessage` en cada mensaje entrante, sin bloquear la entrega. Decide con `newMessageBehavior(etiqueta de salida, inscrito)`: cita humana, venta exitosa o venta perdida **no se reabren** (lead extra); otra etiqueta con inscripción vigente vuelve al **Listado**; otra etiqueta sin inscripción vuelve a «Leads por atender» del mismo asesor (`gestion_humana`).

**`send_to_listado` saca la solicitud de calificación del estado `handoff`** (`lead_workflow_release_handoff`: `status = 'qualified'`, sube la revisión y quita las marcas de derivación del estado, la misma transición que hace el motor cuando el cliente retoma). Sin esto, `authorize_booking` sigue bloqueando la reserva aunque el lead ya esté en el Listado.

**Pruebas:** `leadWorkflowRules.test.mjs` (tabla de rutas, planes de efecto, revalidación, «a nombre de», parche de la fila), `leadWorkflowSql.test.mjs` (las dos migraciones en PGlite: base vacía, idempotencia, reparto, Historial, v4 y v2, permisos) y `leadWorkflowApiGuards.test.mjs` (CORS, listas de view-as, grants, `on conflict`, el webhook). Las tres se registran al final de `leadHistoryScope.test.mjs`.

### Pantallas de Conversaciones y Seguimiento (fases 5 y 6, construidas)

Código: `src/features/conversations/` (`ConversationsLayer`, `LeadConversationDialog`, `LeadWorkflowActionsPanel`, `LeadActionDialogs`, `AdvisorViewBand`, `OtherAdvisorAppointmentsPanel`), reglas en `src/domain/conversation/leadViewActions.ts` y `leadActionForms.ts` y `src/domain/lead/leadHistoryFilters.ts`. Qué botón sale lo decide `decideLeadWorkflowRoute` (la función del servidor), así que la pantalla nunca ofrece lo que el servidor rechazaría. Las tres vistas son de todos los roles; sin `view`, el administrador abre el Listado y el asesor su bandeja.

**Presentación (dueño, 2026-12-26; referencia: el HTML de flujo que entregó ese día)**
- **El canal es un logo**, nunca texto: WhatsApp, Facebook, Instagram, Telegram, TikTok y sitio web (`ChannelLogo`, `src/shared/ui/channel/`), con el nombre al pasar el mouse. El nombre sale de `getLeadChannelName` y `channelSlugFromName` (`src/domain/channels/leadChannel.ts`) lo convierte en el logo, así que nunca se contradicen. Integraciones → Canales usa los mismos logos.
- **Las mismas celdas en las cinco tablas** (`src/shared/ui/lead-table/LeadTableCells.tsx`): nombre con «ID 115 · teléfono» debajo (la columna «Numero» se fue), logo, «Ver historial de conversación» y «Abrir URL». Leads por atender y el Historial leen canal, URL y fechas del snapshot del dashboard (`describeLeadRow`), porque sus funciones SQL no los traen; la campaña, de la atribución del anuncio (abajo, «Filtros»).
- **Columnas:**

  | Tabla | Columnas |
  |---|---|
  | Listado | Nombre · Canal · Campaña · Producto · Estado · Historial · URL · Fecha de ingreso · Última interacción |
  | Leads por atender | Nombre · Canal · Campaña · Producto · Estado (con el motivo) · Ventana · Espera · Asesor (administradores) · Historial · URL · Fecha de ingreso · Última interacción |
  | Historial | Nombre · Canal · Campaña · Producto · Resultado · Fecha · Gestionado por (administradores) · Historial · URL |
  | Cola y Citas Agendadas | Nombre · Canal · Campaña · Producto · Historial · URL · Fecha de ingreso · Última interacción · Acciones |

  En Leads por atender, la prioridad es una franja de color al borde izquierdo de la fila (rojo alta, ámbar media), y «Qué hacer» pasó a la Ficha.
- **Un solo mapa de colores** (`src/shared/ui/lead-outcome/outcomeStyles.ts`): cita verde, venta verde intenso relleno, venta perdida rojo suave, desinteresado gris rosado, interesado violeta, solicita información azul, dudas y gestión humana ámbar. El mismo color en las etiquetas del Listado, el Resultado del Historial, la insignia de la Ficha y los botones.
- **Ficha del lead** (`LeadCardPanel`) por bloques: encabezado con el logo, el nombre y la etapa en color; «Qué hacer» (en Leads por atender, `describeLeadToAttend`); «Producto»; «Lo que respondió»; «Datos del cliente» en grilla, con «Falta», «Prefirió no darlo» y «No lo dio» distinguidos, y «Copiar datos»; y «Recorrido» plegable. En la pestaña «Ficha del lead» va a dos columnas; en la columna angosta de Seguimiento y Calidad, apilada.
- **Botones** (`LeadWorkflowActionsPanel`) en dos grupos con color y una línea de qué pasa: **«Cerrar la gestión»** (Resuelto; en el Historial, Registrar venta y Venta perdida) y **«Mover el lead»** (Enviar al Listado, Enviar a otro asesor, Regresar a Leads por atender). Las acciones y las reglas por rol no cambiaron.
- **Filtros: una sola barra** para el Listado, Leads por atender, el Historial y las dos tablas de Seguimiento (`LeadFilterBar`, `src/shared/ui/lead-filters/`, solo presentación; reglas puras en `src/domain/conversation/conversationListFilters.ts`, `filterBarChoices`). Cada vista guarda sus propios filtros y vuelve a la página 1 al cambiarlos.

  | Filtro | De dónde salen las opciones |
  |---|---|
  | Buscar | texto libre |
  | Canal | los logos de los canales que hay en esa vista, como botones que se encienden y apagan (solo si hay más de uno) |
  | Campaña | **solo la atribución del anuncio** (`lead_ad_attributions`, `META_ADS_Y_CAPI.md` §11), más «Sin campaña». Ya no se lee `campana`, `utm_campaign` ni `origen` |
  | Producto | primero el catálogo del negocio y los productos de las preguntas filtro (`organization_catalog_products`, a cualquier miembro), después lo que traen las filas; se compara con el mismo `foldProductValue` del reparto. Más «Sin producto» |
  | Etiqueta | **solo las que tienen las filas de esa sección**, con «tiene alguna / todas / solo estas». No va en Seguimiento, donde cada tabla ya es una etiqueta |

  **Se quitó «Estado»** (abierta, pendiente, pospuesta, resuelta: era el estado de Chatwoot y no servía). Lo propio de cada vista sigue en su sitio: «Sin respuesta» y «Sin etiqueta» en el Listado, «Ventana por cerrar» en Leads por atender, el resultado en el Historial.
- **Punto verde de no leídos, por persona.** En la fila (punto sobre el avatar y «N nuevos») y en la pestaña «Leads por atender», con cuántos leads tienen mensajes nuevos. Cuenta los mensajes del cliente (no privados) posteriores a la última vez que **esa persona** abrió la conversación: lo que leyó un asesor no le apaga el punto a otro. El `unread_count` de Chatwoot no sirve, porque todos los salientes llevan el único token del negocio. Tabla `public.lead_inbox_reads` (solo `service_role`), escrita por `mark_lead_read` al abrir (cuando terminan de cargar los mensajes) y al cerrar la conversación, **solo hasta el último mensaje que la ventana mostraba** (`p_read_up_to`, `latestShownMessageAt` en `src/domain/conversation/readMarker.ts`): lo que llega con la ventana abierta y no se pintó sigue sin leer. Si la persona cierra la ventana (o abre otra) antes de que termine de cargar, esa carga se descarta y no marca nada (`historyRequestRef`/`stopViewing` en `ConversationsLayer`). Una marca más vieja nunca retrocede. `leads_to_attend` v5 devuelve `unread_count`. La bandeja se recarga cuando el dashboard trae cambios, como mínimo cada 20 s y nunca con la pestaña oculta (`useLeadsToAttend`, por el incidente del 2026-12-01); la atribución de campañas, como mínimo cada 30 s (`useLeadAdCampaigns`).
- **Columna «Ventana»** (Leads por atender): cuánto queda para responderle sin plantilla, desde su último mensaje (`leads_to_attend` v5, `last_incoming_at` y `channel_type`). Verde con más de 6 h, ámbar con 6 h o menos, gris «Cerrada», «—» si el canal no tiene ventana. La regla de canales es la de Campañas (`src/domain/campaigns/channelWindows.ts`: WhatsApp, Instagram y Facebook 24 h, TikTok 48 h, Telegram no cierra, el widget no aplica), en `src/domain/lead/attendWindow.ts`. Dentro de la misma prioridad, la que cierra antes va primero; las cerradas, al final. La casilla «Ventana por cerrar» deja solo las ámbar.
- **«Enviar plantilla» con la ventana cerrada** (fase 9, 2026-12-26): en las tres ventanas de historial, el bloque ámbar del panel de atención ofrece enviarle al cliente una plantilla aprobada por Meta, con sus datos, la vista previa y el costo. Sale por `campaigns-api` como una campaña de un destinatario (`campaigns.origin = 'conversation'`), queda en Campañas → Historial y pasa el lead a «Activo». La pueden usar los roles que responden desde el panel, también el asesor; en prueba gratuita está bloqueada. Detalle en `docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md` §7 ter.
- **«Avisarle por correo» (decisión del dueño, 2026-12-26).** Al enviarle un lead a otra persona, la ventana trae la casilla «Avisarle por correo»: marcada, le llega un correo `TEAM-LEAD-ASSIGNED` **solo a quien lo recibe**; desmarcada, ninguno. Está en «Asignar a un asesor» (Listado), «Enviar a otro asesor» (Leads por atender e Historial), «Asignar» de la Cola de Seguimiento y el reparto al aprobar una ausencia (`RedistributeLeadsDialog`, «Avisarles por correo»: un correo por asesor con todos sus leads, hasta 15 listados). Si viene marcada o no lo decide **Ajustes → Notificaciones → «Aviso al asesor cuando le envían un lead»** (`organization_notification_settings.notify_advisor_on_assignment`, encendido por defecto; lo cambian el propietario y el administrador, y queda en Actividad como `set_advisor_assignment_notice`). Reglas:
  - **Nunca a uno mismo:** el asesor que pide un lead, o un administrador que se lo asigna a sí mismo, no recibe correo. El punto verde sale siempre.
  - **Una solicitud de un asesor no trae casilla:** al aprobarla, manda el ajuste del negocio.
  - **Qué dice:** quién lo envió («Un administrador» si no hay nombre), el cliente, el producto y la ventana de respuesta (`replyWindowLine`: «La ventana de WhatsApp cierra en 5 h…»; cerrada, plantilla en WhatsApp y esperar al cliente en Instagram o Facebook; nada en Telegram ni en el sitio web). El botón abre `leadsToAttendHref`. Nunca menciona Chatwoot.
  - **Un fallo del correo nunca deshace el envío del lead.** La respuesta trae `emailNotice` (`emailNotices` en el reparto) y quien envió ve «Le avisamos por correo» o «No pudimos avisarle por correo. El lead sí quedó en su bandeja.» (`src/domain/lead/leadAssignmentNotice.ts`). El resultado queda en Actividad (`aviso_por_correo` / `avisos_por_correo`): no hay tabla de entregas de correo, así que esa es la evidencia.
  - **Pruebas:** una conversación de prueba silenciosa (`simplia_prueba = silenciosa`) no avisa, y en el entorno de pruebas `guardOutgoingEmail` solo deja salir a la lista blanca.
  - **Código:** los datos salen de `public.lead_notice_context` (solo `service_role`, migración `20261226140000`), que también usa el recordatorio para su línea de la ventana. Correo en `_shared/lead-assigned-email.ts`, decisión y envío en `_shared/lead-assigned-notice.ts`, llamado desde `lead-workflow-api` (envío directo y al aprobar) y `lead-availability-api` (reparto: lee los leads antes de repartir y le avisa a cada nuevo dueño, nunca al que se va). Guardas: `advisorAssignmentNotice.test.mjs` y `advisorAssignmentNoticeSql.test.mjs`.

**Listado**
- Muestra todas las conversaciones del negocio, con el filtro «Sin etiqueta». La conversación es de **solo lectura**, con la Ficha del lead.
- El administrador cambia la etiqueta **solo entre la escalera** (`bienvenida`, `solicita_informacion`, `desinteresado`, `interesado`), y solo si el lead sigue en el Listado, o usa **«Asignar a un asesor»** (también a sí mismo, con `ResponsableSelect`): el lead pasa a `gestion_humana` en la bandeja de ese asesor.
- El asesor lo ve en solo lectura (sin caja de respuesta, «Seguimiento manual» ni etiquetas) y puede **«Pedir este lead»**, con aprobación. Revierte la decisión del 2026-12-01.

**Leads por atender**
- Entran `tiene_dudas` y `gestion_humana`, cada uno con su asesor. El administrador filtra con la banda **«Viendo los leads de: Operador 1»** (cada persona por su grupo, `PERFILES_DE_ASESOR_EN_LA_APP.md` §1 quater), que reemplaza a las pastillas.
- La ventana tiene dos subpestañas: **Conversación** (caja para escribir y «Seguimiento manual») y **Ficha del lead**. Muestra el estado Sin responder / Activo.
- **Acciones:**

  | Acción | Asesor | Administrador | Etiqueta |
  |---|---|---|---|
  | «Enviar al Listado» | «Enviado a aprobación» | directo | `solicita_informacion` |
  | «Enviar a otro asesor» | «Enviado a aprobación» | directo | `gestion_humana` |
  | «Resuelto» | directo, en su lead | directo | la que se elija |

- **«Resuelto»** pide elegir, con botones del color de cada resultado, `solicita_informacion`, `interesado`, `desinteresado` o `cita_agendada_humano`. Con la cita pide fecha, hora y responsable, validados con las reglas del servidor; el responsable viene prellenado con quien registra (o el dueño del lead si lo resuelve un administrador), es opcional para el asesor y nunca se manda vacío. Un resuelto directo con cita también manda el evento de Meta CAPI desde la pantalla, como antes; la venta la manda el servidor (abajo). Con `solicita_informacion` o `interesado` ofrece la casilla «Inscribir en el seguimiento automático» (fase 9, §5 «Fase 9»).
- **«A nombre de»:** la pantalla no pregunta. La banda de Simplia ya trae al Propietario elegido; solo si el servidor responde `acting_for_required` (un negocio sin administradores) aparece `ActingForMemberSelect`; un administrador del negocio nunca lo ve. `invokeAuthenticatedFunction` ahora lanza `EdgeFunctionError`, que conserva `code` y `status`.

**Historial**
- Lo que cerró una persona, filtrable por etiqueta de salida (`cita_agendada_humano`, `venta_exitosa`, `venta_perdida`, las tres resueltas, migrado y enviado al historial), con monto y fecha cuando los hay.
- La ventana no tiene caja para escribir, ni cambio de estado, ni «Seguimiento manual». Tiene la Ficha y **«Regresar a Leads por atender»** con doble confirmación.
- Solo con `cita_agendada_humano`: **«Registrar venta»** (monto y fecha), **«Venta perdida»** y **«Enviar a otro asesor»** (aprobación para el asesor).
- **«Consultar citas agendadas de otro asesor»** (solo asesores) busca por nombre, celular, ID o fecha con al menos 3 caracteres y devuelve como mucho 20; su única acción es **«Pedir este lead»**. Para esto la fase 5 agrega la función `public.search_human_appointments` (migración `20261216125000`), porque `lead_history` entrega a un asesor solo lo suyo y ninguna acción de la fase 4 buscaba.
- La Ficha enlaza al lead anterior del mismo contacto (`lead_previous_lead`); a un asesor le sale como botón solo si ese lead es suyo.

**Se quitó lo reemplazado:** `LeadAttendActionsPanel` («Cita agendada / Venta exitosa / Enviar al historial» como acciones directas), `AdvisorSwitcher` (las pastillas), y las ventanas de cita y venta del Listado (`assign_lead_to_member` y `send_lead_to_history` siguen en SQL, pero la app ya no las llama).

**Seguimiento → Cola de Trabajo Diaria** (construido, fase 6)
- Entra solo `seguimiento_humano`, sin reparto. Columnas: nombre (con ID y teléfono), canal (logo), **campaña** (`campana` → `utm_campaign` → `origen`, el mismo orden del Listado; «Sin campaña» si no hay), producto, historial de mensajes, URL, fecha de ingreso, última interacción y, al final, acciones. «Número» ya no es columna. Seguimiento ya no tiene «Importar leads» ni «Registrar venta manual» (viven en el Listado).
- **El asesor** pide «Solicitar seguimiento del lead» (`request_follow_up`, con aprobación): el botón pasa a «Enviado a aprobación», también al recargar (`usePendingFollowupApprovals` lee sus solicitudes pendientes de la categoría `cola`).
- **El administrador** usa «Enviar a mi bandeja» (`send_to_my_tray`) o «Asignar seguimiento» (`assign_follow_up`, con `ResponsableSelect`).
- Cualquiera de las dos termina en Leads por atender con `gestion_humana`.
- Ya no tiene «Cambiar estado» ni «Cita agendada»: una cita humana se registra con «Resuelto» en Leads por atender.

**Seguimiento → Citas Agendadas** (construido, fase 6)
- Entra solo `cita_agendada`: `humanSalesQueueTags` es `["cita_agendada"]` en `DEFAULT_TAG_CONFIG`. La cita de una persona (`cita_agendada_humano`) vive en el Historial y sigue contando en el embudo por `appointmentTags`.
- Las columnas son las de la Cola. «Completada» y «No se presentó» siguen como estaban.
- «Resultado de la venta» abre una ventana con «Venta exitosa» (monto y fecha → `register_sale`) y «Venta perdida» (motivo opcional → `mark_sale_lost`). El desplegable de responsable solo lo ve el administrador; vacío no se manda.
- El asesor lo pide con aprobación (`sale_won` / `sale_lost`). Al aprobarse, el lead pasa a su Historial; con venta exitosa, además, se resuelve la conversación.
- **Meta CAPI (2026-12-24):** la venta la manda `lead-workflow-api`, no la pantalla: al registrarla directo y **al aprobarla** (`decide_approval`), con el monto y la fecha de esa venta (`_shared/meta-capi-sale.ts`). La respuesta trae `metaSale` y Seguimiento, Conversaciones y Aprobaciones muestran el aviso (`announceMetaSale`). Nunca deshace la venta. Detalle: [`META_ADS_Y_CAPI.md`](../integraciones/META_ADS_Y_CAPI.md) §4ter.

**Simplia en «Entrar como administrador»:** sobre un lead sin dueño, el servidor responde 409 `acting_for_required`. La pantalla abre `ActingForRequiredDialog` (el mismo `ActingForMemberSelect` de la banda) y repite la acción en cuanto elige miembro. Reconoce el error por `code` o, mientras `invokeAuthenticatedFunction` solo conserve el mensaje, por el texto fijo de `_shared/lead-actor.ts`.

**«Responsable» en los formularios de cita y venta** (`WorkflowField`): es un desplegable de personas del equipo (`ResponsableSelect`, cada persona por su grupo, administradores primero) en lugar de texto libre. En `responsable` se guarda el grupo («Operador 1»; sin grupo, el nombre); lo guardado antes con el nombre se sigue reconociendo. El formulario de venta manual (`ManualSaleDialog`) y su carga masiva también lo exigen desde la fase 7.

Guarda: `tests/features/followupBandejas.test.mjs` (registrada al final de `followupModel.test.mjs`).

**«A nombre de»**
- Lo que hace un administrador sobre el lead de un asesor **cuenta para ese asesor**: `credited` es el dueño y `actor` es quien pulsó.
- Simplia actúa como el administrador elegido en la banda (el Propietario de entrada) para acciones sin dueño. Sobre un lead con dueño actúa como ese dueño.
- Se amplía `_shared/lead-actor.ts`.

**Importar leads y Venta manual** (fase 7, construido; `src/features/import/`, `src/features/manual-sale/`, reglas en `src/domain/lead/leadBulkRules.ts` ↔ `supabase/functions/_shared/lead-bulk-rules.ts`, copia exacta con prueba de paridad)
- **Dónde están:** una sola vez, en la cabecera del **Listado de conversaciones**: **«Importar leads»** (`LeadImportDialog`) y **«Registrar venta manual»** (`ManualSaleDialog`). Ya no se repiten en Leads por atender, en el Historial ni en Seguimiento (dueño, 2026-12-26: «eso se repite»).
- **Quién:** solo los administradores de leads y Simplia en view-as (`canRegisterLeadWork`). El asesor ve los dos botones **con candado** y la línea «Solo un administrador puede importar leads o registrar una venta manual. Si lo necesitas, pídeselo a uno.» (`LockedLeadWorkActions`, `showsLockedLeadWork`): sabe que existen, pero no abren nada. Marketing y el lector no ven nada. El servidor lo cumple igual: `lead-workflow-api` responde 403 con el mismo texto, y `cw.save_manual_sale_v2` solo la ejecuta `service_role` (migración `20261226120000`; antes cualquier sesión del negocio podía llamarla directo y saltarse la regla). El «Registrar venta» del Historial, en una cita del propio asesor, no cambia. **«Importar leads» salió de Reportes** y el asistente de columnas (`LeadImportWizard` y todo su código) se borró.
- **Cómo se guarda:** un administrador (y Simplia en view-as) guarda al momento, en tandas de 25 filas (`DIRECT_BULK_CHUNK_SIZE`). No existe camino de aprobación: el asesor no llega a estas pantallas y el servidor le responde 403. Si el servidor respondiera algo que no sea `direct`, las filas quedan como error («El servidor no guardó esta tanda.»), nunca como «enviadas a aprobación» (`leadBulkRules.test.mjs`).
- **Importar leads:** cada lead pide **nombre, canal** (desplegable: Instagram, Facebook, WhatsApp, Telegram, Sitio web, TikTok), **asesor** (en «Un lead», `ResponsableSelect` con las personas del equipo; en la carga masiva no va en el archivo: lo pone el reparto elegido antes de subirlo, abajo), **última interacción** y **teléfono o correo** (al menos uno; una fila sin ninguno se descarta y se dice por qué). Opcionales: cédula/RUC y resumen del historial. El **código de país** completa los teléfonos locales: arranca con el del WhatsApp del negocio (como Campañas) y se puede cambiar; sin él, el teléfono se pide con «+». Ninguna regla de país vive en el código (`normalizePhoneE164`).
- **Carga masiva, en tres pasos** (decisión del dueño, 2026-12-29: «primero se escoge hacia qué asesor… y de ahí… te descargas la plantilla», `LeadImportBulkPanel`):
  1. **¿A quién van estos leads?** **A un asesor** (`ResponsableSelect`), **repartir entre el equipo** o **por producto** (el catálogo del negocio). Repartir es **parejo, como el asistente** con un lead sin producto: entre los generalistas (sin productos; si no hay ninguno, entre todos), cada lead va a quien tiene menor `(abiertos + asignados en esta carga + 1) / peso` y, si empatan, al azar entre los empatados (`importDistributionGroup` y `planImportDistribution`, `src/domain/assignment/importDistribution.ts`; la comparación con la escalera del asistente, en `REPARTO_DE_LEADS_POR_PRODUCTO.md` §3 ter). El turno no cuenta. Los candidatos los da `lead-availability-api` → `import_pool` (`public.lead_import_distribution_pool`, migración `20261229190000`, solo `service_role`, con el `grant` y la comprobación del rol en el cuerpo, como toda RPC interna): los mismos de `assign_lead_to_advisor` (activos, disponibles, con rol de asesor o con productos), con su peso y sus leads abiertos; por producto, solo quienes lo tienen, comparado sin mayúsculas ni espacios. La pantalla dice entre quiénes se reparte y cuántos abiertos tiene cada uno. **Sin nadie disponible con ese producto no deja importar** y lo dice («Nadie del equipo disponible tiene este producto…»).
  2. **Descarga la plantilla y llénala** (abajo).
  3. **Sube el archivo:** las filas con error con su motivo, el reparto exacto («Se repartirán así: Operador 1: 17 · Operador 2: 16») y una confirmación con lo mismo. **El equipo se vuelve a leer al leer cada archivo y al terminar cada carga** (Codex, PR #187: «Subir otro archivo» repartía con los leads abiertos de la consulta anterior y podía elegir a alguien que ya estaba «No disponible»); mientras se lee, no se reparte ni se importa. El plan se calcula una vez y es el que se manda: el navegador envía cada fila con su asesor, como «Un lead», y **el servidor no cambió su forma de importar**: valida que cada asesor sea un miembro activo. Por producto, cada lead **nuevo** queda con ese producto (`producto` del contacto y `lead_assignments.product_value`, `lead-bulk-executor.ts`); uno que ya existía conserva el suyo. Un lead que ya tenía asesor no se mueve (`decideImportMove`), así que el aviso final cuenta lo que de verdad recibió cada uno.
- **La plantilla** (`leadImportTemplate.ts`, columnas en `LEAD_IMPORT_TEMPLATE_COLUMNS`): **sin «Asesor» ni hoja «Equipo»**. La hoja «Leads» trae arriba una línea con qué hacer, los títulos y una fila de ejemplo cuyo nombre empieza con «EJEMPLO (no se importa)»: el lector la salta, así que se puede dejar. La hoja «Cómo llenarla» trae los pasos y, por cada columna, si es obligatoria, qué escribir, un ejemplo y el error que evita: el teléfono vale con o sin el 0 del inicio y con o sin el código del país (los espacios y guiones se quitan solos; sin código se usa el de la pantalla), la fecha es una fecha de Excel o AAAA-MM-DD escrita a mano (nunca «ayer»), el canal se escribe tal cual de la lista, y el asesor no se escribe. Un archivo de la plantilla vieja, con columna «Asesor», se lee igual: esa columna se ignora y la vista previa lo avisa. Guarda: `leadImportTemplate.test.mjs`.
- **Lo que se cargó se lee** (2026-12-29: el dueño importó «Test importación» con su resumen y la ventana del historial salía vacía): las tres ventanas de historial (Conversaciones, Seguimiento y Calidad) muestran `ImportedLeadPanel` (`src/shared/ui/lead-card/`) con nombre, celular, correo, cédula, canal, asesor, producto, última interacción y el **resumen completo**, y «Copiar datos». Un lead que todavía no escribe por su canal no tiene mensajes: en su lugar se ve «Este lead se importó el {fecha} y todavía no escribe por su canal. Esto es lo que se cargó». Si ya escribió y se unió con su conversación real (abajo), el panel va junto a la ficha con el resumen que trajo. Se reconoce con `importedLeadDetails` (`src/domain/lead/importedLead.ts`): la marca `source_system = lead_import` del lead sintético o, en la conversación real unida, la marca `origen_importacion = lead_import` que deja la unión (desde el 2026-12-30; Codex, PR #188: sin ella, una importación sin resumen dejaba de reconocerse al unirse) y, en las uniones de antes, `resumen_historial`. Un id negativo solo no basta, porque la venta manual también lo tiene. Guardas: `importedLead.test.mjs` e `importedLeadPanel.test.mjs`.
- **Cruce con lo que ya existe** (`matchExistingLead`): **primero por teléfono** (los últimos 8 dígitos acotan la consulta en la base, `public.lead_workflow_match_candidates`, y la función confirma el número completo) y **después por correo**. Con varios del mismo teléfono gana la conversación más reciente. Lo que se hace según dónde estaba (`decideImportMove`): del Listado o de la Cola **pasa** a Leads por atender del asesor elegido; ya en Leads por atender **sin dueño** se le da al asesor; **con dueño no se le quita** a nadie; en Citas Agendadas, o en el Historial con cita, venta o venta perdida, **no se toca** (reabrirlo movería los KPI); en el Historial sin resolver, **regresa**. Un lead que no existía se crea **sintético** (id negativo determinista, igual que la venta manual; `cw.reconcile_conversation_inventory` ya salta los ids ≤ 0) con la etiqueta `gestion_humana` y asignación del administrador (`lead_workflow_assign`). Todo cambio de un lead real va por `planLeadEffect('send_to_advisor')` y `executeLeadPlan`, nunca con etiquetas escritas a mano.
- **Idempotente:** repetir el archivo no duplica (la identidad es `lead_import:phone:<e164>` o `lead_import:email:<correo>`; una fila repetida dentro del mismo archivo se queda con la primera). Aprobar dos veces tampoco: `decide_approval` reclama la solicitud con una actualización condicional (`pending → approved`, una sola vez), ejecuta, y si algo **técnico** falló en alguna fila la **devuelve a `pending`** (502 «No se pudieron guardar todas las filas»); repetirla es seguro porque cada fila cae sobre su misma conversación.
- **Venta manual:** el **responsable es obligatorio y del equipo**: desplegable en el formulario (prellenado con quien registra; en view-as, el miembro elegido) y columna obligatoria **«Responsable»** en la plantilla de Excel (grupo, nombre, correo o «grupo · nombre · correo»; dos personas con el mismo nombre piden el correo). `validateManualSaleRow(values, members)` sigue siendo la única fuente de validación del formulario y de cada fila del lote; sus reglas son las de `validateManualSaleInput` (la copia del servidor). Quien no está en el equipo no se crea desde aquí: se invita primero. La venta ya **no la escribe el navegador**: va por `lead-workflow-api`, que llama a `cw.save_manual_sale_v2` con el responsable como persona a la que se le cuenta, guarda `sale_origin` (también en la carga masiva: el barrido de Meta ya usa el origen real y no el de por defecto) y abre la entrada del **Historial del responsable** con `venta_exitosa`.
- **Meta CAPI (2026-12-24):** cada venta manual guardada sale a Meta desde el servidor, directa o al aprobarla, una o por Excel: una llamada por tanda de 100, nunca una por fila. El navegador ya no manda nada; la carga masiva da un solo aviso con todas sus tandas (`mergeMetaSaleOutcomes`). Detalle: [`META_ADS_Y_CAPI.md`](../integraciones/META_ADS_Y_CAPI.md) §4ter.
- **Aprobaciones:** las pestañas «Venta manual» e «Importar leads» muestran cuántas filas trae la carga, el total (ventas), las personas elegidas, las primeras 10 filas («Ver las filas») y, ya decidida, el **resultado** («2 nuevas, 1 sin cambios…») con hasta 5 filas que no se guardaron (`describeBulkRow`, `describeBulkResult`, `describeBulkProblems`). Quien decide ve la carga entera como la dejó el asesor: no se puede editar, solo aprobar o rechazar. Desde el 2026-12-26 un asesor ya no crea estas solicitudes; las que quedaron pendientes de antes se siguen decidiendo igual. `revalidateApproval` da por válidas estas dos categorías (no dependen del estado de un lead).
- **El detalle que no se guarda:** la solicitud conserva las filas tal como las validó el servidor (teléfono y correo del cliente incluidos) porque sin ellas no se puede ejecutar la aprobación. Es evidencia de gestión: no se purga por antigüedad, igual que el resto de `lead_approval_requests`.
- **Límites y hallazgos negativos:**
  - **Listas desplegables en el Excel: no se pueden.** La edición comunitaria de SheetJS (`xlsx` 0.20.3) no escribe validación de datos (solo la menciona un comentario del código). La plantilla de la venta manual trae las hojas **«Equipo»** (personas y cómo se escriben) e **«Instrucciones»** (canales y orígenes válidos); la de importar leads, **«Cómo llenarla»** y la fila de EJEMPLO, sin equipo (el asesor se elige en la pantalla). En las dos la validación ocurre al subir el archivo, fila por fila, con el motivo de cada descarte. Tampoco escribe estilos (negritas, colores): la línea de qué hacer de la hoja «Leads» va combinada a lo ancho, que sí se escribe.
  - **Un lead importado que después escribe por Chatwoot se une con su conversación real** (2026-12-21, aplicado en pruebas: migración `20261221170000_lead_import_merge.sql` y `chatwoot-label-webhook`). Antes Chatwoot abría su conversación (id positivo) sin saber de la importación y el lead aparecía dos veces: la sintética en Leads por atender del asesor y la real en el Listado. Ahora el webhook, después de guardar la conversación real y solo con eventos que pueden traer el dato (`conversation_created`, `conversation_updated`, `contact_updated` o un mensaje entrante), cruza su teléfono y, si no, su correo (los de Chatwoot y los que capturó el asistente, `celular`/`correo`) con las importaciones que siguen sintéticas (`public.lead_import_merge_candidates`: ids negativos y `source_system = 'lead_import'`). Con coincidencia (`_shared/lead-import-merge.ts`, `mergeImportedLead`): (1) la conversación real recibe lo mismo que un lead existente al importar —`planLeadEffect('send_to_advisor')`: `gestion_humana`, el asesor y la asignación— más la marca `origen_importacion` y lo que trajo el Excel (`resumen_historial`, `ultima_interaccion`, `cedula` y, de una carga «por producto», el `producto` si la real no tiene uno, también en su `product_value`: la candidata lo devuelve desde la migración `20261229191000`, Codex en el PR #187). Si el asesor de la importación ya no está activo, el reparto automático recibe el producto del lead (el de la real o, sin él, el importado) y elige entre quienes lo tienen, como el asistente (`productHint`); (2) solo entonces se retira la sintética (`public.lead_import_retire_synthetic`: su asignación, sus eventos por cascada y su contacto), así el lead queda una sola vez. Todo es idempotente: si algo falla antes del paso 2 no se pierde nada y el siguiente evento de esa conversación lo reintenta. **Reglas:** a una conversación real que ya tiene dueño o cita no se le quita ni se le mueve, y la sintética se retira igual; una importación que ya está en el Historial (cita, venta) no se toca y la conversación nueva entra como lead nuevo; un asesor que ya no está activo no recibe el lead (se reparte con la escalera de siempre); **la venta manual no se une**: también es sintética, pero es una venta cerrada en el Historial de su responsable. El asistente no se silencia por esto, igual que al mover un lead existente. **Límites:** sin teléfono ni correo en la conversación real (Telegram, Instagram o un widget sin formulario) no hay con qué cruzar hasta que el asistente capture uno, y el siguiente evento lo une; si el webhook se perdió, el siguiente mensaje o actualización del contacto la une. Guardas: `leadImportMerge.test.mjs` (orquestación sobre puertos falsos y el enganche del webhook) y `leadImportMergeSql.test.mjs` (las dos funciones en PGlite). En producción desde el 2026-12-29 (migración `20261221170000` y `chatwoot-label-webhook`, sin `verify_jwt`).
  - `can_access_organization_data` depende de `auth.uid()` y deja fuera a `service_role`: por eso `cw.save_manual_sale_v2` se recrea con un solo cambio (`coalesce(auth.role(), '') = 'service_role' or …`). Sin eso, la venta de un asesor aprobada después fallaba con «No tienes acceso a este negocio».
  - `public.lead_history` unía el nombre y el contacto solo para ids positivos: la venta manual (id negativo) salía **sin nombre** en el Historial del responsable. La migración acepta ids negativos.
  - **Las acciones sobre un lead importado funcionan sin Chatwoot** (Codex, PR #180): «Resuelto», «Enviar a un asesor», la venta y aprobar sus solicitudes respondían 400, porque `lead-workflow-api` exigía un id de Chatwoot y el ejecutor leía y escribía allá. Ahora `LEAD_CONVERSATION` acepta el id negativo y el ejecutor (`isImportedLeadId`, `lead-workflow-executor.ts`) lee su estado de su fila de `cw.conversations_current_v2`, no llama a Chatwoot y deja ahí la etiqueta y el estado; el Historial y la asignación se escriben igual. Como esa fila es su única copia (no hay webhook que la arregle), si no se puede escribir la acción falla para reintentarla, y al leerlo de nuevo se repara: su entrada del Historial manda sobre `en_historial` en las dos direcciones (con entrada abierta la fila se marca; sin ella, por ejemplo al reimportarlo, se desmarca). El seguimiento automático no aplica: sin chat, su elegibilidad sale «no se puede inscribir». Prueba: `importedLeadWorkflow.test.mjs`.
- Guardas: `leadBulkRules.test.mjs` (paridad de las dos copias, orígenes de venta = los de Meta CAPI, responsable, canal, cruce teléfono → correo, tandas y quién pide aprobación), `leadBulkExecutor.test.mjs` (puertos falsos: creada, actualizada, movida, sin cambios, inválida y error; idempotencia), `leadBulkApiGuards.test.mjs` (acciones, `decide_approval`, el navegador sin `supabase.from`, los botones en Conversaciones, la migración) y `leadBulkSql.test.mjs` (la migración en PGlite, que el cruce use los últimos 8 dígitos y que el Historial muestre el nombre de una venta manual). Las cuatro se registran al final de `leadHistoryScope.test.mjs`.

**Módulo «Aprobaciones»** (fase 8, construido; `src/features/approvals/`, ruta `/aprobaciones`)
- **Quién lo ve:** los administradores de leads (Propietario, Administrador y Administrador de proyecto, `isLeadAdminRole`) y Simplia en «Entrar como administrador». Va en la barra lateral **justo después del Dashboard** (`Dashboard, Aprobaciones, Ayuda, Ajustes, Asistente de Ventas, Integraciones, Campañas`), con el contador de pendientes (`approval_counts`: se refresca cada 2 minutos y nunca con la pestaña oculta). El asesor no lo ve: no hay enlace y la ruta (`ProtectedRoute`) lo manda al Dashboard. El Administrador de proyecto lo ve aunque no tenga Integraciones ni Campañas.
- **Una pestaña por categoría** (`?tab=listado|leads_por_atender|historial|cola|citas_agendadas|venta_manual|importar_leads|disponibilidad`), cada una con su contador y un filtro **Pendientes / Todas** (`?estado=todas`). Cada fila trae el lead (nombre, contacto y «Ver conversación», que abre `/?tab=chats&view=…&conversation=<id>` dentro de la app, nunca Chatwoot), quién pide, qué pide (frase por tipo, `describeApprovalRequest`), la fecha y **Aprobar / Rechazar** con un motivo opcional. Lo ya decidido muestra su estado, quién lo decidió y el motivo; **«Ya no aplica»** sale con el porqué que dio la revalidación del servidor.
- **Paginación contra el servidor** (`docs/architecture/PAGINACION_DE_LISTAS.md`): `list_approvals` con `limit = 20` y `offset`, y `buildApprovalsPageState` arma el mismo estado que `buildWindowedListState` para `TablePaginationControls`. Cambiar de pestaña o de filtro vuelve a la página 1. Las pestañas «Venta manual» e «Importar leads» muestran el detalle de cada carga (fase 7, abajo).
- **«Disponibilidad» no pasa por `decide_approval`** (devolvería «Ya no aplica»): aprobar exige repartir los «Leads por atender» del asesor, así que la pestaña lista `lead-availability-api` → `list_pending` y abre `RedistributeLeadsDialog` (aprobar, repartir o rechazar), igual que el aviso de Conversaciones. No se pagina (una solicitud abierta por asesor) y no tiene vista «Todas»: lo ya resuelto queda en Ajustes → Actividad.
- **Sin correo.** Las solicitudes de apagarse **dejan de enviar el correo `TEAM-AVAILABILITY-REQUEST`**: se borraron `notifyManagers` de `lead-availability-api` y la plantilla `_shared/availability-request-email.ts`. El aviso es la pestaña y el contador. (La plantilla nunca llegó al catálogo `docs/email/email-catalog.json`, así que no hay ficha que retirar.)
- **Simplia en view-as decide a nombre del administrador elegido en la banda** (2026-12-27, TXT: «Registrar aprobaciones … a nombre de»). `decide_approval` resuelve con `decideActor(null)`: `decided_by` = ese administrador, `decided_actor_user_id` = Simplia (solo para auditoría; se limpia si la ejecución falla y la solicitud vuelve a `pending`), y Actividad dice «Simplia, en nombre de Propietario». Sin encabezado válido, 409 `acting_for_required`; un asesor, 403. Lo que se aprueba sigue contando para quien lo pidió. La página lo explica con una nota para Simplia que nombra al administrador elegido. `lead-workflow-api` está en `ADMIN_VIEW_EDGE_FUNCTIONS` y en `ACTING_FOR_EDGE_FUNCTIONS`.
- Cada solicitud se **revalida** al aprobarla (`decide_approval`, §5 «Backend»). Solo una solicitud pendiente por lead y tipo. Tabla `lead_approval_requests`: evidencia, nunca se purga por edad.
- **Aviso de disponibilidad en Conversaciones:** `AvailabilityRequestsBanner.tsx` ya no lista ni reparte nada: es una línea («N asesores pidieron dejar de recibir leads») con el botón «Revisar en Aprobaciones», que lleva a `/aprobaciones?tab=disponibilidad`. La solicitud se decide en un solo sitio.
- Guarda: `tests/features/approvalsModule.test.mjs` (registrada al final de `actingForHeaderScope.test.mjs`).

**«Qué llega aquí» en cada lista** (decisión del dueño, 2026-12-22: «no se sabe el listado, qué va a llegar ahí»)
- Una sola fuente de textos: `src/domain/lead/inboxDescriptions.ts`. Cada pestaña de Aprobaciones muestra, bajo las pestañas, un recuadro «Qué llega aquí» (`approvalCategoryDescription`), con una introducción arriba (`APPROVALS_INTRO`: aquí llega solo lo que pide un asesor; lo que hace un administrador se aplica al momento y queda en Actividad). Las tres vistas de Conversaciones (`conversationsViewDescription`, con un texto para quien ve todo y otro para el asesor) y las tres secciones de Seguimiento (`followupSectionDescription`) leen la misma fuente.
- Cada texto describe la regla viva: `APPROVAL_CATEGORY_OF_TYPE` y `decideLeadWorkflowRoute`, `leads_to_attend` v4 (fuera de horario y fallas del modelo ya no entran) y §6 (una cita o una venta del Historial no se reabren). **Si cambia una de esas reglas, cambia el texto.**
- Guarda: `tests/features/inboxDescriptions.test.mjs`: toda categoría de `APPROVAL_CATEGORIES` y toda vista de `CONVERSATIONS_VIEWS` tienen texto, ninguno dice «Chatwoot», «bot» ni un nombre técnico de etiqueta, y las pantallas lo leen de la fuente única.

### Fase 9: reingreso, campañas de asesor y seguimiento desde el Historial (construida)

**Reingreso (§6).** Todo vive en `returnHistoryLeadOnCustomerMessage` (`_shared/lead-workflow-executor.ts`) y en las reglas puras `newMessageBehavior` y `planReturnToListado`. Si el lead salió con una de las tres etiquetas que resuelven y su espejo de Chatwoot nunca se escribió (`chatwoot_synced_at` nulo: una entrada migrada), el mensaje también lo refleja (etiqueta, `en_historial`, conversación resuelta) antes de dejar que Chatwoot abra el lead extra: sin eso, la conversación vieja seguía abierta y el lead extra no nacía. El enlace al lead anterior ya existía (`previous_conversation_id` y `lead_previous_lead()`, que la Ficha de `LeadConversationDialog` pinta).

**Campañas de asesor.** Una campaña (`/campanas`, WhatsApp o correo) puede ser **para un asesor**: quien la arma elige a la persona en la sección «Respuestas» del editor (`CampaignAdvisorField`; solo propietario y administrador entran a `campaigns-api`).
- **Dónde se guarda:** `campaigns.advisor_user_id` (FK a `auth.users`, `on delete set null`; nulo = campaña normal). `campaigns-api` exige que sea miembro activo del negocio (`readCampaignAdvisor`); mandar `null` la vuelve normal.
- **Cómo llega la respuesta:** `reconcile_campaign_replies` (que ya cruzaba por conversación o celular) ahora cruza también por el **correo** del contacto —una campaña de correo no guarda celular— y deja la fila de `campaign_recipients` en `advisor_route_state = 'pending'` si la campaña tiene asesor. `campaign-dispatch-worker` llama después a `routeCampaignAdvisorReplies` (`_shared/campaign-advisor-routing.ts`), que reclama la cola (`claim_campaign_advisor_routes`, `for update skip locked`, un reclamo de 15 min sin cerrar se reofrece), lee el lead vivo y aplica `decideCampaignReplyRoute`: **asigna** solo si el lead es libre (`planCampaignReplyAssignment`: `gestion_humana`, `assigned_by = 'admin'`, conserva `tiene_dudas`); **no toca** lo que ya está en el Historial (§6 manda), una cita que agendó el asistente ni un lead con otro asesor. Cada fila termina en `routed` o `skipped` con su motivo (`advisor_route_outcome`), y tras 5 intentos fallidos queda `failed`.
- **El administrador sigue viéndolo todo:** no se agrega ningún filtro. El lead cae en «Leads por atender» del asesor, que el administrador ya ve con sus pastillas.
- **Límite de la campaña de correo:** la app no lee el buzón del negocio. Solo se detecta la respuesta si llega a un inbox de Chatwoot con el mismo correo del contacto; el editor lo avisa.

**Seguimiento automático desde el Historial** (`public.followup_enrollments`, migración `20261217210000`). Un lead del Historial con `solicita_informacion` o `interesado` se puede inscribir desde la casilla de «Resuelto» o desde el botón «Inscribir en el seguimiento automático» de su ventana.
- **Elegibilidad** (`_shared/followup-enrollment-rules.ts`, `evaluateFollowupEligibility`; el servidor manda el resultado ya armado, la pantalla solo lo pinta en `FollowupEligibilityNotice`). Dice **siempre** por qué sí o por qué no: etiqueta (desinteresado, cita o venta no se inscriben), campaña apagada, canal sin soporte (sitio web), asistente apagado en el canal, sin mensaje del cliente, campaña encendida después de su último mensaje, ventana del canal cerrada (`channelWindows.ts` ↔ `campaign_channel_*`; el seguimiento corta además a las 24 h) y los dos recordatorios por separado: ya enviado (nunca se repite; si ya salieron los dos, no se puede volver a inscribir), vencido, que no cabe en la ventana (`window_closes`) o sin texto. Si solo cabe uno, lo dice. Si cabe alguno, dice hasta cuándo vuelve al Listado si responde.
- **Qué guarda:** una fila por inscripción (`active` / `replied` / `cancelled` / `expired`), con la etiqueta de salida, el último mensaje del cliente, `expires_at` y la explicación que se le mostró (`eligibility`). Una sola `active` por lead (índice único parcial; el `on conflict` lleva su predicado). Un disparador sobre `lead_history_entries.returned_at` la cierra: `replied` si volvió por mensaje del cliente, `cancelled` si lo regresó una persona, `expired` si ya vencía. Es evidencia (clase D bis de `RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`, nunca por antigüedad), con RLS, sin permisos para `anon`/`authenticated`, y se lee solo por `lead-workflow-api`.
- **Cuando responde:** con inscripción vigente vuelve al **Listado** con su etiqueta (`planReturnToListado`) y el asistente lo retoma; sin ella, a «Leads por atender» (§6).
- **El envío desde el Historial: encendido en los dos entornos** (en pruebas desde el 2026-12-23; en producción desde el 2026-12-29, migración `20261229170000`). Son tres piezas y **solo la llave tiene efecto**:
  1. la migración `20261221180000_followup_delivery_from_history.sql`: el reclamo también toma las inscripciones `active` (último mensaje del cliente de `cw.messages_v2`, solo `step_1` y `step_2`, nunca el traspaso) y devuelve `enrolled`;
  2. «Lead Still Eligible?» en el generador del flujo, que deja pasar `en_historial` solo con `enrolled = true`;
  3. `billing_settings.followup_enrollment.delivery_enabled`, que habilita el botón y deja que el reclamo tome inscripciones.

  **En pruebas** las tres están vivas: el reclamo trae `enrolled` (comprobado dentro de `begin … rollback`), el flujo `BfQRVzHHHIgcBdvi` coincide con el generador nodo por nodo, `verify:n8n -- --env=pruebas` está en verde y la llave está en `true`. Ese flujo está **encendido desde el 2026-12-25**; el único negocio de pruebas con seguimiento automático es Prodeseg Test. Procedimiento, humo sin modelo y marcha atrás: `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` «Encendido». No es el flujo «Simplia Waitlist».
- **Copia de negocios a pruebas:** `followup_enrollments` se omite en `TABLE_PLAN` (registro de gestión de clientes reales).
- **Pruebas:** `leadReentryAndFollowup.test.mjs` (reglas puras, elegibilidad, paridad de ventanas con `channelWindows.ts`, pantalla y guardas de fuente), `followupEnrollmentsSql.test.mjs` y `campaignAdvisorRoutingSql.test.mjs` (las dos migraciones en PGlite: base vacía, idempotencia, disparador, cola, permisos). Las tres se registran al final de `leadHistoryScope.test.mjs`.

## 6. Cuando el lead vuelve a escribir

`chatwoot-label-webhook` lo decide en cada mensaje entrante (`returnHistoryLeadOnCustomerMessage`, sin bloquear la entrega), según la etiqueta con la que el lead salió del Historial:

- **Con `cita_agendada_humano`, `venta_exitosa` o `venta_perdida`: lead extra.** La conversación está **resuelta** y NO se reabre, esté o no inscrito en el seguimiento. Chatwoot abre una conversación nueva, el **lead extra**, que empieza en el Listado con el asistente. La memoria del asistente es por conversación, así que el lead anterior y sus KPI no se tocan. La Ficha enlaza al lead anterior (`lead_previous_lead()`, por contacto). Si la entrada del Historial nunca se reflejó en Chatwoot (venía de la migración), el mensaje la refleja y resuelve la conversación primero.
  - Esto funciona porque ningún inbox tiene `lock_to_single_conversation`, que reabriría la conversación resuelta. El ensayo del catálogo lo revisa en cada negocio (§4).
- **Con otra etiqueta, inscrito en el seguimiento automático, y responde:** vuelve al **Listado** con su etiqueta, sin dueño y con «Seguimiento manual» apagado, y el asistente lo retoma. La inscripción queda `replied`.
- **Con otra etiqueta y sin inscripción:** vuelve a «Leads por atender» del mismo asesor, con `gestion_humana`.

## 7. Datos existentes

- **Una sola etiqueta:** `node scripts/migrate_single_label_2026-12-08.mjs`, con ensayo por defecto. Decide con la misma política (`ensure`) sobre las etiquetas vivas.
  - Ensayo del 2026-12-08: **73 conversaciones**, todas de negocios de prueba (testpayhone, Test 100, Prodeseg Test, Test 3, Test 4):
    - 54 `cita_agendada+interesado` → `cita_agendada`;
    - 19 `interesado+tiene_dudas` → `tiene_dudas`.
  - Se corre **después** de desplegar n8n: con el flujo anterior, el siguiente turno volvería a sumar `interesado`.
  - Quitar `interesado` no borra la historia. El embudo acumulado y la tarjeta «Leads calificados» leen `cw.conversation_label_events_v2`.
- **Con la fase 4** (`20261216110000_lead_history_data_migration.sql`, probada en PGlite y aplicada en pruebas y, el 2026-12-29, en producción). Es idempotente, no toca Chatwoot, no manda correos y no hace nada sobre una base vacía:
  - `lead_attend_outcomes` pasa a `lead_history_entries` (la última salida de cada conversación; la tabla vieja queda como evidencia);
  - las conversaciones con `venta_exitosa` pasan al Historial: dueño según `responsable`/`agente` si coincide con **un solo** miembro (si no, quien las tenía asignadas), con el monto y la fecha que se puedan leer;
  - los `tiene_dudas` y `gestion_humana` sin asesor de 30 días o menos se reparten con la escalera de siempre, y sin asesores caen en el administrador menos cargado, **sin correos**;
  - los de más de 30 días van al Historial con origen «migración» y etiqueta `solicita_informacion`, y su asignación sin persona se cierra.
  - **Lo que falta allá lo hace el espejo del Historial**, a lotes de hasta 50 y repetible (marcar `en_historial`, cambiar la etiqueta de salida, apagar «Seguimiento manual» y resolver la conversación de una venta): las entradas migradas nacen con `chatwoot_synced_at` nulo. Un id negativo (venta manual, importación) no tiene conversación real y se marca sin ir a Chatwoot; una conversación que Chatwoot ya no tiene (404), también. Un error de Chatwoot no se marca: queda para la vuelta siguiente.
    - **Script:** `node scripts/sync_history_mirror.mjs --env=pruebas` (ensayo: cuántas por negocio, con qué etiqueta y cuántas resolvería) y después `--apply`, hasta que dice «Nada pendiente.»; `--org=<uuid>` limita a un negocio. Es el paso `espejo-historial` de `scripts/publicar.mjs`.
    - **Acción** `sync_history_mirror` de `lead-workflow-api`: la misma lógica (`_shared/lead-history-mirror.ts`), pero solo con la sesión de un administrador del negocio. **Por eso existe el script:** la función autoriza siempre con la sesión del usuario (`leadWorkflowApiGuards`), y en pruebas nadie la había llamado: el 2026-12-27 quedaban 28 entradas sin espejo (Prodeseg Test 18, testpayhone 8, Test 100 2; todas `solicita_informacion`, origen «migración», ninguna resuelve conversación). Una ruta de servicio en la función se descartó: abría una puerta nueva para un trabajo de una sola vez.

## 8. Despliegue: primero en pruebas

**Primero fue al entorno de pruebas** (decisión del dueño, 2026-12-08; `docs/operacion/ENTORNO_DE_PRUEBAS.md`) **y subió a producción el 2026-12-29**, con «a producción» del dueño y `node scripts/publicar.mjs --env=produccion --apply --confirmar-produccion` desde `main`, que calcula sola esta lista: migraciones, funciones, n8n, app y los pasos de datos 6, 7 y el espejo del Historial (`ENTORNO_DE_PRUEBAS.md` §4, política 12). La lista de abajo explica qué hace cada paso y por qué va en ese orden.

Las fases 1, 4, 5, 6, 7 y 8 salen **juntas a producción**: etiquetas, bandejas y pantallas dependen unas de otras. **En pruebas, la fase 1 va primero y sola** (plan del entorno de pruebas, Fase 5, paso 2): es el lugar para verla funcionando antes de construir las bandejas encima.

**El hueco que habría si la fase 1 subiera sola** (en pruebas ya no existe: la fase 4 está desplegada): un lead que entra a la Cola de Trabajo Diaria (`seguimiento_humano`, paso 3 del seguimiento automático o importación de Excel) **se queda sin asesor**. `chatwoot-label-webhook` ya no reparte por esa etiqueta —la Cola no tiene dueño, y quien asigna es `lead-workflow-api` (fase 4, §5)—, así que hasta que esa función exista nadie lo toma automáticamente. Cerrar sí sigue funcionando: con `seguimiento_humano` o `cita_agendada` se cierra la asignación y el asesor queda libre en el reparto. Las derivaciones del asistente se reparten igual que siempre, en `qualification-handoff-dispatcher`. **Por eso la fase 1 no sube sola a producción.**

**Qué hay que saber antes:**
- **Pruebas tiene 4 negocios** (Prodeseg Test, Test 100, Test 4 y testpayhone), con sus Chatwoot `chatwoot-test2` a `chatwoot-test5`, que hay que **prender en Coolify** (lo hace el dueño) para que el catálogo y el script de etiquetas puedan escribir en ellos.
- **Los flujos de pruebas son los que llevan « - Entorno Pruebas»**, en `n8n-padre`, carpeta «Simplia Leads SaaS Pruebas». El parche se escribe contra la forma de producción y `n8n_guarded_deploy` lo traduce (`ENTORNO_DE_PRUEBAS.md` §14.2).
- **Escribir en pruebas exige la rama `staging`**, sin cambios sin confirmar, igual a `origin/staging` y conteniendo `origin/main` (`branchProblems`).

El orden:

1. `npm run check`.
2. Migraciones: `npx supabase db push --remote --yes` contra el proyecto de pruebas. **La fase 1 no trae ninguna**: su única migración (`20261208100000`, los ids negativos) ya está viva en los dos entornos. **La fase 4 trae dos** (y la fase 5 una tercera, `20261216125000_search_human_appointments.sql`, después de ellas, y la fase 7 una cuarta, `20261217140000_bulk_leads_import_and_manual_sale.sql`: la función `lead_workflow_match_candidates`, `cw.save_manual_sale_v2` admitiendo a `service_role` y `lead_history` con ids negativos; sin tablas nuevas, así que `TABLE_PLAN` no cambia), en este orden: `20261216100000_lead_history_and_approvals.sql` (tablas y funciones) y `20261216110000_lead_history_data_migration.sql` (datos). Después de aplicarlas: `node scripts/gen-database-types.mjs` (sin él, `lead-workflow-executor.ts` sigue usando el acceso sin tipos `LeadWorkflowDb`; al regenerar, se puede tipar) y el espejo del Historial (§7: `node scripts/sync_history_mirror.mjs`, ensayo y después `--apply`), después del catálogo del paso 6.
3. Funciones: **las 4 de la fase 1**, que son exactamente las que importan los archivos de `_shared` que cambian (`bot-labels`, `chatwoot-provisioning`, `handoff-email`, `label-policy`, `lead-assignment`): `qualification-runtime-api`, `qualification-handoff-dispatcher`, `chatwoot-label-webhook` y `organization-integrations-api`. **Con la fase 8, `lead-availability-api` se vuelve a desplegar** (ya no manda correo y ya no importa `ses-email`/`environment`). **Con la fase 9 se vuelven a desplegar `lead-workflow-api` (acciones `followup_eligibility` y `enroll_followup`), `chatwoot-label-webhook` (importa el ejecutor), `campaign-dispatch-worker` (enruta las respuestas de campañas de asesor) y `campaigns-api` (guarda el asesor), y se aplican dos migraciones más, en este orden: `20261217200000_campaign_advisor_routing.sql` y `20261217210000_followup_enrollments.sql`; después hay que regenerar `database.types.ts`.** **Con la fase 7, `lead-workflow-api` se vuelve a desplegar** (importa `_shared/lead-bulk-executor.ts` y `_shared/lead-bulk-rules.ts` y la regla nueva de `_shared/lead-workflow-rules.ts`) y también `chatwoot-label-webhook` (importa `lead-workflow-rules` por `lead-workflow-executor`). Con la fase 4 se suma `lead-workflow-api` (con su `verify_jwt` por defecto: no es de un cron) y se **vuelve a desplegar `chatwoot-label-webhook`**, que ahora importa `_shared/lead-workflow-executor.ts` para regresar al lead del Historial. El comando es `node scripts/pruebas/preparar-proyecto.mjs --env=pruebas --pasos=funciones --funciones=<nombres> --apply`, que usa el `verify_jwt` vivo de producción y, para las de los cron, ninguno.
4. n8n: `node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_one_label_2026-12-08.mjs --env=pruebas` (solo compara) y después `--apply`; luego `npm run verify:n8n -- --env=pruebas` y `node scripts/n8n_export_workflows.mjs --check --env=pruebas`.
5. Flujo de campañas: su generador con `--env=pruebas` (ensayo: «al día» o el plan) y después `--apply`. **Busca el flujo por id y nunca crea uno** (ver la trampa de abajo).

   > **Qué espera `n8n_export_workflows.mjs --check --env=pruebas` después de este paso.** `citas` y `reuniones` quedan «igual», porque el parche también está en los JSON versionados. **`campanas` queda en DRIFT**, y es correcto: lo versionado se exporta desde producción, y el generador todavía no se aplicó allá. Deja de estar en DRIFT cuando producción aplique el generador y se exporte. `soporte-tecnico` queda «igual» desde el 2026-12-27, cuando su generador actualizó la copia vieja de pruebas (`ENTORNO_DE_PRUEBAS.md`, Fase 3, paso 4).

   > **Trampa del generador de campañas (2026-12-13).** Buscaba el flujo **por nombre**, y el flujo se había renombrado a mano en n8n el 2026-09-29 («Follow-up Campaigns» → «Follow-up Campaigns SaaS», commit `fad9b479`, que sí actualizó el JSON versionado pero no la constante del generador). Resultado: no lo encontraba y **creaba otro al lado**. Pasó en pruebas ese día (se borró el duplicado, con respaldo) y en producción habría dejado el flujo real intacto, con la lógica vieja, más un duplicado que nadie mira: el seguimiento automático habría seguido escribiendo a leads que ya tomó una persona. Ahora busca **por id** (`environmentWorkflowId`), se detiene si el nombre vivo no es el del generador y nunca crea. Guarda: `tests/features/campaignsWorkflowName.test.mjs`.
6. Catálogo de Chatwoot: `node scripts/chatwoot_catalog_backfill.mjs --env=pruebas` (ensayo, se revisa) y después `--apply`.
7. Script de una sola etiqueta: `node scripts/migrate_single_label_2026-12-08.mjs --env=pruebas` y después `--apply`. **Va después de n8n:** con el flujo anterior, el asistente volvería a sumar `interesado` en el siguiente turno.
8. Frontend: `npm run deploy:staging`.
9. **Copia de negocios a pruebas:** `lead_history_entries` y `lead_approval_requests` se omiten en `TABLE_PLAN` (`scripts/pruebas/clone-plan.mjs`): son registro de gestión de clientes reales. Se decidieron después de la subida, con la foto del catálogo de producción del 2026-12-29.
10. El humo de §5 en `pruebas.simplialeads.com`, y una conversación real solo con la plantilla de costo aprobada.

### En producción (2026-12-29)

Con «a producción» del dueño, `node scripts/publicar.mjs --env=produccion --apply --confirmar-produccion` desde `main` (`b41e0541`, PR #180), en 6 min:

| Pieza | Resultado |
|---|---|
| Migraciones | 38 aplicadas (`20261214120000` a `20261229121000`) |
| Funciones | 38 desplegadas, 4 de ellas nuevas en producción (`lead-workflow-api`, `lead-attend-reminder-sweep`, `legal-terms-sync`, `member-email-change-confirm`). Producción y pruebas quedaron con las mismas 42 y el mismo `verify_jwt` |
| n8n | `citas` y `reuniones` con los 7 parches que faltaban (entre ellos `n8n_one_label_2026-12-08.mjs`), con respaldo; el generador de campañas aplicado a `ATNXwyxqaiQCwUWG`; `verify:n8n` en verde. Los JSON versionados se exportaron después desde producción |
| Catálogo de Chatwoot | en los negocios conectados: `gestion_humana` y `fuera_de_horario` creadas, `producto_relacionado` y `en_historial` creados, y las descripciones puestas al día |
| Espejo del Historial | 12 entradas reflejadas, 0 con error |
| Una sola etiqueta | 24 conversaciones escritas, 0 errores (22 × `cita_agendada+interesado` → `cita_agendada`, 2 × `interesado+tiene_dudas` → `tiene_dudas`) |
| App | Cloudflare publicó `main`; `publicar` comprobó que producción sirve ese commit |
| Humo | la sonda de quién entra como servicio pasó, también con `lead-attend-reminder-sweep` |
| Después | el envío desde el Historial (migración `20261229170000`), `TABLE_PLAN` con la foto del catálogo de producción del 2026-12-29 y los tipos regenerados desde producción |

Una auditoría posterior dijo «producción ya tiene todo lo de `b41e0541`». **Falta el humo del dueño**: bandejas, aprobaciones, importar y venta manual, y el seguimiento desde el Historial (`CAMPANAS_DE_SEGUIMIENTO.md` «Encendido», paso 4).

### Lo que quedó hecho en pruebas (2026-12-13)

| Paso | Resultado |
|---|---|
| 1. `npm run check` | exit 0 |
| 2. Migraciones | ninguna: la de los ids negativos ya estaba viva en los dos entornos |
| 3. Funciones | las 4, con su `verify_jwt` comprobado |
| 4. n8n | `citas` y `reuniones` de pruebas con el parche, con respaldo; `verify:n8n -- --env=pruebas` en verde y `export --check` «igual» en los dos |
| 5. Campañas | `BfQRVzHHHIgcBdvi` actualizado y sigue desactivado; su «Lead Still Eligible?» ya excluye `tiene_dudas`, `gestion_humana`, `venta_perdida` y `en_historial` |
| 6. Catálogo | en los 4 negocios: 2 etiquetas creadas, 10 descripciones, 1 atributo creado y 21 descripciones. Una segunda pasada no crea nada. **Ningún inbox reabre la conversación resuelta**, así que el «lead extra» funciona en los cuatro |
| 7. Una sola etiqueta | 49 conversaciones escritas, 0 errores (32 × `cita_agendada+interesado` → `cita_agendada`, 17 × `interesado+tiene_dudas` → `tiene_dudas`). Después, cero conversaciones con más de una etiqueta de la política en los 4 negocios |
| 8. App | `40bbaea8 (staging)` en `pruebas.simplialeads.com` |
| 9. Humo | ese día solo se comprobó, **sin modelo y sin escribir**, que `apply_bot_labels` está desplegada (una intención inválida da 400 antes de tocar Chatwoot, y un secreto falso da 401) |

### Estado en pruebas (2026-12-23)

Auditoría de solo lectura contra `origin/staging` (`8f0c2507`), más el encendido del envío de la fase 9:

| Pieza | Estado |
|---|---|
| Migraciones | todas aplicadas: `migration list` local = remoto hasta `20261224120000` (incluye las de las fases 7 y 9, `20261221170000` y `20261221180000`) |
| Funciones | 41 en el repo, 41 desplegadas. Las que salen «atrasadas» por fecha solo cambiaron en tipos de `database.types.ts` o en código de `environment.ts` que no usan; las que sí lo usan se redesplegaron después. `verify_jwt` de las 17 de `SERVICE_CALLER_FUNCTIONS` en `false` |
| App | el bundle de `pruebas.simplialeads.com` tiene los mismos hashes que `npm run build:staging` de `8f0c2507` |
| n8n | `citas` y `reuniones` «igual»; `campanas` coincide con su generador nodo por nodo (DRIFT contra lo versionado, que es producción: esperado); `verify:n8n -- --env=pruebas` en verde |
| Envío desde el Historial | `delivery_enabled = true`; el reclamo trae `enrolled`; el flujo `BfQRVzHHHIgcBdvi` estaba apagado; **encendido el 2026-12-25** para Prodeseg Test |
| Rama vieja | `feat/una-etiqueta-y-bandejas` (`a7fa8e0a`) borrada: todo su contenido está en `staging`. En el remoto quedan `main` y `staging` |
| Humo | **lo hace el dueño** en `pruebas.simplialeads.com`: bandejas, aprobaciones, importar y venta manual, y el seguimiento desde el Historial (encendiendo el flujo de campañas de pruebas, con el humo sin modelo de `CAMPANAS_DE_SEGUIMIENTO.md` «Encendido» paso 4). Una conversación real con el asistente sigue necesitando la plantilla de costo aprobada |

### Presentación, parte 1, en pruebas (2026-12-26)

PR #150 integrado a `staging` (`e5ae47a9`), con la verificación de GitHub en verde y Codex sin observaciones:

| Pieza | Estado |
|---|---|
| Migraciones | `20261226120000_manual_sale_rpc_service_only` aplicada en pruebas (el ensayo listaba solo esa) |
| Funciones | `lead-workflow-api` redesplegada con su `verify_jwt` comprobado |
| App | `e5ae47a9 (staging)` en `pruebas.simplialeads.com`, con `npm run check` sin fallas antes de publicar |
| Humo | lo hace el dueño: logos y columnas en las cinco tablas, la Ficha por bloques, los botones de color, y como Operador 1 los botones de importar y venta con candado |

### Presentación, parte 2, en pruebas (2026-12-26)

PR #151 integrado a `staging` (`8d469f16`), con la verificación de GitHub en verde y Codex sin observaciones en su última revisión (las seis anteriores se corrigieron en la misma rama):

| Pieza | Estado |
|---|---|
| Migraciones | `20261226130000_bandejas_no_leidos_y_campana_del_anuncio` aplicada en pruebas (el ensayo listaba solo esa). `lead_ad_attributions` y `lead_inbox_reads` quedan vacías: los negocios de prueba no tienen leads de anuncio que rellenar, y el punto verde se llena al abrir conversaciones |
| Funciones | `chatwoot-label-webhook` redesplegada con su `verify_jwt` comprobado |
| App | `8d469f16 (staging)` en `pruebas.simplialeads.com`, con `npm run check` sin fallas antes de publicar |
| Humo | lo hace el dueño: un mensaje nuevo enciende el punto verde y abrir la conversación lo apaga; la columna «Ventana» en un lead de WhatsApp; los filtros con solo las etiquetas de cada sección. «Qué trajo cada campaña» necesita un lead de anuncio real |

### Presentación, parte 3, en pruebas (2026-12-26)

PR #152 integrado a `staging` (`bd439823`), con la verificación de GitHub en verde y Codex sin observaciones:

| Pieza | Estado |
|---|---|
| Migraciones | `20261226140000_aviso_al_asesor_al_enviarle_un_lead` aplicada en pruebas. `notify_advisor_on_assignment` = `true` en Test 100 y Prodeseg Test; `lead_notice_context` responde con la llave de servicio y rechaza la pública (401) |
| Funciones | `lead-workflow-api`, `lead-availability-api` y `lead-attend-reminder-sweep` redesplegadas, las tres con su `verify_jwt` comprobado |
| App | `bd439823 (staging)` en `pruebas.simplialeads.com`, con `npm run check` sin fallas antes de publicar |
| Humo | lo hace el dueño: enviar un lead a Operador 1 con la casilla marcada (le llega `TEAM-LEAD-ASSIGNED` con «[PRUEBAS]», si su correo está en `EMAIL_ALLOWED_RECIPIENTS`) y desmarcada (no le llega); el ajuste de Ajustes → Notificaciones cambia si la casilla viene marcada |

### Presentación, parte 4, en pruebas (2026-12-27)

PR #153 integrado a `staging` (`01b0c611`), con la verificación de GitHub en verde. Codex encontró un caso real y se corrigió en la misma rama: una entrega sin confirmar ya no se reenvía sola. Su segunda revisión salió sin observaciones.

| Pieza | Estado |
|---|---|
| Migraciones | `20261226150000_plantilla_desde_la_conversacion` aplicada en pruebas (el ensayo listaba solo esa). `campaigns.origin` responde; `start_conversation_template_send` rechaza la llave pública (401) y, con la de servicio, una plantilla inexistente sin escribir nada (`P0001`) |
| Funciones | `campaigns-api` redesplegada con su `verify_jwt` comprobado |
| App | `01b0c611 (staging)` en `pruebas.simplialeads.com`, con `npm run check` sin fallas antes de publicar |
| Humo | lo hace el dueño, y cuesta un mensaje de Meta: en una conversación de WhatsApp con la ventana cerrada, «Enviar plantilla» a un número propio en Prodeseg Test o Test 100; comprobar la nota privada en el chat, el lead en «Activo» y la fila «Desde una conversación» en Campañas → Historial con su costo |

### Pruebas al día con `staging` (2026-12-27)

La primera auditoría con `scripts/publicar.mjs` encontró dos pasos de datos que ninguna lista a mano había corrido en pruebas. Se publicaron con `node scripts/publicar.mjs --env=pruebas --apply` desde `staging` (`c51ee500`, PR #161), en 2 min 29 s:

| Pieza | Resultado |
|---|---|
| Funciones | `lead-workflow-api`, la única que cambiaba (usa el módulo nuevo del espejo) |
| Catálogo de Chatwoot | en los 4 negocios: el atributo `producto_relacionado` creado y la descripción de `campana` puesta al día. Sin etiquetas pendientes, y ningún inbox reabre la conversación resuelta |
| Espejo del Historial | 28 entradas reflejadas, 0 con error (Prodeseg Test 18, testpayhone 8, Test 100 2; todas `solicita_informacion`, ninguna resolvía conversación) |
| Una sola etiqueta | ya estaba al día |
| Humo | la sonda de quién entra como servicio pasó |

Una auditoría posterior dice «pruebas ya tiene todo» (36 s). **Hallazgo:** el ensayo del espejo imprimía «Nada pendiente.» y Node se caía al salir. Pasaba en Windows con Node 24, por un `process.exit()` llamado justo después de una consulta de red. Se arregló en todos los scripts que corre `publicar`, y `publishPlan.test.mjs` lo vigila.

## 9. Decisiones del dueño (2026-12-08 y siguientes)

- **P-1:** reagendar no cobra otra vez.
- **P-2:** `venta_perdida` va al Historial, igual que `venta_exitosa`. La conversación se resuelve y, si el lead vuelve a escribir, nace un lead extra.
- **P-3:** fuera de horario va al Listado con `fuera_de_horario`, y el asistente no responde. Una falla del modelo va al Listado sin etiqueta, igual que con el asistente apagado; el aviso al equipo se mantiene. Ninguno de los dos entra a Leads por atender.
- **2026-12-26, importar y venta manual:** solo los administradores. El asesor sabe que existen (botones con candado y a quién pedírselo), pero no puede usarlos ni mandar una solicitud. Revierte la parte de la fase 7 que dejaba al asesor pedirlas con aprobación.
- **2026-12-26, presentación:** Seguimiento conserva su estructura y solo mejora (logos, columnas, «Acciones» al final); Conversaciones sigue el HTML de flujo del dueño. Los filtros no tienen «Estado» y las etiquetas son las de cada sección.
- **2026-12-26, correo al asesor:** al enviarle un lead, una casilla «Avisarle por correo»; marcada se le avisa y desmarcada no. Si viene marcada se configura en Ajustes → Notificaciones. «Todo mejor así, súper más parametrizable.»
- **2026-12-26, filtros y avisos:** la campaña sale solo del identificador del anuncio y se cruza con Meta Ads; los productos, de lo que el negocio creó en su catálogo; un punto verde por persona para lo nuevo; la ventana de 24 h se muestra, sube las que están por cerrar y, cerrada, se responde con una plantilla desde la conversación (fase 9, construida; la prueba en vivo cuesta un mensaje de Meta y se hace con su visto bueno).
- **P-4 (✅ implementado, 2026-12-15):** la tarjeta «Leads calificados» sigue siendo `interesado`, acumulada. «Citas agendadas» y «Cierre de ventas» cuentan la etapa actual. Se quitó el selector «Hitos acumulados / Etapa actual» de `ExecutiveOverview.tsx`: cada tarjeta fija su propio modo en `useDashboardData.ts` (`buildDashboardStageCounts` llamado una vez en `cumulative` para calificados y otra en `current_stage` para citas/ventas), en vez de un modo global por selector. Prueba: `tests/features/executiveOverviewKpiMode.test.mjs`.

## 10. Hallazgos que cambian el «cómo»

- **El seguimiento automático no lee etiquetas.** `claim_due_followups` usa `n8n_chat_histories.pipeline_stage` de las últimas 24 h. Por eso, inscribir un lead desde el Historial exige una inscripción explícita (`followup_enrollments`, fase 9).
- **«Leads por atender» v3 salía del motor, no de etiquetas.** La regla nueva (solo `tiene_dudas` y `gestion_humana`) cambió su fuente: `leads_to_attend` v4 (fase 4, §5). La prueba `noCustomerLeft` comprueba ahora la regla del incidente sobre la migración v3 y que la v4 ya no lista incidentes.
- **`cw.reconcile_conversation_inventory` borraba las filas con id negativo** (importación, venta manual) a los ~10 min. Ya no lo hace: la migración `20261208100000_reconcile_skips_synthetic_ids.sql` (en producción) solo deja «faltar» ids positivos, y `reconcileSkipsSyntheticIds.test.mjs` lo vigila.
- **El auditor por turno (`log sql classification`) sigue con la semántica v1.** Una derivación del árbol tiene `pipeline_stage = gestion_humana`, así que no se marca SQL. La insignia «SQL/No SQL» del panel de Calidad conserva el significado v1.