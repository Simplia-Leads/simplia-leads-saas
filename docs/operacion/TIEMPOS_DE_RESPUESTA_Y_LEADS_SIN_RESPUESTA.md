# Tiempo de respuesta y leads sin respuesta, por asesor

| Campo | Valor |
|---|---|
| Documento | Métrica de tiempos de respuesta de Seguimiento |
| Versión | 1.1 |
| Fecha | 2026-12-01 |
| Estado | 🟡 Fuera de pantalla desde el 2026-12-01; su reemplazo en Operación es la fase 3 del plan (`PROJECT_STATUS.md`). La serie de datos (`lead_human_replies`) sigue grabándose desde el 2026-11-26 |
| Decisión del dueño | 2026-11-26: los **dos** relojes, diferenciados y con porcentajes («así super completo robusto y que se entienda estas diferencias»); el aviso de derivación va al asesor **y además** a los configurados; el reparto también se dispara al derivar. 2026-12-01: las dos tarjetas salen de Seguimiento (que queda para el trabajo de todo el equipo) y se rehacen en **Operación**: General y Por asesor (respondidos, sin responder —incluye los que solo respondió el asistente— y tiempo promedio desde la asignación), con la lista de casos que llegan a un asesor en cada negocio y sin mencionar la herramienta de mensajería |

## 1. Qué muestra

**Hoy no se pintan en ninguna pantalla.** Se quitaron de Seguimiento el 2026-12-01 y su reemplazo es una
tarjeta en Operación (fase 3). Los componentes (`ResponseTimeCards.tsx`), el hook y la RPC
`followup_response_metrics` siguen en el código hasta que la fase 3 los reemplace. Lo que mostraban, en
**Seguimiento**, eran dos tarjetas, cada una con vista **General** y **Por asesor** (solo para quien ve todo el
negocio: dueño, `company_admin`, `project_admin`, `platform_admin`):

- **Tiempo de respuesta** — dos relojes y los tres porcentajes.
- **Leads sin respuesta** — cuántos no recibieron nada y cuántos recibieron solo al asistente.

Respetan el selector de fechas de arriba del módulo, porque son una medición. «Leads para atender»
lo ignora a propósito, porque es una cola de trabajo.

## 2. Los dos relojes

| Reloj | Arranca | Para qué sirve |
|---|---|---|
| **Espera del cliente** | Cuando el lead necesitó una persona: el motor lo derivó (`qualification_turns.action = 'handoff'`) o el asistente no pudo atenderlo (`assistant_incidents`). El mismo instante que lo pone en «Leads para atender» | Es lo que sufre el cliente, incluida la espera antes de que alguien lo tomara |
| **Tiempo del asesor** | Cuando quedó en manos de alguien: lo primero entre la etiqueta de cola configurada (`cw.conversation_label_events_v2`) y `lead_assignments.assigned_at` | Mide al equipo sin cargarle la espera previa |

Los dos **terminan** en la primera respuesta humana registrada (§4). Cada uno reporta promedio,
mediana y número de muestras.

`assigned_at` sirve como inicio porque `assign_lead_to_advisor` **retorna antes** cuando la fila ya
está `open` (migración `20260824140000`, líneas 128-137): no se sobreescribe mientras la asignación
sigue abierta. Un traspaso sí lo reinicia, y eso es correcto — el reloj del asesor nuevo empieza
cuando lo recibe.

## 3. Los tres resultados, y por qué son tres

| Cubeta | Qué significa | Certeza |
|---|---|---|
| **Respondió una persona** | Hay una fila en `public.lead_human_replies` | Sí |
| **Respondió el asistente** | Salió un mensaje al cliente, pero ninguna persona respondió desde la app | No se sabe quién: casi siempre el asistente, posiblemente alguien escribiendo directo en Chatwoot |
| **Sigue sin respuesta** | No salió nada después | Sí |

Los porcentajes suman **exactamente 100** (método del resto mayor, `responseMixShares`): tres
tercios redondeados por separado darían 99 %, y quien ve eso deja de confiar en el resto.

La cubeta del medio es la que explica la diferencia entre lo que se puede afirmar y lo que no. Sin
ella habría que mentir en una de las otras dos.

## 4. De dónde sale «quién respondió»

`public.lead_human_replies` (migración `20261126160000`), escrita por **`chatwoot-proxy`** tras un
envío exitoso: es el único punto del sistema que sabe qué persona pulsó enviar. El insert no bloquea
el envío — el mensaje ya salió hacia el cliente, y perder la métrica es preferible a devolver un
error por algo que ya ocurrió. Las notas privadas no cuentan.

**Límites, que la tarjeta dice en pantalla:**
- Una respuesta escrita **directamente en Chatwoot** no queda registrada. Es coherente con la
  dirección del producto («nunca a Chatwoot, siempre a la app»), pero es un punto ciego real.
- **No hay historial anterior al 2026-11-26.** La serie empieza con esta migración.

## 5. Hallazgos negativos (lo que NO funcionó, con la evidencia)

Esto es lo más valioso del documento: ahorra repetir los callejones sin salida.

1. **«El primer mensaje saliente después de derivar» NO mide a una persona.** Medido en producción el
   2026-11-26 sobre Prodeseg Test: 22 leads derivados, 5 con saliente posterior, mediana **1,5 min**.
   Ese mensaje es el del propio asistente («Ya le avisé a nuestro equipo…»), que no se calla al
   derivar. Esa métrica habría puesto «1 min 30 s de tiempo promedio de respuesta» en la tarjeta de
   un negocio donde nadie respondió nunca.
2. **Los mensajes no dicen quién respondió.** Todas las respuestas salen con el único token de
   Chatwoot del negocio (`chatwoot-proxy` resuelve `chatwoot_api_token` y nunca reenvía la identidad
   del usuario). En `cw.messages_v2`, los salientes públicos traen `sender_type` **NULL** y hay **un
   solo `sender_id` distinto por negocio** (Prodeseg: 60 salientes, un remitente). Asistente,
   campañas y cada asesor son indistinguibles.
3. **Descontar los mensajes del asistente cruzando con `public.n8n_chat_histories` no sirve.** De 27
   salientes posteriores a una derivación en Prodeseg Test, ese cruce identifica **5**. Los otros 22
   son líneas de plantilla que n8n pega directamente y que nunca entran al historial del modelo. (Y
   el texto va en `message->'data'->>'content'`, no en la columna `content`, que está vacía.)
4. **`cw.conversations_current_v2.last_incoming_message_at` y `last_outgoing_message_at` están
   declaradas pero nadie las escribe**: son siempre NULL. No usarlas.
5. **`getFirstResponseSeconds`** (`src/application/dashboard/metrics/responseMetrics.ts`) mide
   `first_reply_created_at - created_at`, o sea la **primera respuesta de la conversación**, que en un
   lead atendido por el asistente es la del asistente. Sirve para la tarjeta de Operación, no para
   medir a una persona.
6. **`buildOwnerPerformance`** da «sin respuesta» por responsable, pero agrupa por un **nombre de
   texto libre** (`resolvedAttrs.responsable` ‖ `meta.assignee.name`) que no se puede enlazar con
   `lead_assignments.assigned_user_id`. No se puede extender para esto.
7. **`slaPercentage` es un `0` fijo** en `operationalMetrics.ts`, sin ningún consumidor en la UI. No
   rellenarlo de pasada: haría que un campo muerto empiece a afirmar cosas.
8. **El desplegable «Asesor» de Seguimiento no listaba a nadie** hasta hoy (solo «Todos» y «Sin
   asignar»), porque `public.user_profiles` tiene RLS de «solo yo» y el navegador no puede resolver
   el nombre de otra persona. Ahora los nombres salen de `public.lead_assignment_advisors`.

## 6. Dónde vive

| Pieza | Qué hace |
|---|---|
| `public.lead_human_replies` (mig. `20261126160000`) | Quién respondió y cuándo. Nunca se purga por antigüedad |
| `public.followup_response_metrics(uuid, timestamptz, timestamptz, text[])` (mig. `20261126170000`, corregida en `20261126180000`) | Los dos relojes, las tres cubetas y los conteos, en una fila `total` más una por asesor |
| `public.lead_assignment_advisors(uuid)` (mig. `20261126180000`) | Los nombres del filtro «Asesor» |
| `src/domain/followup/responseMetrics.ts` | Porcentajes, orden y textos de estado vacío. Puro |
| `src/domain/dashboard/durations.ts` | `formatDuration`, compartido con Operación |
| `src/infrastructure/supabase/FollowupResponseClient.ts` | Las dos RPC |
| `src/features/followup/hooks/useFollowupResponseMetrics.ts` | Carga, con degradación si falla |
| `src/features/followup/components/ResponseTimeCards.tsx` | Las dos tarjetas |
| `tests/features/followupResponseMetrics.test.mjs` | Guarda: sin muestras es «Sin datos», nunca «0 s» |

Las etiquetas de la cola **las pasa el cliente** (`p_queue_labels`), no las lee el SQL:
`useHumanFlowConfig` ya las normalizó, y leerlas en SQL obligaría a duplicar la trampa de
`cw.dashboard_tag_settings` (arreglos guardados como `[]` que caen al estándar). La función
igualmente hace `coalesce(nullif(p_queue_labels,'{}'), array['seguimiento_humano'])` como defensa.

## 7. Cómo se degrada

Nunca con un 0 que parezca real:

- Sin leads en el período → «Ningún lead necesitó a una persona en este período.»
- Con leads y sin respuestas humanas → el conteo se muestra, el promedio dice «Sin datos» y un aviso
  ámbar explica cuántos leads son.
- Sin asesores asignados → la vista Por asesor explica que el reparto se activa al derivar o al pasar
  el lead a seguimiento humano, y remite a Ajustes → Equipo para cubrir productos.

## 8. Pendiente

- **El correo de derivación de n8n NO duplica al del despachador. No lo "arregles".** Existe un
  segundo emisor en los flujos (`have doubts?` → `link id2` → `Send a message2 Fields` →
  `Send a message2`, que sale del buzón del propio negocio), pero **no se dispara**: la condición del
  IF es
  `runtime_override === true ? 'runtime_handoff' : pipeline_stage` comparado contra `'tiene_dudas'`,
  así que con el motor en `enforce` el lado izquierdo vale `'runtime_handoff'` y **nunca** coincide.
  Y el motor está en `enforce` para todos (sin fila en `qualification_runtime_rollouts` queda ahí);
  comprobado el 2026-11-26 en los seis negocios de producción. Ese candado es deliberado y la regla
  §58 de `verify:n8n` lo dice: «'have doubts?' no duplica el correo del despachador».
  - **Riesgo latente, no activo:** si algún negocio se pusiera en `off`, ese nodo sí enviaría y
    **ignoraría `notify_doubts`** (su única puerta es `scheduling_mode !== 'real'`). Pero en `off` el
    motor no registra derivación, así que el despachador tampoco enviaría: sería el único aviso, no
    un duplicado. Solo valdría la pena tocarlo si se decide volver a usar `off` en producción.
- **Registrar también las respuestas escritas en Chatwoot**, si alguna vez hay webhook que las
  distinga. Hoy caen en «respondió el asistente».
- **Poner `seguimiento_humano` automáticamente al derivar** encendería la cola, el reparto y el reloj
  del asesor de golpe, pero `leads_to_attend` **excluye** las conversaciones con esa etiqueta, así que
  los leads desaparecerían de «Leads para atender». Es una decisión de producto con su propia QA.
