# Prodeseg Test: recorrido, datos del lead y tono (13 de octubre de 2026)

## Qué pasó

Las conversaciones de prueba 3, 4 y 5 avanzaban de manera aparente por las preguntas, pero después de la ciudad o zona horaria recibían repetidamente «Antes de ofrecer horarios, necesito completar las preguntas y datos pendientes». No se capturaban los datos del lead por separado. La respuesta a una opción ajena al catálogo, como «apuestas», sonaba rígida. El modo de emojis «moderado» tampoco se respetaba en todos los mensajes.

Hubo tres causas combinadas:

1. Una regeneración del onboarding eliminaba **también la versión publicada** del prompt y del árbol. Prodeseg Test quedó solo con borradores. El prompt de respaldo seguía conversando, pero el motor no podía abrir una solicitud con una instantánea publicada.
2. La aceptación breve de una invitación formal («sí», «sip», «va») no iniciaba el motor si el mensaje previo decía «¿Desea revisar…?». Los dos workflows trataban la respuesta como consulta informativa.
3. Una regla de n8n reemplazaba cualquier respuesta que mencionara agenda junto con una fecha por la frase genérica anterior, incluso cuando el asistente **preguntaba** la fecha preferida. Además, tras terminar la rama, una ciudad o un correo podían clasificarse como información general en vez de respuesta al dato pendiente.

## Comportamiento aplicado

- Una pregunta factual sobre productos se responde sin iniciar por sí sola la calificación. Al pedir cotización, asesoría o agenda, o al aceptar avanzar, se abre una solicitud con la versión publicada y se sigue únicamente la ruta elegida.
- Al terminar una rama que permite agenda, se piden **uno por uno** los campos activos de Datos del lead. Los opcionales pueden omitirse explícitamente; los obligatorios se validan. Una duda sobre el catálogo intercalada conserva el campo pendiente. Solo se ofrecen horarios después de que el motor autoriza la agenda.
- El motor ya interpreta nombre, correo y ciudad como respuestas al campo pendiente después de la calificación. Preguntar por una fecha preferida no equivale a afirmar disponibilidad; la autorización se vuelve a comprobar antes de reservar.
- «Otro» en las dos preguntas con opciones de Prodeseg Test ahora deriva al equipo. No abre agenda ni genera un SQL por sí solo. El resto de las rutas queda según el árbol revisado de ese negocio.
- Una respuesta no reconocida vuelve a la pregunta con una frase más cercana y opciones legibles, sin exigir números ni usar términos técnicos.
- **Emojis:** `moderate` agrega al menos uno a cada mensaje enviado (cada fragmento, incluso catálogo, preguntas y datos); `none` los elimina; `commercial_only` los reserva para bienvenida y contenido comercial. El prompt también expresa la misma regla. El valor se resuelve por negocio en cada ejecución de citas y reuniones.
- La captura temprana solo es configurable para **nombre completo** e **identificación**; los demás campos siempre se piden al agendar. Ambos pueden configurarse como obligatorios. La API y el formulario normalizan esa restricción. En Prodeseg Test actual, nombre se pide al agendar e identificación está desactivada.
- Una edición de onboarding crea un borrador sin borrar las versiones publicadas o archivadas. Las solicitudes iniciadas conservan su instantánea.

## Prodeseg Test publicado

Se publicó la versión 2 revisada de cinco preguntas. La raíz es «Te ayudo a encontrar un seguro según lo que necesitas. ¿Qué te gustaría proteger?». Las ramas médica y vehicular continúan por sus preguntas configuradas. «Otro» requiere seguimiento humano. Los campos activos son nombre completo, número celular, correo y ciudad; correo y ciudad son obligatorios. La identificación permanece desactivada. **Esto es exclusivo de Prodeseg Test; no se cambió el árbol de PRODESEG real.**

## Verificación

- `npm run check`: pasó typecheck, lint de funciones, chequeo completo de funciones, pruebas unitarias y build.
- `npm run verify:n8n`: pasaron los controles de citas y reuniones.
- Los workflows activos de n8n conservaron sus 184/187 nodos y se respaldaron antes de actualizarse.
- Una solicitud sintética no facturable abrió la versión publicada y recorrió P1 → seguro médico → «Para mí» → cobertura → nombre → omisión de teléfono → correo → Quito → `ready_to_book`, con autorización positiva. Se eliminó al terminar.
- Una segunda solicitud sintética comprobó la captura temprana obligatoria: nombre → identificación; «prefiero no» no registró la identificación y mantuvo la pregunta; al recibirla, comenzó P1. También se eliminó.
- Una tercera solicitud comprobó la respuesta ajena al catálogo: «apuestas» mantuvo P1 para aclaración y «Otro» terminó en derivación humana, sin agenda. También se eliminó.
- Se probaron los tres modos de emojis en los fragmentadores de ambos workflows.

## Reinicio de las pruebas

Tras verificar el recorrido, se eliminaron directamente las cuatro conversaciones de la cuenta 1 de Chatwoot Test 3, conservando sus contactos. Se limpiaron las filas conversacionales de Prodeseg Test en `public` y `cw`: entre ellas, 62 turnos de memoria, cuatro copias de conversación, 261 webhooks crudos y cuatro estados de inventario. Una segunda consulta devolvió cero conversaciones en Chatwoot y cero filas en las tablas conversacionales revisadas. No se borraron credenciales, configuración, pagos, facturas ni consumos asentados. El procedimiento reproducible está en [REINICIO_CONVERSACIONES_POR_NEGOCIO.md](REINICIO_CONVERSACIONES_POR_NEGOCIO.md).

La prueba sintética valida el motor y la configuración publicada. La entrega real a WhatsApp y la reserva externa requieren una nueva conversación de prueba del usuario después de la limpieza; no se consideran comprobadas por esa prueba sintética.
