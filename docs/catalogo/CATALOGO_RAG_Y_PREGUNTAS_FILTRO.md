# Catálogo de productos/servicios (RAG) y preguntas filtro

| | |
|---|---|
| **Versión** | 1.9 |
| **Fecha** | 2026-12-21 (1.9: árbol obligatorio, sedes y producto dentro de las respuestas, §5.4.4; 1.8: los sinónimos también llevan directo a la rama, §5.4.3) |
| **Estado** | Cambios de recorrido y UX implementados en el repositorio; requieren migración, despliegue y republicación de prompts para entrar en producción. |
| **Alcance** | Onboarding, Ajustes → Asistente de Ventas, compilador de prompt, los dos workflows de n8n |

## 1. Qué problema resuelve

Antes de esto, el bot de cada negocio sólo sabía lo que cupiera en su
`compiled_prompt`. Un negocio con catálogo real (concesionaria, banco,
distribuidora) no tenía dónde poner sus productos, y meterlos enteros en el
prompt lo vuelve caro y poco fiable.

Además los dos objetivos estaban desalineados:

| | citas (antes) | reuniones (antes) |
|---|---|---|
| Preguntas de calificación | ninguna | **obligatorias y no desactivables** |
| Captura de `producto` | no | sí |

Es decir: en citas se agendaba **sin saber para qué**, y en reuniones no había
forma de renunciar a las preguntas.

## 2. El reparto: qué va en el prompt y qué va en el RAG

Esta es la decisión central y conviene no invertirla.

- **En el PROMPT** va sólo un **índice** del catálogo: nombre, categoría y
  precio en una línea, con **tope duro de 800 tokens**. Sirve para que el bot
  siempre sepa **qué** vende y pueda decir "eso no lo ofrecemos" sin depender de
  ninguna búsqueda.
- **En el RAG** va el **detalle**: los documentos que sube el negocio y, desde
  el 2026-10-14, también las **fichas** escritas a mano (nombre, tipo, categoría,
  precio, descripción y atributos). Llega como bloque `CATALOGO_RELEVANTE` sólo
  cuando la consulta del usuario lo necesita.

**Corrección 2026-10-14:** hasta esa fecha las fichas **nunca** se indexaban.
El esquema lo permitía (`catalog_chunks.source_kind = 'catalog_item'`) y
`bre_search_catalog` ya las unía, pero nada escribía esos fragmentos: solo el
worker indexaba documentos. La descripción escrita en Productos no llegaba al
asistente por ningún camino (Prodeseg Test: 6 fichas, 0 fragmentos), así que a
«¿qué incluye el seguro médico?» respondía con conocimiento general. Ahora
`onboarding-bre-api` reindexa todas las fichas en cada guardado del catálogo
(`_shared/catalog-item-chunks.ts`). En el onboarding usa la clave global y en
Ajustes la `openai_api_key_app` del negocio. Es best-effort: si falla, el guardado
sigue. Los negocios que ya tenían fichas se indexaron con
`scripts/catalog/backfill-catalog-item-chunks.mjs` (Coriesgos 5, Test 4 1,
Prodeseg Test 6).

**Qué ve el cliente (2026-10-14, para todos los negocios, en código y sin modelo):**

| El cliente pregunta | Respuesta |
|---|---|
| «¿Qué venden?», «¿qué seguros tienen?», «lista de precios» | La **lista completa** con **nombre y precio** de cada ficha, agrupada por categoría y **sin descripciones**, armada en código (`CATALOG_LIST_2026_10_14` en `BOT_PARSE_RESPONSE`), seguida de «Si desea el detalle de alguno, pregúnteme por su nombre.». El modelo no la redacta: en la QA en vivo ignoró la lista y resumió el negocio. |
| «¿Qué incluye el seguro médico?», «cuánto cuesta el vehicular» (con errores de escritura) | La **ficha completa** de ese producto (nombre, tipo, categoría, precio o «sin precio publicado», descripción y atributos) se pasa al modelo, que responde solo con eso (`CATALOG_TURN_2026_10_14` en `BOT_BUILD_REQUEST`). Se reconoce por nombre, sin modelo. «¿Y cuánto cuesta?» toma el producto del mensaje anterior. |
| Algo que no coincide por nombre («algo para mi carro») | El RAG busca por significado entre documentos y fichas. |

Las fichas llegan a n8n en cada mensaje por la consulta «Bring BRE bot version»
(`catalog_items`), sin nodos nuevos. Si el cliente interrumpe una pregunta filtro
pendiente, se responde y la pregunta se retoma igual que antes.

El índice se construye **determinísticamente, sin IA**. No es estética:
`computeChangedBlocks` decide qué bloques cambiaron comparando su contenido, así
que un resumen generado por un modelo reportaría "el catálogo cambió" en cada
guardado de Ajustes y envenenaría todos los diffs de publicación. Por lo mismo el
formato de números es fijo y **no** usa `toLocaleString`, que depende del ICU del
runtime y daría texto distinto en el navegador y en Deno.

## 3. Dónde vive cada cosa

| Pieza | Ruta |
|---|---|
| Dominio del catálogo | `src/domain/bre/catalog.ts` (espejo: `supabase/functions/_shared/catalog-summary.ts`) |
| Dominio del árbol | `src/domain/bre/qualifyingTree.ts` (espejo: `supabase/functions/_shared/qualifying-tree.ts`) |
| Editores compartidos | `src/shared/ui/catalog/CatalogEditor.tsx`, `src/shared/ui/qualifying/QualifyingTreeEditor.tsx` |
| Pasos del onboarding | `src/features/onboarding-bre/ui/steps/CatalogStep.tsx` / `QualifyingStep.tsx` |
| Módulos de Ajustes | `src/features/sales-assistant/ui/BotCatalogForms.tsx` |
| Compilador | `buildOperationalAssets` en `supabase/functions/onboarding-bre-api/index.ts` |
| Worker de ingesta | `workers/onboarding-bre/app/catalog.py` |
| Búsqueda | `public.bre_search_catalog` (migración `20260813170000`) |

Los espejos existen porque **Deno no puede importar de `src/`**. La paridad la
comprueban `tests/features/catalogParity.test.mjs` y `qualifyingTreeParity.test.mjs`.

## 4. Base de datos

Todo en el esquema `bre`, con RLS activo y **cero políticas**: el navegador no
alcanza estas tablas en absoluto. Los únicos lectores son las Edge Functions con
`service_role` (que siempre filtran por un `project_id` obtenido de
`assertProjectAccess`) y n8n, que sólo puede llamar a la función de búsqueda.

- `bre.catalog_items` — fichas que escribe el negocio.
- `bre.catalog_documents` — un registro por archivo subido.
- `bre.catalog_ingestion_runs` — corridas de indexación. Su `trigger_source`
  (`onboarding` | `settings`) es lo que decide **en servidor** qué clave de
  OpenAI paga la ingesta.
- `bre.catalog_chunks` — fragmentos con `embedding vector(1536)`.
- `bre.qualifying_config` / `qualifying_questions` / `qualifying_options`.
  `qualifying_options.aliases text[]` guarda los «Sinónimos»
  (máximo 12, `CHECK cardinality(aliases) <= 12`, migración
  `20261118120000_qualifying_option_aliases.sql`). Ver §5.4.2.

### 4.1 Por qué NO hay índice vectorial

**A propósito, y conviene leerlo antes de "optimizarlo".**

Toda consulta lleva obligatoriamente `where project_id = $1`. Los índices ANN de
pgvector (ivfflat, hnsw) **post-filtran**: el índice devuelve los vecinos más
cercanos del conjunto **global** y sólo después se aplica el filtro por proyecto.
Un negocio cuyos fragmentos no entren en ese top-N global recibiría **cero
filas** — un colapso de recall silencioso, dependiente del inquilino y casi
imposible de detectar en pruebas, porque con un solo proyecto en la base el
índice siempre acierta.

Con el tope de 6000 fragmentos por proyecto, el KNN exacto tarda ~10-25 ms,
despreciable frente a los 2-4 s que el turno del bot ya gasta en OpenAI.

Si algún día un p95 **medido** lo justifica, la solución no es un índice global:
es un HNSW parcial o particionado por inquilino.

### 4.2 Quién paga la IA

| Superficie | Clave |
|---|---|
| Ingesta desde el onboarding | `OPENAI_API_KEY` global de Simplia |
| Reingesta desde Ajustes | `openai_api_key_app` de la organización |
| **Embedding de consulta en runtime** | **`openai_api_key_bot` del negocio** |

El embedding de runtime **no** escribe en `bre.ai_runs`: sería una fila por cada
mensaje entrante de cada negocio, un camino de escritura sin techo y sin valor
analítico. Ese coste se atribuye en el OpenAI Project propio del negocio.

## 5. El árbol de preguntas filtro

Obligatorio (al menos una pregunta, §5.4.4) en **los dos objetivos**. Cada nodo es una
pregunta; cada opción puede encadenar con otra pregunta, terminar la rama o
descalificar. Una opción puede guardar su respuesta en una variable — sobre todo
`producto_interes`.

Reglas del modelo, todas con motivo:

- **Una sola raíz**, sin ciclos, sin huérfanos, profundidad ≤ 20, ≤ 20 nodos,
  2-8 opciones por nodo. Se valida en TypeScript sobre el payload completo, no en
  SQL: un trigger recursivo no ve el árbol entero a media transacción.
- **Las aristas entre inquilinos sí se validan en SQL**, con un trigger. Es lo
  único que un CHECK no puede expresar y lo único que jamás debe ocurrir.
- **"Bloqueante" bloquea sólo si la conversación llegó al nodo.** Si bloqueara
  siempre, un nodo bloqueante en una rama muerta dejaría colgada a toda
  conversación que tomó la otra rama.
- **Sin tope conversacional**: se recorre solo la rama escogida hasta
  `FIN DE RAMA` o `DESCALIFICA`. El límite de 20 nodos es técnico, del tamaño
  total de la configuración, y no interrumpe una conversación.
- **Numeración estable**: P1 es la raíz; las demás siguen el orden configurado.
  Conectar una flecha a P3 no convierte a P3 en P2 ni obliga a pasar por P2.
  El editor muestra las tarjetas en este mismo orden y permite plegarlas.

### 5.0 Qué significa "bloqueante" (revisado 2026-08-24)

La casilla se llamaba **"Obligatoria antes de agendar"** y no distinguía nada:
las preguntas filtro son, por definición, previas al agendamiento — para eso
existen. Marcarlas todas como obligatorias era el estado natural, y desmarcarlas
no tenía un significado claro.

Lo que de verdad hay que decidir es **qué pasa cuando el cliente responde algo
que no encaja con ninguna opción**. Eso es lo que ahora controla la casilla, que
se llama **"Bloqueante si no responde ni escoge una de las opciones"**:

| | El cliente responde algo que no encaja |
|---|---|
| **Bloqueante** | El asistente reformula una vez y vuelve a mencionar las alternativas sin numerarlas. Tras un segundo intento sin respuesta clara, pasa al equipo humano y **no ofrece agenda automática**. |
| **No bloqueante** | **No reformula ni insiste**: sigue la flecha explícita «sin respuesta» (otra pregunta, agenda, equipo humano o no aplica). |

La columna sigue llamándose `is_required` en `bre.qualifying_questions`: renombrarla
habría tocado el compilador, el espejo Deno y tres tests para no cambiar ningún
comportamiento. El `COMMENT` de la columna dice lo que significa hoy.

El antiguo tope creaba una contradicción: podía mandar a agenda antes de una
pregunta comercial necesaria. El campo `max_questions_per_conversation` queda
solo por compatibilidad y ya no participa en el prompt. Un nodo bloqueante solo
aplica si el recorrido llega a él.

### 5.0.1 Orden con catálogo y datos del lead

1. Bienvenida. Se piden una vez los datos configurados «Al inicio»; solo los
   marcados «Bloquear flujo» impiden avanzar hasta recibirlos.
2. Si el cliente pregunta por un producto o servicio, se responde la consulta
   concreta usando catálogo/RAG; no se inventan detalles.
3. Al avanzar comercialmente, se empieza en P1 y se sigue la rama configurada
   hasta fin o descarte. No se salta a agenda por número de preguntas.
4. Tras una rama que califica, se piden los datos «Cuando vaya a agendar» que
   falten y se comprueba disponibilidad. No se repite un dato ya entregado.

Nombre, teléfono, correo e identificación pertenecen a «Datos del lead». Las
capturas del árbol son atributos comerciales como producto de interés o rango
de inversión; no sustituyen los campos personales de agenda.

### 5.1 Cómo se le presenta al modelo

Como una **máquina de estados plana y numerada**, no como indentación anidada:
los modelos recorren transiciones explícitas mucho mejor, y es el estilo que ya
usa el resto de este prompt.

```
P1. ¿Qué tratamiento te interesa?   [BLOQUEANTE]
    Tipo de respuesta: UNA sola opción.
    Alternativas internas, en este orden. Preséntalas en una frase o con viñetas sin números:
      1. Ortodoncia invisible
      2. Limpieza dental
    Transiciones:
    - Si responde «1» o «Ortodoncia invisible» -> producto_interes = "Ortodoncia invisible" -> ir a P2
    - Si responde «2» o «Limpieza dental» -> producto_interes = "Limpieza dental profunda" -> CALIFICA o pasa al equipo humano, según la salida configurada
    - SIN COINCIDENCIA -> reformula una vez sin números; tras el segundo intento, pasa al equipo humano
```

**Presentación comercial (revisada 2026-10-12).** Los números de arriba son claves
internas del prompt, no texto para el visitante. El bot conversa como un asesor:
«¿Te interesa cuidar tu salud, tu vehículo o tu hogar?»; si la lista es larga,
usa viñetas. No pide responder con un número ni con el nombre de una opción.
El motor todavía acepta `«2»`, `«la 2»`, el texto exacto, abreviaturas o frases
equivalentes cuando el visitante los escribe espontáneamente. Un número fuera
de rango es `SIN COINCIDENCIA`.

**Opción múltiple** (ya no se puede guardar, §5.4.4; el motor la sigue leyendo en las instantáneas publicadas antes). Una respuesta con varias opciones puede activar transiciones
incompatibles, así que hay tres reglas explícitas: se guardan las capturas de
todas las elegidas separadas por `", "`; solo descalifica si **todas** las
elegidas descalifican; entre las opciones que no descalifican manda la
persona cuál desea atender primero si los destinos son incompatibles. Así un
lead que también marcó una opción válida no se descarta por el orden del editor.

**Segundo agendamiento.** Si ya se confirmó una cita y el cliente pide otra en la
misma conversación, el árbol se recorre **de nuevo desde P1**: las respuestas
anteriores pertenecen a la cita ya confirmada.
Sin esa regla el modelo las daba por buenas y agendaba la segunda a ciegas.

**`DESCALIFICA` apunta a `PLANTILLA_NO_APLICA`**, no a texto libre. Antes decía
"explica con amabilidad que no aplica" y el modelo improvisaba una despedida
distinta en cada corrida, saltándose la plantilla que el negocio sí puede editar
en Ajustes.

Tres detalles que importan: **todo** nodo con opciones lleva brazo
`SIN COINCIDENCIA` (sin escape explícito los modelos entran en bucle repitiendo
la pregunta); las capturas se escriben como **literales cerrados**, para que el
extractor de n8n tenga una cadena exacta que buscar; y el bloque termina
diciendo que no reemplaza a los gates de sede, datos y disponibilidad.

**Desactivado ⇒ el bloque no existe.** No se emite un bloque diciendo "no hay
preguntas": eso gastaría tokens y ensuciaría el diff de publicación. Esa
ausencia es lo que mantiene funcionando a un negocio ya publicado sin árbol hasta que
vuelva a publicar.

### 5.1.1 Donde acaba cada captura (2026-08-24)

Hasta ahora el arbol podia capturar cinco variables pero **solo
`producto_interes` llegaba a algun sitio**. Las otras se configuraban, viajaban
al prompt y se evaporaban: el negocio creia haber guardado algo que no existia
en ninguna parte.

`QUALIFYING_PERSISTED_CAPTURES` (en el dominio) es ahora la fuente unica de la
cadena completa, y **los cuatro extremos tienen que decir lo mismo**:

| Variable | Etiqueta en la confirmacion | Atributo de Chatwoot |
|---|---|---|
| `producto_interes` | `Producto de interes` | `producto` |
| `necesidad_principal` | `Necesidad principal` | `necesidad_principal` |
| `volumen_o_frecuencia` | `Volumen o frecuencia` | `volumen_o_frecuencia` |
| `rango_inversion` | `Presupuesto estimado` | `rango_inversion` |

Ademas, las tres nuevas se guardan juntas en
`scheduled_appointments.metadata.qualifying`. No hay columnas nuevas: `metadata`
ya existia como `jsonb default '{}'`, y una columna por variable obligaria a
migrar cada vez que crezca la lista blanca.

**El compilador emite SOLO las lineas que ese arbol usa.** Emitir las cuatro
siempre seria superficie de prompt que el modelo puede omitir, y cada linea de
mas es una oportunidad de que se salte la que si importa.

**`lead_clasificacion` no se persiste, y no es un olvido.** La unica via de
persistencia es la plantilla de confirmacion, que **la lee el cliente**, y esa
variable es el fit comercial A/B/C que el propio prompt marca "No mostrar al
usuario": escribir "Clasificacion del lead: C" ahi seria ensenarle al cliente
como lo puntuamos. Sigue en `QUALIFYING_CAPTURE_VARIABLES` y en el CHECK de la
tabla para no romper arboles antiguos, pero el editor ya no la ofrece.

**Limite conocido y aceptado: solo se guarda si el lead AGENDA — con UNA
excepcion.** El unico punto que n8n parsea para las otras tres variables es la
confirmacion, asi que un lead que responde el arbol y se cae antes de agendar
**no deja rastro** de `necesidad_principal`, `volumen_o_frecuencia` ni
`rango_inversion`.

**Correccion (2026-09-22): el parrafo anterior de esta seccion decia que
enganchar `EXTRAER_DATOS_TEMPRANO` "no sirve" en general, y eso ya no es del
todo cierto — `N8N_WORKFLOW.md` §40 lo hizo funcionar para `producto` desde
2026-08-25.** La razon por la que SI funciona ahi y no se generaliza sola a las
demas: `producto_valores` (la consulta en `Resolve Business`) une los
`capture_value` del arbol con los nombres del catalogo, y el extractor compara
el mensaje crudo del turno contra esa lista de **valores ya conocidos** —no
necesita saber que pregunta estaba activa, solo si el texto menciona uno de esos
valores. Eso resuelve «quiero el de vehiculo» sin contexto. Pero **no** resuelve
un «2» a secas (sin la pregunta activa no hay a que se refiere), ni sirve para
`necesidad_principal`/`volumen_o_frecuencia`/`rango_inversion`, que son texto
libre sin una lista cerrada de valores contra la que emparejar. La alternativa
seria que el bot dejara una **nota privada** en Chatwoot por turno para esas
tres; sigue descartada por ahora (un nodo mas por workflow y mas superficie de
prompt, con el riesgo del §27), no por imposible.

**Paridad obligatoria.** `tests/features/qualifyingCapturesParity.test.mjs`
comprueba que el dominio, su espejo Deno, el editor y el catalogo de atributos de
Chatwoot digan lo mismo, y que las etiquetas sean unicas. Si una de las cuatro
patas se mueve sola, el modelo escribe la linea, n8n busca otra etiqueta y el
dato se pierde **sin ningun error**.

### 5.1.2 `catalog_item_id` se retiro, no se completo (2026-08-24)

`bre.qualifying_options` tenia una columna `catalog_item_id`, pensada para
vincular una opcion con una ficha del catalogo por id en vez de por texto libre
(asi un renombre de la ficha se propagaria solo). Existia desde el
`20260813130000` con lectura y escritura completa en el dominio y el backend,
pero **ninguna UI la escribio jamas**: el editor solo ofrecia un campo de texto
libre con un `<datalist>` de sugerencia. Verificado antes de retirarla: 0 de 11
filas en produccion, 11 dias despues de creada.

Se opto por quitarla en vez de terminarla. Es la misma clase de trampa que este
repo ya documenta pisar varias veces: un campo con toda la plomeria de lectura y
escritura, que PARECE vivo, pero que nadie llena nunca — y que confunde al
siguiente que lo lea asumiendo que es la via real. El riesgo que mitigaba
(desalineacion entre `capture_value` y el nombre real de la ficha si el negocio
renombra un producto) ya tenia un fallback seguro sin ella: el normalizador de
`producto` cae al literal, no corrompe ni tira error.

`producto_valores` (la consulta en `Resolve Business` que sirve los valores
canonicos, N8N_WORKFLOW.md §23) hacia `left join bre.catalog_items` a traves de
esa columna. Como `catalog_item_id` siempre era null, el join nunca aportaba
nada — se comparo fila a fila en los 6 proyectos reales antes de simplificar la
consulta, y el resultado es identico con y sin el join. Migracion
`20260824130000`; detalle tecnico completo en `N8N_WORKFLOW.md` §39.

### 5.2 Convivencia con los filtros que ya existían

`bre.filter_rules` y su `filters_block` **no se tocan**: siguen mandando los
gates operativos. Lo que cambia es que los dos filtros cableados de reuniones
(`product_or_need`, `qualification_filters`) se sustituyen por un único puntero
`qualifying_tree`, para ambos objetivos.

**Trampa del AI Brain**: acepta filtros de texto libre y con gusto vuelve a
emitir los dos retirados. Se descartan por clave (`RETIRED_QUALIFYING_FILTER_KEYS`).
Sin eso, un negocio que desactivó las preguntas se las encontraría de vuelta por
la puerta de atrás, y uno que las activó, duplicadas.

**El mismo error, al revés, vivía en reuniones hasta 2026-08-24**: el
`ORDEN FINAL OBLIGATORIO DEL FLUJO` de `buildMeetingCompiledPrompt` tenía escritos
a mano los pasos *"2. Producto o necesidad"* y *"3. Filtros comerciales"* — los dos
filtros cableados que el árbol vino a sustituir— y sobrevivían aunque el negocio
desactivara las preguntas filtro. Como esa lista es lo último y más imperativo
que lee el modelo, un negocio sin árbol quedaba interrogado igualmente por un
paso fantasma. Ahora la lista se numera calculada, igual que en citas, y el paso
del árbol sólo aparece si el negocio lo tiene activo.

### 5.3 El editor (Onboarding paso 6 · Ajustes → Asistente de Ventas)

Un único componente, `src/shared/ui/qualifying/QualifyingTreeEditor.tsx`, que
comparten el paso del onboarding y el módulo de Ajustes.

**El cursor saltaba fuera del recuadro en cada letra** (corregido 2026-08-24). La
tarjeta se renderizaba con `key={question.nodeKey}` y el `onChange` del texto
**recalculaba `nodeKey`** a partir de lo escrito mientras la pregunta tuviera
menos de 5 caracteres: cada pulsación cambiaba la `key`, React desmontaba la
tarjeta entera y montaba otra, y el `<input>` era un nodo nuevo del DOM sin foco.
Había que volver a hacer clic por cada carácter, y reaparecía al vaciar el campo.
El mismo renombrado silencioso dejaba colgando las aristas `nextQuestionKey` de
otras preguntas que ya apuntaban a la clave vieja.

**La regla que queda**: `nodeKey` y `optionKey` se asignan **al crear** y no se
tocan nunca más. Son internas —no aparecen en el prompt, que numera P1..Pn— así
que congelarlas no cuesta nada y elimina la clase entera de bugs. Las opciones
también dejaron de usar `key={optionIndex}`, que reasignaba los valores a la fila
equivocada al quitar una opción intermedia, y `optionKey` se genera con
`uniqueKey` porque tras borrar una opción `length + 1` vuelve a dar una clave ya
usada.

El editor ya no ofrece un tope. Muestra al final la regla de terminación por
transición explícita. `ask_all_questions` se conserva como columna legacy y
queda siempre en `true` mediante la migración de 2026-10-08.

### 5.4 Numeración estable y avisos preventivos en el editor (2026-10-08)

Antes el prompt numeraba por recorrido en anchura: conectar la primera opción
de P1 a una pregunta creada después podía renombrar P3 como P2. El editor además
mostraba las tarjetas en el orden del array, por lo que podían verse P2, P1,
P3. `orderQualifyingQuestions()` ahora pone la raíz en P1 y conserva el orden
configurado de las demás. Las flechas siguen decidiendo qué pregunta se hace:
la numeración no impone un recorrido lineal. El editor ordena las tarjetas por
esa misma numeración y permite plegarlas individualmente.

`src/domain/bre/qualifyingWarnings.ts` (solo frontend, sin espejo Deno) expone
`qualifyingQuestionNumbering()`. Reusa `orderQualifyingQuestions()`, de modo
que el badge y el prompt coinciden. Una pregunta sin camino desde la raíz se
marca «No alcanzable» y la validación impide guardar ese árbol.

`QualifyingTreeEditor.tsx` sigue sin poder importar de `src/domain/` (vive en
`shared/ui`), así que la numeración y los avisos se calculan en los dos
consumidores (`ui/steps/QualifyingStep.tsx` —antes `OnboardingBreRoute.tsx`—, `BotCatalogForms.tsx`) y se pasan como
props — mismo patrón que ya usaban los errores de `validateQualifyingTree`.

**Avisos preventivos nuevos** (`collectQualifyingWarnings()`), deliberadamente
**NO bloqueantes** — nunca aparecen en `validateQualifyingTree` ni impiden
guardar, se muestran en un panel ámbar aparte:

1. **Pregunta de texto libre sin `captureVariable`**: se pregunta y la
   respuesta se descarta.
2. **Pregunta que parece pedir un dato personal**: recuerda moverla a «Datos
   del lead». Es un aviso, porque el texto libre no se puede clasificar con
   certeza total.
3. **Dos opciones con el mismo texto** dentro de una pregunta (comparado sin
   mayúsculas ni espacios) — la validación solo detecta `optionKey` duplicada,
   no que el cliente vea el mismo texto dos veces.
4. **Captura a una variable que no se persiste** (hoy solo
   `lead_clasificacion`, ver §5.1.1) — el dato se guarda a nivel de árbol pero
   no llega a ningún lado, igual que si no se hubiera capturado.

Cubierto por `tests/domain/qualifyingWarnings.test.mjs`.

### 5.4.1 Datos del lead por ruta y editor en pasos (2026-10-26)

El editor del onboarding ya no es la lista de tarjetas de §5.3: es un resumen
«Preguntas y datos» más un editor de una pregunta en pasos, con «＋ Crear nueva
pregunta» siempre visible en cada destino. Los datos del lead se eligen en el
mismo lugar: generales (todas las rutas) y, en cada respuesta que llega a la
agenda, los datos extra de esa ruta, guardados como `condition_exit_refs`
(salida estable `node_key`/`option_key`) en vez de por valor capturado. La
condición antigua sigue vigente. Detalle completo, runtime y compatibilidad:
[`../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md`](../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md).
Ajustes → Asistente de Ventas usa el mismo editor (módulo `qualifying_flow`); el editor de §5.3 (`QualifyingTreeEditor`) ya no se usa en ninguna pantalla de configuración.

### 5.4.2 «Sinónimos»: alias por opción (2026-11-18)

**Para qué:** en la conversación 19 de PRODESEG, «estoy buscando un seguro para mi carro»
no abrió la ruta de «Seguro Vehicular», porque «carro» no es ninguna palabra de esa opción.
El código solo reconoce el nombre de la opción con errores de escritura (§ tabla de
`tokenMatches` en `MAPA_DE_LA_CONVERSACION.md`), y el clasificador con modelo solo se consulta
en la pregunta que está en pantalla.

**Qué hace el negocio:** en el editor (`QuestionWizard`, Onboarding y Ajustes → Asistente de
Ventas → Preguntas filtro), cada opción tiene el campo **«Sinónimos (otras palabras que usan tus
clientes)»**, separados por comas, con un contador de 12. Por ejemplo, en «Seguro Vehicular»: carro,
auto, vehículo, moto, camioneta. Debajo, una frase en vivo dice qué va a entender el asistente: «Si el
cliente escribe «carro» o «auto», el asistente lo entiende como «Seguro Vehicular».»
(`aliasExampleSentence`, `src/domain/bre/qualifyingAliases.ts`). El campo se llamaba «Otras formas de
decirlo» hasta el 2026-11-19 y no se entendía.

**Cómo funciona:**

- Un alias cuenta **igual que el nombre completo de la opción**, sin modelo, en los cuatro
  lectores de `_shared/qualifying-runtime.ts` ↔ `src/domain/bre/qualifyingRuntime.ts`:
  `answersOptionExactly`, `matchQualifyingOptionKeys` (el puntaje es el mejor entre los
  nombres), `matchMentionedOptionKey` y `optionSaysWord`.
- Por eso funciona también fuera de la pregunta en pantalla: para cambiar de ruta durante
  los datos y para pedir otro producto tras agendar.
- Una negación («no tengo carro») no elige nada, igual que con el nombre.
- Los alias **no entran al prompt**: los lee solo el código.

**Validación** (`validateQualifyingTree`, en las dos copias de `qualifying-tree.ts`):

- Máximo 12 por opción (`QUALIFYING_MAX_ALIASES`) y 60 caracteres cada uno
  (`QUALIFYING_ALIAS_MAX_LENGTH`).
- Un alias no puede nombrar otra opción de la misma pregunta, ni por su nombre ni por su alias:
  error «"x" ya nombra otra opción de esta pregunta».
- Dos opciones con el mismo nombre siguen siendo solo un aviso, como antes.

**Base de datos:** columna `bre.qualifying_options.aliases text[] not null default '{}'`, con
`CHECK cardinality(aliases) <= 12` (migración `20261118120000_qualifying_option_aliases.sql`).
`onboarding-bre-api` la carga (`select("*")`), la normaliza (recorta y quita repetidos) y la
guarda. Viaja en `qualifying_tree_snapshot`, que es lo que lee el runtime: **un alias empieza a
funcionar cuando se publica la versión**.

**El borrador lo anuncia:**

- Como los alias no cambian el texto del prompt, comparar solo los bloques decía «ninguno (el
  borrador es idéntico a la versión publicada)» y nadie publicaba.
- `_shared/runtime-rules-summary.ts` (`describeRuntimeRules`) resume en texto lo que el motor
  lee de la instantánea y el prompt no muestra. Ignora los `id`, que cambian en cada guardado,
  y trata una clave ausente de una versión vieja igual que un valor vacío.
- Si el resumen difiere del de la versión publicada, `update_bot_settings_module` agrega a
  `changedBlocks` la clave `runtime_rules` («Reglas de respuestas y datos»). Esa clave no es un
  bloque de `bre.prompt_blocks`, así que no va en su `CHECK`.
- `compare_prompt_versions` la muestra con el mismo texto, antes y después.

**Pruebas:**

- `tests/conversation/goldens.test.mjs`: la conversación 19 literal con alias, tanto durante
  los datos como tras agendar, y un alias que solo responde en el negocio que lo declaró.
- `tests/conversation/units.test.mjs`: validación y lectura en las dos copias.
- `tests/conversation/matrix.test.mjs`: sigue prohibiendo que una palabra cotidiana («carro»)
  elija algo en general, salvo el alias que declaró el negocio.
- `tests/features/runtimeRulesSummary.test.mjs`: el resumen y su uso en el diff.

### 5.4.3 Ir directo a la rama, y por qué los sinónimos importan más (2026-12-10)

**El motor ya no empieza siempre por la Pregunta 1.** Si el cliente nombra una opción de más abajo y un solo
camino lleva hasta ella, deduce las respuestas de arriba y sigue desde ahí. La regla completa, los límites y los
ejemplos están en el [manual del asistente](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §4 y en el
[mapa de la conversación](../qualification/MAPA_DE_LA_CONVERSACION.md) («Ir directo a la rama»).

**Lo que significa para quien arma el árbol:**

- **Un sinónimo funciona igual que el nombre para deducir.** Con «invertir» como sinónimo de «Comprar», «quiero
  invertir en acciones» ya no es ambiguo: Acciones existe comprando y vendiendo, pero «invertir» elige Comprar.
- **Una opción con el mismo nombre en dos ramas obliga a preguntar.** Es correcto, porque no se puede saber cuál
  quiere el cliente. Si el negocio sabe que una palabra solo se usa en una rama, la pone como sinónimo solo en esa
  rama.
- **Las opciones de pregunta de varias opciones o de texto libre no se deducen**: el motor se detiene y las
  pregunta.

**Caso de Metrovalores** (árbol real, `tests/conversation/fixtures/real/metrovalores-casa-de-valores.json`):
Comprar y Vender tienen casi los mismos instrumentos. «Papel Comercial» solo existe comprando (vendiendo es
«Papel Comercial - Mercado secundario»), así que «quiero invertir en papel comercial» va directo al monto. «Acciones»,
«Notas de crédito» y los bonos están en las dos ramas, así que preguntan «¿comprar o vender?» y luego bajan solos.
Sinónimos que el dueño aprobó: «invertir» en Comprar y «bono del estado» en Bonos de Jubilados, en las dos ramas.
Resultado de la prueba en vivo: `docs/qa/REPORTE_QA_SALTO_DIRECTO_A_LA_RAMA_METROVALORES_2026-12-10.md`.

### 5.4.4 Árbol obligatorio, sedes y producto dentro de las respuestas (2026-12-21)

Detalle de producto y modelo de datos en [`../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md`](../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md) §1 (puntos 3 y 15 a 20). Lo que importa para el prompt y el motor:

- **Obligatorio.** Terminar el onboarding y publicar exigen al menos una pregunta, en citas y en reuniones (`validateQualifyingTreeForSave`, `QUALIFYING_REQUIRED_MESSAGE`). El runtime no cambió: un negocio publicado sin árbol sigue como estaba hasta que republique.
- **Sin «Varias opciones»** al guardar: un tipo de respuesta es `single_choice` o `free_text`.
- **Sedes (solo citas).** Una respuesta puede ser una sede; sus datos viajan en la instantánea (`tree_snapshot`) y se proyectan a `bre.locations`, de donde el compilador toma el bloque de sedes como siempre. Una instantánea sin esos campos se lee exactamente como antes.
- **El bloque del árbol** (`buildQualifyingTreeBlock`): si hay al menos una sede completa, abre con una línea «SEDES» y debajo de cada opción-sede van sus líneas (Nombre, Ubicación, Horario de atención, Google maps, Referencias); el texto de una respuesta con saltos de línea se respeta. Sin sedes el bloque es **byte a byte el de antes**: las pruebas y n8n dependen de ello.
- **Producto relacionado** solo en salidas que pasan a una persona, por nombre del catálogo.
- **Resumen de publicación:** sede, horario, producto y salidas entran en `describeRuntimeRules` (bloque `runtime_rules`), porque ninguno cambia el texto del prompt de forma que el diff lo note por sí solo.
- **Se quitó la IA que generaba zonas y referencias por sede** (Geo Enricher, `BRE_GEO_ENRICHER_MODEL`): las sedes que el negocio escribe son las que usa el asistente.

### 5.5 Correcciones del prompt pendientes de prueba conversacional (2026-10-08)

El bloque de prompt ahora distingue una salida `SIN COINCIDENCIA` no bloqueante
de un `FIN DE RAMA` con respuesta válida: puede seguir a agenda sin calificar,
pero no debe enviar `PLANTILLA_LEAD_CALIFICADO`. También eliminó el corte por
tope y resolvió el desempate de opción múltiple: solo descalifica si todas las
opciones elegidas descalifican; entre las demás manda la primera de la lista.

Estas reglas tienen pruebas del texto compilado y paridad TypeScript/Deno.
**Aún falta una batería conversacional con casos reales**, en particular una
respuesta inválida no bloqueante, una mezcla de opción descalificante y válida,
una rama de siete preguntas y una consulta de catálogo intercalada con el árbol.
Publicar el prompt por sí solo no demuestra que el modelo lo cumpla en todos
los turnos.

**Límite de arquitectura:** hoy las transiciones se ejecutan por instrucción
al modelo, no por un estado persistido que verifique cada respuesta antes de
permitir agenda. `bre.lead_qualifying_answers` registra capturas confirmadas,
pero no es el controlador del árbol. Para una garantía fuerte de que P1 →
destino → fin/descarte se cumpla en cada turno, el siguiente cambio debe mover
el cursor de pregunta y la selección de opción a un orquestador determinista
en runtime, persistido por conversación y por solicitud de agendamiento. La IA
puede interpretar respuestas libres y redactar mensajes; el orquestador debe
decidir la transición y bloquear la agenda mientras una rama siga pendiente.

## 6. n8n

Tres nodos entre `BOT_LOAD_MEMORY` y `BOT_BUILD_REQUEST`, en **los dos**
workflows:

| Nodo | Qué hace |
|---|---|
| `RAG_GATE` | ¿este negocio tiene catálogo indexado? (`Variables.has_catalog`) |
| `RAG_EMBED_QUERY` | embebe el turno del usuario con `openai_api_key_bot` |
| `RAG_SEARCH` | `public.bre_search_catalog`, filtrado por proyecto |

`BOT_BUILD_REQUEST` antepone el bloque `CATALOGO_RELEVANTE` al mensaje de sistema.

**Degradación por tres caminos, deliberada:** sin catálogo el gate salta el RAG y
no cuesta nada; si el embedding falla, `continueErrorOutput` lleva directo a
`BOT_BUILD_REQUEST`; si no hay coincidencias, `alwaysOutputData` deja un agregado
nulo y el `try/catch` lo trata como "sin catálogo". En los tres casos el bot
responde igual.

Se **rechaza** `continueRegularOutput`: es el antipatrón ya vetado para CAPI meta
porque enmascara una clave rota. Contrapartida aceptada y dicha en voz alta:
`continueErrorOutput` tampoco dispara el workflow de errores, así que una clave
sistemáticamente mala degrada en silencio. Lo mitigan las reglas §21 de
`verify:n8n` y el estado de indexación visible en Ajustes.

### 6.1 Dos trampas que costaron tiempo

1. **`queryReplacement` se parte por comas.** Escribirlo como lista separada por
   comas rompe con un embedding de 1536 dimensiones, que **es** una lista de
   comas: se interpretaría como 1536 parámetros. Hay que usar la forma de
   **array**, la misma que ya usa `Bring BRE bot version`.
2. **`EXTRACT_CONFIRMATION_TEMPLATE` emite PLANO en citas y anidado bajo
   `.output` en reuniones.** Por eso el parche de `producto` lleva
   transformaciones distintas por workflow y no una compartida. Confundirlas deja
   el atributo vacío sin avisar; `verify:n8n` §22 lo comprueba en las dos
   direcciones.

### 6.2 `producto` en citas

Hasta 2026-08-13 el parser de citas devolvía `product: null` **cableado**, y ni
`save data1` ni el insert lo escribían. Ahora, cuando el árbol captura
`producto_interes`, el compilador añade `Producto de interés: [producto]` a
`PLANTILLA_CONFIRMACION` y los tres puntos del flujo lo recogen.

## 7. Límites

En `billing_settings.bre_catalog_limits` (ajustables **sin redeploy**): 20 MB por
archivo, 20 archivos, 50 MB por proyecto, 60 fichas, 6000 fragmentos. Una prueba
gratuita queda recortada a 5 archivos / 10 MB: 50 MB de embeddings en una cuenta
que acabará purgada es dinero real.

La UI **nunca** lee `billing_settings`: recibe los números ya resueltos en
`catalogLimits` dentro del DTO del proyecto, y el servidor sigue siendo la
autoridad que valida cada subida.

## 8. Estado verificado en producción

- 12 migraciones aplicadas. `bre_search_catalog` probada en vivo con la **prueba
  de cruce**: el mismo vector devuelve el fragmento del negocio correcto y nunca
  el del otro. Un rol `authenticated` recibe `42501`.
- `onboarding-bre-api` desplegada; el DTO expone `catalog` y `qualifyingTree`.
- Los dos workflows de n8n parcheados (citas 139→142 nodos, reuniones 154→157),
  activos, con `binaryMode`/`errorWorkflow` preservados y `verify:n8n` en verde.
- Worker de ingesta desplegado en Cloud Run. Formatos probados **en vivo**:
  XLSX, DOCX y MD, todos con estado `indexed` y embedding.
- **Gotcha cerrado 2026-08-24: subir un catálogo dejaba el documento en "En
  cola" para siempre si el proyecto ya había terminado el scraping del
  onboarding.** El Cloud Run Job es un job, no un servicio: no hay nada
  escuchando la cola entre invocaciones, así que alguien tiene que pedirle
  explícitamente a la API de GCP que lo ejecute. `enqueueCatalogIngestion`
  encolaba el mensaje en `bre_catalog_jobs` pero **nunca llamaba a
  `triggerCloudRunWorker()`** — esa llamada solo existía en el flujo de scrape
  del onboarding (`start_scrape`). Mientras el proyecto seguía en fase de
  scraping, cualquier re-scrape despertaba el worker y de paso vaciaba también
  la cola de catálogo (el worker drena las dos colas en la misma ejecución), lo
  que ocultó el bug: los tres catálogos probados en 2026-08-14 se indexaron en
  segundos porque coincidieron con scraping activo. En cuanto un negocio sube o
  reindexa un catálogo con el onboarding ya completo — el caso normal en
  Ajustes → Asistente de Ventas, y el de Test 3 el 2026-08-24 — no había nada
  que arrancara el Job, y el mensaje quedaba con `read_ct: 0` sin límite de
  tiempo. Fix: `enqueueCatalogIngestion` llama a `triggerCloudRunWorker()`
  siempre, incluida la rama que reutiliza una corrida ya en curso (para
  reintentar una que quedó atascada por este mismo bug en vez de sumar una
  segunda corrida fantasma). `triggerCloudRunWorker()` ya era best-effort — un
  no-op silencioso sin las credenciales de GCP — así que llamarlo de más nunca
  hace daño.
- Prueba de UI real con Playwright (`scripts/qa/ui-smoke-catalogo.mjs`): 12/12
  como platform_admin sobre el wizard y 7/7 como usuario del negocio sobre
  Ajustes, sin errores de JavaScript.

### 8.1 El umbral de similitud: 0.30, medido

Se desplegó con 0.25 y **era demasiado permisivo**. Medido el 2026-08-14 sobre
los tres negocios con catálogo indexado, con preguntas escritas como las
escribiría un cliente:

| | rango observado |
|---|---|
| aciertos legítimos | 0.345 – 0.669 |
| preguntas fuera de tema | 0.190 – 0.292 |

Con 0.25 pasaban las de fuera de tema: preguntarle a una tienda de muebles
"¿venden departamentos en Lima?" devolvía su propio catálogo con 0.292 y el bot
recibía un `CATALOGO_RELEVANTE` que no venía a cuento. 0.30 queda por encima del
ruido máximo observado y por debajo del acierto mínimo real.

**El margen es estrecho a propósito y conviene revisarlo con catálogos grandes**:
los rangos se separan más cuando un documento se trocea en muchos fragmentos,
porque el pertinente sube y el resto baja. Con corpus pequeños (un documento = un
fragmento) toda pregunta se parece un poco "al documento entero", que es
justamente lo que estrecha la separación. Se ajusta con
`scripts/n8n_tune_rag_threshold.mjs`.

### 8.2 Estado de los negocios de prueba

**Actualizado 2026-09-02**, cuando el banco bajó de cinco negocios a dos
(Dentalgreen, Hela Spa y Ciudaris se eliminaron por completo). Verificado contra
`bre.catalog_items` y `bre.qualifying_config`, no contra la versión anterior de
esta tabla — que decía que Coriesgos no tenía **ni catálogo ni preguntas filtro**,
falso desde el 2026-08-24.

| # | Negocio | Objetivo | Catálogo | Preguntas filtro |
|---|---|---|---|---|
| 3 | Coriesgos | citas | 5 fichas | **sí**, 3 preguntas: producto + necesidad + inversión, con descalificación |
| 4 | Muebles Valencia | reuniones | 5 fichas | **no** |

Test 4 cubre reuniones sin preguntas
filtro. Y Test 3 cubre ahora el árbol completo — es el único con una opción que
**descalifica** y otra de **selección múltiple**.

Los documentos de prueba están versionados en `docs/qa/catalogo-rag/`. Los de los
negocios eliminados (`dentalgreen_*`, `ciudaris_*`) se conservan como material de
prueba reutilizable, aunque ya no haya un negocio donde ingerirlos.

## 9. Pruebas

| Qué protege | Archivo |
|---|---|
| Índice del catálogo (tope, truncado, determinismo) | `tests/domain/catalogSummary.test.mjs` |
| Árbol (raíz, ciclos, huérfanos, profundidad, render) | `tests/domain/qualifyingTree.test.mjs` |
| Paridad `src/` ↔ `_shared/` | `tests/features/catalogParity.test.mjs`, `qualifyingTreeParity.test.mjs` |
| Claves de bloque a cuatro bandas | `tests/features/promptBlockKeysParity.test.mjs` |
| Purga del negocio incluye `bre-catalog` | `tests/features/organizationPurgeCoverage.test.mjs` |
| Parsing, troceo y deduplicación | `workers/onboarding-bre/tests/test_catalog.py` |
| Contrato con n8n (§21, §22) | `npm run verify:n8n` |
| UI real de los dos pasos y de Ajustes | `scripts/qa/ui-smoke-catalogo.mjs` (Playwright, sobre la app desplegada) |

## 10. Hallazgo — pregunta bloqueante con respuesta ajena: 3 intentos de fix por prompt, sin mejora medible (2026-08-25)

Probado inicialmente 3 veces (Test 3, Coriesgos) con esperas generosas entre
mensajes: una pregunta BLOQUEANTE ante una respuesta que no encaja no daba
siempre el mismo resultado — a veces reformulaba y repetía la lista
(correcto), otras veces el bot respondía "¡Hasta pronto!" y cerraba la
conversación en la PRIMERA respuesta ajena (`PLANTILLA_NO_APLICA`), sin la
reformulación ni el segundo intento que exige su propia regla SIN
COINCIDENCIA.

**Se probaron 3 refuerzos de texto sucesivos en el prompt compilado**
(`buildQualifyingTreeBlock`/`noMatchArm` en `src/domain/bre/qualifyingTree.ts`
+ espejo `_shared/`, y la plantilla `PLANTILLA_NO_APLICA` + el paso del
`ORDEN FINAL OBLIGATORIO DEL FLUJO` en `onboarding-bre-api/index.ts`, en los
dos objetivos):

1. Excepción explicada en la plantilla NO_APLICA + refuerzo en la regla
   BLOQUEANTE del árbol.
2. Reformulado como "verificación obligatoria antes de usar la plantilla" +
   paso explícito en el ORDEN FINAL.
3. Reforzado además en el preámbulo del propio bloque PREGUNTAS FILTRO (el
   punto que el modelo lee con más atención sobre este tema, mismo patrón
   que ya funcionó para el hallazgo de Dentalgreen del 2026-08-16).

**Cada versión se desplegó, se regeneró y se publicó de verdad** (v68→v70 en
`bre.prompt_versions`, verificado por SQL que el texto nuevo llegó al
`compiled_prompt` antes de medir) y se midió con conversaciones reales nuevas
contra la API de Chatwoot, no simuladas:

| Versión | Refuerzo | Resultado medido |
|---|---|---|
| v68 | Excepción en NO_APLICA + regla del árbol | 0 de 1 (no reformuló) |
| v69 | Verificación obligatoria + paso en ORDEN FINAL | 1 de 3 correcto |
| v70 | + refuerzo en el preámbulo de PREGUNTAS FILTRO | 1 de 5 correcto |

**Conclusión: el refuerzo de texto en el prompt no mejoró la tasa de forma
medible** (~20-33% correcto antes y después de los 3 intentos, dentro del
margen de ruido). El patrón que sí funcionó para el hallazgo de Dentalgreen
(§16 de `N8N_WORKFLOW.md`) — reforzar la instrucción en el punto de más
atención del modelo — no fue suficiente aquí. La hipótesis más plausible: ante
un mensaje que el modelo interpreta como inequívocamente ajeno al negocio
("quiero un préstamo hipotecario"), tiene un sesgo fuerte hacia cerrar la
conversación con la plantilla genérica, que ningún refuerzo textual adicional
en un prompt ya de ~70k tokens logró revertir de forma confiable.

**Se dejaron los 3 refuerzos en el prompt publicado** (no son dañinos), pero
el arreglo real necesitó una guarda DETERMINÍSTICA — implementada después, a
pedido explícito del usuario. Ver `N8N_WORKFLOW.md` §47 para el diseño
completo (2 nodos nuevos, `QUALIFYING_BLOQUEANTE_NODES` +
`QUALIFYING_ENFORCE_GATE`, insertados en serie antes de `BOT_BUILD_REQUEST`) y
el resultado medido: **10 de 10 reformuló correctamente** tras el fix (antes:
~20-33%), sin regresiones en los otros escenarios (respuesta válida,
descalificación, pregunta no bloqueante, cita completa de punta a punta).

También se vio, en algunos intentos, que la lista de opciones de P1 tarda un
turno extra en aparecer tras "Ahora puedo hacerle unas preguntas rápidas..."
— se recupera sola con el siguiente mensaje del cliente, no queda atascada;
no se encontró relación causal clara con el hallazgo anterior.

Evidencia completa (capturas y las 3 mediciones): 
`docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md` §3.7-3.8.
