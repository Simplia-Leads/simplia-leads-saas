# Trato de tú o de usted

| | |
|---|---|
| Documento | `docs/ajustes/TRATO_DE_TU_O_DE_USTED.md` |
| Versión | 1.0 |
| Fecha | 2026-12-21 |
| Alcance | Asistente de Ventas: compilador del prompt, motor de calificación, nodos de n8n, onboarding y Configuración del asistente |

Cada negocio elige si su asistente trata al cliente **de tú** o **de usted**. Antes el asistente
hablaba siempre de usted, en todas partes y sin opción.

**Un negocio que no eligió sigue de usted, letra por letra.** La columna nace con
`default 'usted'` y el catálogo en «usted» devuelve el texto sin tocar ni un byte, así que nadie
nota un cambio que no pidió.

## 1. Dónde lo elige el negocio

En **«Tono y emojis»**, el paso que comparten el onboarding (`/configuracion-inicial`, paso
`style`) y Configuración del asistente (módulo `behavior`): el mismo componente,
`src/shared/ui/onboarding/ToneAndEmojiPicker.tsx`, así que la pantalla es idéntica en los dos
sitios. Es un segundo `radiogroup` («¿Cómo trata a tus clientes?») debajo de las tres opciones de
emojis y encima del slot `extra`, donde siguen el texto libre del tono y el aviso de plantillas.
Solo se pinta si llega `onAddressFormChange`.

La **conversación de ejemplo de Clínica Buena Vida** (`examples/EmojiStylePreview.tsx`) se redacta
en «usted» y se traduce con el mismo catálogo del runtime: el negocio ve la diferencia antes de
elegir, y lo que ve es exactamente lo que va a decir el asistente.

Se guarda en `bre.style_preferences.address_form` (`text not null default 'usted'`, CHECK
`in ('usted','tu')`, migración `20261221140000_style_preferences_address_form.sql`). Lo escriben
`save_style_preference` (onboarding) y el módulo `behavior` de `update_bot_settings_module` (app).

## 2. El catálogo, uno solo

`supabase/functions/_shared/address-form.ts` ↔ `src/domain/bre/addressForm.ts`, **copia exacta**
(paridad comprobada byte a byte). Es **una sola lista ordenada** de 86 entradas
`{ usted, tu }`, no tres listas ni 65 plantillas duplicadas. Hay tres clases de entrada, todas en
la misma lista:

| Clase | Qué es | Ejemplo |
|---|---|---|
| **par** | la frase cambia | `su cita` → `tu cita` |
| **neutra** (`usted === tu`, 9) | el «usted» no habla del cliente y hay que protegerlo | `según su horario confirmado` (es el horario de la sede), `Puede ser desde mañana o un día posterior.` (es la fecha) |
| **palabra** | el caso general | `desea` → `deseas`, `ayudarle` → `ayudarte` |

`applyAddressForm(texto, trato)` arma **un solo regex** con todas las entradas ordenadas de más
larga a más corta, con lookarounds de letra Unicode e insensible a mayúsculas, y copia la
mayúscula del texto encontrado (`Le` → `Te`, `le` → `te`). En «usted» devuelve el texto tal cual.

**La completitud no se declara, se comprueba**: `tests/features/addressForm.test.mjs` extrae el
corpus real del código (las plantillas del compilador, los textos fijos del motor y los dos nodos
de n8n que redactan texto propio), lo pasa a «tú» y falla si `findUstedLeftovers` encuentra un
«usted» sin cubrir. Es la prueba que pidió el dueño: recorre el catálogo entero en «tú» y no deja
pasar un «usted».

## 3. Dos canales de runtime, publicados juntos

Para que el prompt y el motor nunca se contradigan, la elección viaja por los dos a la vez, en la
misma publicación:

1. **El prompt compilado** lleva la línea `TRATO AL CLIENTE: <tú|usted>. …`
   (`ADDRESS_FORM_PROMPT_MARKER`), dentro del bloque de memoria y estilo y repetida en el bloque de
   plantillas. La leen el modelo y los nodos de n8n.
2. **La instantánea publicada** lleva `qualifying_tree_snapshot.config.addressForm`
   (`QualifyingConfig.addressForm`). La lee el motor de calificación.

`onboarding-bre-api` traduce las plantillas **antes** de aplicar la edición del negocio
(`applyTemplateAddressForm` → `applyTemplateOverride`), así que **una plantilla editada a mano no
se toca nunca**. Las FAQs tampoco se traducen: son el texto del negocio.

`qualification-runtime-api` envuelve cada respuesta con `withAddressForm`: traduce las claves de
texto (`prompt`, `notice`, `error`, `text`, `message`), adjunta `addressForm` y solo traduce
`offerContact` cuando es el texto por omisión (si el negocio lo escribió, manda el negocio).

## 4. Reconocer una plantilla en los dos tratos

**Es el punto crítico.** Si la lógica que detecta que el modelo escribió una plantilla solo
reconociera la versión en «usted», un negocio en «tú» dejaría de derivar leads.

- `_shared/bre-matcher.ts` deriva sus frases del **contenido compilado** de la plantilla
  (`extractTemplatePhrases`), así que viajan en el mismo trato que la plantilla: la plantilla de
  dudas se reconoce en los dos y `TEAM_HANDOFF_GUARD` sigue derivando. Lo fija la prueba
  «el matcher reconoce la plantilla de dudas en los dos tratos».
- Sus dos reglas de **contenido** estaban escritas a mano y solo aceptaban «usted»: ahora aceptan
  `puede elegir|puedes elegir` y `cual prefiere|cual prefieres`. `buildMatcherCode()` de
  `onboarding-bre-api` emite lo mismo (deben coincidir byte a byte).
- En n8n, los reconocedores de `RESPONSE_CHUNKER_FINAL` aceptan los dos: `/[st]u cita ha sido
  agendada/i`, `/[st]u reunion ha sido registrada/i`, `no olvide?s?`.

## 5. Qué avisa la app

El módulo `behavior` devuelve `templatesInOtherAddressForm`: las plantillas que el negocio editó a
mano y siguen escritas en el otro trato. `BehaviorForm` las lista en un aviso, porque el
compilador no las va a traducir.

Lo decide `findOtherAddressFormMarks(texto, trato)`, que mira el trato **contrario** al elegido: en
«tú» usa `findUstedLeftovers`; en «usted», `findTuMarks`, que solo busca el lado «tú» de los
**pares** (una entrada neutra vale en los dos tratos y no delata nada).

## 6. n8n

El parche vive en `scripts/n8n_address_form_2026-12-21.mjs` (exporta `MARK` y `patchWorkflow`,
más `--write-local` para el inventario versionado). Hace tres cosas:

1. **`BOT_BUILD_REQUEST`**: la instrucción fija «y usa siempre trato de usted» pasa a «mantén
   SIEMPRE el trato (de tú o de usted) que indique la línea «TRATO AL CLIENTE» del prompt del
   negocio, sin mezclar los dos».
2. **`QUALIFICATION_DIRECT_REPLY` y `BOT_PARSE_RESPONSE`**: se les antepone el lector del trato
   (lee `TRATO AL CLIENTE:\s*tú` del `compiled_prompt` que ya carga `RENDER_PROMPT_FROM_DB`, con
   `try/catch` que cae en `'usted'`) más el catálogo, emitido por `addressFormN8nSnippet()`, y se
   envuelven en `addressForm(...)` **solo los literales propios del nodo**, nunca lo que sale del
   prompt.
3. **`RESPONSE_CHUNKER_FINAL`**: los reconocedores aceptan los dos tratos (§4).

Dos cosas a tener presentes:

- **El parche es idempotente**: si el nodo ya lleva la marca, `--write-local` solo reescribe el
  bloque del catálogo. Así una entrada nueva llega al flujo sin revertir el inventario a mano.
- **El flujo de reuniones se llama «Onborading Meeting scheduling»**, sin la palabra «reunión»:
  `patchWorkflow` lo detecta con `/reuni|meeting/i`. Detectarlo por «reunion» le aplicaba los
  reconocedores de citas y el parche moría con «texto inesperado».

## 7. Hallazgos negativos

- **Copiar el catálogo a n8n no basta: hay que comprobar que traduce igual.** La primera versión
  del snippet reimplementaba `matchCase` a su manera y nunca bajaba la mayúscula del lado «tú»:
  escribía «Con gusto **Te** ayudo». La prueba que comparaba el texto del nodo con el del
  generador pasaba igual, porque el texto era idéntico — el que estaba mal era el generador. Ahora
  `el catálogo de n8n traduce exactamente igual que el de la app` ejecuta el snippet y compara
  salida contra salida sobre todo el corpus.
- **Marcar como neutra una frase que sí es del cliente rompe la traducción en silencio.**
  `Su cita se mantiene como estaba agendada.` se marcó neutra por error: en «tú» quedaba
  «Su cita…». Una entrada neutra protege un «usted» que NO habla del cliente; ante la duda, es par.
- **Duplicar una entrada solo por la mayúscula hace ambiguo el mapa.** `Su`→`Tu` y `su`→`tu` con
  la misma clave en minúscula producían «¿Deseas agendar **Tu** cita…?». La solución es una entrada
  por frase y la mayúscula copiada del texto encontrado, no 36 variantes.
- **«¿El texto cambia al pasarlo a tú?» no sirve para saber si está escrito en tú.** Un texto sin
  ningún «usted» («Gracias por escribir.») tampoco cambia, y el aviso de plantillas lo denunciaba
  como si estuviera en el otro trato. Por eso existe `findTuMarks`.
- **El detector de sobrantes tiene que enmascarar TODO el lado «tú»**, no solo las entradas
  neutras: si no, una frase ya traducida («una persona revise tu caso y continúe contigo») se
  denuncia a sí misma por el «revise» y el «continúe», que hablan de la persona del equipo.

## 8. Qué comprobar a mano

1. En el onboarding y en Configuración del asistente, elegir «tú» y ver que la conversación de
   Clínica Buena Vida cambia en vivo; recargar y ver que quedó guardado.
2. Publicar y mirar en el diff que aparece la línea `TRATO AL CLIENTE: tú.`
3. Una conversación real de punta a punta en un negocio de prueba, en «tú»: bienvenida, preguntas,
   datos, agenda, confirmación y derivación al equipo (que la derivación siga ocurriendo es lo más
   importante).
4. Un negocio que nunca tocó el selector: su prompt publicado no debe cambiar más que en la línea
   nueva, y sus mensajes deben seguir en «usted».

## Pendiente

- [ ] Aplicar el parche de n8n en el entorno de pruebas y verificar en vivo
      (`scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_address_form_2026-12-21.mjs
      --env=pruebas --apply`, después `npm run verify:n8n -- --env=pruebas` y exportar).
- [ ] QA conversacional en vivo en «tú» (necesita aprobación de costo: llama al modelo).
