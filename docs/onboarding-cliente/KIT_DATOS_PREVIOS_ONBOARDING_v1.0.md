# Kit de datos previos — Configuración inicial de tu asistente

| Campo | Valor |
|-------|-------|
| Código | SL-ONB-001 |
| Versión | 1.1 |
| Estado | **Vigente** |
| Fecha | 20 de agosto de 2026 |
| Responsable | Simplia — Implementación |
| Audiencia | Cliente (negocio que acaba de contratar SimpliaLeads) |
| Archivo adjunto | `Plantilla_Catalogo_SimpliaLeads.xlsx` — solo productos y servicios |
| Videos guía | Anexo B de este mismo documento |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-20 | Primera edición. Cubre el asistente de agendamiento de citas y el de reuniones. |
| 1.1 | 2026-08-20 | Los videos guía pasan a ser parte de este documento (Anexo B). La plantilla de Excel se reduce a productos y servicios, que es el único archivo que se sube dentro de la configuración; sedes, preguntas filtro y datos internos se llenan aquí. Se detallan los requisitos reales de Meta y Chatwoot para conectar WhatsApp, Facebook e Instagram. |

---

## 0. Cómo usar este kit

Este documento es **todo lo que tu negocio necesita** para llegar listo a la sesión de configuración: qué datos preparar, qué archivos llenar, qué cuentas crear y qué videos ver. La sesión dura **2 horas** y en ella tú mismo llenas tu configuración mientras nuestro equipo te guía paso a paso.

Si llegas con este kit lleno, la sesión alcanza de sobra. Si llegas sin él, no alcanza: se va el tiempo buscando datos y hay que reprogramar.

### 0.1 Calendario de preparación

| Momento | Qué pasa | Responsable |
|---|---|---|
| **T-7 días** | Recibes este kit y la plantilla de productos y servicios. Se agenda la sesión. | Simplia |
| **T-3 días** | Devuelves el kit y la plantilla llenos. Tus cuentas de Google y de OpenAI ya deben estar **creadas** (no hace falta que nos envíes las claves). | Tu negocio |
| **T-2 días** | Entras a la plataforma y registras tu sitio web y redes; lanzas el análisis automático. Tarda unos minutos y trabaja solo. | Tu negocio |
| **T-1 día** | Revisamos que todo esté completo y confirmamos la sesión. Si falta algo crítico, se reprograma. | Simplia |
| **T-0** | Sesión de configuración inicial, 2 horas, por videollamada con pantalla compartida. | Ambos |

> **Por qué el análisis va en T-2 y no en la sesión:** el sistema lee tu sitio web y tus redes para llenar solo la mayor parte de tu información. Ese análisis tarda varios minutos y no se puede acelerar. Lanzarlo durante la reunión desperdicia una sexta parte del tiempo disponible.

### 0.2 Qué se llena dónde

Para que no haya confusión, esto es lo único que hay que tener claro:

| Dónde | Qué va ahí |
|---|---|
| **En este documento** | Toda la información de tu negocio: los datos de las secciones 1 a 11. Es tu hoja de trabajo, y de aquí la copias a la plataforma durante la sesión |
| **En la plantilla de Excel** | **Solo tus productos y servicios.** Es el único archivo que se sube dentro de la configuración, en el paso "Productos y servicios" |
| **Directamente en la plataforma** | Tus claves y contraseñas. Nunca se escriben en un documento ni se envían por correo |

### 0.3 Lo que **NO** tienes que traer

Esto lo obtiene el sistema solo, leyendo tu sitio web y tus redes. Tú solo lo revisas y corriges en la sesión:

| Ya se obtiene solo | Ejemplos |
|---|---|
| Identidad y clasificación | Razón social, eslogan, misión, visión, industria |
| Oferta visible | Servicios publicados, beneficios, diferenciadores, garantías |
| Comunicación | El tono que ya usas, el estilo de tus publicaciones |
| Preguntas frecuentes | Las que ya estén publicadas en tu web o redes |
| Ubicaciones y horarios visibles | Los que aparezcan en tu web, en Google Maps o en redes |
| Contactos y canales | Teléfonos, correos y redes publicados |
| Información legal visible | Políticas de privacidad y términos publicados |

Si el sistema no encuentra alguno de estos datos, o encuentra dos versiones que se contradicen, te lo preguntará durante la sesión. Por eso existen las secciones 3 en adelante: son exactamente los datos que **no** se pueden deducir de internet.

### 0.4 Cómo llenar este kit

- Los campos marcados **(Obligatorio)** bloquean la configuración: sin ellos no se puede avanzar.
- Los campos marcados **(Solo citas)** o **(Solo reuniones)** dependen de la decisión de la sección 1.
- Cuando no tengas un dato, escríbelo igual con tu mejor estimación y márcalo como "estimado". Es mucho mejor que dejarlo en blanco.
- **Nunca escribas contraseñas ni claves de API en este documento ni en el Excel.** Esas se pegan directamente en la plataforma, por ti, durante la sesión.
- En el **Anexo B** tienes los videos guía. Los de las secciones 11.1 y 11.2 conviene verlos apenas recibas este kit: son los que más tiempo toman.

---

## 1. Decisión #0 — ¿Citas o reuniones?

**Esta es la primera decisión y condiciona todo lo demás.** Elige una:

| | **Agendamiento de citas** | **Agendamiento de reuniones** |
|---|---|---|
| Para qué sirve | El cliente debe **ir a un lugar**: sede, agencia, oficina, consultorio, punto de atención | Reuniones **normalmente virtuales**: llamadas comerciales, demos, asesorías |
| Ejemplos | Clínica dental, concesionario, inmobiliaria con sala de ventas, taller | Consultora, software, agencia, servicios profesionales |
| Enlace de videollamada | No aplica | **Google Meet automático** en cada reunión |
| Sedes | **Sí**, configuras una o varias con su dirección y horario propio | No aplica |
| Horarios | Cada sede tiene el suyo | Un horario semanal único |
| Duración de la cita o reunión | La define tu operación, no el sistema | **Sí la defines**: 15, 30, 60 o 120 minutos |
| Zona horaria | Se deduce automáticamente | **La defines tú** (clave si atiendes otros países) |
| Datos del lead | Eliges libremente cuáles pedir | **Correo y ciudad son obligatorios** y no se pueden desactivar |
| Costo | Incluido en tu plan | **Costo único adicional de USD 300** |

**Tu elección:** ☐ Citas ☐ Reuniones

> **Importante:** esta elección se puede cambiar después, pero cambiarla **borra y obliga a rehacer** las sedes, la agenda, los datos del lead, el estilo y todo el entrenamiento de tu asistente. Tómate el tiempo de decidirlo bien ahora.

**¿Y si necesito los dos?** Un asistente atiende un solo objetivo. Si tu negocio necesita citas presenciales *y* reuniones virtuales como flujos separados, se configura un segundo negocio con su propia suscripción. Coméntalo antes de la sesión.

---

## 2. Bloque A · Fuentes públicas *(Obligatorio — llenar en T-2)*

De aquí sale la mayor parte de tu información. Mientras más completo, menos preguntas tendrás que responder en la sesión.

| Fuente | Formato | Obligatorio | Tu valor |
|---|---|---|---|
| **Sitio web oficial** | `https://tuempresa.com` | **Sí** | |
| Instagram | `https://instagram.com/tuempresa` | No | |
| Facebook | `https://facebook.com/tuempresa` | No | |
| TikTok | `https://tiktok.com/@tuempresa` | No | |
| YouTube | `https://youtube.com/@tuempresa` | No | |
| Otras fuentes públicas | Cualquier URL pública que te describa bien: catálogo online, perfil en un directorio, nota de prensa | No | |

**Reglas:**

- El sitio web es obligatorio. Si tu negocio no tiene sitio web, avísanos antes de T-2: hay un camino alternativo, pero exige que traigas mucha más información escrita.
- Registra solo redes con **contenido público real**. Una cuenta vacía o privada no aporta y hay que quitarla para poder continuar.
- **LinkedIn todavía no está disponible** como fuente; aparece como "Próximamente".
- Solo se lee contenido público. Nunca se usan cuentas personales ni se accede a nada privado.

---

## 3. Bloque B · Información de tu negocio *(Obligatorio)*

El sistema intentará sacar todo esto de tus fuentes. Aquí anota **tu versión correcta**, para confirmarla o corregirla en la sesión. Son los 11 puntos que más pesan en cómo responde tu asistente.

### 3.1 Identidad

| Dato | Formato esperado | Ejemplo | Tu valor |
|---|---|---|---|
| **Nombre comercial** | Texto corto: el nombre con el que te conocen tus clientes, no la razón social (salvo que sean el mismo) | `Dental Green` | |
| **Descripción del negocio** | Uno o dos párrafos claros | `Clínica odontológica especializada en ortodoncia y estética dental, con dos sedes en Quito…` | |
| **Industria** | Una industria principal y, si hace falta, una subindustria | `Salud / odontología` | |
| **País donde trabajas** | El país principal de operación | `Ecuador` | |

### 3.2 Propuesta comercial

| Dato | Formato esperado | Ejemplo | Tu valor |
|---|---|---|---|
| **Propuesta de valor** | Una frase concreta centrada en el beneficio diferencial | `Ortodoncia invisible con plan de pagos sin intereses y control mensual incluido` | |
| **Productos o servicios principales** | Lista corta de 3 a 6. El detalle completo va en el Excel, sección 5 | `Ortodoncia invisible · Limpieza profunda · Blanqueamiento · Implantes` | |
| **Beneficios principales** | Lista de beneficios concretos, no de adjetivos | `Primera valoración sin costo · Financiamiento propio · Atención el mismo día` | |
| **Restricciones o condiciones generales** | Lista breve de lo que **no** haces o bajo qué condiciones. Si no hay ninguna, escribe literalmente `Ninguna` | `No atendemos menores de 12 años sin representante · No trabajamos con seguros` | |

> Las restricciones son de los campos más valiosos del kit: son lo que evita que tu asistente prometa algo que tu operación no puede cumplir.

### 3.3 Cliente y tono

| Dato | Formato esperado | Ejemplo | Tu valor |
|---|---|---|---|
| **Cliente ideal** | Descripción breve de a quién le vendes, qué necesita y en qué contexto | `Adultos de 25 a 45 años en Quito que buscan corregir su sonrisa sin brackets visibles` | |
| **Tono de comunicación** | Uno o varios tonos compatibles entre sí | `Cercano, claro y profesional, tratando de usted` | |

### 3.4 Preguntas frecuentes *(entre 3 y 20)*

Escribe las preguntas reales que tus clientes hacen todos los días, con su respuesta. Si no las llenas, el sistema intentará detectarlas de tu web, pero las tuyas siempre serán mejores.

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | | |
| 2 | | |
| 3 | | |
| 4 | | |
| 5 | | |
| 6 | | |
| 7 | | |
| 8 | | |

**Cómo elegirlas rápido:** revisa los últimos 30 mensajes de tu WhatsApp de ventas y anota las preguntas que se repiten. Esas son.

---

## 4. Bloque C · Datos internos *(Obligatorio — los 4)*

Estos cuatro datos **no existen en internet**: solo tú los tienes. Son obligatorios y son la causa número uno de sesiones que se atrasan, porque casi nadie los tiene calculados. Tómate 20 minutos ahora y llega con ellos.

Para cada uno de los tres primeros necesitas: **moneda**, y luego **un valor único** o **un rango (mínimo y máximo)**.

**Monedas disponibles:** USD · EUR · COP · MXN · PEN · CLP · ARS · BRL.

| Dato | Qué es | Moneda | Valor único | o Mínimo | o Máximo | ¿Estimado? |
|---|---|---|---|---|---|---|
| **Ticket promedio** | Lo que gasta en promedio un cliente en **una** compra o servicio | | | | | |
| **LTV** | Lo que te deja un cliente en **toda** su relación contigo | | | | | |
| **CAC** | Lo que te cuesta **conseguir** un cliente nuevo | | | | | |

### 4.1 Cómo calcularlos si no los tienes

Usa los últimos **3 meses** y quédate con un número redondo. No busques precisión contable: buscamos el orden de magnitud.

**Ticket promedio**

```
Ticket promedio = Ventas totales del período / Número de ventas del período
```
*Ejemplo:* vendiste USD 24.000 en 3 meses con 80 ventas → 24.000 / 80 = **USD 300**.

**LTV (valor del cliente en el tiempo)**

```
LTV = Ticket promedio × Compras al año × Años que dura un cliente
```
*Ejemplo:* ticket USD 300, el cliente vuelve 2 veces al año y se queda 3 años → 300 × 2 × 3 = **USD 1.800**.
Si vendes una sola vez y no hay recompra, tu LTV es igual a tu ticket promedio. Es una respuesta válida.

**CAC (costo de adquisición)**

```
CAC = (Gasto en marketing + Gasto en ventas) / Clientes nuevos del período
```
*Ejemplo:* USD 3.000 en publicidad + USD 3.000 en sueldos comerciales, 40 clientes nuevos → 6.000 / 40 = **USD 150**.
Incluye pauta, comisiones y la parte del sueldo del equipo comercial. Si no separas los sueldos, usa solo la pauta y márcalo como estimado.

> **Regla de sanidad:** si tu LTV no es al menos 3 veces tu CAC, hay un problema de rentabilidad que conviene mirar. No bloquea la configuración, pero es una conversación que vale la pena tener con tu equipo.

### 4.2 Modelo de negocio *(Obligatorio, puedes marcar varios)*

☐ Venta única  ☐ Venta recurrente  ☐ Suscripción  ☐ Membresía  ☐ Comisión
☐ Financiamiento  ☐ SaaS  ☐ Marketplace  ☐ Servicios por proyecto
☐ Servicios por cita  ☐ Servicios por contrato  ☐ Franquicia  ☐ Otro: ______________

---

## 5. Bloque D · Productos y servicios *(muy recomendado)*

Aquí le dices a tu asistente **qué vendes**. Es opcional, pero es lo que más mejora la calidad de sus respuestas: sin esto, tu asistente agenda bien pero responde de forma genérica cuando le preguntan por un producto concreto.

### 5.1 Cómo lo usa tu asistente (esto explica cómo llenarlo)

Tu catálogo se usa en **dos capas distintas**:

| Capa | Qué contiene | Cómo la usa el asistente |
|---|---|---|
| **Fichas** (dentro de la plataforma) | Nombre, tipo, categoría y precio | Las tiene **siempre presentes**: sabe en todo momento qué vendes y a qué precio. Por eso el nombre debe ser el que usa tu cliente, no un código interno |
| **Documentos** (archivos que subes) | Catálogos, listas de precios, fichas técnicas, políticas | Los **consulta cuando la conversación lo pide**. Aquí sí puedes extenderte todo lo que quieras |

### 5.2 La plantilla de Excel: qué es exactamente

> **`Plantilla_Catalogo_SimpliaLeads.xlsx` sirve para una sola cosa: es el archivo que subes en el paso "Productos y servicios" de tu configuración, en la sección "Documentos".**
>
> Tiene solo dos hojas: **Instrucciones** y **Productos y servicios**. Nada más. Tus sedes, tus preguntas filtro y tus datos internos **no van ahí** — se escriben en este documento (secciones 4, 6 y 7) y se teclean en otros pasos de la configuración.

También puedes encontrarla dentro de la plataforma: en ese mismo paso, en la sección "Documentos", hay un enlace **"Descarga la plantilla de Excel"**.

**No es obligatorio usar nuestra plantilla.** Si ya tienes tu propio catálogo o lista de precios en Word, Excel o PDF, súbelo tal como está: funciona igual. La plantilla existe para el caso en que no tengas nada armado, o para que tu información llegue ya ordenada.

### 5.3 Las columnas de la plantilla

| Columna | Obligatorio | Regla |
|---|---|---|
| **Nombre** | **Sí** | Entre 2 y 120 caracteres. Como lo dice tu cliente. No repetir el mismo nombre dentro del mismo tipo |
| **Tipo** | **Sí** | `Producto` o `Servicio` |
| Categoría | No | Agrupa la oferta: `Créditos`, `Ortodoncia`, `Departamentos` |
| Moneda | Solo si pones precio | USD, EUR, COP, MXN, PEN, CLP, ARS o BRL |
| Precio desde | No | Solo el número, sin símbolo de moneda |
| Precio hasta | No | Solo si manejas rango. No puede ser menor que "precio desde" |
| Nota de precio | No | Máximo 40 caracteres: `desde`, `por sesión`, `+ IVA` |
| Detalle | No | Hasta 2.000 caracteres: requisitos, condiciones, qué incluye, qué no incluye |

### 5.4 Límites y formatos

| Regla | Valor |
|---|---|
| Fichas dentro de la plataforma | Hasta **60** |
| Formatos de documento aceptados | **XLSX · PDF · DOCX · CSV · TXT · MD** |
| Tamaño por archivo | Hasta **20 MB** |
| Cantidad de archivos | Hasta **20 archivos**, **50 MB** en total |
| En prueba gratuita | 5 archivos, 10 MB en total |

**¿Tienes más de 60 productos?** Carga como fichas los **60 más vendidos** y sube el resto dentro del documento. Nada se pierde: tu asistente igual los consulta desde el archivo.

> **Un PDF escaneado no sirve.** Si tu catálogo es una foto o un escaneo, el texto no se puede leer y el archivo se rechaza. Prueba a seleccionar texto con el mouse dentro del PDF: si no puedes, envíalo en Word o Excel.

*Valores vigentes a la fecha de este documento; la propia pantalla te muestra los tuyos al subir el archivo.*

---

## 6. Bloque E · Preguntas filtro *(opcional)*

Son las preguntas que tu asistente hace **antes de agendar**, para entender qué busca el cliente. La respuesta se guarda y llega contigo hasta la ficha del lead, así tu equipo sabe de qué se trata antes de atender.

**Ejemplo de para qué sirven:** un concesionario que pregunta "¿buscas auto nuevo o usado?" antes de agendar, y así el vendedor llega preparado. Sin preguntas filtro, se agenda igual, pero a ciegas.

**Estas se escriben aquí, en este documento, y se tipean en la plataforma durante la sesión. No van en el Excel.**

### 6.1 ¿Las necesitas?

Sí, si al menos una de estas es cierta:

- Vendes cosas muy distintas entre sí y necesitas saber cuál interesa.
- Tienes clientes que no calificas (presupuesto, zona, requisitos) y prefieres no agendarlos.
- Tu equipo comercial pierde tiempo en la primera llamada averiguando lo básico.

Si no, déjalas desactivadas. Es una respuesta perfectamente válida.

**Tu decisión:** ☐ Sí, quiero preguntas filtro ☐ No, que agende directo

### 6.2 Reglas del árbol

| Regla | Límite |
|---|---|
| Cantidad de preguntas | Máximo **20** |
| Profundidad (preguntas encadenadas) | Máximo **5 niveles** |
| Opciones por pregunta | Entre **2 y 8** |
| Preguntas por conversación | Entre 1 y 5 — **por defecto 3** |
| Primera pregunta | Exactamente **una** |

Cada pregunta puede ser de **opciones** (una o varias), o de **respuesta abierta**. Cada opción decide qué pasa después: continuar con otra pregunta, pasar a agendar, o **no aplica** (no se le ofrece agenda).

**"Obligatoria"** solo bloquea el agendamiento si la conversación llegó hasta esa pregunta. Si el cliente tomó otra rama, no le afecta.

### 6.3 Dónde se guarda la respuesta

Solo hay **cinco** lugares posibles. No se pueden inventar otros:

| Guardar en | Para qué sirve |
|---|---|
| **Producto de interés** | Qué producto o servicio quiere |
| **Necesidad principal** | Qué problema quiere resolver |
| **Volumen o frecuencia** | Cuánto o cada cuánto |
| **Rango de inversión** | Cuánto está dispuesto a invertir |
| **Clasificación del lead** | Cómo lo clasificas internamente |

### 6.4 Ejemplo completo

```
P1. ¿Qué tratamiento te interesa?              [Obligatoria]
    - "Ortodoncia invisible"  -> Producto de interés = "Ortodoncia invisible"  -> ir a P2
    - "Limpieza dental"       -> Producto de interés = "Limpieza dental profunda" -> agendar
    - "Otro"                                                                    -> agendar

P2. ¿Ya te hiciste una valoración con nosotros?
    - "Sí"  -> agendar
    - "No"  -> agendar
```

### 6.5 Tu árbol

Una fila por **opción de respuesta**. Repite el ID de la pregunta en todas sus opciones.

| ID | Pregunta | ¿Es la primera? | ¿Obligatoria? | Opción de respuesta | Qué pasa después | Ir a (ID) | Guardar en | Valor a guardar |
|---|---|---|---|---|---|---|---|---|
| P1 | | Sí | | | | | | |
| P1 | | | | | | | | |
| P1 | | | | | | | | |
| P2 | | No | | | | | | |
| P2 | | | | | | | | |
| P3 | | No | | | | | | |
| P3 | | | | | | | | |

**En "Qué pasa después"** escribe una de estas tres: `Continuar con el agendamiento` · `Ir a otra pregunta` · `No aplica: no ofrecer agenda`.

**Empieza con 2 o 3 preguntas**, no más. Siempre puedes ampliarlo después desde tu panel. Un árbol demasiado largo hace que la conversación se sienta como un interrogatorio. Ve el **Video guía 4** antes de diseñarlo.

---

## 7. Bloque F · Dónde y cuándo se atiende

### 7.1 Sedes *(Solo citas — Obligatorio, mínimo una)*

**Se escriben aquí, no en el Excel.** Una fila por sede. En cada día escribe el horario como `09:00-18:00`, o `Cerrado` si no atiende.

| Dato | Obligatorio | Regla |
|---|---|---|
| **Nombre** | **Sí** | Como lo dice tu cliente: `Sede Norte`, `Agencia Mall del Sol` |
| **Ubicación** | **Sí** | Dirección completa, ciudad y una referencia. Mientras más precisa, mejor reconoce tu asistente de qué sede habla el cliente |
| Google Maps | No | El enlace corto `https://maps.app.goo.gl/...` |
| **Horario de los 7 días** | **Sí, al menos un día** | La hora de fin debe ser posterior a la de inicio |
| Notas | No | Feriados, hora de almuerzo, atención solo con cita previa |

**Sede 1**

| Nombre | Ubicación completa | Google Maps |
|---|---|---|
| | | |

| Lunes | Martes | Miércoles | Jueves | Viernes | Sábado | Domingo |
|---|---|---|---|---|---|---|
| | | | | | | |

Notas: _______________________________________________

**Sede 2**

| Nombre | Ubicación completa | Google Maps |
|---|---|---|
| | | |

| Lunes | Martes | Miércoles | Jueves | Viernes | Sábado | Domingo |
|---|---|---|---|---|---|---|
| | | | | | | |

Notas: _______________________________________________

*(Copia el bloque para cada sede adicional.)*

> Después de guardar, el sistema aprende solo a reconocer cada sede por su nombre, su ciudad y las frases que usan tus clientes ("la del norte", "la que está junto al centro comercial"). No tienes que escribir esas variantes.

### 7.2 Agenda de reuniones *(Solo reuniones — Obligatorio)*

| Dato | Obligatorio | Regla | Tu valor |
|---|---|---|---|
| **Zona horaria** | **Sí** | Formato internacional: `America/Guayaquil`, `America/Bogota`, `America/Lima`, `America/Mexico_City`, `Europe/Madrid` | |
| **Duración de la reunión** | **Sí** | 15, 30, 60 o 120 minutos | |

**Horarios semanales** *(al menos un día)*

| Lunes | Martes | Miércoles | Jueves | Viernes | Sábado | Domingo |
|---|---|---|---|---|---|---|
| | | | | | | |

> **La zona horaria importa más de lo que parece.** Si un cliente en Quito pide una reunión a las 9:00 y tu negocio está en Madrid, el sistema convierte la hora, valida contra **tu** horario y le responde al cliente en **su** hora. Si la zona horaria está mal, todas las reuniones caen a la hora equivocada.

### 7.3 Reglas comunes de agenda *(Ambos — Obligatorio)*

| Dato | Opciones | Tu valor |
|---|---|---|
| **Intervalo entre horarios** | 15, 30 o 60 minutos. Es cada cuánto se ofrece un espacio | |
| **Cupos por horario** | Cuántas personas pueden tomar el mismo espacio. En **citas** existe "Ilimitado"; en **reuniones** debe ser 1 o más | |
| Notas | Días especiales, restricciones comerciales, reglas internas | |

*Nota: no existe hoy una configuración de tiempo de anticipación mínima ni de espacio entre citas. Si tu operación lo necesita, dilo en la sesión y se registra como pedido de producto.*

---

## 8. Bloque G · Datos que pedirá el asistente al lead *(Obligatorio)*

Marca cuáles quieres que tu asistente pida, y cuándo. La fecha y la hora no están en esta lista: esas son parte del agendamiento y siempre se piden.

| Dato | ¿Activo? | ¿Obligatorio? | ¿Cuándo pedirlo? |
|---|---|---|---|
| **Nombre completo** *(recomendado)* | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |
| **Número celular** | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |
| **Correo electrónico** | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |
| Identificación (cédula, RUC, DNI) | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |
| Edad | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |
| Ciudad | ☐ | ☐ | ☐ Al agendar ☐ Al inicio |

**Dos reglas que conviene conocer antes:**

- **WhatsApp:** si el lead escribe por WhatsApp, el asistente **no le pide el teléfono** (ya lo tiene), salvo que lo marques como estrictamente obligatorio. Pedirlo igual se siente robótico.
- **Solo reuniones:** **correo electrónico y ciudad** quedan activos y obligatorios, y no se pueden desactivar. El correo se usa para enviar la invitación con el enlace de Google Meet, y la ciudad para saber en qué zona horaria está tu cliente.

**Menos es más:** cada dato que pides es una oportunidad de que el lead abandone la conversación. Empieza con lo mínimo que tu equipo necesita para atender bien.

---

## 9. Bloque H · Estilo de conversación *(Obligatorio)*

Elige uno:

- ☐ **Usar emojis de forma moderada** — cada mensaje lleva al menos uno; el asistente decide si agrega más sin saturar. *(Recomendado para negocios de consumo)*
- ☐ **No usar emojis** — tono limpio y profesional. *(Recomendado para servicios corporativos, legales o financieros)*
- ☐ **Solo en la bienvenida o en mensajes comerciales** — se limitan a los momentos de mayor impacto.

---

## 10. Bloque I · Texto de protección de datos *(Solo si operas fuera de Ecuador)*

Si tu país principal es **Ecuador**, salta esta sección: el texto se aplica automáticamente según la LOPDP.

Si operas en otro país, el sistema te propondrá un texto según tu jurisdicción (España y UE con RGPD, Reino Unido, varios estados de Estados Unidos, entre otros). Tú debes **revisarlo, ajustarlo o reemplazarlo** por el de tu empresa antes de generar el asistente. Es un campo obligatorio en ese caso.

| Dato | Tu valor |
|---|---|
| ¿Tienes un texto propio de tratamiento de datos personales? | ☐ Sí, lo traigo ☐ No, uso el sugerido y lo valido con mi abogado |
| Texto (si aplica) | |

---

## 11. Bloque J · Credenciales y accesos *(Obligatorio — es lo que más tiempo toma)*

**Este es el bloque que decide si tu activación tarda un día o dos semanas.** Todo esto debe estar **creado antes** de la sesión. No nos envíes las claves: las pegas tú, en tu pantalla, durante la sesión.

> **Seguridad:** Simplia nunca te pedirá una clave por correo, por WhatsApp ni en un Excel. Si alguien lo hace, no es Simplia.

### 11.1 Google: Calendar y Gmail *(Obligatorio, para citas y para reuniones)*

Tu asistente envía los correos **desde tu propio Gmail** y crea los eventos **en tu propio Google Calendar**. Para eso, tu negocio conecta su propia cuenta de Google.

**Decisión previa (tómala con tu equipo):**

| Pregunta | Tu respuesta |
|---|---|
| ¿Qué cuenta de Google se conectará? | |
| ¿Ese es el calendario donde quieres ver todas las citas o reuniones? | ☐ Sí ☐ No, quiero otro: __________ |
| ¿Desde ese correo quieres que salgan los mensajes a tus clientes? | ☐ Sí ☐ No |

> Recomendación: usa una cuenta **de la empresa** (por ejemplo `agenda@tuempresa.com`), no la cuenta personal de alguien del equipo. Si esa persona sale de la empresa y se cierra su cuenta, tu asistente deja de agendar y de enviar correos.

**Pasos a completar antes de la sesión** *(Video guía 2)*:

1. Entra a Google Cloud Console con la cuenta elegida y crea un proyecto.
2. Habilita **Gmail API**.
3. Habilita **Google Calendar API**. **Las dos deben estar en el mismo proyecto.**
4. Configura la pantalla de consentimiento con los datos de tu empresa.
5. Crea unas credenciales de tipo **ID de cliente de OAuth 2.0**, para aplicación web.
6. En "URIs de redireccionamiento autorizados", pega la dirección que te muestra la plataforma SimpliaLeads en la pantalla de Activación. **Cópiala exacta, sin agregar una barra `/` al final** — si le sobra la barra, Google rechaza la conexión con el error `redirect_uri_mismatch`.
7. Guarda el **Client ID** y el **Client Secret** en un lugar seguro. Los pegarás tú en la sesión.

| Listo | Elemento |
|---|---|
| ☐ | Proyecto creado en Google Cloud |
| ☐ | Gmail API habilitada |
| ☐ | Google Calendar API habilitada |
| ☐ | Cliente OAuth creado y URL de redirección pegada sin barra final |
| ☐ | Client ID y Client Secret guardados |

### 11.2 OpenAI: la inteligencia de tu asistente *(Obligatorio)*

Tu asistente conversacional funciona con una cuenta de OpenAI **propia de tu negocio**, para que su consumo se facture a tu nombre y tú tengas control y visibilidad sobre él. El resto de la inteligencia de la plataforma (análisis, reportes, configuración) la cubre Simplia.

**Pasos antes de la sesión** *(Video guía 3)*:

1. Crea una cuenta en `platform.openai.com`.
2. En **Billing**, agrega un método de pago **y carga saldo**. Sin saldo, tu asistente no responde.
3. Crea un proyecto llamado exactamente **`Simplia Leads - Bot`**.
4. Dentro de ese proyecto, crea una **secret key** (empieza con `sk-`) y guárdala. OpenAI solo te la muestra una vez.

| Listo | Elemento |
|---|---|
| ☐ | Cuenta creada |
| ☐ | Método de pago agregado |
| ☐ | Saldo cargado |
| ☐ | Proyecto `Simplia Leads - Bot` creado |
| ☐ | Secret key guardada |

### 11.3 Correos de notificación *(Obligatorio — los 3)*

A estos correos llegan los avisos de tu asistente. **Pueden ser el mismo correo los tres.**

| Tipo de aviso | Cuándo llega | Tu correo |
|---|---|---|
| **Leads con dudas** | Cuando un cliente pide hablar con un asesor humano | |
| **Errores del asistente** | Cuando el asistente no pudo atender a alguien | |
| **Cancelaciones** | Cuando se cancela una cita o reunión | |

> **Dato útil:** el aviso de "se agendó una cita/reunión" llega hoy al correo de **errores** (y si está vacío, al de dudas). Si quieres que las confirmaciones lleguen a un buzón específico, usa ese mismo correo en el campo de errores, o pon el mismo en los tres.

### 11.4 Meta Ads *(Opcional)*

Solo si haces publicidad en Facebook o Instagram. Sirve para ver el rendimiento de tus campañas dentro de tu panel.

| Dato | Formato | Tu valor |
|---|---|---|
| ID de cuenta publicitaria | `act_1234567890` | |
| Token de larga duración | Lo generas en tu Business Manager | |

### 11.5 Meta CAPI *(Opcional)*

Solo si haces publicidad en Meta y quieres que las conversiones reales (citas agendadas) vuelvan a Meta para optimizar tus campañas. Requiere tener el token del punto anterior y un sitio web registrado.

| Dato | Formato | Tu valor |
|---|---|---|
| Dataset ID | El identificador del conjunto de datos de Conversions API | |

*Meta Ads y Meta CAPI son opcionales: si no anuncias en Meta, no bloquean nada. Se pueden configurar después desde el módulo Integraciones de tu panel.* Ve el **Video guía 5**.

---

## 11.6 Canales: por dónde te escriben tus clientes

Aquí es donde más negocios se traban, porque los requisitos no los pone Simplia: los pone **Meta**. Esta sección te dice exactamente qué necesitas tener **antes**.

### 11.6.0 Lo primero de todo: tu portafolio comercial de Meta

**Sin esto no se puede conectar WhatsApp, Facebook ni Instagram.** Es el paso cero.

El **portafolio comercial** (antes llamado "Business Manager") es la cuenta donde Meta agrupa los activos de tu empresa: tus páginas, tus cuentas de Instagram, tus cuentas publicitarias y tu cuenta de WhatsApp Business. Se crea gratis en `business.facebook.com`.

| Listo | Elemento | Por qué hace falta |
|---|---|---|
| ☐ | Portafolio comercial creado en `business.facebook.com` | Es donde viven todos los demás activos |
| ☐ | Tú (o quien vaya a autorizar) tienes rol de **administrador** en él | Sin rol de admin no se puede autorizar nada |
| ☐ | Tu página de Facebook está **dentro** del portafolio | Si la página está suelta, no aparece en los flujos de conexión |
| ☐ | Tu cuenta de Instagram está **vinculada** a esa página | Es lo que permite recibir los mensajes de Instagram |
| ☐ | **Verificación del negocio** iniciada o completa | Meta la exige para levantar los límites de envío de WhatsApp. Puede tardar días: empiézala cuanto antes |

> **Ojo con los roles.** Ser administrador de la *página* de Facebook no es lo mismo que ser administrador del *portafolio*. Necesitas ambos. Y tiene que ser una persona real de tu empresa que siga estando ahí dentro de un año: si esa cuenta se cierra, se caen los canales.

### 11.6.1 WhatsApp *(lo conectas tú)*

WhatsApp es el único canal de Meta que puedes conectar por tu cuenta desde el módulo Integraciones. Se conecta con la **API de WhatsApp Cloud** de Meta.

**Requisitos del número de teléfono.** Estos los pone Meta y no tienen excepción:

| Requisito | Detalle |
|---|---|
| **No puede estar en uso en WhatsApp** | Ni en WhatsApp normal ni en WhatsApp Business. Meta lo dice literal: un número ya en uso no se puede registrar **a menos que se elimine primero** esa cuenta. Si tu número comercial hoy tiene WhatsApp Business en un celular, hay que borrar esa cuenta antes (y **se pierde ese historial de chats**) |
| **No puede estar conectado a otro CRM o proveedor** | Si ese número ya está conectado a otra plataforma (otro CRM, otro proveedor de WhatsApp API), primero hay que liberarlo o migrarlo. No puede estar en dos sitios a la vez |
| **Tiene que poder recibir SMS o llamada** | Meta envía un código de verificación. Si es un fijo, hay que poder contestar la llamada: desactiva desvíos e IVR mientras dure la verificación |
| **Con código de país y de área** | Formato internacional, empezando por `+` |
| **No sirven los códigos cortos** | Los números cortos tipo `1800` de 4-5 dígitos no están soportados |
| Fijos y VoIP | Se permiten, con condiciones: el VoIP debe soportar SMS o llamadas internacionales para recibir el código |
| Números 1-800 / gratuitos | Se permiten, pero deben aceptar llamadas internacionales y poder redirigirlas a una persona real |
| **No puede estar bloqueado por WhatsApp** | Si el número fue baneado, primero hay que apelar y recuperarlo |

> **La decisión que más duele:** casi siempre conviene usar un **número nuevo, exclusivo para el asistente**, en vez de el número que tu equipo ya usa a diario en WhatsApp Business. Migrar el que ya usas significa perder ese historial y dejar sin WhatsApp al celular del local. Piénsalo antes de la sesión.

**Además del número, necesitas su nombre para mostrar.** Es el nombre que ven tus clientes. Meta lo revisa y lo rechaza si no coincide con tu marca real, así que usa el nombre comercial de tu negocio, no un eslogan ni algo genérico.

**Los 4 datos que te pedirá la plataforma:**

| Campo en SimpliaLeads | Qué es | Tu valor |
|---|---|---|
| **Número de WhatsApp** | En formato internacional, empezando por `+`. Ej. `+593987654321` | |
| **Phone Number ID** | El identificador que Meta le asigna a ese número | |
| **Business Account ID (WABA)** | El identificador de tu cuenta de WhatsApp Business | |
| **Token permanente** | El token de un **usuario de sistema** de tu portafolio | |

> **El token tiene que ser permanente, no temporal.** Los tokens de prueba que Meta muestra por defecto **caducan a las 24 horas** y tu WhatsApp dejaría de funcionar al día siguiente. Se genera creando un *usuario de sistema* en la configuración de tu portafolio comercial, asignándole tu WABA y pidiendo un token sin caducidad.

**Guía oficial:** [Chatwoot — How to setup a WhatsApp channel](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel) · [Chatwoot — flujo manual paso a paso](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow) · [Meta — requisitos de números de teléfono](https://developers.facebook.com/docs/whatsapp/phone-numbers)

| Listo | Elemento |
|---|---|
| ☐ | Número elegido y liberado de WhatsApp / de otro CRM |
| ☐ | El número puede recibir SMS o llamada |
| ☐ | Nombre para mostrar decidido |
| ☐ | Cuenta de WhatsApp Business (WABA) creada en el portafolio |
| ☐ | Usuario de sistema creado y token permanente generado |
| ☐ | Phone Number ID y Business Account ID anotados |

### 11.6.2 Facebook Messenger *(lo conectamos nosotros)*

**Tú no tienes que hacer nada técnico.** Lo pides desde el módulo Integraciones y nuestro equipo lo conecta por ti. Esto es así por una razón concreta: Meta solo permite ese inicio de sesión desde los dominios registrados en la aplicación de Chatwoot, así que no puede ejecutarse desde nuestra plataforma.

**Lo que sí necesitas tener listo:**

| Listo | Requisito |
|---|---|
| ☐ | Una **página de Facebook** de tu negocio (no un perfil personal) |
| ☐ | Rol de **administrador** sobre esa página |
| ☐ | La página dentro de tu portafolio comercial |
| ☐ | La página **no conectada a otra herramienta** que consuma los mensajes; si lo está, desconéctala antes o los mensajes se reparten entre las dos |
| ☐ | Disponibilidad de esa persona administradora durante 10 minutos para autorizar |

**Cómo será:** te pediremos una ventana de 10 minutos. En ella, la persona administradora inicia sesión con Facebook y **acepta todos los permisos que aparecen en la lista** — si se desmarca alguno, el canal queda a medias y hay que rehacerlo. Después se elige la página y listo.

**Guía oficial:** [Chatwoot — How to setup a Facebook channel](https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel)

### 11.6.3 Instagram *(lo conectamos nosotros)*

Mismo caso que Facebook: lo conecta Simplia.

| Listo | Requisito |
|---|---|
| ☐ | Cuenta de Instagram **profesional** (Empresa o Creador). Una cuenta personal no sirve — se cambia gratis desde la app, en Configuración |
| ☐ | La cuenta **vinculada a tu página de Facebook** |
| ☐ | En la app de Instagram, activada la opción de **permitir el acceso a los mensajes** desde herramientas externas (Configuración → Privacidad → Mensajes) |
| ☐ | Rol de administrador sobre la página vinculada |

> Si no activas el acceso a los mensajes, la conexión se completa pero **no llega ni un solo mensaje**. Es el error más común de este canal.

**Guía oficial:** [Chatwoot — How to setup an Instagram channel](https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login)

### 11.6.4 TikTok *(lo conectamos nosotros)*

| Listo | Requisito |
|---|---|
| ☐ | Cuenta de **TikTok for Business** |
| ☐ | Acceso de administrador y disponibilidad para autorizar |

### 11.6.5 Telegram y sitio web *(los conectas tú)*

| Canal | Qué necesitas |
|---|---|
| **Telegram** | Crear un bot escribiéndole a `@BotFather` dentro de Telegram y copiar el token que te entrega. Toma 2 minutos |
| **Sitio web** (chat en tu página) | Solo tu dirección web y poder pegar un código en ella, o que tu equipo de sistemas lo haga |

### 11.6.6 Resumen: qué canales quieres

| Canal | Lo conecta | Marca los que quieres |
|---|---|---|
| WhatsApp | Tú | ☐ |
| Telegram | Tú | ☐ |
| Sitio web | Tú | ☐ |
| Facebook | Simplia | ☐ |
| Instagram | Simplia | ☐ |
| TikTok | Simplia | ☐ |

> **Nota sobre la prueba gratuita:** durante el período de prueba solo se puede conectar **Telegram**, y un solo canal. El resto se habilita al activar tu plan.

---

## 12. Checklist final

Revísala antes de T-3. Es la misma lista que usa tu ejecutivo para confirmar o reprogramar la sesión.

| # | Requisito | Obligatorio | Aplica a | Responsable | Estado | Fecha |
|---|---|---|---|---|---|---|
| 1 | Decisión citas o reuniones (sección 1) | **Sí** | Ambos | | ☐ | |
| 2 | Sitio web y redes registrados en la plataforma | **Sí** | Ambos | | ☐ | |
| 3 | Análisis automático lanzado y terminado | **Sí** | Ambos | | ☐ | |
| 4 | Información del negocio (sección 3) | **Sí** | Ambos | | ☐ | |
| 5 | Preguntas frecuentes, mínimo 3 | **Sí** | Ambos | | ☐ | |
| 6 | Ticket promedio, LTV y CAC | **Sí** | Ambos | | ☐ | |
| 7 | Modelo de negocio marcado | **Sí** | Ambos | | ☐ | |
| 8 | Plantilla de productos y servicios llena (o tu propio catálogo listo) | Recomendado | Ambos | | ☐ | |
| 9 | Documentos de catálogo con texto seleccionable, no escaneos | Recomendado | Ambos | | ☐ | |
| 10 | Árbol de preguntas filtro diseñado (sección 6.5) o decisión de no usarlas | No | Ambos | | ☐ | |
| 11 | Sedes con dirección y horario de los 7 días (sección 7.1) | **Sí** | Citas | | ☐ | |
| 12 | Zona horaria, horarios semanales y duración (sección 7.2) | **Sí** | Reuniones | | ☐ | |
| 13 | Intervalo y cupos definidos | **Sí** | Ambos | | ☐ | |
| 14 | Datos a pedir al lead decididos | **Sí** | Ambos | | ☐ | |
| 15 | Estilo de emojis elegido | **Sí** | Ambos | | ☐ | |
| 16 | Texto de protección de datos | **Sí** | Fuera de Ecuador | | ☐ | |
| 17 | Cuenta de Google decidida y cliente OAuth creado | **Sí** | Ambos | | ☐ | |
| 18 | Cuenta de OpenAI con saldo y secret key | **Sí** | Ambos | | ☐ | |
| 19 | Los 3 correos de notificación definidos | **Sí** | Ambos | | ☐ | |
| 20 | Portafolio comercial de Meta con la página y el Instagram vinculados | **Sí** *(si usas canales de Meta)* | Ambos | | ☐ | |
| 21 | Número de WhatsApp liberado, con token permanente y sus 2 IDs | **Sí** *(si usas WhatsApp)* | Ambos | | ☐ | |
| 22 | Administrador de la página disponible para autorizar Facebook e Instagram | **Sí** *(si los usas)* | Ambos | | ☐ | |
| 23 | Meta Ads y CAPI (si anuncias en Meta) | No | Ambos | | ☐ | |
| 24 | Participantes confirmados para la sesión de 2 horas | **Sí** | Ambos | | ☐ | |

**Quiénes deben estar en la sesión:** alguien que **decida** (dueño o gerente), alguien que **conozca la operación** del día a día (jefe comercial o de agenda) y alguien con **acceso técnico** a las cuentas de Google, OpenAI y Meta. Pueden ser dos personas, o incluso una, mientras cubran los tres roles.

---

## Anexo A · Glosario

| Término | Qué significa aquí |
|---|---|
| **Asistente** | El agente automático que conversa con tus clientes, responde y agenda |
| **Lead** | Una persona que te escribió y podría convertirse en cliente |
| **Configuración inicial** | El proceso completo de dejar tu asistente listo para atender |
| **Sede** | Cada lugar físico donde atiendes clientes |
| **Preguntas filtro** | Preguntas que hace tu asistente antes de agendar para entender qué busca el cliente |
| **Ficha** | Cada producto o servicio cargado dentro de la plataforma, con su nombre y precio |
| **Ticket promedio** | Lo que gasta un cliente en una compra |
| **LTV** | Lo que deja un cliente en toda su relación contigo |
| **CAC** | Lo que cuesta conseguir un cliente nuevo |
| **API key / secret key** | Una clave que autoriza a un programa a usar un servicio en tu nombre. Se trata como una contraseña |
| **OAuth** | El mecanismo por el que autorizas a una aplicación a usar tu cuenta sin darle tu contraseña |
| **Portafolio comercial (Business Manager)** | La cuenta de Meta donde viven tu página, tu Instagram y tu WhatsApp Business |
| **WABA** | Cuenta de WhatsApp Business. Es el "contenedor" de Meta al que pertenece tu número |
| **Zona horaria** | La hora local de tu operación, en formato internacional (`America/Guayaquil`) |

---

## Anexo B · Videos guía

Cinco videos cortos. Cada uno resuelve un bloque de este kit. **Los dos primeros conviene verlos apenas recibas el documento**: son los que más tiempo toman.

| # | Video | Para qué sección | Duración | Enlace |
|---|---|---|---|---|
| 1 | Cómo llenar este kit y la plantilla | Todo el kit | 5 min | *(pendiente)* |
| 2 | Crear tu cliente OAuth de Google paso a paso | §11.1 | 5 min | *(pendiente)* |
| 3 | Crear tu cuenta y tu clave de OpenAI con saldo | §11.2 | 4 min | *(pendiente)* |
| 4 | Diseñar tus preguntas filtro | §6 | 5 min | *(pendiente)* |
| 5 | Preparar tus canales de Meta: WhatsApp, Facebook e Instagram | §11.6 | 6 min | *(pendiente)* |

### Video 1. Cómo llenar tu kit de datos previos

- **Duración objetivo:** 5 min · **Audiencia:** dueño, gerente, jefe comercial
- **Objetivo:** que sepas qué se te pide, por qué, y en qué orden llenarlo.
- **Pantalla:** este documento y la plantilla de Excel, lado a lado.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:30 | "En una sesión de dos horas vamos a dejar a tu asistente listo para atender a tus clientes. Para que esas dos horas alcancen, hay información que solo tú tienes y que conviene preparar antes. Este video te muestra exactamente qué es." | Portada del kit |
| 0:30-1:10 | "Lo primero, y lo que más pesa: decidir si tu asistente agenda citas o reuniones. Citas es cuando tu cliente tiene que ir a un lugar. Reuniones es cuando la conversación es virtual y quieres un enlace de Google Meet automático. Esta decisión cambia todo lo demás, así que tómala con calma." | Sección 1, tabla comparativa |
| 1:10-1:50 | "Casi toda la información de tu negocio la vamos a sacar de tu sitio web y tus redes. No tienes que escribirla. Lo que sí necesitamos que prepares son cuatro números que no están en internet: tu ticket promedio, tu LTV, tu CAC y tu modelo de negocio." | Sección 0.3 y luego sección 4 |
| 1:50-2:40 | "Si no los tienes calculados, no te preocupes: en la sección cuatro está la fórmula de cada uno con un ejemplo. Toma los últimos tres meses y quédate con un número redondo. No buscamos precisión contable." | Sección 4.1, recorrer las tres fórmulas |
| 2:40-3:30 | "El único archivo que vas a subir dentro de la configuración es la plantilla de productos y servicios. Tiene dos hojas y nada más. Fíjate en algo importante: el nombre y el precio los tiene siempre presentes tu asistente, así que escríbelos como los dice tu cliente, no como los tienes en tu sistema interno." | Abrir el Excel, mostrar las dos hojas |
| 3:30-4:00 | "Tus sedes, tus preguntas filtro y tus datos internos no van en ese Excel: se escriben aquí, en el documento, en las secciones cuatro, seis y siete. De ahí las copiamos juntos en la sesión." | Secciones 6.5 y 7.1 del kit |
| 4:00-4:30 | "Y lo que más se atrasa: las cuentas de Google, de OpenAI y tus canales de Meta. Tienen que estar creadas antes de la sesión. Hay un video para cada una." | Sección 11, checklists |
| 4:30-5:00 | "Devuélvenos el kit y la plantilla tres días antes. Dos días antes entra a la plataforma y registra tu sitio web: el análisis corre solo y así llegamos a la reunión con todo listo. Nos vemos ahí." | Sección 0.1, calendario |

**Dudas que cubre:** por qué se piden datos financieros; si hay que escribir toda la información del negocio a mano; qué va en el Excel y qué no.

### Video 2. Cómo crear tu cliente OAuth de Google

- **Duración objetivo:** 5 min · **Audiencia:** perfil con acceso técnico
- **Objetivo:** dejar creado el cliente OAuth con Gmail y Calendar habilitados, sin errores de redirección.
- **Pantalla:** Google Cloud Console + la pantalla de Activación de SimpliaLeads.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:30 | "Tu asistente va a enviar correos desde tu propio Gmail y a crear los eventos en tu propio Google Calendar. Para eso Google necesita que tú lo autorices, y eso se hace creando lo que se llama un cliente OAuth. Suena técnico, pero son seis pasos." | Pantalla de Activación, tarjeta de Google |
| 0:30-1:00 | "Antes de empezar, decide con qué cuenta de Google vas a trabajar. Usa una cuenta de la empresa, no la personal de alguien del equipo: si esa persona se va y se cierra su cuenta, tu asistente deja de agendar." | Diapositiva simple |
| 1:00-1:40 | "Entra a Google Cloud Console con esa cuenta y crea un proyecto. Ponle el nombre de tu empresa para reconocerlo después." | Crear proyecto |
| 1:40-2:30 | "Ahora habilita dos APIs, y presta atención a esto: las dos tienen que estar en el mismo proyecto. Primero Gmail API, buscarla y activarla. Después Google Calendar API, lo mismo." | Habilitar ambas APIs |
| 2:30-3:10 | "Configura la pantalla de consentimiento con los datos de tu empresa. Es lo que verás tú cuando autorices; no lo ve tu cliente final." | Pantalla de consentimiento |
| 3:10-4:10 | "Crea las credenciales de tipo ID de cliente de OAuth, para aplicación web. Aquí está el paso donde más gente se traba: en URIs de redireccionamiento autorizados tienes que pegar exactamente la dirección que te muestra SimpliaLeads en la pantalla de Activación. Cópiala desde ahí, y fíjate en que no le quede una barra al final. Si le sobra esa barra, Google va a rechazar la conexión con un error que dice redirect uri mismatch." | Copiar la URL de SimpliaLeads, pegarla, hacer zoom en el final de la URL |
| 4:10-4:45 | "Guarda y Google te muestra el Client ID y el Client Secret. Guárdalos en un lugar seguro. No nos los envíes por correo: los vas a pegar tú mismo durante la sesión." | Pantalla de credenciales, con los valores tapados |
| 4:45-5:00 | "Con eso terminaste. En la sesión solo vas a pegarlos y darle a Conectar con Google." | Tarjeta de Google completa |

**Dudas que cubre:** por qué Simplia no usa su propia cuenta de Google; qué significa `redirect_uri_mismatch`; qué cuenta conviene usar.

### Video 3. Cómo crear tu cuenta y tu clave de OpenAI

- **Duración objetivo:** 4 min · **Audiencia:** perfil con acceso técnico, dueño
- **Objetivo:** cuenta creada, con saldo, proyecto nombrado y secret key guardada.
- **Pantalla:** `platform.openai.com`.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:40 | "Tu asistente conversacional funciona con inteligencia artificial de OpenAI, y esa parte va con una cuenta tuya. Lo hacemos así para que veas exactamente cuánto consume y tengas el control. Todo lo demás de la plataforma, el análisis y los reportes, lo cubrimos nosotros." | Diapositiva |
| 0:40-1:20 | "Entra a platform.openai.com y crea tu cuenta. Es la cuenta de desarrollador, distinta de la de ChatGPT que quizás ya uses." | Registro |
| 1:20-2:20 | "Ve a Billing y agrega un método de pago. Y muy importante: carga saldo. Este es el error más común. Si la cuenta no tiene saldo, la clave se crea igual, se conecta igual, pero tu asistente no va a poder responder." | Billing, agregar método, cargar saldo |
| 2:20-3:00 | "Crea un proyecto y ponle exactamente este nombre: Simplia Leads - Bot. Sirve para que puedas ver el consumo separado de cualquier otra cosa que hagas con OpenAI." | Crear proyecto |
| 3:00-3:40 | "Dentro de ese proyecto, ve a API keys y crea una secret key. Cópiala y guárdala apenas la veas: OpenAI solo te la muestra una vez, después ya no se puede recuperar y hay que crear otra." | Crear la key, con el valor tapado |
| 3:40-4:00 | "Listo. En la sesión la pegas tú en la pantalla de Activación y quedamos." | Tarjeta de OpenAI |

**Dudas que cubre:** por qué el negocio paga esta parte; diferencia entre la cuenta de ChatGPT y la de la plataforma; por qué hace falta saldo.

### Video 4. Cómo diseñar tus preguntas filtro

- **Duración objetivo:** 5 min · **Audiencia:** dueño, jefe comercial
- **Objetivo:** que llegues a la sesión con el árbol dibujado, o con la decisión consciente de no usarlo.
- **Pantalla:** la sección 6 del kit.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:40 | "Las preguntas filtro son las que tu asistente hace antes de agendar, para entender qué busca tu cliente. La respuesta se guarda y llega hasta la ficha del lead, así tu equipo sabe de qué se trata antes de atender." | Ejemplo de ficha de lead |
| 0:40-1:20 | "Lo primero: decide si las necesitas. Si vendes cosas muy distintas y necesitas saber cuál interesa, sí. Si tienes clientes que no calificas y prefieres no agendarlos, sí. Si no, déjalas desactivadas: es una respuesta perfectamente válida y tu asistente funciona igual." | Sección 6.1 del kit |
| 1:20-2:20 | "Si decides usarlas, dibújalas en papel primero. Empieza por una sola pregunta, la más importante. Por ejemplo, una clínica dental: ¿qué tratamiento te interesa? Y de ahí, cada respuesta lleva a algún lado." | Dibujar el árbol a mano |
| 2:20-3:20 | "Cada opción de respuesta hace una de tres cosas: lleva a otra pregunta, pasa directo a agendar, o marca 'no aplica', que significa que a esa persona no se le ofrece agenda. Ese último es el que te ahorra citas que no van a ningún lado." | Recorrer el ejemplo de la sección 6.4 |
| 3:20-4:20 | "La respuesta se puede guardar en uno de cinco campos: producto de interés, necesidad principal, volumen o frecuencia, rango de inversión, y clasificación del lead. Son esos cinco, no se pueden inventar otros. El más usado con diferencia es producto de interés." | Tabla de la sección 6.3 |
| 4:20-5:00 | "Pásalo a la tabla de la sección seis punto cinco del kit. Empieza con dos o tres preguntas, no más: siempre puedes ampliarlo después desde tu panel. Un árbol demasiado largo hace que la conversación se sienta como un interrogatorio." | Tabla 6.5 llena con el ejemplo |

**Dudas que cubre:** si son obligatorias; cuántas poner; dónde queda la respuesta; si se pueden cambiar después.

### Video 5. Cómo preparar tus canales de Meta

- **Duración objetivo:** 6 min · **Audiencia:** responsable de marketing, perfil con acceso técnico
- **Objetivo:** que llegues con el portafolio comercial listo, el número de WhatsApp liberado y las cuentas vinculadas.
- **Pantalla:** `business.facebook.com`, la app de Instagram y el módulo Integraciones.

| Tiempo | Voz en off | Pantalla / acción |
|---|---|---|
| 0:00-0:40 | "Este video es el que más problemas evita. Los requisitos para conectar WhatsApp, Facebook e Instagram no los pone Simplia: los pone Meta, y algunos toman días. Por eso conviene empezar apenas recibas el kit." | Diapositiva |
| 0:40-1:40 | "Lo primero de todo es tu portafolio comercial, lo que antes se llamaba Business Manager. Es la cuenta donde Meta agrupa tu página, tu Instagram y tu WhatsApp. Se crea gratis en business punto facebook punto com. Y ojo con algo: ser administrador de tu página de Facebook no es lo mismo que ser administrador del portafolio. Necesitas los dos." | Crear portafolio, mostrar la sección de personas y roles |
| 1:40-2:20 | "Dentro del portafolio, asegúrate de que tu página de Facebook esté agregada y de que tu cuenta de Instagram esté vinculada a esa página. Si la página está suelta, no va a aparecer cuando la conectemos." | Agregar página, vincular Instagram |
| 2:20-3:00 | "Empieza también la verificación del negocio. Meta la pide para levantar los límites de envío de WhatsApp y puede tardar varios días, así que no la dejes para el final." | Sección de verificación |
| 3:00-4:30 | "Ahora WhatsApp, que es el que tiene la regla más dura: el número que vayas a usar no puede estar en uso en WhatsApp. Ni en WhatsApp normal ni en WhatsApp Business. Si tu número comercial hoy tiene WhatsApp Business en un celular, hay que borrar esa cuenta primero, y con eso se pierde el historial de esos chats. Por eso casi siempre conviene usar un número nuevo, dedicado al asistente, y dejar el que tu equipo usa a diario como está. Tampoco puede estar conectado a otro CRM: si lo está, hay que liberarlo antes. Y tiene que poder recibir un SMS o una llamada, porque Meta manda un código de verificación." | Mostrar el borrado de la cuenta de WhatsApp Business, y la pantalla de verificación |
| 4:30-5:20 | "Cuando el número esté listo, necesitas tres datos: el Phone Number ID, el Business Account ID y un token permanente. El token tiene que ser de un usuario de sistema, no el de prueba que Meta te muestra por defecto: ese caduca a las veinticuatro horas y tu WhatsApp dejaría de funcionar al día siguiente." | Configuración del portafolio, usuarios de sistema, generar token |
| 5:20-6:00 | "Facebook, Instagram y TikTok los conectamos nosotros: tú solo nos avisas desde el módulo Integraciones y coordinamos diez minutos con la persona que administra la página. Un detalle de Instagram que hace perder mucho tiempo: en la app tienes que activar el permiso de acceso a los mensajes. Si no, la conexión se hace pero no llega ningún mensaje." | Módulo Integraciones, y Configuración → Privacidad → Mensajes en Instagram |

**Dudas que cubre:** por qué Simplia conecta Facebook e Instagram y no el negocio; si se puede usar el número de WhatsApp que ya se usa; por qué el token caduca; por qué Instagram no recibe mensajes.

---

## ¿Dudas?

Escribe a tu ejecutivo de implementación o al grupo de WhatsApp de soporte de tu negocio. Si aún no lo tienes, se crea al activar tu cuenta.
