# Kit de datos previos — Configuración inicial de tu asistente

| Campo | Valor |
|-------|-------|
| Código | SL-ONB-001 |
| Versión | 1.7 |
| Estado | **Vigente** |
| Fecha | 16 de noviembre de 2026 |
| Responsable | Simplia — Implementación |
| Audiencia | Cliente (negocio que acaba de contratar SimpliaLeads) |
| Archivo adjunto | `Plantilla_Catalogo_SimpliaLeads.xlsx` — solo productos y servicios |
| Guías | Anexo B — las guías paso a paso que ya están dentro de la plataforma |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-20 | Primera edición. Cubre el asistente de agendamiento de citas y el de reuniones. |
| 1.1 | 2026-08-20 | Se incorporan los 4 videos guía que ya existen en el paso "Activación", cada uno enlazado desde su propia sección y listados en el Anexo B. La plantilla de Excel se reduce a productos y servicios, que es el único archivo que se sube dentro de la configuración; sedes, preguntas filtro y datos internos se llenan aquí. Se detallan los requisitos reales de Meta y Chatwoot para conectar WhatsApp, Facebook e Instagram. |
| 1.2 | 2026-08-27 | La plataforma muestra una pantalla inicial "Antes de empezar" con prerequisitos prácticos y el análisis de sitio/redes corre en segundo plano mientras el cliente avanza a Datos internos. |
| 1.3 | 2026-10-07 | **Vacío real corregido**: desde el 18-sep-2026 la plataforma también acepta Microsoft 365 (Outlook + Teams) como alternativa a Google para correo y calendario, y este kit solo mencionaba Google. La sección 11.1 pasa a cubrir ambos proveedores, con la misma lógica de "correo" y "calendario/reuniones" como dos decisiones independientes que ya usa el producto. Se agrega el 5° video guía (Microsoft 365) al Anexo B y se ajusta el ítem 17 del checklist final. |
| 1.7 | 2026-11-16 | **El paso cero de Meta se dice en todas partes y WhatsApp deja de pedir lo que ya no pide.** §11.6.0 incorpora la guía en video del portafolio comercial que se entrega cuando el negocio no lo tiene creado (<https://www.youtube.com/watch?v=CcdGYXw-k6w>, tramos 1:26–5:00 y 8:08–9:30), el mismo enlace que ahora llevan SL-ONB-003 y SL-ONB-004. §11.6.1 se reescribe: con el portafolio listo, **la conexión directa crea sola la aplicación en Meta for Developers** y el cliente solo agrega el número — el formulario manual con token permanente, Phone Number ID y WABA pasa a ser la alternativa para quien ya tenía su propia app (así es desde la v3.1 del runbook de canales, 12-oct-2026, y este kit seguía pidiéndolo como único camino). Se ajusta el ítem 21 del checklist final. El runbook `docs/integraciones/CANALES_DE_CHATWOOT.md` sube a 4.4 con lo mismo en su §4.4. |
| 1.6 | 2026-11-16 | Se separa el entregable en dos: antes de pedir datos hay que **dar a conocer los temas**. Nueva guía `GUIA_QUE_NECESITAS_ARRANQUE_SL-ONB-004_v1.0.html`, que se manda apenas firma el negocio y no pide escribir nada, con los **cinco videos de las cuentas** (OpenAI, Google, Microsoft 365/Teams, Meta Ads, Meta CAPI). §0.6 pasa a describir los dos y en qué orden se mandan. |
| 1.5 | 2026-11-16 | Se publica la **versión interactiva** de este kit (SL-ONB-003 v3.0, `FORMULARIO_DATOS_ARRANQUE_SL-ONB-003_v3.0.html`): deja de ser un checklist marcable y pasa a ser un **formulario donde el negocio escribe sus datos** antes de la sesión, con ramas condicionales reales (citas/reuniones, Gmail/Outlook, país fuera de Ecuador, canales de Meta) y exportación en texto + JSON para no volver a teclear la configuración. Nueva §0.6. **Descartado en el camino:** incrustar los 25 clips por pantalla del wizard — se probaron en una versión anterior y se quitaron, porque muestran una pantalla que el cliente aún no tiene delante; los útiles antes de la sesión son los de integraciones, que enseñan a crear las cuentas. Se precisa además en §11.1 qué pasa si no se conecta ningún proveedor de correo y calendario (modo «sin correo»), que el kit no decía. |
| 1.4 | 2026-10-15 | **La configuración de la plataforma se rediseñó** y este kit usaba los nombres anteriores. Nueva sección 0.5: las 3 partes, el nombre de cada paso y qué sección de este kit corresponde a cada uno. Pasos renombrados («Datos internos» → «Tus números de venta», «Productos y servicios» → «Qué vendes», «Activación» → «Conecta y activa»). Google, Microsoft 365, Meta Ads y Meta CAPI ya no muestran un video de Loom: cada tarjeta trae una **guía paso a paso** con diapositivas y clips; solo OpenAI conserva su video. Anexo B rehecho. Se mencionan «Ver un ejemplo», «¿Te ayudo?» y que lo escrito sin guardar no se pierde. **Corregido también (vacío previo, no del rediseño)**: §11.6 decía que Facebook, Instagram y TikTok los conectaba Simplia; desde el 7-oct-2026 los conecta el propio negocio desde Integraciones. |

---

## 0. Cómo usar este kit

Este documento es **todo lo que tu negocio necesita** para llegar listo a la sesión de configuración: qué datos preparar, qué archivos llenar, qué cuentas crear y qué videos ver. La sesión dura **2 horas** y en ella tú mismo llenas tu configuración mientras nuestro equipo te guía paso a paso.

Si llegas con este kit lleno, la sesión alcanza de sobra. Si llegas sin él, no alcanza: se va el tiempo buscando datos y hay que reprogramar.

### 0.1 Calendario de preparación

| Momento | Qué pasa | Responsable |
|---|---|---|
| **T-7 días** | Recibes este kit y la plantilla de productos y servicios. Se agenda la sesión. | Simplia |
| **T-3 días** | Devuelves el kit y la plantilla llenos. Tu cuenta de correo/calendario (Google o Microsoft 365) y la de OpenAI ya deben estar **creadas** (no hace falta que nos envíes las claves). | Tu negocio |
| **T-2 días** | Entras a la plataforma y registras tu sitio web y redes; lanzas el análisis automático. Tarda unos minutos y trabaja solo. | Tu negocio |
| **T-1 día** | Revisamos que todo esté completo y confirmamos la sesión. Si falta algo crítico, se reprograma. | Simplia |
| **T-0** | Sesión de configuración inicial, 2 horas, por videollamada con pantalla compartida. | Ambos |

> **Por qué el análisis va en T-2 y no en la sesión:** el sistema lee tu sitio web y tus redes para llenar solo la mayor parte de tu información. Ese análisis tarda varios minutos y no se puede acelerar. Lanzarlo durante la reunión desperdicia una sexta parte del tiempo disponible.

### 0.1.1 Prerequisitos técnicos para entrar a la plataforma

Antes de iniciar la configuración en SimpliaLeads, prepara:

- Navegador moderno actualizado: Chrome, Edge, Firefox o Safari.
- Computadora de escritorio o laptop para la configuración inicial; celular solo para revisión puntual.
- Conexión estable. El análisis de sitio web y redes queda trabajando en segundo plano. Como referencia, el sitio web suele tomar 1-2 minutos y las redes sociales 2-5 minutos si la plataforma no bloquea lectura pública.
- Sitio web oficial público y redes públicas con contenido real.
- Cuenta de Google **o** Microsoft 365 del negocio, para correo y calendario (sección 11.1).
- Cuenta OpenAI con saldo para la clave del bot, si corresponde a tu configuración.
- Datos internos: ticket promedio, LTV, CAC y modelo de negocio.
- Acceso a Meta Business si usarás Facebook, Instagram o WhatsApp.

La plataforma muestra estos puntos en la pantalla «Bienvenida», dentro de «Qué tener a mano». No se deben pegar contraseñas ni claves en documentos; esos valores se ingresan directamente en la app cuando corresponda.

### 0.2 Qué se llena dónde

Para que no haya confusión, esto es lo único que hay que tener claro:

| Dónde | Qué va ahí |
|---|---|
| **En este documento** | Toda la información de tu negocio: los datos de las secciones 1 a 11. Es tu hoja de trabajo, y de aquí la copias a la plataforma durante la sesión |
| **En la plantilla de Excel** | **Solo tus productos y servicios.** Es el único archivo que se sube dentro de la configuración, en el paso «Qué vendes» → «Documentos» |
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
- En el **Anexo B** están las guías paso a paso que ya existen dentro de la plataforma. Las de las secciones 11.1 (Google o Microsoft 365) y 11.2 (OpenAI) conviene revisarlas apenas recibas este kit: son las cuentas que más tiempo toman.

### 0.5 Cómo se ve tu configuración dentro de la plataforma

La configuración está dividida en **3 partes**, y cada parte en pasos cortos. Esta tabla te dice qué sección de este kit usarás en cada paso:

| Parte | Paso en la plataforma | Sección de este kit |
|---|---|---|
| **1 · Tu negocio** | Bienvenida | §0.1.1 (qué tener a mano) |
| | Tu web y redes | §2 |
| | Leyendo tu información | — (trabaja solo, unos minutos) |
| | Revisa lo que encontramos | §3 |
| | Tus números de venta | §4 (ticket, LTV, CAC y modelo) |
| | Qué vendes | §5 y la plantilla de Excel |
| **2 · Tu asistente** | Qué preguntar antes *(opcional)* | §6 |
| | Qué quieres lograr | §1 (citas o reuniones) |
| | Tus sedes *(solo citas)* | §7.1 |
| | Reglas de tiempo | §7.2 y §7.3 |
| | Datos que pedirá | §8 |
| | Tono y emojis | §9 |
| | Revisa y crea | §10 (aviso de protección de datos) |
| **3 · Conecta y activa** | Conecta tus cuentas | §11.1 a §11.5 |

Tres cosas que te ayudan dentro de la plataforma:

- **«Ver un ejemplo»**: cada pantalla tiene un clip corto que muestra cómo se llena, con un negocio de ejemplo.
- **«¿Te ayudo?»**: el botón de abajo a la derecha explica el paso en el que estás, busca en nuestras guías y, si no encuentras la respuesta, te lleva a WhatsApp con nuestro equipo.
- **No pierdes lo que escribes**: si cambias de paso o cierras la pestaña sin guardar, al volver lo encuentras ahí (en el mismo equipo y navegador). Igual, guarda cada paso al terminarlo.

> Si una sección no aplica a tu negocio (por ejemplo, sedes cuando atiendes por reuniones), la plataforma no te muestra ese paso. Los canales (§11.6) no son parte de esta configuración: se conectan desde el módulo Integraciones una vez activo tu panel.

### 0.6 Las dos versiones interactivas de este kit

Este documento tiene dos derivados interactivos, y **se mandan en ese orden**:

| Cuándo | Qué se manda | Para qué |
|---|---|---|
| **Apenas firma** | `GUIA_QUE_NECESITAS_ARRANQUE_SL-ONB-004_v1.0.html` — `https://claude.ai/artifact/6Be1UV5oZTufZuQ2dr3iYB` | **Dar a conocer los temas.** No se escribe nada: el negocio ve qué se le va a pedir, marca lo que ya tiene y mira los videos de las cuentas que debe crear |
| **T-7, con la plantilla** | `FORMULARIO_DATOS_ARRANQUE_SL-ONB-003_v3.0.html` — `https://claude.ai/artifact/1UV1PAMZfGxQQwuiRu5LYb` | **Recoger los datos.** Ahí sí escribe, y nos los devuelve con «Copiar todo para enviar» |

#### 0.6.1 La guía de temas (SL-ONB-004)

8 bloques y 25 temas, cada uno con un «qué tienes que tener listo» concreto. Solo lleva **cinco videos**, los de las cuentas que hay que crear antes de la sesión: **OpenAI, Google (Gmail + Calendar), Microsoft 365 (Outlook + Teams), Meta Ads y Meta CAPI**, que son los `guias/v1/<guía>-completo.mp4` de R2. **Los videos del panel se dejaron fuera a propósito:** sirven cuando el negocio ya está operando, no para preparar la sesión.

> **Trampa, comprobada el 2026-11-16:** el visor de artifacts de claude.ai **solo sirve medios desde su propio origen**. Un `<video>` apuntando a `videos.simpliaconsulting.com` carga bien al abrir el HTML como archivo suelto, pero dentro del artifact publicado muestra un reproductor vacío en 0:00, sin error visible. Hay dos salidas: **subir el video como archivo del propio artifact** (`action: "publish"` con `asset: true`, y declarar `capabilities: {assets: {}}`; queda servido en `/_blob/<id>`), que es lo que hace SL-ONB-004 con sus cinco videos, o **enlazarlo para que se abra en una pestaña aparte**, que es lo que hace SL-ONB-003 porque son 31 videos y no caben como archivos del artifact. Los dos HTML eligen la fuente según `location.protocol`, para que la copia del repo siga funcionando abierta a mano.

#### 0.6.2 El formulario de datos (SL-ONB-003)

- **Enlace:** `https://claude.ai/artifact/1UV1PAMZfGxQQwuiRu5LYb`
- **Fuente en el repo:** `FORMULARIO_DATOS_ARRANQUE_SL-ONB-003_v3.0.html`, en esta misma carpeta. Es el archivo que se publica en ese enlace: para cambiar la página se edita el HTML aquí y se vuelve a publicar sobre esa misma URL, con `capabilities: {downloads: true}`.

**No es un checklist: es captura de datos.** El negocio escribe ahí lo mismo que después teclearía en el wizard —identidad, propuesta, FAQ, ticket/LTV/CAC, catálogo, árbol de preguntas, sedes, agenda, datos del lead, cuentas— y al terminar pulsa «Copiar todo para enviar». Lo que nos llega es su configuración completa, en texto legible **y en un bloque JSON** al final, pensado para que la carga al wizard pueda automatizarse más adelante. Hoy esa carga es manual: el JSON está ahí para no volver a teclear.

Qué más hace, y por qué importa en la sesión:

- **Paso 0 de responsables:** asigna los tres roles de §12 antes de empezar a llenar.
- **Ramas de verdad**, no texto condicional: al elegir citas aparecen las sedes y al elegir reuniones el horario semanal, la zona horaria y la duración; al elegir Gmail se abren los pasos de Google Cloud y al elegir Outlook los de Azure; un país distinto de Ecuador abre el texto de protección de datos; marcar WhatsApp abre los requisitos del número. **Un campo que queda fuera de su rama no se cuenta ni se exporta**, aunque conserve lo escrito por si el cliente vuelve atrás.
- **Filas que se agregan y se quitan** para FAQ, productos, árbol de preguntas, sedes y equipo.
- **Nunca pide una clave.** Ni la secret key de OpenAI, ni los secretos de Google o Microsoft, ni los tokens de Meta: solo pregunta qué cuenta se va a conectar y qué requisitos ya están listos. Esas claves se siguen pegando en la plataforma, durante la sesión.
- **Videos embebidos:** los de integraciones (canales, Google Calendar, Meta Ads, Meta CAPI) y los del panel. **Los 25 clips por pantalla del wizard se quitaron a propósito** en la v3.0: muestran una pantalla que el cliente todavía no tiene delante y no le ayudan a preparar nada. Los que sí sirven antes de la sesión son los que enseñan a crear las cuentas.

Lo que escribe se guarda en el navegador del cliente, no en nuestros servidores: si no pulsa «Copiar todo» o «Descargar archivo» y nos lo manda, no nos llega nada.

> Los videos salen de `videos.simpliaconsulting.com` (R2, público por construcción, igual que en la app).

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

## 4. Bloque C · Datos internos *(Obligatorio — los 4)* — en la plataforma: «Tus números de venta»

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

> **`Plantilla_Catalogo_SimpliaLeads.xlsx` sirve para una sola cosa: es el archivo que subes en el paso «Qué vendes» de tu configuración, en la sección «Documentos».**

**Son tres pasos:**

1. **Llénala.** Una fila por producto o servicio, empezando en la fila 2. Tiene **una sola hoja** y la primera fila son los títulos de las columnas.
2. **Guárdala** en formato Excel (`.xlsx`), sin cambiarle nada más.
3. **Súbela** en el paso «Qué vendes» → sección «Documentos».

**La plantilla se explica sola, no necesitas volver a este documento:**

- **Haz clic en cualquier celda** y aparece un aviso con lo que va en esa columna y si es obligatoria.
- **Pasa el mouse por el título de la columna** y ves la explicación completa, con ejemplos.
- Las columnas **Tipo** y **Moneda** son listas desplegables: eliges, no escribes.
- Los dos títulos en **violeta** son los obligatorios (`Nombre` y `Tipo`); los azules son opcionales.

También puedes descargarla desde la propia plataforma: en ese mismo paso, en la sección "Documentos", hay un enlace **"Descarga la plantilla de Excel"**.

**Tres cosas que no hay que hacer**, porque el sistema lee el archivo tal cual:

- **No agregues hojas nuevas** ni pegues ahí otra información. Todo lo que esté en el archivo lo aprende tu asistente, así que una hoja con notas internas acabaría en las respuestas que da a tus clientes.
- **No agregues filas de título** encima de la fila de columnas. La primera fila tiene que ser la de los títulos: es de donde el sistema saca el nombre de cada dato.
- **No dejes filas de prueba.** Lo que quede escrito se toma como parte real de tu catálogo.

**No es obligatorio usar nuestra plantilla.** Si ya tienes tu propio catálogo o lista de precios en Word, Excel o PDF, súbelo tal como está: funciona igual. La plantilla existe para el caso en que no tengas nada armado, o para que tu información llegue ya ordenada.

**Tus sedes, tus preguntas filtro y tus datos internos NO van en ese archivo** — se escriben en este documento (secciones 4, 6 y 7) y se teclean en otros pasos de la configuración.

### 5.3 Las columnas de la plantilla

Las dos columnas obligatorias vienen con el título en violeta; las demás en azul. La misma información está en la nota de cada título dentro del Excel.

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

**Empieza con 2 o 3 preguntas**, no más. Siempre puedes ampliarlo después desde tu panel. Un árbol demasiado largo hace que la conversación se sienta como un interrogatorio.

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

### 11.1 Correo y calendario del negocio: Google o Microsoft 365 *(Obligatorio, para citas y para reuniones)*

Tu asistente necesita una cuenta real desde la que enviar correos y, si agendas reuniones, un calendario real donde crear los eventos. SimpliaLeads no tiene su propio correo ni su propio calendario — usa el tuyo. Desde el 18 de septiembre de 2026 tienes **dos proveedores posibles, y son dos decisiones independientes**:

| Decisión | Opciones |
|---|---|
| ¿Desde dónde salen los correos de tu asistente? | ☐ Gmail ☐ Outlook |
| ¿Dónde se crean las reuniones? *(solo si tu objetivo es reuniones)* | ☐ Google Calendar (enlace de Google Meet) ☐ Outlook Calendar (enlace de Microsoft Teams) |

No tienen que coincidir: puedes enviar correos por Outlook y agendar con Google Meet, o cualquier otra combinación — lo único obligatorio es que el proveedor elegido para cada cosa esté conectado. La mayoría de negocios elige uno solo y lo usa para ambas, pero no es obligatorio.

> **Si no se conecta ninguno de los dos:** el asistente sigue conversando y la reserva queda guardada igual, pero no se envía invitación de calendario ni correo de confirmación, y en reuniones no se genera el enlace de la videollamada (la plataforma lo llama modo «sin correo»). Es un modo válido para empezar o para una prueba, no para quedarse: en la configuración inicial se pide conectar uno.

> Recomendación, para cualquiera de los dos: usa una cuenta **de la empresa** (por ejemplo `agenda@tuempresa.com`), no la cuenta personal de alguien del equipo. Si esa persona sale de la empresa y se cierra su cuenta, tu asistente deja de agendar y de enviar correos.

#### Opción A — Google: Calendar y Gmail

**Decisión previa (tómala con tu equipo):**

| Pregunta | Tu respuesta |
|---|---|
| ¿Qué cuenta de Google se conectará? | |
| ¿Ese es el calendario donde quieres ver todas las citas o reuniones? | ☐ Sí ☐ No, quiero otro: __________ |
| ¿Desde ese correo quieres que salgan los mensajes a tus clientes? | ☐ Sí ☐ No |

> **▶ Guía paso a paso:** dentro de la plataforma, en «Conecta tus cuentas», la tarjeta de Google trae el botón **«Ver guía paso a paso»**: diapositivas con un clip por cada paso de Google Cloud y el video completo al final.

**Pasos a completar antes de la sesión:**

1. Entra a [Google Cloud Console](https://console.cloud.google.com/) con la cuenta elegida y crea un proyecto.
2. Habilita [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com).
3. Habilita [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com). **Las dos deben estar en el mismo proyecto.**
4. Configura la pantalla de consentimiento con los datos de tu empresa.
5. En [Credenciales](https://console.cloud.google.com/apis/credentials), crea unas credenciales de tipo **ID de cliente de OAuth 2.0**, para aplicación web.
6. En "URIs de redireccionamiento autorizados", pega la dirección que te muestra la plataforma SimpliaLeads en «Conecta y activa» → «Conecta tus cuentas». **Cópiala exacta, sin agregar una barra `/` al final** — si le sobra la barra, Google rechaza la conexión con el error `redirect_uri_mismatch`.
7. Guarda el **Client ID** y el **Client Secret** en un lugar seguro. Los pegarás tú en la sesión.

| Listo | Elemento |
|---|---|
| ☐ | Proyecto creado en Google Cloud |
| ☐ | Gmail API habilitada |
| ☐ | Google Calendar API habilitada |
| ☐ | Cliente OAuth creado y URL de redirección pegada sin barra final |
| ☐ | Client ID y Client Secret guardados |

#### Opción B — Microsoft 365: Outlook y Teams

Si tu negocio ya vive en Microsoft 365, no hace falta abrir una cuenta de Google solo para esto.

> **▶ Guía paso a paso:** dentro de la plataforma, en «Conecta tus cuentas», la tarjeta de Microsoft 365 trae el botón **«Ver guía paso a paso»**, con un clip por cada paso en Azure y el video completo al final.

**Pasos a completar antes de la sesión:**

1. Entra a [Azure Portal](https://portal.azure.com/) con la cuenta de Microsoft 365 del negocio y busca **"App registrations"** (registro de aplicaciones) en el buscador superior.
2. Registra una aplicación nueva.
3. En **Authentication**, agrega la URL que te muestra SimpliaLeads como **Redirect URI de tipo Web** — no SPA, o Microsoft la rechaza.
4. En **API permissions**, agrega el permiso de envío de correo (`Mail.Send`) y, si usarás reuniones, los de calendario (`Calendars.ReadWrite`).
5. En **Certificates & secrets**, crea un **Client Secret** nuevo y cópialo de inmediato — Microsoft solo lo muestra una vez.
6. Anota el **Tenant ID** (o el dominio verificado de tu empresa) y el **Application (client) ID**.

| Listo | Elemento |
|---|---|
| ☐ | Aplicación registrada en Azure, tipo Web |
| ☐ | Redirect URI pegada en Authentication (tipo Web) |
| ☐ | Permisos de correo (y de calendario, si aplica) agregados |
| ☐ | Tenant ID, Application Client ID y Client Secret guardados |
| ☐ | *(Solo reuniones)* Licencia de Microsoft 365 con Teams habilitado en el buzón que se va a conectar |

> **Para producción, no uses solo el dominio `...onmicrosoft.com`.** Sirve para probar la conexión, pero la entrega final de correos debe hacerse desde un dominio propio de tu empresa, con SPF, DKIM y DMARC configurados en Microsoft 365 Admin Center — si no, algunos correos pueden rebotar con el código `550 5.7.708`.

### 11.2 OpenAI: la inteligencia de tu asistente *(Obligatorio)*

Tu asistente conversacional funciona con una cuenta de OpenAI **propia de tu negocio**, para que su consumo se facture a tu nombre y tú tengas control y visibilidad sobre él. El resto de la inteligencia de la plataforma (análisis, reportes, configuración) la cubre Simplia.

> **▶ Ver video guía:** [Crear tu API key de OpenAI](https://www.loom.com/share/095af5878e1a45de9d501a3b3dfeac5f) — el mismo que verás dentro de la plataforma, en la tarjeta "API key de OpenAI".

**Pasos antes de la sesión:**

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

> **▶ Guía paso a paso:** dentro de la plataforma, en la tarjeta «Meta Ads Insights» (también en Integraciones → Meta Ads y CAPI), botón **«Ver guía paso a paso»**.

| Dato | Formato | Tu valor |
|---|---|---|
| ID de cuenta publicitaria | `act_1234567890` | |
| Token de larga duración | Lo generas en tu Business Manager | |

### 11.5 Meta CAPI *(Opcional)*

Solo si haces publicidad en Meta y quieres que las conversiones reales (citas agendadas) vuelvan a Meta para optimizar tus campañas. Requiere tener el token del punto anterior y un sitio web registrado.

> **▶ Guía paso a paso:** dentro de la plataforma, en la tarjeta «Meta CAPI» (también en Integraciones → Meta Ads y CAPI), botón **«Ver guía paso a paso»**.

| Dato | Formato | Tu valor |
|---|---|---|
| Dataset ID | El identificador del conjunto de datos de Conversions API | |
| Sitio web del negocio | Tu dominio, por ejemplo `www.tunegocio.com`; SimpliaLeads añadirá `https://` al guardar | |

*Meta Ads y Meta CAPI son opcionales: si no anuncias en Meta, no bloquean nada. Se pueden configurar después desde el módulo Integraciones de tu panel.*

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

**Si el negocio no lo tiene creado**, la guía que se le entrega es esta: [cómo crear el Facebook Business Manager / Portafolio](https://www.youtube.com/watch?v=CcdGYXw-k6w). No hace falta verla completa, solo dos tramos — **1:26–5:00** crea el portafolio y **8:08–9:30** agrega la página de Facebook. Es el mismo enlace y los mismos tramos que aparecen en SL-ONB-003 y SL-ONB-004, y está también en el runbook de canales (`docs/integraciones/CANALES_DE_CHATWOOT.md` §4.4).

### 11.6.1 WhatsApp *(lo conectas tú)*

Con el portafolio ya creado, **el WhatsApp API no lo arma el negocio**. El botón «Conectar» de la tarjeta de WhatsApp abre la conexión directa: el cliente inicia sesión con su Facebook, elige su portafolio y agrega el número, y la aplicación en Meta for Developers **se crea sola** en ese mismo flujo. No entra a Meta for Developers, no crea ninguna app y no genera tokens a mano. Lo único que tiene que resolver antes de la sesión es **cuál número va a usar**, porque queda dedicado al asistente. La tarjeta trae su **«Ver guía paso a paso»**.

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

**La vía manual: solo si el negocio ya tiene su propia aplicación de Meta.** La tarjeta conserva un enlace al formulario manual de la API de WhatsApp Cloud, con su propio enlace aparte del botón principal. No es la recomendada y solo tiene sentido si el cliente ya trabajaba así. Ahí sí se piden 4 datos:

| Campo en SimpliaLeads | Qué es | Tu valor |
|---|---|---|
| **Número de WhatsApp** | En formato internacional, empezando por `+`. Ej. `+593987654321` | |
| **Phone Number ID** | El identificador que Meta le asigna a ese número | |
| **Business Account ID (WABA)** | El identificador de tu cuenta de WhatsApp Business | |
| **Token permanente** | El token de un **usuario de sistema** de tu portafolio | |

> **Por esa vía, el token tiene que ser permanente, no temporal.** Los tokens de prueba que Meta muestra por defecto **caducan a las 24 horas** y tu WhatsApp dejaría de funcionar al día siguiente. Se genera creando un *usuario de sistema* en la configuración de tu portafolio comercial, asignándole tu WABA y pidiendo un token sin caducidad. Por la conexión directa no hace falta nada de esto.

**Guía oficial:** [Chatwoot — How to setup a WhatsApp channel](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel) · [Chatwoot — flujo manual paso a paso](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow) · [Meta — requisitos de números de teléfono](https://developers.facebook.com/docs/whatsapp/phone-numbers)

| Listo | Elemento |
|---|---|
| ☐ | Número elegido y liberado de WhatsApp / de otro CRM |
| ☐ | El número puede recibir SMS o llamada |
| ☐ | Nombre para mostrar decidido |
| ☐ | La persona administradora del portafolio disponible para autorizar la conexión |
| ☐ | *Solo por la vía manual:* usuario de sistema con token permanente, más el Phone Number ID y el Business Account ID |

### 11.6.2 Facebook Messenger *(lo conectas tú)*

**Lo conectas tú desde el módulo Integraciones**, sin pedírselo a nadie. Al pulsar «Conectar» se abre, en una pestaña nueva, la pantalla de conexión de Chatwoot (el sistema que recibe tus conversaciones), porque Meta solo permite ese inicio de sesión desde ahí. La primera vez que lo haces desde un navegador nuevo, esa pantalla puede pedirte un inicio de sesión y un código de un solo uso: los datos aparecen en la misma ventana de SimpliaLeads, y el código te lo compartimos nosotros. Después, ese navegador ya no lo vuelve a pedir. La tarjeta trae su **«Ver guía paso a paso»**.

**Lo que sí necesitas tener listo:**

| Listo | Requisito |
|---|---|
| ☐ | Una **página de Facebook** de tu negocio (no un perfil personal) |
| ☐ | Rol de **administrador** sobre esa página |
| ☐ | La página dentro de tu portafolio comercial |
| ☐ | La página **no conectada a otra herramienta** que consuma los mensajes; si lo está, desconéctala antes o los mensajes se reparten entre las dos |
| ☐ | Disponibilidad de esa persona administradora durante 10 minutos para autorizar |

**Cómo será:** la persona administradora inicia sesión con Facebook en esa pantalla y **acepta todos los permisos que aparecen en la lista** — si se desmarca alguno, el canal queda a medias y hay que rehacerlo. Después elige la página, vuelve a SimpliaLeads y confirma. Toma unos 10 minutos.

**Guía oficial:** [Chatwoot — How to setup a Facebook channel](https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel)

### 11.6.3 Instagram *(lo conectas tú)*

Mismo mecanismo que Facebook: lo conectas tú desde Integraciones, en la pantalla de conexión de Chatwoot.

| Listo | Requisito |
|---|---|
| ☐ | Cuenta de Instagram **profesional** (Empresa o Creador). Una cuenta personal no sirve — se cambia gratis desde la app, en Configuración |
| ☐ | La cuenta **vinculada a tu página de Facebook** |
| ☐ | En la app de Instagram, activada la opción de **permitir el acceso a los mensajes** desde herramientas externas (Configuración → Privacidad → Mensajes) |
| ☐ | Rol de administrador sobre la página vinculada |

> Si no activas el acceso a los mensajes, la conexión se completa pero **no llega ni un solo mensaje**. Es el error más común de este canal.

**Guía oficial:** [Chatwoot — How to setup an Instagram channel](https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login)

### 11.6.4 TikTok *(lo conectas tú)*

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
| Facebook | Tú (pantalla de Chatwoot) | ☐ |
| Instagram | Tú (pantalla de Chatwoot) | ☐ |
| TikTok | Tú (pantalla de Chatwoot) | ☐ |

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
| 17 | Correo y calendario decididos (Google y/o Microsoft 365) y credenciales creadas (sección 11.1) | **Sí** | Ambos | | ☐ | |
| 18 | Cuenta de OpenAI con saldo y secret key | **Sí** | Ambos | | ☐ | |
| 19 | Los 3 correos de notificación definidos | **Sí** | Ambos | | ☐ | |
| 20 | Portafolio comercial de Meta con la página y el Instagram vinculados | **Sí** *(si usas canales de Meta)* | Ambos | | ☐ | |
| 21 | Número de WhatsApp liberado y nombre para mostrar decidido (la app de Meta la crea la conexión directa) | **Sí** *(si usas WhatsApp)* | Ambos | | ☐ | |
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
| **Azure / Azure Portal** | El panel de administración de Microsoft donde se registran las aplicaciones que pueden usar tu cuenta de Microsoft 365 |
| **Tenant ID** | El identificador de tu organización dentro de Microsoft 365 (equivalente al "portafolio comercial" de Meta, pero de Microsoft) |
| **Zona horaria** | La hora local de tu operación, en formato internacional (`America/Guayaquil`) |

---

## Anexo B · Guías paso a paso

Estas guías **ya están dentro de la plataforma**, en «Conecta y activa» → «Conecta tus cuentas»: cada tarjeta tiene su botón **«Ver guía paso a paso»**, que abre diapositivas con un clip por paso y el video completo. Para revisarlas **antes** de la sesión, pídenos la versión web de cada guía. Llegar con esas cuentas creadas es justamente lo que hace que las dos horas alcancen.

| Guía | Sección de este kit | Dónde aparece en la plataforma |
|---|---|---|
| **Google Calendar y Gmail** | §11.1 | Conecta tus cuentas → tarjeta de Google → «Ver guía paso a paso» |
| **Microsoft 365 (Outlook y Teams)** | §11.1 | Conecta tus cuentas → tarjeta de Microsoft 365 → «Ver guía paso a paso» |
| **Crear tu API key de OpenAI** | §11.2 | Conecta tus cuentas → tarjeta *API key de OpenAI* → video ([verlo ahora](https://www.loom.com/share/095af5878e1a45de9d501a3b3dfeac5f)) |
| **Meta Ads Insights** *(opcional)* | §11.4 | Tarjeta *Meta Ads Insights* → «Ver guía paso a paso» |
| **Meta CAPI** *(opcional)* | §11.5 | Tarjeta *Meta CAPI* → «Ver guía paso a paso» |

Los canales de conversación (WhatsApp, Telegram, Facebook, Instagram y TikTok, §11.6) también tienen su guía paso a paso, en el módulo Integraciones.

**Las dos primeras (elige una) y la de OpenAI son las importantes.** Revísalas apenas recibas este kit: es la cuenta de correo/calendario (Google *o* Microsoft 365, no hace falta ver los dos si ya sabes cuál usarás) y la de OpenAI, que tienen que estar creadas antes de la sesión y son las que más tiempo toman.

Las últimas dos solo aplican si haces publicidad en Meta. Si no anuncias, sáltatelos: no bloquean nada y se pueden configurar después desde el módulo Integraciones.

**Si quieres todos los videos en una sola página**, usa la versión interactiva de este kit (§0.6): trae embebidos los videos de integraciones y los del panel, sin tener que entrar a la plataforma.

**Para el resto de las secciones**, cada pantalla de la plataforma tiene su clip en «Ver un ejemplo» y el botón «¿Te ayudo?». Lo que necesitas preparar está escrito en este documento, y en la sesión te guiamos paso a paso. Si al leer alguna sección te queda una duda, anótala y la resolvemos ahí.

---

## ¿Dudas?

Escribe a tu ejecutivo de implementación o al grupo de WhatsApp de soporte de tu negocio. Si aún no lo tienes, se crea al activar tu cuenta.
