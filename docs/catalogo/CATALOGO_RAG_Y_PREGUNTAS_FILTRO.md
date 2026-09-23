# Catálogo de productos/servicios (RAG) y preguntas filtro

| | |
|---|---|
| **Versión** | 1.3 |
| **Fecha** | 2026-09-22 |
| **Estado** | Implantado y verificado en producción, ingesta de documentos incluida. |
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
- **En el RAG** va el **detalle**: descripciones, fichas, condiciones y los
  documentos que sube el negocio. Llega como bloque `CATALOGO_RELEVANTE` sólo
  cuando la consulta del usuario lo necesita.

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
| Pasos del onboarding | `CatalogStep` / `QualifyingStep` en `src/features/onboarding-bre/ui/OnboardingBreRoute.tsx` |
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

Opcional (un sí/no) y disponible para **los dos objetivos**. Cada nodo es una
pregunta; cada opción puede encadenar con otra pregunta, terminar la rama o
descalificar. Una opción puede guardar su respuesta en una variable — sobre todo
`producto_interes`.

Reglas del modelo, todas con motivo:

- **Una sola raíz**, sin ciclos, sin huérfanos, profundidad ≤ 5, ≤ 20 nodos,
  2-8 opciones por nodo. Se valida en TypeScript sobre el payload completo, no en
  SQL: un trigger recursivo no ve el árbol entero a media transacción.
- **Las aristas entre inquilinos sí se validan en SQL**, con un trigger. Es lo
  único que un CHECK no puede expresar y lo único que jamás debe ocurrir.
- **"Bloqueante" bloquea sólo si la conversación llegó al nodo.** Si bloqueara
  siempre, un nodo bloqueante en una rama muerta dejaría colgada a toda
  conversación que tomó la otra rama.
- **Tope de preguntas por agendamiento** (1 … número de preguntas, o "responder
  todas"; por defecto 3): sin él, un árbol de 5 niveles convierte al bot en un
  interrogatorio.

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
| **Bloqueante** | El asistente reformula, repite la lista numerada y **no pide datos, sede, fecha ni hora ni confirma** hasta obtener una respuesta válida. Si tras dos intentos deja claro que ninguna opción le sirve, responde con `PLANTILLA_NO_APLICA` y no ofrece agenda. |
| **No bloqueante** | **No reformula ni insiste**: da la pregunta por perdida de inmediato y continúa con el agendamiento (revisado 2026-08-24: reformular una vez antes de rendirse la hacía indistinguible de una bloqueante para el cliente). |

La columna sigue llamándose `is_required` en `bre.qualifying_questions`: renombrarla
habría tocado el compilador, el espejo Deno y tres tests para no cambiar ningún
comportamiento. El `COMMENT` de la columna dice lo que significa hoy.

**Tope y bloqueo se contradecían.** Un nodo bloqueante al que el tope impide
llegar dejaría la conversación colgada para siempre, así que el bloque lo
resuelve explícitamente: *"el tope limita cuántas preguntas haces, no cuáles
bloquean: si el tope te impide hacer una pregunta, esa pregunta ya no bloquea
nada"*.

### 5.1 Cómo se le presenta al modelo

Como una **máquina de estados plana y numerada**, no como indentación anidada:
los modelos recorren transiciones explícitas mucho mejor, y es el estilo que ya
usa el resto de este prompt.

```
P1. ¿Qué tratamiento te interesa?   [BLOQUEANTE]
    Tipo de respuesta: UNA sola opción.
    Muéstrale esta lista tal cual, numerada y en este orden:
      1. Ortodoncia invisible
      2. Limpieza dental
    Transiciones:
    - Si responde «1» o «Ortodoncia invisible» -> producto_interes = "Ortodoncia invisible" -> ir a P2
    - Si responde «2» o «Limpieza dental» -> producto_interes = "Limpieza dental profunda" -> FIN DE RAMA
    - SIN COINCIDENCIA -> vuelve a preguntar reformulando y repite la lista numerada. Esta pregunta es BLOQUEANTE: …
```

**Las opciones se muestran numeradas y se aceptan por número o por intención**
(revisado 2026-08-24). El bloque decía literalmente *"nunca muestres las opciones
como un menú numerado"* y dejaba al modelo redactar la pregunta a su manera:
cada corrida enumeraba distinto —o no enumeraba—, y el cliente no tenía forma
barata de contestar. Ahora la lista va numerada, en el orden del editor, y el
bloque acepta por igual `«2»`, `«la 2»`, el texto exacto, una abreviatura o una
frase que exprese esa intención. Un número que no existe en la lista es
`SIN COINCIDENCIA`, no una opción inventada.

**Opción múltiple.** Una respuesta con varias opciones puede activar transiciones
incompatibles, así que hay tres reglas explícitas: se guardan las capturas de
todas las elegidas separadas por `", "`; si llevan a destinos distintos manda la
que aparezca **primero** en la lista; y sólo descalifica si **todas** las
elegidas descalifican — descartar un lead que además marcó algo válido es el peor
de los desenlaces posibles.

**Segundo agendamiento.** Si ya se confirmó una cita y el cliente pide otra en la
misma conversación, el árbol se recorre **de nuevo desde P1** y el tope vuelve a
contar desde cero: las respuestas anteriores pertenecen a la cita ya confirmada.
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
ausencia es justo lo que hace posible "sin preguntas filtro" en los dos
objetivos.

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

**El tope va al final del formulario**, después de la lista de preguntas: sus
opciones son `1 … número de preguntas` más "Responder todas", así que arriba se
elegía sobre un árbol que todavía no estaba armado. "Responder todas" se guarda
como el booleano `ask_all_questions` y no como el conteo del momento — el negocio
sigue añadiendo preguntas después de elegir, y un número guardado dejaría el tope
desfasado en silencio en cuanto añadiera la siguiente.

### 5.4 Numeración real (P1..Pn) y avisos preventivos en el editor (2026-09-22)

**El bug**: el editor mostraba cada tarjeta como `Pregunta ${posición en la
lista}`, pero el prompt numera P1..Pn por **recorrido desde la raíz** (BFS,
`orderQualifyingQuestions` — ver §5.1). En cuanto el árbol se ramifica, esos dos
órdenes **no coinciden**: la raíz enlaza a sus opciones en el orden en que están
declaradas dentro de esa pregunta, no en el orden en que las preguntas destino
aparecen en la lista del editor. Un negocio configurando el tope ("¿cuántas
preguntas como máximo?") creía estar cortando después de una pregunta concreta
que veía en pantalla, cuando el corte real caía en otra.

**El fix**: `src/domain/bre/qualifyingWarnings.ts` (nuevo, solo frontend —
**deliberadamente sin espejo en `supabase/functions/_shared/`**, porque el
backend nunca lee esto; no lo repliques a Deno) expone
`qualifyingQuestionNumbering()`, que reusa el mismo `orderQualifyingQuestions`
que ya usa `buildQualifyingTreeBlock` para numerar el prompt — así el badge que
ve el negocio es **siempre** el mismo número P que recibe el modelo. Una
pregunta sin ningún camino desde la raíz (huérfana) se marca "No alcanzable" en
vez de un número que confundiría más de lo que ayuda.

`QualifyingTreeEditor.tsx` sigue sin poder importar de `src/domain/` (vive en
`shared/ui`), así que la numeración y los avisos se calculan en los dos
consumidores (`OnboardingBreRoute.tsx`, `BotCatalogForms.tsx`) y se pasan como
props — mismo patrón que ya usaban los errores de `validateQualifyingTree`.

**Avisos preventivos nuevos** (`collectQualifyingWarnings()`), deliberadamente
**NO bloqueantes** — nunca aparecen en `validateQualifyingTree` ni impiden
guardar, se muestran en un panel ámbar aparte:

1. **Bloqueante fuera del alcance del tope**: la profundidad mínima (BFS) de una
   pregunta `isRequired` supera el tope efectivo — esa pregunta nunca se
   alcanza, pase lo que responda el cliente, y deja de bloquear nada.
2. **Rama más larga que el tope**: `qualifyingTreeDepth > tope` con
   `ask_all_questions` apagado — algunos clientes no llegan a las últimas
   preguntas de su rama.
3. **Pregunta de texto libre sin `captureVariable`**: se pregunta y la
   respuesta se descarta.
4. **Dos opciones con el mismo texto** dentro de una pregunta (comparado sin
   mayúsculas ni espacios) — la validación solo detecta `optionKey` duplicada,
   no que el cliente vea el mismo texto dos veces.
5. **Captura a una variable que no se persiste** (hoy solo
   `lead_clasificacion`, ver §5.1.1) — el dato se guarda a nivel de árbol pero
   no llega a ningún lado, igual que si no se hubiera capturado.

Con `ask_all_questions` activo, los avisos 1 y 2 nunca aplican: el tope
efectivo es entonces el total de preguntas del árbol, que por construcción no
puede ser menor que ninguna profundidad real.

Cubierto por `tests/domain/qualifyingWarnings.test.mjs` — el primer caso es,
a propósito, un árbol cuyo orden de lista difiere del BFS, para fijar el bug de
raíz.

### 5.5 Deuda conocida en el prompt compilado — no cerrada en esta pasada (2026-09-22)

La corrección de §5.4 es **solo de interfaz**: no toca `buildQualifyingTreeBlock`
ni el prompt que recibe el modelo, así que ningún negocio necesita regenerar su
versión. Auditando las tres capas (prompt, editor, runtime) para ese trabajo
salieron a la luz tres huecos reales en la lógica del prompt que quedan
documentados aquí, sin cerrar, porque cerrarlos exige tocar el prompt y
verificarlo con la batería conversacional (costo + aprobación explícita, ver
`CLAUDE.md`):

1. **Una pregunta NO bloqueante sin coincidencia puede calificar a un lead que
   no contestó.** Sin coincidencia en una pregunta no bloqueante manda a
   FIN DE RAMA de inmediato (§5.0); y toda rama que termina sin pasar por
   `DESCALIFICA` dispara `PLANTILLA_LEAD_CALIFICADO` (§5.1, regla de
   `DEFINICION_OPERATIVA_SQL_v1.0.md` §9). Combinadas: un lead que ignoró la
   pregunta recibe el mismo mensaje que uno que sí calificó.
2. **El tope cortando a mitad de rama no tiene regla explícita.** Cuando el
   asistente se detiene por el tope (§5.4, aviso 2) no hay FIN DE RAMA, y
   ninguna instrucción del bloque dice si corresponde enviar
   `PLANTILLA_LEAD_CALIFICADO` en ese caso — queda al criterio del modelo, no
   es determinista.
3. **Contradicción en `multi_choice`** (§5.1): "manda la opción que aparezca
   PRIMERO en la lista" compite con "solo descalifica si TODAS las elegidas
   descalifican". Si la primera opción marcada descalifica y otra de las
   elegidas continúa, las dos reglas piden desenlaces distintos y no hay
   desempate.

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

Test 4 sigue siendo el caso que **antes era imposible**: reuniones sin preguntas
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
