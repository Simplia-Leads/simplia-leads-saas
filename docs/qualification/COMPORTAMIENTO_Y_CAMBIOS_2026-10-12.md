# Asistente de ventas: comportamiento acordado y estado de producción

Actualizado: 12 de octubre de 2026. Este documento explica el recorrido comercial para una persona que configura el negocio y registra qué se activó realmente. El código del motor está en `supabase/functions/qualification-runtime-api/`; la interfaz está en onboarding y Asistente de Ventas.

## Qué hace cada sección

| Sección | Para qué sirve | Cuándo interviene |
| --- | --- | --- |
| Productos y servicios | Fichas con descripción, alcance, requisitos, condiciones y precios confirmados. | Responde una consulta concreta del visitante. Una pregunta aislada sobre un producto no inicia P1. |
| Preguntas filtro | Decide qué información comercial cambia la ruta y si el caso califica, se deriva o no aplica. | Empieza en P1 cuando el visitante pide cotización, recomendación, asesoría, agenda o acepta avanzar. Cada opción tiene una flecha. |
| Datos del lead | Captura datos de contacto, identificación y otros datos, uno por mensaje, con validación y persistencia. | Se piden al inicio o al preparar la agenda según la configuración. Un dato ya recibido no se repite. |
| Agenda | Ofrece horarios y confirma una reserva. | Solo después de una rama que califica, o sin árbol, cuando se cumplen los campos obligatorios y el motor autoriza ambas acciones. |

Una duda factual se responde primero. Después se solicitan los datos marcados **Al inicio**, uno por uno. Un dato temprano con **Bloquear flujo** pausa el avance comercial, pero no impide responder dudas informativas. Si el visitante quiere avanzar, comienza P1 y se siguen únicamente las flechas de la rama seleccionada. Los datos **Al agendar** llegan después de calificar y antes de confirmar la reserva. El catálogo puede consultarse entre preguntas sin perder el nodo pendiente.

P1 es la raíz visible. El editor reordena y numera las tarjetas cuando cambia la raíz; las tarjetas son plegables y muestran las salidas. No existe un máximo conversacional que trunque la rama: esta termina al llegar a **califica**, **derivar** o **no aplica**. Se conserva un límite técnico de 20 nodos y se advierte sobre rutas largas. Una respuesta confusa a una pregunta obligatoria se reformula una vez y después se deriva; la salida de una pregunta opcional se configura expresamente como **sin respuesta**.

Con el motor publicado y activo, una salida **derivar** envía al visitante un mensaje de traspaso, asigna la conversación al equipo humano configurado en Chatwoot y deja la conversación **abierta**. La agenda automática se pausa. La salida **no envía un correo propio** a los destinatarios configurados en Notificaciones del SaaS; cualquier aviso individual depende de la configuración de Chatwoot de los agentes del equipo. Si falla la asignación o falta un equipo válido, el workflow falla y debe revisarse en operación: no se debe prometer que alguien recibió un correo. A 2026-10-12, Prodeseg Test está en `enforce` con equipo configurado; PRODESEG real está en `off` y Coriesgos no tiene un equipo verificado. **No aplica** cierra esa solicitud sin reserva. **Califica** permite pedir datos y agendar, pero solo genera un SQL bajo la regla nueva si hay intención de avanzar y un contacto utilizable. Una rama terminada o una opción heredada `end_branch` no equivale a SQL. Sin árbol, una reserva confirmada o una marca humana autorizada puede generar SQL después de la hora de corte. Cada conversación se cobra a lo sumo una vez.

### Datos personalizados: qué significa cada campo

El **nombre visible** es el dato que el asistente pide al visitante, por ejemplo «la cantidad de vehículos». El **identificador interno** (`dato_1`, etc.) se genera automáticamente, solo sirve para guardar y reconocer el valor, y el visitante no lo ve. Se movió a «Avanzado» en onboarding y ajustes; conviene no cambiarlo después de usar el dato.

| Tipo | Uso | Relación con el árbol y la agenda |
| --- | --- | --- |
| Texto libre | Profesión o motivo de consulta. | Guarda una respuesta abierta. |
| Número | Cantidad de vehículos o personas. | No usar para teléfono, cédula u otros identificadores; esos son texto. |
| Opciones predefinidas | Una lista cerrada como «Individual, Familiar, Empresarial». | Guarda una selección, pero **no** cambia de pregunta ni califica. Para dirigir ramas se usan Preguntas filtro. |
| Fecha de un dato del lead | Vencimiento de póliza o fecha de nacimiento, en formato `AAAA-MM-DD`. | Es independiente de la fecha y hora de la cita o reunión, que se eligen en Agenda. |

El motor solicita automáticamente los datos **obligatorios** antes de reservar. Un dato opcional marcado «Al inicio» sí se pregunta sin bloquear; uno opcional marcado «Cuando vaya a agendar» **todavía no se pregunta automáticamente**. Ambas pantallas advierten de esta limitación. Si el negocio necesita ese dato para reservar, debe marcarlo obligatorio. Los campos Archivo siguen deshabilitados.

## Prodeseg Test: corrección aplicada

El 12 de octubre se publicó la versión **v2** solo para **Prodeseg Test**. La versión anterior v1 quedó archivada. La bienvenida «Hola, ¿cómo puedo ayudarte?» y «¿Cómo te puedo ayudar?» salieron del árbol. La raíz visible es ahora:

```text
P1 ¿Qué tipo de seguro estás interesado en contratar?
 ├─ Seguro Vehicular → ¿Cuál es el valor aproximado por el que desea asegurar el vehículo? → derivar
 ├─ Seguro Médico → ¿Para quién estás buscando el seguro?
 │   ├─ Para mí → ¿Qué cobertura o necesidad médica le interesa atender? → derivar
 │   ├─ Para mí y mi cónyuge / familia → ¿Cuántas personas desea incluir en el seguro médico? → derivar
 │   └─ Otro → derivar
 └─ Vida / Hogar / Accidentes Personales / Otro → derivar
```

Las preguntas sobre placa, cédula, correo, ciudad, edad y género ya no aparecen como bloque de texto libre. En esta configuración, correo y ciudad están activos y obligatorios **Al agendar**; identificación y edad siguen desactivadas hasta que el negocio confirme que son necesarias. La placa no se ha hecho obligatoria globalmente porque se preguntaría también a quien busca un seguro médico. Para pedirla solo en el ramo vehicular hace falta un dato condicional por rama; hasta implementarlo, un humano puede solicitarla en la derivación.

Todas las salidas comerciales de Prodeseg Test quedaron en **derivar** de forma conservadora: nadie ha definido aún cuáles deben autorizar agenda o producir SQL. La pregunta sobre valor asegurado y las dos preguntas médicas capturan contexto comercial, pero no deciden elegibilidad por sí solas. Ninguna salida antigua se convirtió en `qualify`. El equipo de derivación «Calificación de leads» de su cuenta de Chatwoot tiene un administrador asignado. La versión v2 y la instantánea del árbol están publicadas; el motor de Prodeseg Test está en **enforce**, de modo que estas ramas se derivan y no pueden abrir agenda automática. Esto es deliberado para el negocio de prueba hasta que se definan sus salidas positivas. El cobro nuevo sigue apagado.

La comprobación sintética abrió una solicitud con v2, raíz P1, y obtuvo `qualification_incomplete` al pedir autorización para agendar sin terminar la rama, también después de activar `enforce`. Una simulación del motor confirmó que un «1» en la pregunta abierta no completa el dato: aclara una vez y luego deriva; «Otro» deriva directamente. Las solicitudes sintéticas se eliminaron después de las pruebas. No se ha creado una hora de corte de cobro ni eventos SQL de la nueva regla.

**PRODESEG real y Coriesgos no se editaron.** PRODESEG conserva sus salidas ambiguas hasta que el negocio decida cuáles califican, derivan o no aplican. En Coriesgos, «Solo SOAT» y la salida de la pregunta abierta requieren la misma decisión. La cuenta de Chatwoot de Coriesgos respondió HTTP 503 al consultar equipos, por lo que tampoco hay derivación verificable allí. En PRODESEG real se creó y verificó el equipo «Calificación de leads» con un administrador; su motor sigue en `off`.

## Archivos del lead: deshabilitados

El campo personalizado **Archivo** permitiría recibir PDF o imágenes del visitante como dato de una solicitud, por ejemplo una foto de la placa o un documento. Guardarlos en Cloudflare R2 o Supabase Storage solo almacena bytes; no comprueba si el contenido es malicioso. El plan preveía un enlace privado, cuarentena, escaneo automático, acceso temporal y borrado a los 90 días. No hay un servicio de escaneo disponible, y el usuario pidió dejar los archivos deshabilitados por ahora.

Por eso la interfaz ya no ofrece **Archivo** para campos nuevos, el servidor rechaza guardar un campo de archivo activo y la API de carga devuelve indisponible por defecto. Los campos de archivo heredados, si aparecen, se pueden desactivar o cambiar de tipo. La carga de documentos del **catálogo del negocio** y el historial de **comprobantes de pago existentes** son procesos distintos; esta decisión se refiere a archivos enviados por leads durante la conversación. Los datos de texto, número, opción y fecha siguen disponibles.

## Cobros en el chat: próximamente

**Solo** `/integraciones?tab=cobros` muestra **Próximamente**. Es la función con la que el visitante pagaría un anticipo al negocio dentro de una conversación antes de reservar una cita. El formulario de métodos, monto y credenciales está oculto. El workflow de citas fija `payment_enabled=false`, evita la compuerta de cobro y elimina del prompt enviado al modelo el bloque de pago heredado. Una migración desactivó la única configuración que estaba encendida, la de Coriesgos, e impide volver a poner `enabled=true` hasta una futura migración revisada. `lead-payments-api` rechaza nuevas intenciones; conserva webhooks y revisión para conciliar una intención ya pagada y otra pendiente que existían al pausar. La reserva ordinaria sigue su flujo sin anticipo en el chat.

**El checkout y la facturación del SaaS permanecen operativos como antes**: `/checkout`, `/ajustes/elegir-plan`, `/ajustes/facturacion`, transferencia bancaria, PayPhone, confirmaciones, recordatorios y revisión administrativa. Estos cobros van del negocio a Simplia y son independientes del anticipo que un visitante pagaría al negocio. Se retiró la pausa global introducida por error.

## Qué falta para activar el motor y el cobro nuevo

1. Definir con PRODESEG y Coriesgos el resultado comercial exacto de cada salida. No convertir una opción antigua a SQL por inferencia.
2. Probar en conversaciones reales Prodeseg Test ya bajo `enforce` y comprobar la asignación humana. Sus ramas actuales derivan y detienen la agenda automática; definir cuáles califican antes de reabrir reservas automáticas en este negocio de prueba.
3. Publicar versiones revisadas con instantáneas en PRODESEG real y Coriesgos; verificar la disponibilidad de Chatwoot de Coriesgos.
4. Revisar datos por producto, especialmente placa vehicular, y decidir si se construye captura condicional por rama.
5. Crear una hora de corte de facturación por negocio únicamente después de revisar las salidas SQL. Las facturas cerradas y los consumos anteriores no se recalculan.

Los pasos de activación y reversión operativa están en [ROLLOUT.md](./ROLLOUT.md).
