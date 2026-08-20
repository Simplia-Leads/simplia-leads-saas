# Kit de datos previos — Configuración inicial de tu asistente

| Campo | Valor |
|-------|-------|
| Código | SL-ONB-001 |
| Versión | 1.0 |
| Estado | **Vigente** |
| Fecha | 20 de agosto de 2026 |
| Responsable | Simplia — Implementación |
| Audiencia | Cliente (negocio que acaba de contratar SimpliaLeads) |
| Documento hermano | `GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md` (uso interno de Simplia) |
| Plantilla adjunta | `plantillas/Plantilla_Catalogo_SimpliaLeads_v1.0.xlsx` |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-20 | Primera edición. Cubre el asistente de agendamiento de citas y el de reuniones. |

---

## 0. Cómo usar este kit

Este documento es la lista completa de lo que tu negocio debe tener listo **antes** de la sesión de configuración. La sesión dura **2 horas** y en ella tú mismo llenas tu configuración mientras nuestro equipo te guía paso a paso. Si llegas con este kit lleno, la sesión alcanza de sobra. Si llegas sin él, no alcanza: se va el tiempo buscando datos y hay que reprogramar.

### 0.1 Calendario de preparación

| Momento | Qué pasa | Responsable |
|---|---|---|
| **T-7 días** | Recibes este kit, la plantilla de Excel y los videos guía. Se agenda la sesión. | Simplia |
| **T-3 días** | Devuelves el kit y la plantilla llenos. Tus cuentas de Google y de OpenAI ya deben estar **creadas** (no hace falta que nos envíes las claves). | Tu negocio |
| **T-2 días** | Entras a la plataforma y registras tu sitio web y redes; lanzas el análisis automático. Tarda unos minutos y trabaja solo. | Tu negocio |
| **T-1 día** | Revisamos que todo esté completo y confirmamos la sesión. Si falta algo crítico, se reprograma. | Simplia |
| **T-0** | Sesión de configuración inicial, 2 horas, por videollamada con pantalla compartida. | Ambos |

> **Por qué el análisis va en T-2 y no en la sesión:** el sistema lee tu sitio web y tus redes para llenar solo la mayor parte de tu información. Ese análisis tarda varios minutos y no se puede acelerar. Lanzarlo durante la reunión desperdicia una sexta parte del tiempo disponible.

### 0.2 Lo que **NO** tienes que traer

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

Si el sistema no encuentra alguno de estos datos, o encuentra dos versiones que se contradicen, te lo preguntará durante la sesión. Por eso existen las secciones 3 en adelante de este kit: son exactamente los datos que **no** se pueden deducir de internet.

### 0.3 Cómo llenar este kit

- Los campos marcados **(Obligatorio)** bloquean la configuración: sin ellos no se puede avanzar.
- Los campos marcados **(Solo citas)** o **(Solo reuniones)** dependen de la decisión de la sección 1.
- Cuando no tengas un dato, escríbelo igual con tu mejor estimación y márcalo como "estimado". Es mucho mejor que dejarlo en blanco.
- **Nunca escribas contraseñas ni claves de API en este documento ni en el Excel.** Esas se pegan directamente en la plataforma, por ti, durante la sesión. Ver sección 11.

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

| Dato | Qué es | Moneda | Valor único | o Rango (mín – máx) |
|---|---|---|---|---|
| **Ticket promedio** | Lo que gasta en promedio un cliente en **una** compra o servicio | | | |
| **LTV** | Lo que te deja un cliente en **toda** su relación contigo | | | |
| **CAC** | Lo que te cuesta **conseguir** un cliente nuevo | | | |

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

**Se llena en la plantilla adjunta:** `Plantilla_Catalogo_SimpliaLeads_v1.0.xlsx`, hoja **"Productos y servicios"**.

### 5.1 Cómo funciona (para que llenes bien)

Tu catálogo se usa de dos maneras distintas:

| Qué | Cómo lo usa el asistente |
|---|---|
| **Nombre, categoría y precio** | Los tiene **siempre presentes**. Por eso el nombre debe ser el que usa tu cliente, no un código interno. |
| **Detalle, condiciones y documentos** | Los **consulta cuando la conversación lo pide**. Aquí sí puedes extenderte. |

### 5.2 Las fichas (una por producto o servicio)

| Columna | Obligatorio | Regla |
|---|---|---|
| **Nombre** | **Sí** | Entre 2 y 120 caracteres. No repetir el mismo nombre dentro del mismo tipo |
| **Tipo** | **Sí** | `Producto` o `Servicio` |
| Categoría | No | Agrupa la oferta: `Créditos`, `Ortodoncia`, `Departamentos` |
| Moneda | Solo si pones precio | USD, EUR, COP, MXN, PEN, CLP, ARS o BRL |
| Precio desde | No | Número, sin símbolo de moneda |
| Precio hasta | No | Solo si manejas rango. No puede ser menor que "precio desde" |
| Nota de precio | No | Máximo 40 caracteres: `desde`, `por sesión`, `+ IVA` |
| Detalle | No | Hasta 2.000 caracteres: requisitos, condiciones, qué incluye, qué no incluye |

**Límite: hasta 60 fichas.** Si tienes más productos, carga los 60 más vendidos como fichas y sube el resto como documento (siguiente punto). Nada se pierde.

### 5.3 Los documentos (opcional, complementa las fichas)

Sube tus catálogos, listas de precios, fichas técnicas o políticas tal como los tienes hoy.

| Regla | Valor |
|---|---|
| Formatos aceptados | **PDF · DOCX · XLSX · CSV · TXT · MD** |
| Tamaño por archivo | Hasta **20 MB** |
| Cantidad | Hasta **20 archivos**, **50 MB** en total |
| En prueba gratuita | 5 archivos, 10 MB en total |

> **Un PDF escaneado no sirve.** Si tu catálogo es una foto o un escaneo, el texto no se puede leer y el archivo se rechaza. Prueba a seleccionar texto con el mouse dentro del PDF: si no puedes, envíalo en Word o Excel.

*Valores vigentes a la fecha de este documento; tu ejecutivo confirmará si tu plan tiene otros.*

---

## 6. Bloque E · Preguntas filtro *(opcional)*

Son las preguntas que tu asistente hace **antes de agendar**, para entender qué busca el cliente. La respuesta se guarda y llega contigo hasta la ficha del lead, así tu equipo sabe de qué se trata antes de atender.

**Ejemplo de para qué sirven:** un concesionario que pregunta "¿buscas auto nuevo o usado?" antes de agendar, y así el vendedor llega preparado. Sin preguntas filtro, se agenda igual, pero a ciegas.

### 6.1 ¿Las necesitas?

Sí, si al menos una de estas es cierta:

- Vendes cosas muy distintas entre sí y necesitas saber cuál interesa.
- Tienes clientes que no calificas (presupuesto, zona, requisitos) y prefieres no agendarlos.
- Tu equipo comercial pierde tiempo en la primera llamada averiguando lo básico.

Si no, déjalas desactivadas. Es una respuesta perfectamente válida.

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

**Diséñalo en papel primero** y luego pásalo a la hoja "Preguntas filtro" del Excel. Empieza con 2 o 3 preguntas: siempre puedes ampliarlo después desde tu panel.

---

## 7. Bloque F · Dónde y cuándo se atiende

### 7.1 Sedes *(Solo citas — Obligatorio, mínimo una)*

Se llena en la hoja **"Sedes"** del Excel. Una fila por sede.

| Dato | Obligatorio | Regla |
|---|---|---|
| **Nombre** | **Sí** | Como lo dice tu cliente: `Sede Norte`, `Agencia Mall del Sol` |
| **Ubicación** | **Sí** | Dirección completa, ciudad y una referencia. Mientras más precisa, mejor reconoce tu asistente de qué sede habla el cliente |
| Google Maps | No | El enlace corto `https://maps.app.goo.gl/...` |
| **Horario de los 7 días** | **Sí, al menos un día** | Por cada día: si atiende, hora de inicio y hora de fin. La hora de fin debe ser posterior a la de inicio |
| Notas | No | Feriados, hora de almuerzo, atención solo con cita previa |

> Después de guardar, el sistema aprende solo a reconocer cada sede por su nombre, su ciudad y las frases que usan tus clientes ("la del norte", "la que está junto al centro comercial"). No tienes que escribir esas variantes.

### 7.2 Agenda de reuniones *(Solo reuniones — Obligatorio)*

| Dato | Obligatorio | Regla | Tu valor |
|---|---|---|---|
| **Zona horaria** | **Sí** | Formato internacional: `America/Guayaquil`, `America/Bogota`, `America/Lima`, `America/Mexico_City`, `Europe/Madrid` | |
| **Horarios semanales** | **Sí, al menos un día** | Por cada día de lunes a domingo: si atiende, hora de inicio y de fin | |
| **Duración de la reunión** | **Sí** | 15, 30, 60 o 120 minutos | |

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

**Pasos a completar antes de la sesión** *(ver Video guía 2 en el Anexo B)*:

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

**Pasos antes de la sesión** *(ver Video guía 3)*:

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

*Meta Ads y Meta CAPI son opcionales: si no anuncias en Meta, no bloquean nada. Se pueden configurar después desde el módulo Integraciones de tu panel.*

### 11.6 Canales de conversación

Por dónde te van a escribir tus clientes.

| Canal | Quién lo conecta | Qué necesitas tener |
|---|---|---|
| **WhatsApp** | Autogestionado | Cuenta de WhatsApp Cloud API: token, ID de número de teléfono e ID de cuenta de WhatsApp Business |
| **Telegram** | Autogestionado | El token del bot que te entrega BotFather |
| **Sitio web** (chat en tu página) | Autogestionado | Solo poder pegar un código en tu web |
| **Facebook** | **Lo conecta Simplia** | Acceso de administrador a la página. Lo pides desde Integraciones y nosotros lo hacemos |
| **Instagram** | **Lo conecta Simplia** | Cuenta profesional vinculada a la página de Facebook |
| **TikTok** | **Lo conecta Simplia** | Cuenta TikTok for Business |

**Canales que quieres activar:** ☐ WhatsApp ☐ Telegram ☐ Sitio web ☐ Facebook ☐ Instagram ☐ TikTok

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
| 8 | Excel de productos y servicios lleno | Recomendado | Ambos | | ☐ | |
| 9 | Documentos de catálogo listos y con texto seleccionable | Recomendado | Ambos | | ☐ | |
| 10 | Preguntas filtro diseñadas (o decisión de no usarlas) | No | Ambos | | ☐ | |
| 11 | Sedes con dirección y horario de los 7 días | **Sí** | Citas | | ☐ | |
| 12 | Zona horaria, horarios semanales y duración | **Sí** | Reuniones | | ☐ | |
| 13 | Intervalo y cupos definidos | **Sí** | Ambos | | ☐ | |
| 14 | Datos a pedir al lead decididos | **Sí** | Ambos | | ☐ | |
| 15 | Estilo de emojis elegido | **Sí** | Ambos | | ☐ | |
| 16 | Texto de protección de datos | **Sí** | Fuera de Ecuador | | ☐ | |
| 17 | Cuenta de Google decidida y cliente OAuth creado | **Sí** | Ambos | | ☐ | |
| 18 | Cuenta de OpenAI con saldo y secret key | **Sí** | Ambos | | ☐ | |
| 19 | Los 3 correos de notificación definidos | **Sí** | Ambos | | ☐ | |
| 20 | Meta Ads y CAPI (si anuncias en Meta) | No | Ambos | | ☐ | |
| 21 | Canales a activar decididos | **Sí** | Ambos | | ☐ | |
| 22 | Participantes confirmados para la sesión de 2 horas | **Sí** | Ambos | | ☐ | |

**Quiénes deben estar en la sesión:** alguien que **decida** (dueño o gerente), alguien que **conozca la operación** del día a día (jefe comercial o de agenda) y alguien con **acceso técnico** a las cuentas de Google y OpenAI. Pueden ser dos personas, o incluso una, mientras cubran los tres roles.

---

## Anexo A · Glosario

| Término | Qué significa aquí |
|---|---|
| **Asistente** | El agente automático que conversa con tus clientes, responde y agenda |
| **Lead** | Una persona que te escribió y podría convertirse en cliente |
| **Configuración inicial** | El proceso completo de dejar tu asistente listo para atender |
| **Sede** | Cada lugar físico donde atiendes clientes |
| **Preguntas filtro** | Preguntas que hace tu asistente antes de agendar para entender qué busca el cliente |
| **Ticket promedio** | Lo que gasta un cliente en una compra |
| **LTV** | Lo que deja un cliente en toda su relación contigo |
| **CAC** | Lo que cuesta conseguir un cliente nuevo |
| **API key / secret key** | Una clave que autoriza a un programa a usar un servicio en tu nombre. Se trata como una contraseña |
| **OAuth** | El mecanismo por el que autorizas a una aplicación a usar tu cuenta de Google sin darle tu contraseña |
| **Zona horaria** | La hora local de tu operación, en formato internacional (`America/Guayaquil`) |

---

## Anexo B · Videos guía

Cinco videos cortos que acompañan este kit. Cada uno resuelve un bloque específico.

| # | Video | Para qué bloque | Duración |
|---|---|---|---|
| 1 | Cómo llenar este kit y la plantilla de Excel | Todo el kit | 5 min |
| 2 | Cómo crear tu cliente OAuth de Google paso a paso | §11.1 | 5 min |
| 3 | Cómo crear tu cuenta y tu clave de OpenAI con saldo | §11.2 | 4 min |
| 4 | Cómo diseñar tus preguntas filtro | §6 | 5 min |
| 5 | Cómo obtener tu token de Meta Ads y tu Dataset de CAPI | §11.4 y §11.5 | 4 min |

Los guiones completos de estos videos están en el documento interno `GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md`, Anexo A. Cuando estén grabados, sus enlaces se publican aquí y en el Centro de Ayuda de tu panel.

---

## ¿Dudas?

Escribe a tu ejecutivo de implementación o al grupo de WhatsApp de soporte de tu negocio. Si aún no lo tienes, se crea al activar tu cuenta.
