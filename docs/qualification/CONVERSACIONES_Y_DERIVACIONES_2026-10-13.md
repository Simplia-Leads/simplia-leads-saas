# Conversaciones, derivaciones y Prodeseg Test

Actualizado: 14 de octubre de 2026 (ver [Corrección del 13 de octubre (noche)](#corrección-del-13-de-octubre-noche-identidad-bienvenida-opciones-derivación-y-etiquetas)). Este documento describe el comportamiento publicado en citas y reuniones. Complementa el [manual del recorrido comercial](./COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md) y sustituye sus referencias a equipos obligatorios de Chatwoot.

## Recorrido visible para el visitante

| Mensaje o situación | Respuesta y estado |
| --- | --- |
| Primer mensaje de la conversación («hola», «info», «quiero cotizar»…) | Siempre la misma bienvenida determinista en usted («👋 ¡Hola! Bienvenido a {negocio}. Soy el asistente de {negocio}…») y la pregunta del primer dato configurado. Un webhook duplicado no vuelve a enviar el saludo. |
| «¿Qué venden?» como primer mensaje | Bienvenida + respuesta del catálogo + pregunta del primer dato. Una pregunta de producto aislada no inicia P1. |
| «Quiero cotizar», «quiero asesoría», «sí» después de una invitación a avanzar | Se abre P1 una vez satisfecho cualquier dato temprano obligatorio. El motor sigue solo la flecha elegida. |
| «Quiero hablar con una persona/un asesor» en cualquier punto | Derivación inmediata. No se abre una pregunta filtro ni agenda. |
| «No entiendo», «tengo dudas» | Se ofrece avisar a una persona. Solo una aceptación de esa oferta vigente deriva; un rechazo retoma la pregunta pendiente. |
| Opción «Pasa al equipo humano» | Derivación inmediata sin pedir confirmación. |
| Pregunta de catálogo entre preguntas filtro | Se contesta y se conserva el nodo activo. |
| Nombre completo obligatorio al inicio | Se pide nombre y apellido y se valida: un texto que no es un nombre («quiero información») nunca se guarda como nombre. Si el visitante pregunta algo, se responde y se añade «🔒 Para continuar, aún necesito: • Su nombre y apellido»; si escribe otra cosa, solo ese recordatorio. Con el nombre, «Mucho gusto, {nombre}.» y P1. Un rechazo ofrece atención humana. |

Las opciones se muestran con viñetas; el visitante puede escribir naturalmente: se aceptan números («2», «opción 2»), ordinales («la segunda»), etiquetas parciales y errores de escritura («vehciul») sin modelo, y sinónimos («carro») con gpt-4.1-mini. El modo **moderado** añade un emoji pertinente a cada mensaje enviado y cambia icono o posición entre mensajes consecutivos; **sin emojis** los elimina; **solo bienvenida/comercial** los reserva para esos mensajes. El troceador aplica la política también a respuestas deterministas y plantillas.

## Qué ocurre al derivar

1. La transición del motor guarda `qualification_requests.status = handoff` y el turno con su identificador de mensaje. Un disparador inserta **una** fila por solicitud en `qualification_handoff_notifications`, en la misma transacción. No se necesita crear ni asignar un equipo en Chatwoot.
2. El visitante recibe un mensaje de traspaso sin promesa de tiempo. La agenda automática queda bloqueada tanto al ofrecer horarios como al confirmar; las consultas informativas todavía pueden responderse.
3. `qualification-handoff-dispatcher` envía el aviso mediante el remitente de operaciones de SES al correo de dudas configurado. Incluye nombre y contacto disponibles, producto, motivo general, respuestas comerciales no sensibles y un enlace a `Dashboard → Conversaciones → conversación exacta`. No incluye identificación ni información de salud. El enlace se resuelve dentro de la organización autenticada.
4. El mismo despachador escribe el conjunto canónico `tiene_dudas` + `interesado`, conservando solo las etiquetas que puso un humano (`seguimiento_humano`, `cita_agendada_humano`, `venta_exitosa`) y sin tocar una conversación ya en `cita_agendada` — el mismo conjunto que escribe n8n, para que no se pisen (antes sumaba sobre las existentes y `label lead` las borraba segundos después); un fallo de Chatwoot no impide el correo. Correo y etiqueta tienen estados y reintentos separados. El cron corre cada dos minutos; n8n también intenta el despacho inmediato y nunca bloquea su respuesta si falla.
5. La persona del equipo abre la conversación en SimpliaLeads, activa **Seguimiento manual** y continúa la atención. Hasta activar ese control, el asistente sigue respondiendo con normalidad cualquier duda (precios, coberturas, requisitos) sin reiniciar calificación, sin ofrecer reuniones y sin agendar; solo una nueva petición de asesor recibe el texto breve «Ya le avisé a nuestro equipo…».

El estado del aviso se consulta en `public.qualification_handoff_notifications`: `pending`, `processing`, `sent`, `failed` o `no_recipient`; `last_error`, `attempts`, `sent_at`, `chatwoot_label_status` y `chatwoot_label_error` permiten diagnóstico. `no_recipient` requiere configurar el correo de dudas y volver a poner el registro en `pending` de forma autorizada. La clave primaria `request_id` evita duplicar avisos por webhooks repetidos. Si el proceso cae después de que SES acepta el correo y antes de guardar `sent`, un reintento podría enviar una segunda copia: ese límite del proveedor debe revisarse con el ID de SES antes de forzar un reenvío manual.

La conversación 7 de Prodeseg Test, que quedó en `handoff` tras un HTTP 404 al asignar un equipo inexistente, se recuperó mediante la migración `20261013100000`. Se confirmó un solo intento de correo con estado `sent`, etiqueta `tiene_dudas` e imposibilidad de agendar (`qualification_incomplete`). Sus mensajes originales se conservaron.

## Configuración publicada en Prodeseg Test

La versión **v4** está publicada solo para Prodeseg Test. Tiene cinco preguntas comerciales, «Accidentes Personales → seguimiento humano» y las dos salidas «Otro → seguimiento humano». Nombre completo está activo, es obligatorio, se pide al inicio y bloquea el avance comercial. El estilo es moderado.

El catálogo contiene seis fichas de **simulación**: Vehicular con USD 39,90 mensuales ficticios; Médico con rango ficticio USD 45–120; Vida, Hogar, Accidentes y asesoría sin precio confirmado. Cada cifra del índice está precedida por `SIMULACIÓN`. No son cotizaciones ni ofertas reales. Las fichas permiten probar lista, detalle, precio conocido, rango, precio desconocido y derivación. No se copiaron a PRODESEG real ni a otros negocios.

La captura de archivos sigue deshabilitada hasta contar con un escáner antimalware. Nada de esta publicación activa cobro SQL nuevo: no se creó una hora de corte de facturación ni se cambió la tarifa.

## Verificación operativa

- `npm run check` cubre tipos, paridad del motor, compilación y pruebas de interfaz/dominio.
- `verify:n8n` comprueba el grafo y los nodos de citas y reuniones. `tests/features/qualificationN8nWiring.test.mjs` exige que la derivación no use `/assignments` y que el aviso use el despachador.
- La migración, las tres Edge Functions y los cinco nodos cambiados de cada workflow se desplegaron. Los JSON previos de n8n y la versión previa del proyecto están respaldados en `scripts/.n8n_backups/` y `scripts/.qualification_backups/` (ignorados por Git porque pueden contener datos operativos).
- Para pruebas manuales, mantener las conversaciones 6–9 como evidencia; abrir un chat nuevo para cada escenario de bienvenida, producto, nombre, P1, «Otro», dudas, derivación y agenda. Los cupos por sede se prueban en un negocio de citas con sedes existentes; Prodeseg Test es de reuniones.

## Corrección del 13 de octubre (noche): identidad, bienvenida, opciones, derivación y etiquetas

Origen: prueba real del usuario en Prodeseg Test (conversaciones 6 a 12 de `chatwoot-test3`). Se confirmaron estas causas en el código y en `qualification_requests`/`qualification_turns`:

| Síntoma visto | Causa real | Corrección |
| --- | --- | --- |
| «Hola, soy el **asistente virtual** de…» | Texto fijo en `QUALIFICATION_DIRECT_REPLY` y en las plantillas de bienvenida del compilador; no había ninguna regla de identidad. | **Regla de identidad para todos los negocios**: en `BOT_BUILD_REQUEST`, con efecto inmediato y sin regenerar, y en el compilador para las versiones nuevas (`BOT_IDENTITY_RULES`). El asistente se presenta como «el asistente de {negocio}» y nunca dice bot, chatbot, asistente virtual, agente, IA ni sistema automatizado. Si alguien pregunta en serio si habla con una persona, **no afirma ser una persona**: dice que es el asistente del negocio y ofrece pasarlo con alguien del equipo. `BOT_PARSE_RESPONSE` sanea el texto como red de seguridad; no toca «agente de seguros», que es vocabulario legítimo. |
| Tres chats nuevos recibieron tres bienvenidas distintas | Solo un saludo puro producía la bienvenida determinista; «info» o una pregunta iban al modelo, que improvisaba con `PLANTILLA_BIENVENIDA_FALTAN_DATOS`. | El primer mensaje de una conversación recibe **siempre** la misma bienvenida determinista, en usted: «👋 ¡Hola! Bienvenido a {negocio}. Soy el asistente de {negocio} y con gusto le ayudo.» más el primer dato configurado. Si ese primer mensaje trae una pregunta concreta (`welcome_answer`), se arma *bienvenida + respuesta del modelo + pregunta del dato*. n8n envía `firstContact` cuando no hay ningún mensaje previo del asistente en la memoria. |
| «🔒 Para continuar, aún necesito…» al primer contacto | El modelo eligía esa plantilla por su cuenta. | Esa frase solo aparece cuando **ya se pidió** el dato y el visitante respondió otra cosa: si pregunta algo, el modelo responde y el sistema añade el recordatorio. Si escribe otra cosa sin pregunta («quiero cotizar»), la respuesta es solo determinista: «Con gusto le ayudo con eso. 🔒 Para continuar, aún necesito: • Su nombre y apellido». Si el modelo copia la plantilla de datos faltantes, se retira antes de añadir el recordatorio, para que no salga duplicado. |
| «quiero ifnoracion» se guardó como **nombre** y la conversación saltó a P1 | `validateLeadValue` aceptaba como nombre cualquier par de palabras. | `extractPersonName` (`_shared/qualification-intent.ts`) rechaza mensajes con palabras que no son nombres (quiero, información, hola, seguro, precio, cotizar…), con dígitos o «?» y de más de 5 palabras. Extrae «me llamo / soy / mi nombre es». Con una sola palabra pide el apellido. Tras capturar el nombre saluda: «Mucho gusto, Justin.» |
| «vehciul», «veicular», «accidentes», «accidents personaes» no se entendían y terminaban derivados | (1) El motor solo aceptaba la etiqueta exacta. (2) **Más grave**: con un dato inicial ya pedido (`early_capture_started`), todo turno posterior se marcaba como «respuesta» sin pasar por el clasificador, **incluso dentro de las preguntas filtro**, así que el modelo nunca se consultaba. | `matchQualifyingOptionKeys` (motor + espejo de dominio): números, «opción 2», «#3», ordinales («la segunda»), etiquetas parciales y errores de escritura (Damerau-Levenshtein contra el prefijo de la etiqueta). Solo acepta un candidato único y no decide si hay una negación o un empate. Lo ambiguo va a **gpt-4.1-mini** (`temperature 0`, JSON), que resuelve sinónimos («carro» → Vehicular) y respuestas ajenas a la opción «Otro» si existe. El clasificador sigue sin poder elegir destinos. El enrutamiento se corrigió para que una pregunta filtro activa siempre pase por el clasificador. |
| Chat «bloqueado» tras derivar, repitiendo «Ya avisé al equipo…» | En `status=handoff` solo se respondía si el mensaje traía «?» **y** una palabra clave. | Tras derivar, **cualquier** mensaje se responde con normalidad (`answer_catalog`), con la agenda bloqueada por `authorize_booking`. Solo una nueva petición de asesor recibe el texto breve «Ya le avisé a nuestro equipo…». El modelo no ofrece reuniones ni agenda en ese estado, y si cierra con una oferta de ese tipo se le retira. |
| Etiquetas incoherentes: `cita_agendada` sin reserva y `tiene_dudas` que se ponía y se quitaba en 2 s | Tres causas. (1) El matcher por frases clasificaba mensajes deterministas y ofertas («¿coordinamos una reunión?») como cita. (2) `label lead` **reemplaza** todo el conjunto y borraba lo que el despachador acababa de poner. (3) **Fallo heredado que afectaba a todos los negocios**: el nodo «Is there a stored poduct?» marcaba `cita_agendada` en cada turno si el contacto tenía el atributo `producto`, y ese atributo se detecta temprano desde el §40, antes de cualquier reserva. | Con el motor en `enforce`, la etapa sale del **estado de la solicitud** (`PIPELINE_STAGE_MATCHER`, al final): bienvenida → `bienvenida`; preguntas → `solicita_informacion`; rama que califica / agenda → `interesado`; derivación → `tiene_dudas` + `interesado`; no aplica → `desinteresado`. Nunca retrocede de etapa y no toca etiquetas que un humano puso (`seguimiento_humano`, `cita_agendada_humano`, `venta_exitosa`). `cita_agendada` solo la ponen los nodos de reserva real; en n8n v1 su rama corre después, así que siempre ganan. «Is there a stored poduct?» exige ahora que la conversación ya tenga `cita_agendada`. El despachador escribe el mismo conjunto canónico. «have doubts?» ya no duplica el correo del despachador. |
| Correo de derivación poco claro | Texto corto sin pasos. | `_shared/handoff-email.ts` (`buildHandoffEmail`), en lenguaje natural y con la marca del negocio. Incluye el cliente y su contacto, lo que le interesa, las preguntas con sus respuestas (las de salud o identificación salen como «dato reservado»), el ID de la conversación y el botón **Abrir la conversación**. Los pasos numerados, por si no se abre sola: Conversaciones → escribir el ID en el buscador (o ampliar fechas) → «Ver historial» en la columna «Historial de mensajes» → activar **Seguimiento manual**. |
| Mezcla de «tú» y «usted» | El prompt exige usted; los textos deterministas usaban tú. | Todos los textos deterministas usan usted. **Pendiente del negocio:** las preguntas filtro de Prodeseg Test están escritas en tú («¿Qué te gustaría proteger?»). Es texto configurado por el negocio y se cambia en Asistente de Ventas → Preguntas filtro; no se reescribió por su cuenta. |

**Modelo:** el bot de los dos workflows y el clasificador de opciones pasan de `o3-mini` a **`gpt-4.1-mini`** para todos los negocios (cada uno lo paga con su `openai_api_key_bot`). El bot usa `temperature 0.3`. El modelo solo interviene para responder dudas y para interpretar lo ambiguo; bienvenida, recordatorios, opciones, derivación y etiquetas son código.

**Troceador de mensajes** (`RESPONSE_CHUNKER_FINAL`, los dos workflows):

- Una línea como «Para atenderle mejor, ¿me comparte su nombre y apellido?» ya no se parte en el «¿».
- El recordatorio «🔒 Para continuar…» va en su propia burbuja con su candado.

### Verificación (13–14 de octubre)

- `npm run check` en verde y `npm run verify:n8n` en verde, con la regla nueva **§58**.
- Pruebas nuevas:
  - `tests/features/conversationIdentityLabels.test.mjs`: ejecuta el código real de los nodos de ambos workflows y el correo.
  - Casos difusos, numéricos y ordinales en `tests/domain/qualifyingRuntime.test.mjs`.
  - Nombre y preguntas sin «?» en `tests/domain/qualificationIntent.test.mjs`.
- **QA en vivo de punta a punta** por la API del widget de Chatwoot (firma HMAC real → n8n → runtime), con `scripts/qualification/qa-widget-prodeseg-test.mjs`. Fueron 48 turnos pagados con una clave QA temporal, que después se retiró: la clave original se restauró y se comprobó por hash. Resultados finales:
  - bienvenida idéntica en cada chat nuevo;
  - «quiero información» con el nombre pendiente → información + un solo recordatorio;
  - «quiero cotizar» → recordatorio determinista;
  - «Justin Gómez» → «Mucho gusto, Justin.» + P1;
  - «vehciul», «carro», «2», «la primera», «opción 3» y «accidents personaes» → la opción correcta;
  - «apuestas» → «Otro» → derivación (configurada así en Prodeseg Test);
  - «quiero hablar con un asesor» → derivación, después sigue respondiendo y no ofrece reuniones;
  - «¿eres un bot?» → «Soy el asistente de Prodeseg Test… puedo pedir que una persona de nuestro equipo continúe»;
  - etiquetas sin parpadeo ni `cita_agendada` falsa;
  - 8 de 8 avisos de derivación `sent` con su etiqueta `sent`.
- Prodeseg Test publicó la **v5**, recompilada sin IA con la regla de identidad y la bienvenida nueva (`scripts/qualification/republish-prodeseg-test-identity.mjs`).
- Al terminar se borraron todas las conversaciones **y contactos** de Prodeseg Test en Chatwoot y en Supabase (`reset-prodeseg-test-conversations.mjs --with-contacts --apply`). La facturación (`billing_qualified_leads`) y la configuración se conservan a propósito.

**Hallazgo operativo:** el primer intento de QA no recibió respuesta porque eran las 23:30 y Prodeseg Test atiende de 09:00 a 18:00. No era un fallo: «activation schedule» corta el flujo fuera de horario. Para probar de noche hay que ampliar el horario temporalmente; se hizo así y se restauró.

**Scripts:**

- `scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs`: parche idempotente de `n8n/workflows/*.json`.
- `scripts/qualification/deploy-identity-welcome-labels.mjs`: despliegue acotado de esos nodos, con respaldo en `scripts/.n8n_backups/`.
- `scripts/qualification/qa-widget-prodeseg-test.mjs`: QA en vivo, exige `--confirm-cost` y tiene tope de 50 turnos.

## Reversión

Si falla el recorrido, cambiar solo el rollout del negocio a `off`, restaurar el JSON previo del workflow y redesplegar las Edge Functions desde el commit anterior. Se puede restaurar la versión anterior del prompt desde el historial de Asistente de Ventas. Mantener solicitudes, avisos, auditoría y facturas ya emitidas; no recalcular consumos asentados. Volver a `enforce` solo tras comprobar saludo, derivación, correo y autorización de agenda.
