# Conversaciones, derivaciones y Prodeseg Test

Actualizado: 13 de octubre de 2026. Este documento describe el comportamiento publicado en citas y reuniones. Complementa el [manual del recorrido comercial](./COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md) y sustituye sus referencias a equipos obligatorios de Chatwoot.

## Recorrido visible para el visitante

| Mensaje o situación | Respuesta y estado |
| --- | --- |
| «Hola», «ola» y saludos equivalentes | Una bienvenida breve. Se pide el primer dato configurado al inicio si existe; un webhook duplicado no vuelve a enviar el saludo. |
| «Hola, ¿qué venden?» | Se contesta la consulta concreta con el catálogo y después se retoma el dato temprano pendiente. Una pregunta de producto aislada no inicia P1. |
| «Quiero cotizar», «quiero asesoría», «sí» después de una invitación a avanzar | Se abre P1 una vez satisfecho cualquier dato temprano obligatorio. El motor sigue solo la flecha elegida. |
| «Quiero hablar con una persona/un asesor» en cualquier punto | Derivación inmediata. No se abre una pregunta filtro ni agenda. |
| «No entiendo», «tengo dudas» | Se ofrece avisar a una persona. Solo una aceptación de esa oferta vigente deriva; un rechazo retoma la pregunta pendiente. |
| Opción «Pasa al equipo humano» | Derivación inmediata sin pedir confirmación. |
| Pregunta de catálogo entre preguntas filtro | Se contesta y se conserva el nodo activo. |
| Nombre completo obligatorio al inicio | Se pide nombre y apellido, se valida y se conserva. Se pueden contestar dudas informativas mientras falte, pero no se avanza por filtros ni agenda. Un rechazo ofrece atención humana. |

Las opciones se muestran con viñetas; el visitante puede escribir naturalmente. Los números se siguen interpretando por compatibilidad, pero el asistente no los exige. El modo **moderado** añade un emoji pertinente a cada mensaje enviado y cambia icono o posición entre mensajes consecutivos; **sin emojis** los elimina; **solo bienvenida/comercial** los reserva para esos mensajes. El troceador aplica la política también a respuestas deterministas y plantillas.

## Qué ocurre al derivar

1. La transición del motor guarda `qualification_requests.status = handoff` y el turno con su identificador de mensaje. Un disparador inserta **una** fila por solicitud en `qualification_handoff_notifications`, en la misma transacción. No se necesita crear ni asignar un equipo en Chatwoot.
2. El visitante recibe un mensaje de traspaso sin promesa de tiempo. La agenda automática queda bloqueada tanto al ofrecer horarios como al confirmar; las consultas informativas todavía pueden responderse.
3. `qualification-handoff-dispatcher` envía el aviso mediante el remitente de operaciones de SES al correo de dudas configurado. Incluye nombre y contacto disponibles, producto, motivo general, respuestas comerciales no sensibles y un enlace a `Dashboard → Conversaciones → conversación exacta`. No incluye identificación ni información de salud. El enlace se resuelve dentro de la organización autenticada.
4. El mismo despachador conserva las etiquetas existentes de Chatwoot y añade `tiene_dudas` e `interesado`; un fallo de Chatwoot no impide el correo. Correo y etiqueta tienen estados y reintentos separados. El cron corre cada dos minutos; n8n también intenta el despacho inmediato y nunca bloquea su respuesta si falla.
5. La persona del equipo abre la conversación en SimpliaLeads, activa **Seguimiento manual** y continúa la atención. Hasta activar ese control, el asistente puede aclarar dudas informativas sin reiniciar calificación ni agenda.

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

## Reversión

Si falla el recorrido, cambiar solo el rollout del negocio a `off`, restaurar el JSON previo del workflow y redesplegar las Edge Functions desde el commit anterior. Se puede restaurar la versión anterior del prompt desde el historial de Asistente de Ventas. Mantener solicitudes, avisos, auditoría y facturas ya emitidas; no recalcular consumos asentados. Volver a `enforce` solo tras comprobar saludo, derivación, correo y autorización de agenda.
