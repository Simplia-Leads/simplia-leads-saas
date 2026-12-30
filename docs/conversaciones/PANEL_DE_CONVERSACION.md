# Panel de conversación: responder, etiquetar y pausar el bot desde el dashboard

Manual funcional y técnico del panel que permite a un negocio atender a sus leads **sin salir de
SimpliaLeads**. Antes de esto, el diálogo "Historial de: …" era de solo lectura y el único botón útil
era "Abrir conversación", que sacaba al usuario a Chatwoot — una herramienta que deliberadamente
nunca se le muestra al cliente.

| Campo | Valor |
| --- | --- |
| Estado | 🟢 Implementado y desplegado |
| Fecha | 2026-08-04 |
| Superficies | Dashboard → **Conversaciones** y **Seguimiento**. En **Calidad** el historial es solo para ver (decisión del dueño, 2026-12-29) |
| Diferenciación de plan | Solo pagado (ver `docs/business/SL-PMO-011_...md`) |
| Detalle de n8n | `N8N_WORKFLOW.md §18` |

---

## 1. Qué hace

Dentro del diálogo de historial de un lead, en **Conversaciones** y **Seguimiento** (en Calidad, ver «Calidad: solo para ver» más abajo):

| Capacidad | Qué hace |
| --- | --- |
| **Responder** | Envía un mensaje al cliente por su canal real (WhatsApp, Telegram, sitio web). `Ctrl/Cmd + Enter` envía. |
| **Cambiar estado** | Reemplaza la etiqueta del lead (comportamiento de siempre: una sola etiqueta, no multi-etiqueta como Chatwoot). Disponible en Conversaciones y Seguimiento. |
| **Seguimiento manual** | Checkbox que activa/desactiva el atributo `agente`: mientras esté marcado, **el bot deja de responderle a ese lead**. |
| **Enviar plantilla** (2026-12-26) | Con la ventana de 24 h de WhatsApp cerrada, envía una plantilla aprobada por Meta (con costo). Ver §3. |

### Dónde aparece

| Pestaña | Cómo se abre | Componente |
| --- | --- | --- |
| Conversaciones | botón "Ver historial de conversación" en el Listado y en «Leads por atender» | `ConversationsLayer.tsx` |
| Seguimiento | botón "Ver historial de conversación" en Cola de Trabajo Diaria y Citas Agendadas | `LeadMessageHistoryDialog.tsx` |
| Calidad | botón "Ver historial de conversación" en la tabla de leads | `ScoringHistoryDialog.tsx`, **solo para ver** |

**Calidad: solo para ver (decisión del dueño, 2026-12-29).** Calidad sirve para mirar lo que hizo el asistente,
así que su ventana muestra los mensajes, la ficha del lead y la auditoría, y nada más: no se responde, no se
marca «Seguimiento manual», no se cambia la etiqueta ni se envía una plantilla. Al lead se le escribe en
Conversaciones → «Leads por atender»; Seguimiento conserva su panel. Consecuencia: **marketing**, que solo ve
Calidad (ni Conversaciones ni Seguimiento), ya no le escribe a un lead en ninguna parte, y
`CONVERSATION_TEMPLATE_ROLES` (`campaigns-api`) dejó de incluirlo. Guarda:
`tests/features/scoringHistoryReadOnly.test.mjs`.

**La tabla de Calidad es la del Listado, más Nivel y Puntaje (decisión del dueño, 2026-12-29).** Columnas, en este
orden: Nombre del lead (con «ID · teléfono» debajo), Canal (logo), Campaña, Producto, Estado, Nivel, Puntaje,
Historial de mensajes, URL, Fecha de ingreso y Última interacción (`ScoringLeadsTable.tsx`, `SCORING_TABLE_COLUMNS`).
Usa las mismas celdas del Listado (`src/shared/ui/lead-table/LeadTableCells.tsx`) y la misma pastilla de etiqueta, y
no tiene ningún botón que cambie algo: solo «Ver historial de conversación», que abre la ventana de solo lectura.
«Número» dejó de ser columna (el teléfono va bajo el nombre). **La campaña es la del anuncio**, como en el Listado
(`useLeadAdCampaigns`, `lead_ad_attributions`), y la usan también el filtro y el gráfico por campaña de Calidad, para
que los tres digan lo mismo; un lead sin anuncio dice «Sin campaña». Antes Calidad leía `campana`/`utm_campaign`, que
no coincidía con el Listado. Guarda: `tests/features/scoringLeadsTable.test.mjs`.

**Un lead importado se lee en las tres ventanas (2026-12-29).** Un lead de «Importar leads» que todavía no escribe
por su canal no tiene mensajes ni ficha del asistente, así que la ventana salía vacía aunque se hubiera cargado su
resumen. Ahora Conversaciones, Seguimiento y Calidad muestran `ImportedLeadPanel`
(`src/shared/ui/lead-card/ImportedLeadPanel.tsx`, solo presentación): «Este lead se importó el {fecha} y todavía no
escribe por su canal. Esto es lo que se cargó», con nombre, celular, correo, cédula, canal, asesor, producto, última
interacción, el resumen completo y «Copiar datos». Sin mensajes va en lugar de la conversación; con mensajes (la
importación ya se unió con su conversación real), junto a la ficha. Detalle: `docs/operacion/BANDEJAS_Y_APROBACIONES.md`
§5 «Importar leads y Venta manual». Guarda: `tests/features/importedLeadPanel.test.mjs`.

**Botón más visible (2026-11-26):** la celda de la tabla ya era clicable entera, pero el único
indicio era un texto gris de 10px ("Ver historial"). Ahora es una píldora con icono y el texto
completo "Ver historial de conversación", para que se note que ahí hay una acción.

**"Abrir conversación" deja de llevar a Chatwoot (2026-11-26):** el pie de los tres diálogos tenía
además un botón "Abrir conversación" que abría Chatwoot en una pestaña nueva — justo lo que este
módulo existe para evitar. En Seguimiento (`LeadMessageHistoryDialog.tsx`) y Calidad
(`ScoringHistoryDialog.tsx`), ese botón ahora navega dentro de la app a `/?tab=chats&conversation=<id>`
(el mismo deep-link que ya usaba Campañas: `src/features/campaigns/ui/CampaignAudiencePicker.tsx`),
que abre la pestaña **Conversaciones** con ese lead ya seleccionado — el `useEffect` que resuelve
`?conversation=` en `ConversationsLayer.tsx` ya existía para los enlaces de Campañas. Dentro del
propio panel de Conversaciones, el botón equivalente **se quitó** en vez de enlazar a sí mismo: no
hay ningún lugar más adentro de la app al que mandar a alguien que ya está viendo ese historial
completo.

### Las tres vistas de Conversaciones y sus filtros (2026-12-15)

Arriba de la tarjeta hay un segmento **«Listado de conversaciones | Leads por atender (N) | Historial de leads»**, para
todos los roles. La vista vive en la URL (`?view=atender`, `src/shared/conversation/conversationsView.ts`) porque la
abren el correo de derivación y el aviso de «el asistente falló»; sin `view`, el administrador abre el Listado y el
asesor su bandeja. Se relee en cada navegación del router (`location.key`) y el segmento escribe con `replaceState`,
igual que las pestañas del dashboard. `DashboardLayout` borra `view` al salir de Conversaciones. «Disponible para
recibir leads» se comparte entre las vistas; la banda **«Viendo los leads de: Operador 1»** (cada persona por su grupo) es solo del
administrador y solo de «Leads por atender» e «Historial». «Leads por atender» está documentada en
[`MAPA_DE_LA_CONVERSACION.md`](../qualification/MAPA_DE_LA_CONVERSACION.md) y el reparto de roles en
[`PERFILES_DE_ASESOR_EN_LA_APP.md`](../operacion/PERFILES_DE_ASESOR_EN_LA_APP.md) §1.

**Cómo se ven las tablas (2026-12-26):** el canal es un logo (`ChannelLogo`), el nombre lleva «ID 115 · teléfono»
debajo y las cinco tablas (Listado, Leads por atender, Historial, Cola y Citas Agendadas) usan las mismas celdas
(`src/shared/ui/lead-table/LeadTableCells.tsx`). Las etiquetas, el resultado del Historial, la insignia de la Ficha y
los botones comparten un solo mapa de colores (`src/shared/ui/lead-outcome/outcomeStyles.ts`). «Importar leads» y
«Registrar venta manual» están solo en la cabecera del Listado y son del administrador; el asesor los ve con
candado. Columnas y detalle: [`BANDEJAS_Y_APROBACIONES.md`](../operacion/BANDEJAS_Y_APROBACIONES.md) §5
«Presentación».

**La ventana de un lead** (`LeadConversationDialog.tsx`) tiene dos subpestañas, **Conversación** y **Ficha del lead**.
La Ficha (`LeadCardPanel`) va por bloques: encabezado con logo, nombre y etapa en color; «Qué hacer» en Leads por
atender; «Producto»; «Lo que respondió»; «Datos del cliente» en grilla con «Copiar datos»; y «Recorrido».
La caja para escribir y «Seguimiento manual» (`ConversationComposer`) solo aparecen en «Leads por atender»; en el
Listado y el Historial la conversación es de solo lectura. A la derecha van las acciones de esa vista
(`LeadWorkflowActionsPanel`), que decide `resolveLeadViewCapabilities` con las mismas reglas del servidor. El botón
**«Cambiar etiqueta»** del Listado es solo del administrador y solo ofrece la escalera del asistente
(`BOT_LADDER_LABELS`); pasar un lead a una persona es **«Asignar a un asesor»**.

**Un enlace con `view=atender` y una conversación fuera del rango de fechas** se abre igual, solo con el id, y
el panel carga ficha y mensajes desde la base: esa lista es una cola de 30 días que no depende de las fechas.
Sin `view=atender` se mantiene el aviso «todavía no está sincronizada».

**Filtros** — una sola barra para el Listado, Leads por atender, el Historial y Seguimiento
(`src/shared/ui/lead-filters/LeadFilterBar.tsx`, solo presentación; reglas puras en
`src/domain/conversation/conversationListFilters.ts`; guarda `tests/domain/conversationListFilters.test.mjs`).
Detalle por vista en [`BANDEJAS_Y_APROBACIONES.md`](../operacion/BANDEJAS_Y_APROBACIONES.md) §5 «Presentación». En el Listado:

- **Sin etiqueta:** conversaciones que no traen ninguna (las que el asistente todavía no clasificó); excluye al filtro de etiquetas.
- **Sin respuesta:** el último mensaje visible lo escribió el cliente. Una respuesta del asistente cuenta
  como respuesta, porque es lo que ve el cliente; «nadie del equipo le respondió» está en «Leads por atender».
- **Etiquetas**, en tres modos:
  - «Tiene alguna» (O);
  - «Tiene todas» (Y; admite otras más);
  - «Solo estas» (exactamente las elegidas, ni una más).
- **Canal:** los logos de los canales de la sección, como botones.
- **Campaña:** solo la del anuncio por el que entró el lead (`public.lead_ad_attributions`,
  [`META_ADS_Y_CAPI.md`](../integraciones/META_ADS_Y_CAPI.md) §11), con «Sin campaña». Ya no se lee `campana`,
  `utm_campaign` ni `origen` en esta pantalla (los reportes y exportaciones siguen con su orden de siempre).
- **Producto:** el catálogo del negocio (`organization_catalog_products`) más lo que traen las filas, comparado con
  `foldProductValue`, con «Sin producto».

**No hay filtro de «Estado»** (abierta, pendiente, pospuesta, resuelta): era el estado de Chatwoot y no le decía nada
al negocio (dueño, 2026-12-26). Las opciones salen de las filas de la sección, no de una lista fija: **una etiqueta
que ninguna conversación de la sección tiene no se ofrece**. Arrancan vacíos, «Limpiar filtros» los quita todos y
cada cambio vuelve a la página 1.

**«Cambiar estado» no ofrece `cita_agendada` ni `seguimiento_humano`** (`manualStageLabels`): las pone el
sistema. Una persona agenda con `cita_agendada_humano`. Detalle en
[`PERFILES_DE_ASESOR_EN_LA_APP.md`](../operacion/PERFILES_DE_ASESOR_EN_LA_APP.md) §4 ter.

---

## 2. "Seguimiento manual": el atributo `agente`

**No se inventó ningún mecanismo nuevo.** `agente` es un *contact custom attribute* de Chatwoot
(`type: "checkbox"`, descrito literalmente como *"activar y desactivar bot"*) que ya existía, se
aprovisiona en cada activación (`SIMPLIA_CONTACT_ATTRIBUTES` en
`supabase/functions/_shared/chatwoot-provisioning.ts`) y que **los dos workflows de n8n ya evaluaban**.

El nodo IF **`Agent?`**, en ambos workflows, decide si el bot contesta:

```
Does it meet the schedule? --[out0]--> Agent? --[agente = FALSE]--> CHANNEL  (el bot responde)
                                             \--[agente = TRUE ]--> No Operation, do nothing16
```

**Bug: en Calidad se "recargaba la página" y el checkbox quedaba bugeado (2026-11-26; desde el 2026-12-29 Calidad ya no tiene el checkbox, pero `hasRenderedOnceRef` y `liveViewingLead` siguen ahí por lo mismo).** `toggleAgentHandoff`
(`useLeadConversationActions.ts`) llama a `applyLeadWorkflowUpdate` (`useLeadWorkflowUpdate.ts`), que al
final hace `void Promise.allSettled([refetchContext(), refetchDashboard?.()])` — un refetch global pensado
para que un cambio de ETIQUETA se refleje en KPIs/embudo en toda la app. El toggle de `agente` no cambia
ninguna etiqueta (`replaceConversation()` ya deja esa conversación al día en el estado local), así que ese
refetch global era puro desperdicio — pero en Calidad (`LeadScoringLayer.tsx`), `loading` viene directo de
`useDashboardContext()`, y el componente mostraba un spinner de pantalla completa mientras `loading` fuera
`true`: el refetch desmontaba la pestaña entera, diálogo de historial incluido, a medio click. Seguimiento
no lo sufría porque su `loading` viene de un hook de datos propio (`useDashboardData`), ajeno al contexto
global. Arreglado con un flag `skipGlobalRefetch` en `applyLeadWorkflowUpdate` (sólo lo usa el toggle de
`agente`) más un `hasRenderedOnceRef` en `LeadScoringLayer` para que un futuro refetch en segundo plano
nunca vuelva a tapar una pestaña que ya mostró contenido.

**Dos problemas más del mismo toggle (2026-11-26, mismo día):**

1. **Tardaba ~10 segundos.** `applyLeadWorkflowUpdate` encadenaba, siempre, 3 idas y vueltas a
   Chatwoot por `chatwoot-proxy` (`updateContact`, `updateConversationLabels` y
   `refreshConversationDetailsById` para releer la conversación completa) aunque el toggle de
   `agente` solo cambia un atributo del CONTACTO — ninguna etiqueta, ningún atributo de la
   conversación. Ahora `updateConversationLabels` solo se llama si `nextLabels` de verdad difiere
   de `lead.labels`, y `refreshConversationDetailsById` solo se llama si cambió una etiqueta o un
   atributo de conversación (`hasConversationPatch`); si no, `freshConversation` reusa `lead` tal
   cual (ya tiene todo lo que hacía falta). El toggle de `agente` queda en **una sola** ida y vuelta
   a Chatwoot. `reconcileConversationSnapshot(lead.id)`, que ya corría en segundo plano después,
   sigue corrigiendo cualquier otro cambio concurrente que se hubiera perdido.
2. **En Calidad, el toast decía éxito pero el checkbox y el panel no se movían.** `scoringHistory.viewingLead`
   (como `historyLead` en Seguimiento) es un snapshot que `openHistory` capturó una sola vez:
   `replaceConversation()` deja la conversación al día en `conversations` (el contexto global), pero
   nada volvía a leer ese snapshot después del guardado. `ConversationsLayer.tsx` ya resolvía esto
   con un `useMemo` que relee `conversations` por id en cada render; el mismo patrón se agregó ahora
   en `LeadScoringLayer.tsx` (`liveViewingLead`) y `LeadActionQueue.tsx` (`liveHistoryLead`), y son
   esos los que se pasan a los diálogos, no el snapshot crudo del hook.

**La causa de fondo: el write-back escribía en la fuente de MENOR precedencia (2026-11-26).** Los dos
arreglos de arriba eran reales, pero no eran la causa del síntoma principal: el toast decía "activado"
y el checkbox seguía apagado (y al revés). `resolveLeadAttributes()`
(`src/domain/lead/leadAttributes.ts`) resuelve los atributos de un lead mezclando **tres** fuentes con
precedencia `snapshot < contacto < conversación`:

| Fuente | De dónde sale |
| --- | --- |
| snapshot | `resolved_custom_attributes` ?? `custom_attributes` |
| contacto | `contact_custom_attributes` ?? `meta.sender.custom_attributes` |
| conversación | `conversation_custom_attributes` ?? (en leads vivos) `custom_attributes` |

`applyLeadWorkflowUpdate` guardaba el resultado con `replaceConversation({ ...fresh, custom_attributes:
nextResolvedAttrs })`: **solo la fuente de menor precedencia**. La copia vieja del contacto seguía ahí
y volvía a ganar en la siguiente lectura, así que el panel pintaba el valor de ANTES del click — pasara
lo que pasara con el refetch o con el snapshot del hook. Arreglado con
`buildPatchedConversationAttributes()` (`leadWorkflowModel.ts`), que parchea **cada fuente que el lead
ya traía** (y ninguna que no traía, para no cambiar de rama dentro del resolver).

**Y una trampa más, de la misma familia:** `agente` significa cosas distintas según el nivel. En el
**contacto** es el checkbox del traspaso humano (el que evalúa el IF `Agent?` de n8n); en la
**conversación** es el **nombre del responsable** cuando la venta se registró a mano — `cw.save_manual_sale_v2`
guarda ahí `'agente', responsable` (p. ej. `"Carlos Asesor"`). Como la conversación tiene MÁS
precedencia que el contacto, ese nombre tapaba el booleano real. Por eso `isAgentHandoffEnabled()`
(`composerModel.ts`) ya no usa `getAttrs()` a secas: lee primero el valor del **contacto**
(`getContactAttrs()`, expuesto en `lib/leadDisplay.ts`) y solo cae a la mezcla cuando el contacto no
trae la clave, que es el caso de los snapshots viejos aplanados en una sola columna.

Regresión cubierta en `tests/features/agentHandoffState.test.mjs`: recorre las tres formas reales de
lead (vivo de Chatwoot, snapshot `_v2` con columnas separadas, snapshot viejo aplanado), comprueba el
round-trip activar/desactivar en cada una y fija el caso de la venta manual. **Se verificó que el test
falla contra el código anterior** antes de darlo por bueno.

Lo único nuevo es que el negocio ahora puede marcarlo y desmarcarlo desde el producto. **Cero cambios
en n8n.** Ver `N8N_WORKFLOW.md §18` para la condición exacta y por qué ese nodo no se debe borrar.

> ⚠️ `agente` es del **contacto**, no de la conversación: silencia al bot en todas las conversaciones
> de esa persona. Es lo correcto para un traspaso a un vendedor, y es como ya funcionaba.

---

## 3. Ventana de 24 horas de WhatsApp

Meta solo permite enviar **texto libre** dentro de las 24 h posteriores al **último mensaje entrante
del cliente**. Fuera de esa ventana solo se admiten plantillas HSM aprobadas.

- **Aplica solo a WhatsApp.** Telegram y el widget de sitio web no tienen esa regla: ahí el input
  nunca se bloquea (`applies: false`).
- **Ventana abierta**: se muestra un contador en vivo ("Quedan 3 h 20 m"), recalculado cada 60 s
  para que un panel abierto mucho rato no ofrezca escribir con la ventana ya vencida.
- **Ventana cerrada**: el input se deshabilita con la explicación. **Etiquetar y togglear `agente`
  siguen disponibles** — no dependen de la ventana.
- **Enviar plantilla (2026-12-26):** con la ventana cerrada, el bloque ámbar ofrece **«Enviar plantilla»**
  (prop `onOpenTemplateSend` del composer). Abre `SendTemplateDialog`: elegir una plantilla aprobada del
  negocio, llenar sus datos (el nombre del cliente se llena solo), ver lo que recibirá el cliente y su
  costo de Meta, y enviarla. Sale por `campaigns-api` → `send_conversation_template`, queda como una
  campaña de un destinatario en Campañas → Historial, deja la nota privada en el chat y pasa el lead a
  «Activo». En prueba gratuita no aparece (el composer ya está bloqueado) y el servidor responde 403.
  Detalle: [`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](../campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §7 ter.

La lógica es pura y está en `src/domain/conversation/messaging.ts`, con pruebas en
`tests/domain/conversationMessaging.test.mjs` (ventana abierta/cerrada/sin entrantes, borde exacto
de las 24 h, canal sin ventana, y la matriz completa de permisos).

---

## 4. Diferenciación por plan

| | Free trial | Pagado |
| --- | --- | --- |
| Ver el historial completo | ✅ | ✅ |
| Responder al lead | ❌ | ✅ |
| Cambiar estado | ❌ | ✅ |
| Seguimiento manual (`agente`) | ❌ | ✅ |

**El candado NO es solo de UI.** `chatwoot-proxy` es un passthrough genérico sin allowlist de rutas:
sin control server-side, un usuario en trial podía hacer el `POST` a mano desde devtools. El bloqueo
real vive en la Edge Function:

```ts
const SEND_MESSAGE_PATH = /^\/conversations\/\d+\/messages\/?$/;
// → resuelve public.organization_plan_tier(organizationId) y responde 403 si es 'trial'
```

**Alcance deliberadamente acotado**: solo se bloquea el envío de mensajes, que es la capacidad nueva.
Las escrituras que ya existían (`/labels`, `/custom_attributes`, `PUT /contacts/:id` — el flujo humano
de Seguimiento) **no se tocaron**, para no romper de rebote lo que un negocio en prueba ya podía hacer.

### Quién puede escribir

El permiso se deriva de la navegación, no de una lista paralela:
`getVisibleTabs(role).includes(<pestaña>)`. Así el permiso y la navegación no se pueden desincronizar.
Hoy eso significa `platform_admin`, `company_owner`, `company_admin` y `project_admin`;
`operator`, `marketing` y `viewer` no ven esas pestañas.

---

## 5. Facturación: responder consume cuota

`public.count_whatsapp_messages` cuenta **todo** mensaje saliente no privado en conversaciones de
WhatsApp. Un vendedor respondiendo desde este panel **consume cuota del plan igual que el bot**.

El composer lo avisa explícitamente ("cada respuesta consume un mensaje de WhatsApp de tu plan") para
que no sorprenda en Facturación. No es un efecto secundario: es la definición de la métrica.

---

## 6. Arquitectura

Las tres pantallas comparten implementación. Antes de esto, las burbujas de mensajes estaban escritas
**tres veces** con markup ligeramente distinto y la carga del historial también.

| Pieza | Ubicación | Qué es |
| --- | --- | --- |
| `ConversationComposer.tsx` | `src/shared/ui/conversation/` | Composer: textarea, contador de ventana, checkbox `agente`, chips de etiqueta. Presentacional; recibe callbacks. |
| `ConversationMessageList.tsx` | `src/shared/ui/conversation/` | Hilo de mensajes + auto-scroll al más reciente. Presentacional. |
| `composerModel.ts` | `src/shared/conversation/` | Normaliza las múltiples formas de un mensaje (API viva de Chatwoot en unix segundos vs. archivo histórico en ISO) y lee el atributo `agente`. |
| `messaging.ts` | `src/domain/conversation/` | Reglas puras: ventana de 24 h y permisos del composer. Sin React, sin Supabase, sin `src/lib`. |
| `useLeadConversationActions.ts` | `src/hooks/` | Enviar + togglear `agente` + releer el historial tras una plantilla (`refreshMessages`). Cross-feature (lo usan las 3 pestañas). |
| `SendTemplateDialog.tsx` + `useConversationTemplateSend.ts` (2026-12-26) | `src/shared/ui/conversation/` + `src/hooks/` | «Enviar plantilla» con la ventana cerrada. Reglas en `src/domain/campaigns/conversationTemplate.ts`; cliente en `ConversationTemplateClient.ts`. |
| `sendMessage()` | `src/infrastructure/chatwoot/ChatwootClient.ts` | `POST /conversations/{id}/messages` con `message_type: "outgoing", private: false`. |
| `loadConversationHistory.ts` (2026-09-07) | `src/infrastructure/conversation/` | Arma el historial completo: BD (`cw.messages`) primero, Chatwoot en vivo solo para completar. Ver §6.1 abajo. |

**Envío optimista**: la burbuja se pinta al instante y el hilo se recarga al confirmar. Si falla, se
retira la burbuja y **se devuelve el texto al textarea** para no perder lo escrito.

Cada hook de historial expone `loadMessages`/`setHistoryMessages` **por separado** de `openHistory`,
para poder refrescar el hilo tras enviar sin reabrir el diálogo ni volver a mostrar el spinner.

### 6.1 Historial completo: BD primero, Chatwoot en vivo solo para completar (2026-09-07)

**Primer síntoma reportado**: el historial "no salía desde el inicio" — Chatwoot mostraba más
mensajes de los que aparecían acá. Causa: `chatwootClient.getMessages()` hacía **un solo** `GET
/conversations/{id}/messages` sin paginar; Chatwoot pagina ese endpoint en páginas de ~20 mensajes
(más recientes primero) y **cada cambio de etiqueta cuenta como un mensaje más** (`message_type: 2`,
actividad), así que cualquier conversación con más actividad que eso se cortaba a mitad de camino y
nunca llegaba a su inicio real, aunque en Chatwoot sí estuviera completa.

**Primer fix (superado por el siguiente)**: hacer que `getMessages()` recorriera hacia atrás con
`before=<id más viejo de la página>` hasta que Chatwoot devolviera una página vacía (tope de 25
páginas como salvaguarda). Funcionaba, pero repetía en cada apertura del diálogo un trabajo que la
propia arquitectura del dashboard ya resuelve de otra forma — vía snapshot en BD.

**Arquitectura correcta, la que quedó**: igual que el resto del dashboard (patrón snapshot: BD +
delta en vivo), `cw.messages` (ya sincronizada por `chatwoot-sync`/los webhooks) es la base — un solo
query, barato — y Chatwoot en vivo solo cubre lo que la BD todavía no puede tener:

- **Caso normal**: la BD ya cubre el inicio real de la conversación → se pide **una sola página**
  reciente a Chatwoot (`getLatestMessages`, sin `before`) para traer lo de HOY que aún no sincronizó,
  y se combina con la BD (deduplicado por `id` de Chatwoot, que es el mismo en ambas fuentes).
- **Caso con hueco**: la BD está vacía, o su mensaje más viejo queda a más de 1 hora de la fecha de
  creación real de la conversación (`conversationCreatedAt`) → se asume un hueco al inicio del
  archivo y se hace el paginado completo (el `getMessages()` del fix anterior, con su tope de 25
  páginas) para reconstruir todo desde Chatwoot.

Implementado una sola vez en `loadConversationHistory({ conversationId, chatwootUrl, organizationId,
conversationCreatedAt, fallbackMessage })`, que reemplaza el fallback vivo/BD que cada uno de los 3
hooks de historial duplicaba por su cuenta. **Verificado en vivo** contra la conversación de prueba
Test4 #14 (un chat de Telegram reutilizado entre varias personas de prueba a lo largo de las
sesiones de QA): su archivo en `cw.messages` real tiene un hueco de ~3.5 h justo al inicio (empieza
horas después de que la conversación arrancó en Chatwoot, probablemente porque la primera
sincronización de una conversación nueva no captura sus primerísimos mensajes hasta el primer evento
de webhook relevante) — el hueco se detecta correctamente y trae las 245 mensajes completas por la
vía de respaldo, hasta el primer `/start`.

### 6.2 Nombre del lead: manda el del canal de Chatwoot, no el que capturó el bot (2026-09-07)

`getLeadName()` (`src/lib/leadDisplay.ts`, el resolver canónico de nombre de lead usado en ~24
archivos — tablas, reportes, exports) priorizaba `nombre_completo` (custom attribute que el bot
llena al conversar) sobre el nombre real del contacto/canal de Chatwoot (`meta.sender.name`). Es
razonable para una conversación real de un solo cliente, pero en un chat de prueba reutilizado entre
personas — o, en general, cualquier contacto cuyo nombre en Chatwoot cambió después de lo que le dijo
al bot — esto esconde la identidad que alguien reconoce al comparar contra Chatwoot: se buscaba un
lead por su nombre de Chatwoot y no aparecía, porque el dashboard mostraba otro nombre.

Se invirtió la prioridad: ahora manda el nombre del canal/contacto de Chatwoot, con `nombre_completo`
solo como respaldo si el canal no trae nombre. Nueva `getLeadNameHint(lead)` devuelve
`"Agendó/confirmó datos como: <nombre_completo>"` cuando ambos difieren — se muestra en la celda de
nombre del listado de Conversaciones y bajo el título de los 3 diálogos de historial, para no perder
esa segunda identidad. Como `getLeadName` es el único resolver, el cambio es consistente en toda la
app por construcción (tablas, reportes/exports Excel, etc.).

### 6.3 Regla de layout de estos diálogos

`DialogContent` no tiene alto máximo propio. Un cuerpo de alto fijo (`h-[500px]`, `max-h-[60vh]`) más
cabecera + composer + pie **desborda el viewport y corta el botón de enviar**. La estructura base,
usada en los tres:

```
DialogContent  →  flex h-[92dvh] flex-col   (solo el diálogo acota al viewport)
  DialogHeader →  shrink-0
  body         →  min-h-0 flex-1 flex flex-col sm:flex-row   (ver rediseño 2 columnas abajo)
  DialogFooter →  shrink-0
```

`dvh` y no `vh`: en móvil la barra de direcciones cambia el alto real y con `vh` el composer queda
fuera de pantalla.

### 6.4 Bug real (2026-09-07): esa regla NO alcanzaba para hacer scroll

Con la estructura de arriba ya aplicada, el historial seguía sin poder hacer scroll — solo se veía
la cola de la conversación, sin scrollbar, y no había forma de llegar a los mensajes viejos.
Diagnosticado en vivo (Chrome DevTools, midiendo `getBoundingClientRect()`/`scrollHeight` del propio
`[data-radix-scroll-area-viewport]`): el `Viewport` de Radix trae `height:100%` en su clase (`h-full`),
pero un `height` porcentual **solo resuelve cuando el alto del padre viene de un `height` explícito**,
no de `flex-1`/flex-grow — aunque el `Root` (`ScrollArea`) sí tenga un alto real y correcto vía flexbox
(confirmado: `Root.getBoundingClientRect().height` era el correcto, 235px; el `Viewport` medía 1479px,
el alto de TODO su contenido). El `Viewport` crecía silenciosamente al alto de su contenido en vez de
recortarse al del `Root`, así que Radix nunca detectaba overflow y no dibujaba scrollbar. Es un
comportamiento conocido de Radix ScrollArea (no un bug de esta app) — ver
[shadcn-ui/ui#6659](https://github.com/shadcn-ui/ui/discussions/6659) y
[radix-ui/primitives#2307](https://github.com/radix-ui/primitives/issues/2307).

**Fix, en el componente compartido** (`src/components/ui/scroll-area.tsx`, no en cada diálogo): un
`ResizeObserver` sobre el `Root` fija explícito, en `px`, el `height` del `Viewport` (`viewport.style.height
= root.clientHeight + 'px'`) — deja de depender de que `height:100%` resuelva. Como es el componente
`ScrollArea` compartido, **todo consumidor de `<ScrollArea>` en la app quedó arreglado de una sola vez**,
no solo estos 3 diálogos. Verificado en vivo: sin el fix, `scrollHeight === clientHeight` (sin overflow
real, scroll imposible); con el fix, `clientHeight` queda fijo al alto del contenedor y `scrollHeight`
refleja el contenido real, habilitando scroll genuino.

### 6.5 Rediseño a 2 columnas + mucho más grande (2026-09-07)

El diálogo, ya con scroll funcionando, seguía viéndose chico para el feedback del usuario ("se ve muy
chiquita"). Se rediseñó a 2 columnas en pantallas `sm+` (en móvil sigue apilado, una sola columna,
igual que antes):

```
body (sm+)  →  flex flex-row
  chat      →  ScrollArea flex-1        (mensajes, todo el alto disponible)
  sidebar   →  w-[420px] shrink-0, su propio ScrollArea
                (tags, "Cambiar", Seguimiento manual y composer; en Calidad,
                 solo la ficha y LeadAuditTrailPanel)
```

El propio `DialogContent` creció de `max-w-3xl` (768px) → `max-w-5xl` (1024px) → finalmente
`h-[92dvh] w-[96vw] max-w-[1600px]`, para aprovechar pantallas anchas de verdad. En Calidad,
`LeadAuditTrailPanel` vive dentro del sidebar, debajo de la ficha del lead (sin composer desde el 2026-12-29).

---

## 7. Qué se guarda y dónde

| Dato | Destino |
| --- | --- |
| Mensaje enviado | Chatwoot (`POST .../messages`) → llega al cliente por su canal real |
| Etiqueta | Chatwoot (`POST .../labels`) + evento en `labelEventClient` (auditoría del embudo) |
| `agente` y campos de cita/venta | **Contact custom attributes de Chatwoot** (`PUT /contacts/{id}`) |
| Reconciliación | `chatwoot-repair-conversations` refresca `cw.conversations_current` |

Todo pasa por `applyLeadWorkflowUpdate` (`src/features/followup/hooks/useLeadWorkflowUpdate.ts`), que
además refresca el snapshot local y dispara la reconciliación. El panel no inventa un camino de
guardado propio: reutiliza el que ya usaba el flujo humano de Seguimiento.

---

## 8. Verificación

**Automática**: `npm run check` (incluye `tests/domain/conversationMessaging.test.mjs`).

**Manual, extremo a extremo:**

1. **Pagado**: abrir una conversación de WhatsApp → aparece el contador de ventana. Enviar un mensaje
   → llega al cliente y se ve en Chatwoot. Confirmar que
   `select public.count_whatsapp_messages('<org>', <inicio_periodo>, now())` sube en 1.
2. **`agente`**: marcar "Seguimiento manual" → el contacto queda con `agente = true` en Chatwoot;
   escribirle al bot desde el canal real y comprobar que **no responde** (la ejecución de n8n muere en
   `Agent?` → `No Operation, do nothing16`). Desmarcarlo → el bot vuelve a responder.
3. **Canal sin ventana**: abrir una conversación de Telegram → el composer nunca se bloquea.
4. **Ventana cerrada**: con una conversación de WhatsApp cuyo último mensaje entrante tenga más de
   24 h, el input debe estar deshabilitado con la explicación, pero etiquetar debe seguir funcionando.
   Debe aparecer «Enviar plantilla»; **enviarla cuesta un mensaje de Meta**, así que esa prueba se
   hace con el visto bueno del dueño y a un número propio.
5. **Trial (prueba de seguridad)**: llamar a mano
   `POST chatwoot-proxy { method:"POST", path:"/conversations/<id>/messages", data:{...} }` con el JWT
   de un usuario en prueba → debe responder **403**. El candado de UI no basta como prueba.

### Pendiente de verificación en vivo

El envío real end-to-end desde **Seguimiento** (sí verificado en Conversaciones) y el
corte del bot con `agente` marcado contra un canal productivo.
