# Guion y acta — Reunión de configuración inicial

| Campo | Valor |
|-------|-------|
| Código | SL-ONB-002 |
| Versión | 1.2 |
| Estado | **Vigente** |
| Fecha | 15 de octubre de 2026 |
| Responsable | Simplia — Implementación |
| Audiencia | **Uso interno.** Implementación, Account Management, Soporte |
| Documento hermano | `KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` (se entrega al cliente; incluye las guías paso a paso) |
| Modalidad | Una sesión de **120 minutos**. **El cliente comparte pantalla y llena**; Simplia guía |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-20 | Primera edición. Reemplaza operativamente la "reunión de alta" de `docs/journey/SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md` §7, que era de 45-60 min y anterior al wizard actual. |
| 1.1 | 2026-08-20 | Se descartan los guiones de videos nuevos: se usan los 4 que **ya existen** en el paso "Activación", enlazados desde su sección del kit. Sedes y preguntas filtro dejan de pedirse en el Excel (que queda reducido a productos y servicios) y se llenan en el kit. Se añaden los requisitos de canales de Meta al gate y el registro de **respuestas** en el acta, no solo de preguntas. |
| 1.2 | 2026-10-15 | **La configuración se rediseñó** (`docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md`): 3 partes arriba y pasos con nombres nuevos. La agenda, los bloques y el acta usan ahora los nombres que ve el cliente. Nueva §3.5 con lo que cambia en la conducción: el paso se comparte por enlace (`?paso=`), lo escrito sin guardar no se pierde, «Ver un ejemplo» trae un clip por pantalla y «¿Te ayudo?» deriva a WhatsApp. Los 4 Loom de Google, Microsoft, Meta Ads y Meta CAPI se reemplazaron por guías paso a paso dentro de la app (solo OpenAI conserva su Loom): Anexo A rehecho. **Corregido también**: el cierre pedía abrir un ticket de canales asistidos para Facebook, Instagram o TikTok; desde el 7-oct-2026 los conecta el propio negocio desde Integraciones. |

---

## 1. Objetivo de la sesión

Dejar el asistente del negocio **generado** y sus **3 integraciones obligatorias completas** en una sola sesión de 2 horas, con el cliente tecleando en su propia cuenta.

**No** es una sesión de capacitación del dashboard. La capacitación se cubre con los videos del Centro de Ayuda una vez que la cuenta está activa. Mezclar ambas cosas fue el error del formato anterior: se explicaba el dashboard antes de que el asistente existiera.

### 1.1 Por qué el cliente llena y no nosotros

Decisión de producto, no de conveniencia: el negocio va a seguir editando su catálogo, sus preguntas filtro y su agenda desde **Asistente de Ventas** durante toda la relación. Si la primera vez la llena Simplia, nunca aprende dónde está cada cosa y cada cambio posterior se convierte en un ticket. La sesión es, de hecho, su capacitación práctica.

**El costo de esta decisión es tiempo**: el cliente teclea más lento que nosotros. Por eso el kit previo no es opcional y por eso existe el gate de la sección 2.

---

## 2. Gate de entrada — mantener o reprogramar

**Se revisa en T-1. No es negociable.** Reprogramar cuesta una hora; hacer una sesión sin insumos cuesta dos horas y además deja al cliente con la sensación de que el producto es complicado.

### 2.1 Bloqueantes duros (falta cualquiera ⇒ se reprograma)

| # | Condición | Cómo se verifica |
|---|---|---|
| 1 | Pago inicial aprobado y acceso desbloqueado | `/admin` → Activaciones → Revisión de pago |
| 2 | El negocio entra a su configuración inicial | Confirmación del cliente o prueba en vivo |
| 3 | Fuentes registradas y **análisis terminado** | El paso de análisis muestra las fuentes en estado completado o parcial |
| 4 | Datos internos listos (ticket, LTV, CAC, modelo) | Kit devuelto con la sección 4 llena |
| 5 | Cuenta de Google decidida y **cliente OAuth creado** | Kit §11.1, las 5 casillas marcadas |
| 6 | Cuenta de OpenAI **con saldo** y secret key generada | Kit §11.2, las 5 casillas marcadas |
| 7 | Los 3 correos de notificación definidos | Kit §11.3 |
| 8 | Participantes confirmados: quien decide, quien conoce la operación, quien tiene acceso técnico | Confirmación por escrito |

### 2.2 No bloqueantes (se puede sesionar y resolver en vivo o después)

- Catálogo incompleto → se cargan las 10 fichas principales y el resto queda como deuda.
- Preguntas filtro sin diseñar → se dejan desactivadas y se retoman después desde Asistente de Ventas.
- Meta Ads y CAPI → opcionales, se configuran después desde Integraciones.
- Canales asistidos (Facebook, Instagram, TikTok) → se abre el ticket al cierre.
- Canales de Meta sin preparar → no bloquea la sesión (el asistente se genera igual), pero **sí bloquea que el negocio reciba mensajes**, que es lo que él percibe como "estar funcionando". Si el número de WhatsApp no está liberado o falta el portafolio comercial, dilo en la apertura y deja fecha comprometida en el acta: es lo que más se subestima.

> **Lo que el cliente cree que es rápido y no lo es.** Liberar un número que hoy tiene WhatsApp Business implica borrar esa cuenta y perder el historial de esos chats — es una decisión de negocio, no un trámite, y conviene que la tome antes de la sesión, no en caliente. La verificación del negocio en Meta puede tardar días. Si el kit llega con la sección 11.6 vacía, llama por teléfono: no se resuelve por correo.

### 2.3 Guion para reprogramar sin fricción

> "Revisando lo que tenemos, todavía falta [X]. Si entramos así, la sesión se nos va en buscar ese dato y no alcanzamos a dejar tu asistente funcionando. Te propongo moverla a [fecha] y mientras tanto te acompaño con [video / llamada de 15 minutos] para resolver justamente eso."

Nunca se reprograma por correo seco. Siempre con una fecha alternativa concreta y una acción de acompañamiento.

---

## 3. Preparación

### 3.1 T-7 · Envío

- Enviar **dos archivos**: el kit (`.docx`, que ya trae enlazados los videos guía de Google y OpenAI) y la plantilla de productos y servicios (`.xlsx`). Nada más — un tercer adjunto hace que no se abra ninguno.
- Agendar la sesión de 120 minutos con los 3 roles presentes.
- Señalar en el correo las **tres decisiones que más se atrasan**, para que empiecen esa misma semana: qué cuenta de Google se conecta, qué número se usará para WhatsApp, y quién administra el portafolio comercial de Meta.

### 3.2 T-3 · Revisión del kit devuelto

- Revisar el kit contra la checklist §12 del propio kit.
- Revisar la plantilla: nombres de producto entendibles para un cliente (no códigos internos), precios con moneda, detalle sin caracteres raros.
- Detectar el riesgo de la sesión: qué bloque va a costar más y avisar al cliente por adelantado.

### 3.3 T-2 · Análisis de fuentes

- Verificar que el cliente lanzó el análisis y que terminó.
- Si alguna red quedó bloqueada o vacía: pedir que la retire, o el paso no deja continuar.
- **Leer el resultado antes de la sesión.** Saber qué campos quedaron vacíos permite preparar las preguntas y ahorra 5-8 minutos.

### 3.4 T-0 · 15 minutos antes

- Abrir el proyecto del negocio en `/admin` para consulta (sin tomar control).
- Tener a mano: este guion, el kit del cliente lleno, la plantilla, y el acta en blanco de la sección 6.
- Confirmar que la grabación de la videollamada está activa.

---

### 3.5 Lo que cambió en la plataforma y conviene usar en la sesión (2026-10-15)

- **Tres partes arriba**: Tu negocio · Tu embudo de ventas · Conecta y activa. La bienvenida y la revisión técnica de Simplia quedan fuera del progreso del cliente. Debajo aparecen los pasos de la parte activa con su estado.
- **El paso vive en el enlace** (`/configuracion-inicial/<proyecto>?paso=funnel.schedule`). Si hay que retomar después de un corte, se le pasa ese enlace y entra directo al mini-paso. Los enlaces antiguos continúan funcionando.
- **Lo escrito sin guardar no se pierde** al cambiar de paso, recargar o cerrar la pestaña (en el mismo navegador); el paso queda marcado «Sin guardar». Igual, se guarda cada paso al terminarlo: el borrador vive en ese equipo, no en el servidor.
- **«Ver un ejemplo»** en cada pantalla: un clip de 5-25 s llenando ese mismo paso con un negocio ficticio. Útil cuando el cliente no entiende qué se le pide, antes de explicarlo de palabra.
- **«¿Te ayudo?»** (abajo a la derecha): explica el paso, busca en las guías sin usar IA y, si no hay respuesta, abre el Centro de Ayuda (`/ayuda`) sin mostrar teléfonos ni información interna.
- **«Tus números de venta»** tiene calculadora («¿No lo sabes? Calcúlalo conmigo»), que evita hacer las fórmulas del kit §4.1 a mano.
- **En «Conecta tus cuentas»** cada tarjeta trae «Ver guía paso a paso» (diapositivas + clips). Es la misma guía que el cliente pudo revisar antes con el kit.

## 4. Agenda de los 120 minutos

Dos variantes en un solo bloque (1:10-1:25) según el objetivo. Todo lo demás es idéntico.

| Tiempo | Bloque | Conduce | Pantalla | Resultado esperado | Riesgo típico |
|---|---|---|---|---|---|
| 0:00-0:05 | Apertura y reglas | Simplia | — | Todos saben qué se logra hoy y quién teclea | Se va en presentaciones largas |
| 0:05-0:20 | Confirmar información | Cliente | Paso «Revisa lo que encontramos» | Todas las preguntas respondidas | El cliente reescribe textos ya correctos |
| 0:20-0:30 | Datos internos | Cliente | Paso «Tus números de venta» | Ticket, LTV, CAC y modelo guardados | No tiene los números |
| 0:30-0:50 | Productos y servicios | Cliente | Paso «Qué vendes» | Fichas cargadas + documentos subidos | Quiere cargar los 300 productos |
| 0:50-1:05 | Preguntas filtro | Cliente | Paso «Qué preguntar antes» | Árbol guardado, o desactivado a conciencia | Diseñar el árbol en vivo desde cero |
| 1:05-1:10 | Objetivo operativo | Cliente | Paso «Qué quieres lograr» | Objetivo guardado | Duda entre citas y reuniones |
| 1:10-1:25 | **A (citas):** Sedes · **B (reuniones):** Agenda de reuniones | Cliente | Paso «Tus sedes» / «Reglas de tiempo» | Sedes con horario, o agenda con zona horaria y duración | Horarios distintos por sede que nadie recuerda |
| 1:25-1:32 | Reglas comunes de agenda | Cliente | Paso «Reglas de tiempo» | Intervalo, cupos y notas | Confundir intervalo con duración |
| 1:32-1:40 | Datos del lead y estilo | Cliente | Pasos «Datos que pedirá» y «Tono y emojis» | Campos y emojis definidos | Querer pedir todos los datos |
| 1:40-1:45 | Generar el asistente | Cliente | Paso «Revisa y crea» | Asistente generado | Texto legal faltante fuera de Ecuador |
| 1:45-2:00 | Activación y cierre | Cliente | «Conecta y activa» → «Conecta tus cuentas» | 3 integraciones completas | `redirect_uri_mismatch` de Google |

### 4.1 Regla del reloj

Si un bloque se pasa **más de 5 minutos** de su ventana, se corta y se convierte en deuda. El orden de sacrificio, de lo primero que se sacrifica a lo último:

1. Preguntas filtro (se desactivan).
2. Catálogo (se cargan solo las fichas principales).
3. Confirmar información (se aceptan las sugerencias del sistema y se corrige después).

**Nunca se sacrifican** los datos internos, el objetivo, sedes/agenda, ni la activación: sin ellos no hay asistente funcionando.

---

## 5. Guion de conducción, bloque por bloque

Formato de cada bloque: **qué decir** (literal, en cursiva), **qué pedir**, **plan B**.

### 5.1 · 0:00-0:05 · Apertura

> *"En las próximas dos horas vamos a dejar tu asistente listo para atender. Tú vas a compartir pantalla y a llenar tu propia configuración, y yo te voy guiando: así cuando quieras cambiar un precio o un horario dentro de un mes, ya sabes exactamente dónde entrar. Tenemos el tiempo justo, así que si en algún punto no tienes un dato a mano, lo dejamos anotado y seguimos, no nos detenemos."*

Confirmar: quién teclea, que el kit está a la vista, que la sesión se graba.

### 5.2 · 0:05-0:20 · Confirmar información — paso «Revisa lo que encontramos»

El sistema pregunta solo lo que no encontró o encontró contradictorio, una pregunta por pantalla.

> *"Estas preguntas salen de lo que el sistema no pudo confirmar de tu web. Si la sugerencia que te muestra está bien, acéptala y seguimos: no hace falta reescribirla."*

- **Pedir:** la respuesta del kit §3 para cada pregunta que aparezca.
- **Vigilar:** el cliente que quiere perfeccionar textos que ya están bien. Es el consumidor de tiempo número uno de este bloque.
- **Plan B:** aceptar la sugerencia del sistema y anotar en el acta que se revisa después desde Asistente de Ventas.

### 5.3 · 0:20-0:30 · Datos internos — paso «Tus números de venta»

> *"Estos cuatro números no están en internet, solo los tienes tú. No buscamos precisión contable: buscamos el orden de magnitud, porque sirven para priorizar leads."*

- **Pedir:** kit §4. Para cada uno: moneda, y valor único o rango.
- **Plan B (frecuente):** calcular en vivo con «¿No lo sabes? Calcúlalo conmigo» dentro del mismo paso (mismas fórmulas del kit §4.1; el resultado solo se aplica con «Usar este valor»). Si no tiene los insumos, usar un rango amplio y marcar "estimado" en el acta. **Nunca se salta el bloque**: es obligatorio y bloquea el avance.
- **Registrar en el acta** si los números fueron estimados, para revisarlos en la revisión de valor del primer mes.

### 5.4 · 0:30-0:50 · Productos y servicios — paso «Qué vendes»

Es el bloque más largo y donde más se desborda el tiempo.

> *"Vamos a cargar lo que vendes en dos capas. Los nombres y precios los va a tener siempre presentes, así que ponlos como los dice tu cliente, no como los tienes en tu sistema. El detalle largo va en los documentos, que consulta cuando hace falta."*

- **Pedir:** la plantilla `Plantilla_Catalogo_SimpliaLeads.xlsx` llena, abierta al lado. Es el único archivo que se sube dentro de la configuración; si el cliente prefirió mandar su propio catálogo o lista de precios, sirve igual.
- **Regla de tiempo:** máximo **10 fichas tecleadas en vivo**. El resto se sube como documento o se completa después.
- **Vigilar:** el PDF escaneado. Verificar en vivo que el documento pasa a estado "Listo" y no a "Con error".
- **Plan B:** subir el Excel del cliente tal cual como documento y cargar solo las 5 fichas más vendidas. Deuda en el acta.

### 5.5 · 0:50-1:05 · Preguntas filtro — paso «Qué preguntar antes»

> *"Esto es opcional y es válido no usarlo. Sirve si vendes cosas muy distintas y necesitas saber cuál le interesa al cliente antes de agendar, o si prefieres no agendar a quien no califica."*

- **Pedir:** la tabla §6.5 del kit, ya diseñada.
- **Regla:** **no se diseña el árbol en vivo.** Si el cliente llega sin él, se dejan desactivadas y se agenda una llamada de 20 minutos aparte. Diseñar un árbol condicional improvisando consume los 15 minutos y sale mal.
- **Vigilar:** que los valores guardados en "Producto de interés" coincidan con nombres reales del catálogo.
- **Plan B:** desactivadas. No bloquea nada.

### 5.6 · 1:05-1:10 · Objetivo operativo — paso «Qué quieres lograr»

> *"Confirmamos lo que ya decidiste: [citas/reuniones]. Te recuerdo que cambiarlo después obliga a rehacer sedes, agenda y datos del lead, así que si hay cualquier duda, la resolvemos ahora."*

- **Vigilar:** el cliente que duda aquí. Preguntar: *"¿tu cliente tiene que ir a algún lado para ser atendido?"* Si la respuesta es sí, son citas.
- Si elige reuniones, confirmar que conoce el costo único adicional de USD 300.

### 5.7A · 1:10-1:25 · Sedes *(rama citas)* — paso «Tus sedes»

> *"Escribe la dirección lo más completa posible, con ciudad y una referencia. Con eso el asistente aprende solo a reconocer cómo la llaman tus clientes: 'la del norte', 'la que está junto al centro comercial'."*

- **Pedir:** la sección 7.1 del kit, una tabla por sede.
- **Vigilar:** los horarios por día. Es donde aparece que el sábado abre distinto y nadie lo recordaba. Preguntarlo explícitamente: *"¿los sábados atienden? ¿en qué horario?"*
- **Plan B:** cargar la sede principal completa y las demás con horario provisional, marcado como deuda con fecha.

### 5.7B · 1:10-1:25 · Agenda de reuniones *(rama reuniones)* — paso «Reglas de tiempo», parte «Días y horas»

> *"La zona horaria es lo más importante de este paso. Si atiendes clientes de otros países, el sistema convierte la hora automáticamente: el cliente pide su hora, el sistema valida contra la tuya y le responde en la suya."*

- **Pedir:** kit §7.2. Zona horaria en formato internacional, horarios de los 7 días, duración.
- **Vigilar:** que **duración** e **intervalo** no se confundan (ver 5.8).
- **Plan B:** ninguno. Es obligatorio y no se puede estimar.

### 5.8 · 1:25-1:32 · Reglas comunes de agenda — paso «Reglas de tiempo»

> *"Dos cosas distintas: el **intervalo** es cada cuánto se ofrece un espacio; los **cupos** son cuántas personas pueden tomar el mismo espacio."*

- **Vigilar:** la confusión clásica entre intervalo y duración. Explicarlo con un ejemplo: *"intervalo de 30 con duración de 60 significa que ofreces 9:00, 9:30, 10:00… y cada reunión dura una hora."*
- En citas existe la opción "Ilimitado" en cupos; en reuniones debe ser 1 o más.

### 5.9 · 1:32-1:40 · Datos del lead y estilo — pasos «Datos que pedirá» y «Tono y emojis»

> *"Cada dato que pides es una oportunidad de que el lead se caiga. Empieza con lo mínimo que tu equipo necesita para atender bien; siempre puedes agregar después."*

- **Recordar:** en WhatsApp no se pide teléfono salvo que sea estrictamente obligatorio.
- **Solo reuniones:** correo y ciudad quedan bloqueados como obligatorios. Explicar por qué (invitación de Meet y zona horaria del lead) antes de que el cliente lo descubra e intente desactivarlos.
- Estilo: decisión de 30 segundos, no abrir debate.

### 5.10 · 1:40-1:45 · Generar el asistente — paso «Revisa y crea»

> *"Con esto tu asistente queda armado. Todo lo que cargamos se puede seguir editando después desde tu panel."*

- **Fuera de Ecuador:** aquí aparece el texto de protección de datos. Debe tener al menos 20 caracteres o no se puede generar. Tenerlo listo del kit §10.
- Mientras genera, aprovechar para explicar qué sigue después de la sesión (sección 8).

### 5.11 · 1:45-2:00 · Activación y cierre — «Conecta y activa»

Los 15 minutos más delicados. El cliente pega sus propias credenciales.

1. **Google** — pegar Client ID y Client Secret, luego "Conectar con Google" y aceptar los permisos.
   - **Error esperado `redirect_uri_mismatch`:** la URL de redirección tiene una barra `/` de más al final, o se pegó en el cliente OAuth equivocado. Se corrige en Google Cloud y se reintenta; toma 2 minutos si se sabe qué mirar.
   - **Pantalla de "app no verificada":** es esperable en una app propia recién creada. Se continúa con la opción avanzada.
2. **OpenAI** — pegar la secret key. Si falla, casi siempre es que la cuenta no tiene saldo.
3. **Correos de notificación** — los 3 del kit §11.3.
4. **Meta (opcional)** — si trae los datos, se cargan; si no, se explica que se hacen después desde Integraciones.
5. **Cierre:** confirmar deudas con responsable y fecha. Si pidió Facebook, Instagram o TikTok, explicar que los conecta él mismo desde Integraciones cuando su panel esté activo (no hay ticket desde el 7-oct-2026). La primera vez desde un navegador nuevo, la pantalla de Chatwoot puede pedir un código de un solo uso que llega a Simplia: avisarle que se lo compartimos.

> *"De tu lado ya está todo. Nosotros hacemos ahora la configuración final y te llega un correo cuando tu panel esté activo. A partir de ahí, en tu módulo de Ayuda tienes los videos para el día a día."*

---

## 6. Acta de la sesión

**Se llena durante la reunión, no después.** Una copia por negocio, archivada junto al expediente del cliente.

### 6.1 Identificación

| Campo | Valor |
|---|---|
| Negocio | |
| Fecha y hora | |
| Objetivo configurado | ☐ Citas ☐ Reuniones |
| Implementador Simplia | |
| Participantes del cliente (nombre y rol) | |
| ¿Grabada? | ☐ Sí ☐ No |
| Duración real | |

### 6.2 Tiempo real por bloque

| Bloque | Plan | Real | Desvío | Por qué |
|---|---|---|---|---|
| Apertura | 5' | | | |
| Revisa lo que encontramos | 15' | | | |
| Tus números de venta | 10' | | | |
| Qué vendes | 20' | | | |
| Qué preguntar antes | 15' | | | |
| Qué quieres lograr | 5' | | | |
| Tus sedes / Días y horas (reuniones) | 15' | | | |
| Reglas de tiempo | 7' | | | |
| Datos que pedirá y tono | 8' | | | |
| Revisa y crea | 5' | | | |
| Conecta y activa | 15' | | | |
| **Total** | **120'** | | | |

### 6.3 Decisiones tomadas

| Decisión | Valor acordado |
|---|---|
| Objetivo operativo | |
| Número de sedes / zona horaria | |
| Duración e intervalo | |
| Cupos por horario | |
| Datos que se piden al lead | |
| Preguntas filtro | ☐ Activadas (___ preguntas) ☐ Desactivadas |
| Fichas de catálogo cargadas | ___ de ___ |
| Documentos subidos | ___ |
| Canales solicitados | |

### 6.4 Datos que faltaron

| Dato | Por qué faltó | Cómo se resolvió | ¿Estimado? |
|---|---|---|---|
| | | | |

### 6.5 Bloqueos técnicos

| Bloqueo | Momento | Minutos perdidos | Cómo se resolvió |
|---|---|---|---|
| | | | |

### 6.6 Preguntas del cliente y qué se le respondió

**Esta es la sección que más vale del acta.** Es el único registro de qué no se entiende del producto, y es el insumo directo de las preguntas frecuentes del Centro de Ayuda, de los videos guía y de la siguiente versión del kit.

**Cómo llenarla bien:**

- **Transcribir la pregunta textual**, con las palabras del cliente. Si preguntó "¿y esto me cobra por cada mensaje que mande el robot?", eso se escribe, no "consulta sobre facturación": las palabras del cliente son las que después hay que usar en la respuesta.
- **Anotar la respuesta que se le dio**, aunque haya sido improvisada. Si dos implementadores responden distinto a la misma pregunta, eso es un problema que solo se detecta comparando actas.
- Marcar si la respuesta **ya estaba** en el kit o en un video. Si estaba y el cliente igual preguntó, el problema no es que falte información: es que está mal ubicada o mal redactada, y eso se arregla distinto.
- Registrar también las preguntas que **no se supieron responder**. Son las más valiosas y las que más tienden a no escribirse.

| # | Pregunta textual del cliente | Qué se le respondió | ¿Ya estaba en el kit o un video? | ¿Dónde? | Acción |
|---|---|---|---|---|---|
| 1 | | | ☐ Sí ☐ No ☐ No se supo responder | | ☐ FAQ ☐ Video ☐ Kit ☐ Ninguna |
| 2 | | | ☐ Sí ☐ No ☐ No se supo responder | | ☐ FAQ ☐ Video ☐ Kit ☐ Ninguna |
| 3 | | | ☐ Sí ☐ No ☐ No se supo responder | | ☐ FAQ ☐ Video ☐ Kit ☐ Ninguna |
| 4 | | | ☐ Sí ☐ No ☐ No se supo responder | | ☐ FAQ ☐ Video ☐ Kit ☐ Ninguna |
| 5 | | | ☐ Sí ☐ No ☐ No se supo responder | | ☐ FAQ ☐ Video ☐ Kit ☐ Ninguna |

### 6.6.1 Momentos de confusión (aunque no haya habido pregunta)

Un cliente que se queda callado, que duda antes de hacer clic o que llena un campo mal y hay que corregirlo **no siempre pregunta**, y sin embargo acaba de señalar un problema. Anótalos: valen tanto como las preguntas.

| Dónde pasó | Qué se observó | Qué se hizo |
|---|---|---|
| | | |
| | | |

### 6.7 Deuda pendiente

| Pendiente | Responsable | Fecha compromiso | Estado |
|---|---|---|---|
| | | | |

### 6.8 Hallazgos de producto

Cosas que el producto debería hacer mejor y que se detectaron en esta sesión. Se elevan al backlog, no se resuelven aquí.

| Hallazgo | Impacto observado |
|---|---|
| | |

**Hallazgos ya conocidos** (no hace falta volver a reportarlos, solo marcar si aparecieron):

- ☐ El cliente preguntó a qué correo llegan los avisos de cita agendada. Hoy usa el correo de errores como derivado; no hay un campo propio para eso.
- ☐ El cliente pidió configurar tiempo de anticipación mínima o espacio entre citas. No existe hoy.
- ☐ El cliente pidió una zona horaria distinta por sede. Se captura en el formulario pero no se guarda.
- ☐ El cliente quiso citas **y** reuniones en el mismo asistente. Requiere una segunda suscripción.

---

## 7. Definición de sesión exitosa

Se marca exitosa **solo** si las cuatro se cumplen:

1. El asistente quedó **generado**.
2. Las **3 integraciones obligatorias** están completas, o tienen fecha compromiso escrita en el acta con responsable con nombre y apellido.
3. El acta está llena, incluidas las secciones 6.6 y 6.8.
4. El cliente sabe qué pasa después y cuándo.

Si falta alguna, la sesión es **parcial** y se agenda un seguimiento de 30 minutos dentro de las siguientes 72 horas. No se deja abierto sin fecha.

---

## 8. Post-sesión — lado Simplia

| # | Acción | Dónde | Responsable |
|---|---|---|---|
| 1 | Conectar Chatwoot del negocio y cargar la clave de OpenAI de la aplicación | `/admin` → Activaciones → "Conexiones técnicas" | Implementación |
| 2 | Verificar que se crearon las etiquetas, los atributos de contacto y los webhooks | Misma pantalla, al guardar | Implementación |
| 3 | Registrar el grupo de WhatsApp de soporte del negocio | Misma pantalla | Implementación |
| 4 | Conectar los canales asistidos solicitados (Facebook, Instagram, TikTok) | Ticket de soporte abierto en la sesión | Soporte |
| 5 | Confirmar que salió el correo de activación al cliente | Bandeja del cliente | Account Management |
| 6 | Archivar el acta y volcar 6.6 y 6.8 al tablero de mejora | Expediente del cliente | Implementación |
| 7 | Agendar la revisión de valor del primer mes | Calendario | Account Management |

---

## 9. Mejora continua

El acta no es un trámite: es el instrumento con el que este proceso se corrige solo.

### 9.1 Métricas que se acumulan sesión a sesión

| Métrica | Cómo se calcula | Meta |
|---|---|---|
| **Kits completos en T-3** | Sesiones con gate limpio / sesiones agendadas | ≥ 80% |
| **Reprogramaciones** | Sesiones movidas / sesiones agendadas | ≤ 15% |
| **Duración real promedio** | Promedio del total de 6.2 | ≤ 120' |
| **Bloques que se pasan** | Top 3 de desvíos positivos en 6.2 | — |
| **Sesiones exitosas** | Según sección 7 | ≥ 85% |
| **Activación completa el mismo día** | 3 integraciones cerradas en sesión | ≥ 70% |
| **Deuda cerrada a tiempo** | Pendientes cumplidos en fecha / total | ≥ 90% |

### 9.2 Revisión mensual

Una hora al mes, con las actas del período sobre la mesa:

1. **Si un bloque se pasa de tiempo en 3 de cada 5 sesiones**, el problema no es el cliente: es el kit o el guion. Se corrige el documento, no se le pide al implementador que "vaya más rápido".
2. **Las preguntas de 6.6 que se repiten** se convierten en preguntas frecuentes del Centro de Ayuda o en un video nuevo. Se agrupan por tema y se ordenan por frecuencia: las 3 más repetidas del mes se resuelven sí o sí.
3. **Las preguntas que ya estaban cubiertas y aun así se hicieron** se tratan aparte: ahí no falta contenido, sobra o está mal ubicado. La acción correcta suele ser mover la información antes en el kit, no escribir más.
4. **Las respuestas distintas a la misma pregunta** (comparando actas de distintos implementadores) se cierran acordando una respuesta única y escribiéndola en el guion.
5. **Los hallazgos de 6.8 que se repiten** se elevan como pedido de producto con la evidencia de cuántas sesiones los reportaron.
6. **Cada cambio acordado se refleja en el kit y en este guion**, y se sube la versión de ambos. Un aprendizaje que vive solo en la cabeza del implementador se pierde en la siguiente rotación.

### 9.3 Regla de paridad

Estos dos documentos se editan **siempre juntos**: si cambia lo que se le pide al cliente, cambia lo que se conduce en la sesión. Los `.md` de esta carpeta son la fuente; los `.docx` se regeneran con `scripts/docs_generation/generate_onboarding_cliente_docs.py`. **Nunca editar el Word directamente.**

---

## Anexo A · Guías y clips dentro de la plataforma

**No se graban videos nuevos para este proceso.** Desde el 2026-10-15 la plataforma trae dos tipos de ayuda visual, y el kit remite a ellos (§0.5 y Anexo B):

1. **Guías paso a paso de integraciones** (diapositivas con un clip por paso y el video completo), botón «Ver guía paso a paso». Son 9: Google, Microsoft 365, Meta Ads y Meta CAPI en «Conecta tus cuentas», y WhatsApp, Telegram, Facebook, Instagram y TikTok en Integraciones. Fuente: `docs/onboarding-cliente/guias-simples-integraciones/` (los datos de la app se generan desde ahí, nunca se editan a mano).
2. **Un clip por pantalla del onboarding** en «Ver un ejemplo» (25 clips, con variante citas/reuniones donde la pantalla cambia), grabados con dos negocios ficticios.

| Ayuda | Dónde la ve el cliente | Sección del kit |
|---|---|---|
| Guía Google Calendar y Gmail | Conecta tus cuentas → tarjeta de Google | §11.1 |
| Guía Microsoft 365 | Conecta tus cuentas → tarjeta de Microsoft 365 | §11.1 |
| Video «Crear tu API key de OpenAI» (Loom, el único que queda) | Conecta tus cuentas → tarjeta *API key de OpenAI* | §11.2 |
| Guía Meta Ads | Tarjeta *Meta Ads Insights* | §11.4 |
| Guía Meta CAPI | Tarjeta *Meta CAPI* | §11.5 |
| Guías de canales | Integraciones, tarjeta de cada canal | §11.6 |
| Clip de cada paso | «Ver un ejemplo» en cada pantalla | §0.5 |

El único enlace que sigue duplicado entre la app y el kit es el Loom de OpenAI (`src/shared/ui/integrations/OpenAiBotKeyCard.tsx`). **Si cambia ese video, hay que cambiarlo también en el kit.**

### Dónde sigue faltando ayuda visual

Con los clips por pantalla, datos internos y preguntas filtro ya tienen su ejemplo visual. Quedan dos áreas:

| Área | Por qué duele que no la tenga |
|---|---|
| **Cómo llenar el kit y la plantilla** (§0, §5) | Un video de 5 minutos aquí sube la tasa de kits completos en T-3, que es la métrica que decide si la sesión se mantiene |
| **Preparar el portafolio comercial de Meta** (§11.6.0) | Las guías de canales empiezan cuando el portafolio ya existe; liberar el número de WhatsApp y los roles se sigue resolviendo caso por caso |

**Cómo se prioriza cuál grabar primero:** con las actas, no con intuición. El área que más aparezca en la sección 6.6 (preguntas del cliente) y en 6.2 (bloques que se pasan de tiempo) durante el primer trimestre es la que se graba. Si al grabarlo se decide publicarlo también en el Centro de Ayuda, se registra en `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md` **regenerándolo** con `scripts/docs_generation/create_help_center_video_plan_docx.py`, nunca copiando la ficha a mano.

**Reglas de grabación**, heredadas del plan del Centro de Ayuda: máximo 5 minutos; nunca decir "BRE" — se dice "configuración inicial"; nunca mostrar Chatwoot como algo que el cliente configura; sin datos sensibles en pantalla (los clips del onboarding usan negocios ficticios por esa razón).
