# Guion y acta — Reunión de configuración inicial

| Campo | Valor |
|-------|-------|
| Código | SL-ONB-002 |
| Versión | 1.0 |
| Estado | **Vigente** |
| Fecha | 20 de agosto de 2026 |
| Responsable | Simplia — Implementación |
| Audiencia | **Uso interno.** Implementación, Account Management, Soporte |
| Documento hermano | `KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` (se entrega al cliente) |
| Modalidad | Una sesión de **120 minutos**. **El cliente comparte pantalla y llena**; Simplia guía |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-20 | Primera edición. Reemplaza operativamente la "reunión de alta" de `docs/journey/SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md` §7, que era de 45-60 min y anterior al wizard actual. |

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

### 2.3 Guion para reprogramar sin fricción

> "Revisando lo que tenemos, todavía falta [X]. Si entramos así, la sesión se nos va en buscar ese dato y no alcanzamos a dejar tu asistente funcionando. Te propongo moverla a [fecha] y mientras tanto te acompaño con [video / llamada de 15 minutos] para resolver justamente eso."

Nunca se reprograma por correo seco. Siempre con una fecha alternativa concreta y una acción de acompañamiento.

---

## 3. Preparación

### 3.1 T-7 · Envío

- Enviar el kit (`.docx`), la plantilla (`.xlsx`) y los 5 videos guía.
- Agendar la sesión de 120 minutos con los 3 roles presentes.
- Confirmar quién será el dueño de la cuenta de Google. Es la decisión que más se atrasa.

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

## 4. Agenda de los 120 minutos

Dos variantes en un solo bloque (1:10-1:25) según el objetivo. Todo lo demás es idéntico.

| Tiempo | Bloque | Conduce | Pantalla | Resultado esperado | Riesgo típico |
|---|---|---|---|---|---|
| 0:00-0:05 | Apertura y reglas | Simplia | — | Todos saben qué se logra hoy y quién teclea | Se va en presentaciones largas |
| 0:05-0:20 | Confirmar información | Cliente | Paso "Confirmar información" | Todas las preguntas respondidas | El cliente reescribe textos ya correctos |
| 0:20-0:30 | Datos internos | Cliente | Paso "Datos internos" | Ticket, LTV, CAC y modelo guardados | No tiene los números |
| 0:30-0:50 | Productos y servicios | Cliente | Paso "Productos y servicios" | Fichas cargadas + documentos subidos | Quiere cargar los 300 productos |
| 0:50-1:05 | Preguntas filtro | Cliente | Paso "Preguntas filtro" | Árbol guardado, o desactivado a conciencia | Diseñar el árbol en vivo desde cero |
| 1:05-1:10 | Objetivo operativo | Cliente | Paso "Objetivo" | Objetivo guardado | Duda entre citas y reuniones |
| 1:10-1:25 | **A (citas):** Sedes · **B (reuniones):** Agenda de reuniones | Cliente | Paso "Sedes" / "Agenda" | Sedes con horario, o agenda con zona horaria y duración | Horarios distintos por sede que nadie recuerda |
| 1:25-1:32 | Reglas comunes de agenda | Cliente | Paso "Agenda" | Intervalo, cupos y notas | Confundir intervalo con duración |
| 1:32-1:40 | Datos del lead y estilo | Cliente | Pasos "Datos del lead" y "Estilo" | Campos y emojis definidos | Querer pedir todos los datos |
| 1:40-1:45 | Generar el asistente | Cliente | Paso "Generar" | Asistente generado | Texto legal faltante fuera de Ecuador |
| 1:45-2:00 | Activación y cierre | Cliente | Paso "Activación" | 3 integraciones completas | `redirect_uri_mismatch` de Google |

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

### 5.2 · 0:05-0:20 · Confirmar información

El sistema pregunta solo lo que no encontró o encontró contradictorio, una pregunta por pantalla.

> *"Estas preguntas salen de lo que el sistema no pudo confirmar de tu web. Si la sugerencia que te muestra está bien, acéptala y seguimos: no hace falta reescribirla."*

- **Pedir:** la respuesta del kit §3 para cada pregunta que aparezca.
- **Vigilar:** el cliente que quiere perfeccionar textos que ya están bien. Es el consumidor de tiempo número uno de este bloque.
- **Plan B:** aceptar la sugerencia del sistema y anotar en el acta que se revisa después desde Asistente de Ventas.

### 5.3 · 0:20-0:30 · Datos internos

> *"Estos cuatro números no están en internet, solo los tienes tú. No buscamos precisión contable: buscamos el orden de magnitud, porque sirven para priorizar leads."*

- **Pedir:** kit §4. Para cada uno: moneda, y valor único o rango.
- **Plan B (frecuente):** calcular en vivo con las fórmulas del kit §4.1. Si no tiene los insumos, usar un rango amplio y marcar "estimado" en el acta. **Nunca se salta el bloque**: es obligatorio y bloquea el avance.
- **Registrar en el acta** si los números fueron estimados, para revisarlos en la revisión de valor del primer mes.

### 5.4 · 0:30-0:50 · Productos y servicios

Es el bloque más largo y donde más se desborda el tiempo.

> *"Vamos a cargar lo que vendes en dos capas. Los nombres y precios los va a tener siempre presentes, así que ponlos como los dice tu cliente, no como los tienes en tu sistema. El detalle largo va en los documentos, que consulta cuando hace falta."*

- **Pedir:** la hoja "Productos y servicios" del Excel, abierta al lado.
- **Regla de tiempo:** máximo **10 fichas tecleadas en vivo**. El resto se sube como documento o se completa después.
- **Vigilar:** el PDF escaneado. Verificar en vivo que el documento pasa a estado "Listo" y no a "Con error".
- **Plan B:** subir el Excel del cliente tal cual como documento y cargar solo las 5 fichas más vendidas. Deuda en el acta.

### 5.5 · 0:50-1:05 · Preguntas filtro

> *"Esto es opcional y es válido no usarlo. Sirve si vendes cosas muy distintas y necesitas saber cuál le interesa al cliente antes de agendar, o si prefieres no agendar a quien no califica."*

- **Pedir:** el árbol del kit §6 ya diseñado en papel.
- **Regla:** **no se diseña el árbol en vivo.** Si el cliente llega sin él, se dejan desactivadas y se agenda una llamada de 20 minutos aparte. Diseñar un árbol condicional improvisando consume los 15 minutos y sale mal.
- **Vigilar:** que los valores guardados en "Producto de interés" coincidan con nombres reales del catálogo.
- **Plan B:** desactivadas. No bloquea nada.

### 5.6 · 1:05-1:10 · Objetivo operativo

> *"Confirmamos lo que ya decidiste: [citas/reuniones]. Te recuerdo que cambiarlo después obliga a rehacer sedes, agenda y datos del lead, así que si hay cualquier duda, la resolvemos ahora."*

- **Vigilar:** el cliente que duda aquí. Preguntar: *"¿tu cliente tiene que ir a algún lado para ser atendido?"* Si la respuesta es sí, son citas.
- Si elige reuniones, confirmar que conoce el costo único adicional de USD 300.

### 5.7A · 1:10-1:25 · Sedes *(rama citas)*

> *"Escribe la dirección lo más completa posible, con ciudad y una referencia. Con eso el asistente aprende solo a reconocer cómo la llaman tus clientes: 'la del norte', 'la que está junto al centro comercial'."*

- **Pedir:** la hoja "Sedes" del Excel.
- **Vigilar:** los horarios por día. Es donde aparece que el sábado abre distinto y nadie lo recordaba. Preguntarlo explícitamente: *"¿los sábados atienden? ¿en qué horario?"*
- **Plan B:** cargar la sede principal completa y las demás con horario provisional, marcado como deuda con fecha.

### 5.7B · 1:10-1:25 · Agenda de reuniones *(rama reuniones)*

> *"La zona horaria es lo más importante de este paso. Si atiendes clientes de otros países, el sistema convierte la hora automáticamente: el cliente pide su hora, el sistema valida contra la tuya y le responde en la suya."*

- **Pedir:** kit §7.2. Zona horaria en formato internacional, horarios de los 7 días, duración.
- **Vigilar:** que **duración** e **intervalo** no se confundan (ver 5.8).
- **Plan B:** ninguno. Es obligatorio y no se puede estimar.

### 5.8 · 1:25-1:32 · Reglas comunes de agenda

> *"Dos cosas distintas: el **intervalo** es cada cuánto se ofrece un espacio; los **cupos** son cuántas personas pueden tomar el mismo espacio."*

- **Vigilar:** la confusión clásica entre intervalo y duración. Explicarlo con un ejemplo: *"intervalo de 30 con duración de 60 significa que ofreces 9:00, 9:30, 10:00… y cada reunión dura una hora."*
- En citas existe la opción "Ilimitado" en cupos; en reuniones debe ser 1 o más.

### 5.9 · 1:32-1:40 · Datos del lead y estilo

> *"Cada dato que pides es una oportunidad de que el lead se caiga. Empieza con lo mínimo que tu equipo necesita para atender bien; siempre puedes agregar después."*

- **Recordar:** en WhatsApp no se pide teléfono salvo que sea estrictamente obligatorio.
- **Solo reuniones:** correo y ciudad quedan bloqueados como obligatorios. Explicar por qué (invitación de Meet y zona horaria del lead) antes de que el cliente lo descubra e intente desactivarlos.
- Estilo: decisión de 30 segundos, no abrir debate.

### 5.10 · 1:40-1:45 · Generar el asistente

> *"Con esto tu asistente queda armado. Todo lo que cargamos se puede seguir editando después desde tu panel."*

- **Fuera de Ecuador:** aquí aparece el texto de protección de datos. Debe tener al menos 20 caracteres o no se puede generar. Tenerlo listo del kit §10.
- Mientras genera, aprovechar para explicar qué sigue después de la sesión (sección 8).

### 5.11 · 1:45-2:00 · Activación y cierre

Los 15 minutos más delicados. El cliente pega sus propias credenciales.

1. **Google** — pegar Client ID y Client Secret, luego "Conectar con Google" y aceptar los permisos.
   - **Error esperado `redirect_uri_mismatch`:** la URL de redirección tiene una barra `/` de más al final, o se pegó en el cliente OAuth equivocado. Se corrige en Google Cloud y se reintenta; toma 2 minutos si se sabe qué mirar.
   - **Pantalla de "app no verificada":** es esperable en una app propia recién creada. Se continúa con la opción avanzada.
2. **OpenAI** — pegar la secret key. Si falla, casi siempre es que la cuenta no tiene saldo.
3. **Correos de notificación** — los 3 del kit §11.3.
4. **Meta (opcional)** — si trae los datos, se cargan; si no, se explica que se hacen después desde Integraciones.
5. **Cierre:** confirmar deudas con responsable y fecha, y abrir el ticket de canales asistidos si pidió Facebook, Instagram o TikTok.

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
| Confirmar información | 15' | | | |
| Datos internos | 10' | | | |
| Productos y servicios | 20' | | | |
| Preguntas filtro | 15' | | | |
| Objetivo | 5' | | | |
| Sedes / Agenda de reuniones | 15' | | | |
| Reglas de agenda | 7' | | | |
| Datos del lead y estilo | 8' | | | |
| Generar | 5' | | | |
| Activación y cierre | 15' | | | |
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

### 6.6 Preguntas que hizo el cliente

Insumo directo para nuevas preguntas frecuentes del Centro de Ayuda y para el guion de los videos. **Transcribir textual, no interpretar.**

| # | Pregunta textual | ¿Está cubierta en el kit o en un video? |
|---|---|---|
| 1 | | ☐ Sí ☐ No |
| 2 | | ☐ Sí ☐ No |
| 3 | | ☐ Sí ☐ No |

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
| 1 | Conectar Chatwoot del negocio y cargar la clave de OpenAI de la aplicación | `/admin` → Activaciones → "Chatwoot y OpenAI" | Implementación |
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
2. **Las preguntas de 6.6 que se repiten** se convierten en preguntas frecuentes del Centro de Ayuda o en un video nuevo.
3. **Los hallazgos de 6.8 que se repiten** se elevan como pedido de producto con la evidencia de cuántas sesiones los reportaron.
4. **Cada cambio acordado se refleja en el kit y en este guion**, y se sube la versión de ambos. Un aprendizaje que vive solo en la cabeza del implementador se pierde en la siguiente rotación.

### 9.3 Regla de paridad

Estos dos documentos se editan **siempre juntos**: si cambia lo que se le pide al cliente, cambia lo que se conduce en la sesión. Los `.md` de esta carpeta son la fuente; los `.docx` se regeneran con `scripts/docs_generation/generate_onboarding_cliente_docs.py`. **Nunca editar el Word directamente.**

---

## Anexo A · Guiones de los videos guía

Cinco videos de preparación que se envían con el kit en T-7. Formato alineado con `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`.

**Reglas de contenido, heredadas del plan del Centro de Ayuda:** máximo 5 minutos; nunca decir "BRE" (se dice "configuración inicial"); nunca mostrar Chatwoot como algo que el cliente configura; grabación en Loom privado, sin datos sensibles en pantalla.

> Si alguno de estos videos se publica en el Centro de Ayuda del producto, se registra en el plan de videos **regenerándolo** con `scripts/docs_generation/create_help_center_video_plan_docx.py`, nunca copiando la ficha a mano.

### Video guía 1. Cómo llenar tu kit de datos previos

- **Sección:** Onboarding · **Duración objetivo:** 5 min · **Audiencia:** dueño, gerente, jefe comercial
- **Objetivo:** que el cliente sepa qué se le pide, por qué, y en qué orden llenarlo.
- **Pantalla o flujo:** el `.docx` del kit y el `.xlsx` de la plantilla, lado a lado.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:30 | "En una sesión de dos horas vamos a dejar a tu asistente listo para atender a tus clientes. Para que esas dos horas alcancen, hay información que solo tú tienes y que conviene preparar antes. Este video te muestra exactamente qué es." | Portada del kit |
| 0:30-1:10 | "Lo primero, y lo que más pesa: decidir si tu asistente agenda citas o reuniones. Citas es cuando tu cliente tiene que ir a un lugar. Reuniones es cuando la conversación es virtual y quieres un enlace de Google Meet automático. Esta decisión cambia todo lo demás, así que tómala con calma." | Sección 1, tabla comparativa |
| 1:10-1:50 | "Casi toda la información de tu negocio la vamos a sacar de tu sitio web y tus redes. No tienes que escribirla. Lo que sí necesitamos que prepares son cuatro números que no están en internet: tu ticket promedio, tu LTV, tu CAC y tu modelo de negocio." | Sección 0.2 y luego sección 4 |
| 1:50-2:40 | "Si no los tienes calculados, no te preocupes: en la sección cuatro está la fórmula de cada uno con un ejemplo. Toma los últimos tres meses y quédate con un número redondo. No buscamos precisión contable." | Sección 4.1, recorrer las tres fórmulas |
| 2:40-3:40 | "Lo segundo que más ayuda es tu catálogo. Se llena en esta plantilla de Excel. Fíjate en algo importante: el nombre y el precio los tiene siempre presentes tu asistente, así que escríbelos como los dice tu cliente, no como los tienes en tu sistema interno. El detalle largo va en la columna de detalle." | Abrir el Excel, hoja "Productos y servicios" |
| 3:40-4:20 | "Y lo tercero, lo que más se atrasa: las cuentas de Google y de OpenAI. Tienen que estar creadas antes de la sesión. Hay un video para cada una y toman menos de diez minutos si sigues los pasos." | Sección 11, checklists |
| 4:20-5:00 | "Devuélvenos el kit y la plantilla tres días antes de la sesión. Dos días antes entra a la plataforma y registra tu sitio web: el análisis corre solo y así llegamos a la reunión con todo listo. Nos vemos ahí." | Sección 0.1, calendario |

**Dudas que cubre:** por qué se piden datos financieros; si hay que escribir toda la información del negocio a mano; qué pasa si no se tienen los números.

### Video guía 2. Cómo crear tu cliente OAuth de Google

- **Sección:** Integraciones · **Duración objetivo:** 5 min · **Audiencia:** perfil con acceso técnico
- **Objetivo:** dejar creado el cliente OAuth con Gmail y Calendar habilitados, sin errores de redirección.
- **Pantalla o flujo:** Google Cloud Console + la pantalla de Activación de SimpliaLeads.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:30 | "Tu asistente va a enviar correos desde tu propio Gmail y a crear los eventos en tu propio Google Calendar. Para eso Google necesita que tú lo autorices, y eso se hace creando lo que se llama un cliente OAuth. Suena técnico, pero son seis pasos." | Pantalla de Activación, tarjeta de Google |
| 0:30-1:00 | "Antes de empezar, decide con qué cuenta de Google vas a trabajar. Usa una cuenta de la empresa, no la personal de alguien del equipo: si esa persona se va y se cierra su cuenta, tu asistente deja de agendar." | Diapositiva simple |
| 1:00-1:40 | "Entra a Google Cloud Console con esa cuenta y crea un proyecto nuevo. Ponle el nombre de tu empresa para reconocerlo después." | Crear proyecto |
| 1:40-2:30 | "Ahora habilita dos APIs, y presta atención a esto: las dos tienen que estar en el mismo proyecto. Primero Gmail API, buscarla y activarla. Después Google Calendar API, lo mismo." | Habilitar ambas APIs |
| 2:30-3:10 | "Configura la pantalla de consentimiento con los datos de tu empresa. Es lo que verás tú cuando autorices; no lo ve tu cliente final." | Pantalla de consentimiento |
| 3:10-4:10 | "Crea las credenciales de tipo ID de cliente de OAuth, para aplicación web. Aquí está el paso donde más gente se traba: en URIs de redireccionamiento autorizados tienes que pegar exactamente la dirección que te muestra SimpliaLeads en la pantalla de Activación. Cópiala desde ahí, y fíjate en que no le quede una barra al final. Si le sobra esa barra, Google va a rechazar la conexión con un error que dice redirect uri mismatch." | Copiar la URL de SimpliaLeads, pegarla, hacer zoom en el final de la URL |
| 4:10-4:45 | "Guarda y Google te muestra el Client ID y el Client Secret. Guárdalos en un lugar seguro. No nos los envíes por correo: los vas a pegar tú mismo durante la sesión." | Pantalla de credenciales, con los valores tapados |
| 4:45-5:00 | "Con eso terminaste. En la sesión solo vas a pegarlos y darle a Conectar con Google." | Tarjeta de Google completa |

**Dudas que cubre:** por qué Simplia no usa su propia cuenta de Google; qué significa `redirect_uri_mismatch`; qué cuenta conviene usar.

### Video guía 3. Cómo crear tu cuenta y tu clave de OpenAI

- **Sección:** Integraciones · **Duración objetivo:** 4 min · **Audiencia:** perfil con acceso técnico, dueño
- **Objetivo:** cuenta creada, con saldo, proyecto nombrado y secret key guardada.
- **Pantalla o flujo:** `platform.openai.com`.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:40 | "Tu asistente conversacional funciona con inteligencia artificial de OpenAI, y esa parte va con una cuenta tuya. Lo hacemos así para que veas exactamente cuánto consume y tengas el control. Todo lo demás de la plataforma, el análisis y los reportes, lo cubrimos nosotros." | Diapositiva |
| 0:40-1:20 | "Entra a platform.openai.com y crea tu cuenta. Es la cuenta de desarrollador, distinta de la de ChatGPT que quizás ya uses." | Registro |
| 1:20-2:20 | "Ve a Billing y agrega un método de pago. Y muy importante: carga saldo. Este es el error más común. Si la cuenta no tiene saldo, la clave se crea igual, se conecta igual, pero tu asistente no va a poder responder." | Billing, agregar método, cargar saldo |
| 2:20-3:00 | "Crea un proyecto y ponle exactamente este nombre: Simplia Leads - Bot. Sirve para que puedas ver el consumo separado de cualquier otra cosa que hagas con OpenAI." | Crear proyecto |
| 3:00-3:40 | "Dentro de ese proyecto, ve a API keys y crea una secret key. Cópiala y guárdala apenas la veas: OpenAI solo te la muestra una vez, después ya no se puede recuperar y hay que crear otra." | Crear la key, con el valor tapado |
| 3:40-4:00 | "Listo. En la sesión la pegas tú en la pantalla de Activación y quedamos." | Tarjeta de OpenAI |

**Dudas que cubre:** por qué el negocio paga esta parte; diferencia entre la cuenta de ChatGPT y la de la plataforma; por qué hace falta saldo.

### Video guía 4. Cómo diseñar tus preguntas filtro

- **Sección:** Onboarding · **Duración objetivo:** 5 min · **Audiencia:** dueño, jefe comercial
- **Objetivo:** que llegue a la sesión con el árbol dibujado, o con la decisión consciente de no usarlo.
- **Pantalla o flujo:** hoja "Preguntas filtro" del Excel y ejemplo del kit §6.4.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:40 | "Las preguntas filtro son las que tu asistente hace antes de agendar, para entender qué busca tu cliente. La respuesta se guarda y llega hasta la ficha del lead, así tu equipo sabe de qué se trata antes de atender." | Ejemplo de ficha de lead |
| 0:40-1:20 | "Lo primero: decide si las necesitas. Si vendes cosas muy distintas y necesitas saber cuál interesa, sí. Si tienes clientes que no calificas y prefieres no agendarlos, sí. Si no, déjalas desactivadas: es una respuesta perfectamente válida y tu asistente funciona igual." | Sección 6.1 del kit |
| 1:20-2:20 | "Si decides usarlas, dibújalas en papel primero. Empieza por una sola pregunta, la más importante. Por ejemplo, una clínica dental: ¿qué tratamiento te interesa? Y de ahí, cada respuesta lleva a algún lado." | Dibujar el árbol a mano |
| 2:20-3:20 | "Cada opción de respuesta hace una de tres cosas: lleva a otra pregunta, pasa directo a agendar, o marca 'no aplica', que significa que a esa persona no se le ofrece agenda. Ese último es el que te ahorra citas que no van a ningún lado." | Recorrer el ejemplo del kit |
| 3:20-4:20 | "La respuesta se puede guardar en uno de cinco campos: producto de interés, necesidad principal, volumen o frecuencia, rango de inversión, y clasificación del lead. Son esos cinco, no se pueden inventar otros. El más usado con diferencia es producto de interés." | Tabla de las cinco variables |
| 4:20-5:00 | "Empieza con dos o tres preguntas, no más. Siempre puedes ampliarlo después desde tu panel, en Asistente de Ventas. Un árbol demasiado largo hace que la conversación se sienta como un interrogatorio." | Hoja del Excel llena con el ejemplo |

**Dudas que cubre:** si son obligatorias; cuántas poner; dónde queda la respuesta; si se pueden cambiar después.

### Video guía 5. Cómo obtener tu token de Meta Ads y tu Dataset de CAPI

- **Sección:** Integraciones · **Duración objetivo:** 4 min · **Audiencia:** responsable de marketing
- **Objetivo:** traer el ID de cuenta publicitaria, el token de larga duración y el Dataset ID.
- **Pantalla o flujo:** Meta Business Manager y Events Manager.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:30 | "Esto es opcional y solo aplica si haces publicidad en Facebook o Instagram. Si no anuncias en Meta, sáltate este video: no bloquea nada y lo puedes hacer más adelante." | Diapositiva |
| 0:30-1:20 | "Lo primero es el ID de tu cuenta publicitaria. Está en tu Business Manager y empieza siempre con act_ seguido de números. Cópialo completo, con el act_ incluido." | Business Manager, señalar el id |
| 1:20-2:20 | "Después el token de larga duración. Es el permiso que le das a la plataforma para leer el rendimiento de tus campañas. Se genera desde tu Business Manager y es importante que sea de larga duración: uno temporal deja de servir a los pocos días y hay que rehacerlo." | Generar el token, con el valor tapado |
| 2:20-3:20 | "Y si además quieres que las citas que agenda tu asistente vuelvan a Meta para optimizar tus campañas, necesitas el Dataset ID. Está en Events Manager, en el conjunto de datos de tu negocio. Esto es lo que hace que Meta aprenda a buscarte clientes parecidos a los que sí agendan." | Events Manager, señalar el dataset id |
| 3:20-4:00 | "Guarda los tres datos. Los puedes cargar en la sesión, o después por tu cuenta desde el módulo Integraciones de tu panel, en la pestaña Meta Ads y CAPI." | Módulo Integraciones, pestaña Meta |

**Dudas que cubre:** si es obligatorio; para qué sirve enviar conversiones a Meta; por qué el token debe ser de larga duración.
