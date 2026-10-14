# Asistente de ventas: comportamiento acordado y estado de producción

> **Documento histórico.** El comportamiento vigente está en el [Manual del asistente de ventas](./MANUAL_DEL_ASISTENTE_DE_VENTAS.md) (14 oct 2026). Ante una diferencia, manda el manual.

Actualizado: 12 de octubre de 2026. Este documento explica el recorrido comercial para una persona que configura el negocio y registra qué se activó realmente. El código del motor está en `supabase/functions/qualification-runtime-api/`; la interfaz está en onboarding y Asistente de Ventas.

> **Actualización del 13 de octubre:** [Conversaciones y derivaciones](./CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md) sustituye las referencias de este documento a asignación obligatoria de equipos Chatwoot, entrega de correo sin reintento y versión publicada de Prodeseg Test. La derivación ahora guarda un aviso con reintentos, no necesita equipo y Prodeseg Test tiene v4. El resto de este documento conserva el historial del diseño anterior.

## Qué hace cada sección

| Sección | Para qué sirve | Cuándo interviene |
| --- | --- | --- |
| Productos y servicios | Fichas con descripción, alcance, requisitos, condiciones y precios confirmados. | Responde una consulta concreta del visitante. Una pregunta aislada sobre un producto no inicia P1. |
| Preguntas filtro | Decide qué información comercial cambia la ruta y si el caso califica, se deriva o no aplica. | Empieza en P1 cuando el visitante pide cotización, recomendación, asesoría, agenda o acepta avanzar. Cada opción tiene una flecha. |
| Datos del lead | Captura datos de contacto, identificación y otros datos, uno por mensaje, con validación y persistencia. | Se piden al inicio o al preparar la agenda según la configuración. Un dato ya recibido no se repite. |
| Agenda | Ofrece horarios y confirma una reserva. | Solo después de una rama que califica, o sin árbol, cuando se cumplen los campos obligatorios y el motor autoriza ambas acciones. |

Una duda factual se responde primero. Después se solicitan los datos marcados **Al inicio**, uno por uno. Un dato temprano con **Bloquear flujo** pausa el avance comercial, pero no impide responder dudas informativas. Si el visitante quiere avanzar, comienza P1 y se siguen únicamente las flechas de la rama seleccionada. Los datos **Al agendar** llegan después de calificar y antes de confirmar la reserva. El catálogo puede consultarse entre preguntas sin perder el nodo pendiente.

P1 es la raíz visible. El editor reordena y numera las tarjetas cuando cambia la raíz; las tarjetas son plegables y muestran las salidas. No existe un máximo conversacional que trunque la rama: esta termina al llegar a **califica**, **derivar** o **no aplica**. Se conserva un límite técnico de 20 nodos y se advierte sobre rutas largas. Una respuesta confusa a una pregunta obligatoria se reformula una vez y después se deriva; la salida de una pregunta opcional se configura expresamente como **sin respuesta**.

Con el motor publicado y activo, una salida **derivar** envía al visitante un mensaje de traspaso, asigna la conversación al equipo humano configurado y deja la conversación **abierta**. La agenda automática se pausa. Al entrar por primera vez en este resultado, los workflows de citas y reuniones intentan enviar un correo al destinatario de **Ajustes → Notificaciones → Leads con dudas / piden asesor**, con contacto, teléfono y enlace a la conversación, usando el proveedor de correo conectado por el negocio. Un mensaje entrante repetido no genera otro aviso. Si falta un destinatario, están desactivados los avisos o falla el proveedor, la conversación permanece asignada y el error se registra en la ejecución; el envío no se presenta como garantizado. Si falla la asignación o falta un equipo válido, el workflow falla y debe revisarse en operación. A 2026-10-12, Prodeseg Test está en `enforce` con equipo configurado; PRODESEG real está en `off` y Coriesgos no tiene un equipo verificado. **No aplica** cierra esa solicitud sin reserva. **Califica** permite pedir datos y agendar, pero solo genera un SQL bajo la regla nueva si hay intención de avanzar y un contacto utilizable. Una rama terminada o una opción heredada `end_branch` no equivale a SQL. Sin árbol, una reserva confirmada o una marca humana autorizada puede generar SQL después de la hora de corte. Cada conversación se cobra a lo sumo una vez.

### Datos personalizados: qué significa cada campo

El **nombre visible** es el dato que el asistente pide al visitante, por ejemplo «profesión» o «cantidad de vehículos». El **identificador interno** (`dato_1`, etc.) se genera automáticamente, solo sirve para guardar y reconocer el valor, y el visitante no lo ve. En onboarding solo se muestra a quien entra como administrador de plataforma; el negocio nunca tiene que escribirlo. En ajustes tampoco se muestra.

| Tipo | Uso | Relación con el árbol y la agenda |
| --- | --- | --- |
| Texto libre | Profesión o motivo de consulta. | Guarda una respuesta abierta. |
| Número | Cantidad de vehículos o personas. | No usar para teléfono, cédula u otros identificadores; esos son texto. |

La interfaz para nuevos datos personalizados solo ofrece **Texto libre** y **Número**. Las opciones y fechas heredadas se convierten a texto al volver a guardar la configuración; los recorridos publicados previamente conservan su instantánea hasta publicar una versión nueva. El momento «Al inicio» o «Al agendar» solo se puede elegir para **Nombre completo** e **Identificación**. Teléfono, correo, edad, ciudad y campos personalizados quedan fijos para la etapa de agenda.

El motor solicita automáticamente los datos **obligatorios** antes de reservar. Nombre o identificación opcionales marcados «Al inicio» sí se preguntan sin bloquear; un dato opcional de la etapa de agenda **todavía no se pregunta automáticamente**. Ambas pantallas advierten de esta limitación. Si el negocio necesita ese dato para reservar, debe marcarlo obligatorio. Los campos Archivo siguen deshabilitados.

### Vocabulario y ejemplo de derivación

- **Puede continuar hacia la agenda:** terminó la rama comercial; el asistente pide los datos obligatorios y ofrece horarios.
- **Pasa al equipo humano:** el visitante recibe un mensaje que indica que un asesor revisará el caso. El workflow asigna la conversación al **equipo** configurado, la deja abierta y bloquea la reserva automática. Aparece en la bandeja del equipo y se intenta avisar al correo configurado para leads con dudas. Una persona del equipo debe abrirla y responder. Si el correo está sin configurar o el proveedor no puede enviarlo, la asignación sigue vigente y se registra el fallo.
- **No aplica:** el bot informa que esta solicitud no encaja y no ofrece horarios.

Ejemplo: si un cliente busca seguro médico para su pareja y la salida elegida es «Pasa al equipo humano», el asistente le escribe que un asesor revisará su caso en ese chat. La conversación queda asignada al equipo de calificación, abierta y sin reserva automática. Se envía un aviso al correo configurado con enlace directo, si el proveedor lo permite. El asesor continúa manualmente desde la bandeja. La salida no crea una cita ni un SQL facturable por sí sola.

El editor ofrece un **mapa visual desplegable** en SVG, con cajas para preguntas y resultados y flechas rotuladas para cada opción. Las columnas y filas dejan espacio para las etiquetas, que pueden ocupar dos líneas. Se puede ampliar, reducir, ajustar a la ventana, desplazar el fondo y mover cajas temporalmente para despejar cruces; «Restablecer» recupera la distribución automática. Al seleccionar una pregunta o una respuesta se ve su texto completo. Estos movimientos son solo una ayuda visual y no cambian el orden ni las rutas del asistente. El simulador de rutas sigue mostrando una trayectoria en texto. Las opciones se presentan en conversación o con viñetas, sin pedir un número; si el visitante escribe «2» espontáneamente, el motor aún puede interpretarlo por compatibilidad. Los prompts y los dos workflows se ajustaron para un tono comercial amable, con una pregunta por turno, respuesta factual antes de retomar la calificación y sin inventar precios.

## Prodeseg Test: corrección aplicada y versión comercial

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

La **v2** dejó todas las salidas en derivación de forma conservadora. Por indicación posterior del negocio, se publicó **v3 solo en Prodeseg Test**: conserva cinco nodos y sus ramas, cambia las preguntas a un tono más cercano y convierte todas las salidas terminadas, incluido «Otro», en **Puede continuar hacia la agenda**. Tras la última respuesta se piden correo y ciudad, que son obligatorios para reuniones, y se puede ofrecer horario. Esto no modifica PRODESEG real ni Coriesgos. El cobro nuevo sigue apagado: no hay hora de corte para Prodeseg Test y la publicación no recalcula consumo. Si «Otro» requiere revisión en el futuro, hay que cambiar esa salida explícitamente a «Pasa al equipo humano».

La comprobación sintética de v2 abrió una solicitud con raíz P1 y obtuvo `qualification_incomplete` al pedir autorización para agendar sin terminar la rama. Una simulación del motor confirmó que un «1» en una pregunta abierta no completa el dato: aclara una vez y luego deriva. Las solicitudes sintéticas se eliminaron después de las pruebas. La v3 se verificó por lectura de la instantánea publicada: cinco preguntas, ocho salidas `qualify`, nuevo bloque comercial y cero filas de corte de facturación.

**PRODESEG real y Coriesgos no se editaron.** PRODESEG conserva sus salidas ambiguas hasta que el negocio decida cuáles califican, derivan o no aplican. En Coriesgos, «Solo SOAT» y la salida de la pregunta abierta requieren la misma decisión. La cuenta de Chatwoot de Coriesgos respondió HTTP 503 al consultar equipos, por lo que tampoco hay derivación verificable allí. En PRODESEG real se creó y verificó el equipo «Calificación de leads» con un administrador; su motor sigue en `off`.

## Archivos del lead: deshabilitados

El campo personalizado **Archivo** permitiría recibir PDF o imágenes del visitante como dato de una solicitud, por ejemplo una foto de la placa o un documento. Guardarlos en Cloudflare R2 o Supabase Storage solo almacena bytes; no comprueba si el contenido es malicioso. El plan preveía un enlace privado, cuarentena, escaneo automático, acceso temporal y borrado a los 90 días. No hay un servicio de escaneo disponible, y el usuario pidió dejar los archivos deshabilitados por ahora.

Por eso la interfaz ya no ofrece **Archivo** para campos nuevos, el servidor no permite crear nuevos campos de archivo y la API de carga devuelve indisponible por defecto. Los campos heredados se normalizan a texto al volver a guardar. La carga de documentos del **catálogo del negocio** y el historial de **comprobantes de pago existentes** son procesos distintos; esta decisión se refiere a archivos enviados por leads durante la conversación. Para nuevos datos personalizados solo se ofrecen texto y número.

## Cobros en el chat: próximamente

**Solo** `/integraciones?tab=cobros` muestra **Próximamente**. Es la función con la que el visitante pagaría un anticipo al negocio dentro de una conversación antes de reservar una cita. El formulario de métodos, monto y credenciales está oculto. El workflow de citas fija `payment_enabled=false`, evita la compuerta de cobro y elimina del prompt enviado al modelo el bloque de pago heredado. Una migración desactivó la única configuración que estaba encendida, la de Coriesgos, e impide volver a poner `enabled=true` hasta una futura migración revisada. `lead-payments-api` rechaza nuevas intenciones; conserva webhooks y revisión para conciliar una intención ya pagada y otra pendiente que existían al pausar. La reserva ordinaria sigue su flujo sin anticipo en el chat.

**El checkout y la facturación del SaaS permanecen operativos como antes**: `/checkout`, `/ajustes/elegir-plan`, `/ajustes/facturacion`, transferencia bancaria, PayPhone, confirmaciones, recordatorios y revisión administrativa. Estos cobros van del negocio a Simplia y son independientes del anticipo que un visitante pagaría al negocio. Se retiró la pausa global introducida por error.

## Qué falta para activar el motor y el cobro nuevo

1. Definir con PRODESEG y Coriesgos el resultado comercial exacto de cada salida. No convertir una opción antigua a SQL por inferencia.
2. Probar en conversaciones reales Prodeseg Test v3 bajo `enforce`: verificar el tono, la captura de correo y ciudad, la oferta de horarios y la reserva. Sus ocho salidas terminadas ahora permiten agenda; la derivación humana queda disponible para ramas que el negocio decida cambiar.
3. Publicar versiones revisadas con instantáneas en PRODESEG real y Coriesgos; verificar la disponibilidad de Chatwoot de Coriesgos.
4. Revisar datos por producto, especialmente placa vehicular, y decidir si se construye captura condicional por rama.
5. Crear una hora de corte de facturación por negocio únicamente después de revisar las salidas SQL. Las facturas cerradas y los consumos anteriores no se recalculan.

Los pasos de activación y reversión operativa están en [ROLLOUT.md](./ROLLOUT.md).
