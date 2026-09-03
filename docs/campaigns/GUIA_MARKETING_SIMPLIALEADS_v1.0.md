# Guía de Marketing de SimpliaLeads — de cero a tu primer correo

**Versión:** 1.0
**Fecha:** 2026-09-03
**Para quién es:** cualquier persona del equipo de Simplia que vaya a mandar correos a prospectos o clientes desde `/admin` → **Marketing**, sin haber tocado el módulo antes.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-03 | Primera versión. |

---

## 1. Antes de empezar: qué es cada cosa

El módulo tiene 5 piezas. Todas viven en `/admin` → **Marketing**, en sus propias pestañas:

| Pieza | Qué es, en una frase |
|---|---|
| **Remitente** | La dirección desde la que sale el correo (ej. `marketing@simpliaconsulting.com`) y el nombre que ve el destinatario. |
| **Plantilla** | El contenido del correo: asunto + cuerpo, con partes que se personalizan por contacto. |
| **Base (contactos)** | La lista de personas a las que les puedes escribir. |
| **Segmento** | Un filtro sobre esa lista — "a quién le llega esta campaña en concreto". |
| **Campaña** | Lo que junta las tres anteriores y de verdad envía el correo. |

**El orden importa.** No puedes crear una campaña sin una plantilla, un segmento y un remitente ya listos. La propia pantalla de Marketing te muestra una lista de "Para mandar tu primer correo, en este orden" con lo que te falta, y un clic te lleva directo a la pestaña que toca — desaparece sola en cuanto tienes los tres primeros pasos completos.

## 2. Paso 1 — El remitente

Ve a la pestaña **Remitentes** (solo la ven quienes administran marketing) → **"Nuevo remitente"** → escribe el correo y el nombre que verá la gente (ej. `SimpliaLeads`).

**Aquí es donde la mayoría de la gente se pregunta "¿por qué me pide esto?".** Cualquiera puede escribir un correo diciendo que viene de tu dominio — así ha funcionado el correo electrónico desde siempre. Por eso Gmail y Outlook desconfían por defecto: para que no te manden a la carpeta de spam, el mundo exige una prueba de que tú (Simplia) autorizaste realmente el envío desde ese dominio. Esa prueba son 3 registros técnicos que se ponen en la configuración del dominio (DKIM y SPF, si alguna vez ves esos nombres).

**La buena noticia: para el 99% de los casos esto no te toca a ti.** Si escribes una dirección en un dominio que Simplia ya usa para enviar (por ejemplo `simpliaconsulting.com` — así que `ventas@simpliaconsulting.com`, `hola@simpliaconsulting.com`, etc. sirven igual), la aplicación lo comprueba sola contra el proveedor de correo y el remitente queda **listo al instante**. No necesitas tocar nada más, ni entrar a ningún panel externo.

**¿Y si quisieras usar un dominio totalmente nuevo** (uno que Simplia nunca ha usado para enviar)? Ahí sí hace falta ese trámite técnico una vez. La aplicación:
1. Registra el dominio nuevo automáticamente y te muestra los 3 registros que hacen falta.
2. Si ese dominio está en el DNS que Simplia administra, un botón **"Crear registros en Cloudflare"** los pone solos (te pide tu código del autenticador antes, como confirmación — ver sección 8).
3. Si no puede crearlos sola (dominio fuera de Cloudflare, o falta el permiso técnico), te deja los 3 registros a la vista con un botón de copiar, para pegarlos donde administres ese dominio.

Después de poner los registros (a mano o automático), un botón **"Comprobar verificación"** vuelve a preguntar si ya están listos — esto no es instantáneo, puede tardar minutos.

> Nota técnica del día de hoy: la credencial de Cloudflare que tenemos configurada ahora mismo solo puede **leer** la lista de dominios, no **escribir** registros nuevos. Así que hoy, para un dominio nuevo, el paso 3 (copiar a mano) es el que realmente se usa. Es cuestión de generar una credencial con el permiso correcto en el panel de Cloudflare — no cambia nada de lo que ves en la pantalla.

## 3. Paso 2 — La plantilla (el contenido del correo)

Pestaña **Plantillas** → **"Nueva plantilla"**. Tres cosas:
- **Nombre interno**: solo lo ves tú en la lista, el cliente nunca lo lee.
- **Asunto**: lo que aparece en la bandeja de entrada antes de abrir el correo.
- **Cuerpo**: el correo en sí, en HTML (puedes escribir texto normal, no hace falta saber HTML para lo básico).

### Cómo se personaliza un correo (las variables)

Debajo del asunto y el cuerpo hay unos botones — `{{firstName}}`, `{{lastName}}`, `{{companyName}}`, `{{email}}`. Al pulsar uno, se inserta justo donde tengas el cursor escribiendo.

**Cómo funciona por dentro, para que no te sorprenda:** el sistema busca ese texto exacto y lo cambia por el dato de cada contacto. Es un cambio literal, no "inteligente" — así que:

| Si escribes... | Pasa esto |
|---|---|
| `{{firstName}}` | Se cambia por el nombre del contacto. Correcto. |
| `{{ firstName }}` (con espacios) | **No se cambia** — el destinatario ve las llaves tal cual. |
| `{{Nombre}}` o `{{nombre}}` | **No se cambia** — solo existen las 4 variables de la lista, con ese nombre exacto. |
| `{{firstName}}` y ese contacto no tiene nombre guardado | Se cambia por **nada**: "Hola {{firstName}}," saldría "Hola ," |

Por eso, si escribes algo raro, la pantalla te avisa **antes de guardar** con una alerta que dice qué texto no se va a cambiar. Y hay una pestaña **"Previsualizar"** que te muestra el correo ya armado con un contacto de ejemplo (Ana Pérez, de "Muebles Valencia") — así ves exactamente cómo va a llegar, sin tener que mandarte una prueba cada vez.

### Qué ve el destinatario

Un correo normal, con tu remitente y tu contenido ya personalizado, más al final un enlace pequeño de "darte de baja" — eso es obligatorio por ley (es lo mismo que ves en cualquier newsletter) y además es lo que mantiene tu lista limpia: si alguien lo usa, sale automáticamente de cualquier envío futuro, para siempre, aunque vuelvas a subirlo en otra importación.

## 4. Paso 3 — Los contactos (importar tu lista)

Pestaña **Bases** → **"Importar"**. Se abre un asistente de 4 pasos:

### Paso A: el archivo
Antes de nada, dale a **"Descargar la plantilla de Excel"**. Es un archivo con las columnas correctas ya puestas — así no tienes que adivinar el formato. Ábrelo, y por cada persona escribe una fila. Las columnas son:

| Columna | ¿Obligatoria? | Para qué sirve |
|---|---|---|
| **Correo** | Sí, la única obligatoria | Si vuelves a importar el mismo correo más adelante, se **actualiza** en vez de crear un duplicado. |
| **Nombre** | No | Para usar `{{firstName}}` en tus correos. |
| **Apellido** | No | Para `{{lastName}}`. |
| **Empresa** | No | Para `{{companyName}}`. |
| **Etiquetas** | No | Puedes poner varias en la misma celda separadas por coma — sirven para armar segmentos después (ej. "clientes 2026, evento_octubre"). |
| **Notas** | No | Texto libre solo para uso interno; el contacto nunca lo ve. |

Cuando pases el mouse sobre el título de cada columna en el Excel, verás una explicación con ejemplos. Guarda el archivo y súbelo eligiendo antes una **fuente** (de dónde vienen estos contactos — por ejemplo "Importación manual").

### Paso B: columnas
La aplicación intenta adivinar sola qué columna de tu archivo es cuál. Revisa que haya acertado (verás una muestra de los datos de cada columna) y corrige si hace falta.

### Paso C: vista previa
Antes de tocar tu base de datos real, te muestra un resumen: cuántos contactos se van a crear, cuántas filas tienen un problema (correo mal escrito, correo repetido dentro del mismo archivo, o pertenecen a alguien que ya se dio de baja antes — esos NO se importan, a propósito).

### Paso D: confirmación
Pulsas "Importar" y ya está. Verás cuántos son contactos **nuevos** y cuántos eran correos que ya existían y se **actualizaron** (por ejemplo, si vuelves a subir la misma lista con un teléfono corregido).

## 5. Paso 4 — El segmento (a quién le llega)

Pestaña **Segmentos** → **"Nuevo segmento"**. Eliges filtros simples (de qué fuente vienen, en qué estado están, qué etiqueta tienen, o una búsqueda de texto) y todos se combinan con "Y" (todos tienen que cumplirse). Un botón de **previsualizar** te dice cuántos contactos entran, y te avisa si eso haría que la campaña se considere "masiva" — sigue leyendo, es importante.

## 6. Paso 5 — La campaña (el envío de verdad)

Pestaña **Campañas** → **"Nueva campaña"**: le pones nombre y eliges la plantilla, el segmento y el remitente que ya tienes listos. Al abrirla:

1. **Manda siempre una prueba primero.** Escribe tu propio correo en "Enviar prueba a" — te llega igual que a un contacto real, con los datos de ejemplo. Esto NO cuenta como un envío real ni le toca nada a tu lista.
2. Escribe el **motivo del envío** (obligatorio si termina siendo una campaña masiva — ver abajo) y, si quieres, una fecha para programarlo.
3. Pulsa **"Solicitar envío"**. Justo antes, la pantalla ya te habrá dicho cuántos destinatarios activos tiene y si esto se va a considerar masivo.

### Por qué a veces te piden que OTRA persona apruebe

Una campaña se considera **masiva** si le va a llegar a 5.000 personas o más, **o** a la mitad o más de toda tu base activa de contactos — lo que se cumpla primero. Con una base chica esto pasa rápido: si tienes 10 contactos y le mandas a 6, eso ya es 60%, así que cuenta como masiva.

**Cuando una campaña es masiva, tú mismo NO puedes aprobar tu propia solicitud.** Tiene que entrar otra persona con el permiso correspondiente, revisarla y aprobarla desde `/admin` → Marketing → Campañas. Esto es a propósito: es la misma regla de "cuatro ojos" que ya se usa en este sistema para borrar un negocio o aprobar un pago — una sola persona nunca decide sola algo que puede tener consecuencias grandes (en este caso, mandar un correo real a mucha gente). Si tu base es chica, cuenta con que casi cualquier envío te va a pedir esto — no es un error, es la salvaguarda funcionando.

## 7. Consentimiento y bajas

- **Nadie que se haya dado de baja vuelve a recibir correos**, aunque lo reimportes en un archivo nuevo o cambie de etiqueta.
- Puedes suprimir un correo a mano desde Bases → "Consentimiento / Supresión", por ejemplo si alguien te pide por teléfono que lo saques de la lista.
- Solo puedes **quitar** de la lista de supresión a alguien que tú mismo pusiste ahí a mano — si alguien se dio de baja de verdad haciendo clic en el enlace del correo, o si un correo rebotó, eso no se puede revertir desde aquí (es la protección contra reactivar por error a alguien que activamente no quiere tus correos).

## 8. El código de tu app de autenticación (2FA)

Todo `/admin` — no solo Marketing — exige un código de 6 dígitos además de tu contraseña. Esto es aparte de la contraseña de tu correo o de Claude: es específico de la cuenta de administrador de SimpliaLeads.

**La primera vez que entras a `/admin`:**
1. Verás una pantalla con un código QR y, debajo, la misma clave en texto por si no puedes escanear.
2. Abres una app de autenticación en tu teléfono — **Google Authenticator**, **Authy** o **1Password** son las más comunes — y escaneas el QR (o escribes la clave a mano si tu app lo permite).
3. Tu app te muestra un código de 6 dígitos que cambia cada 30 segundos. Lo escribes en las 6 casillas y listo — tu cuenta queda protegida.

**Las siguientes veces**, ya no verás el QR — solo te pedirá el código de 6 dígitos, que sacas de la misma app.

**Antes de acciones sensibles** (crear los registros DNS de un dominio nuevo, forzar manualmente un remitente, solicitar el envío de una campaña, o aprobar/rechazar la de otra persona) te va a volver a pedir el código, aunque ya hayas entrado — es una confirmación extra, deliberada, para que ninguna de esas acciones ocurra sin que tú mismo la confirmes en ese momento.

**Si estás inactivo 30 minutos**, la sesión de `/admin` se cierra sola por seguridad — tendrás que volver a entrar con tu correo, contraseña y el código.

## 9. Resumen — de cero a tu primer correo real

1. **Remitentes** → crea uno en un dominio ya conocido (queda listo al instante) o crea uno nuevo (te pide poner 3 registros DNS, automático si es posible).
2. **Plantillas** → escribe tu correo, usa los botones de variables, revisa la pestaña Previsualizar.
3. **Bases** → descarga la plantilla de Excel, rellénala, impórtala.
4. **Segmentos** → filtra a quién quieres escribirle, revisa el conteo.
5. **Campañas** → crea la campaña, mándate una prueba, pide el envío. Si sale "masiva", pídele a otra persona con permiso que la apruebe.

Cualquier duda puntual sobre el diseño técnico y las reglas que no se pueden saltar desde la pantalla está en `docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md`, pensado para quien va a tocar el código, no para el uso del día a día.
