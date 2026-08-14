# Catálogo de productos/servicios (RAG) y preguntas filtro

| | |
|---|---|
| **Versión** | 1.1 |
| **Fecha** | 2026-08-14 |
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
- **"Obligatoria" bloquea sólo si la conversación llegó al nodo.** Si bloqueara
  siempre, un nodo obligatorio en una rama muerta dejaría colgada a toda
  conversación que tomó la otra rama.
- **Tope de preguntas por conversación** (1-5, por defecto 3): sin él, un árbol
  de 5 niveles convierte al bot en un interrogatorio.

### 5.1 Cómo se le presenta al modelo

Como una **máquina de estados plana y numerada**, no como indentación anidada:
los modelos recorren transiciones explícitas mucho mejor, y es el estilo que ya
usa el resto de este prompt.

```
P1. ¿Qué tratamiento te interesa?   [OBLIGATORIA]
    - Si responde «Ortodoncia invisible» -> producto_interes = "Ortodoncia invisible" -> ir a P2
    - Si responde «Limpieza dental» -> producto_interes = "Limpieza dental profunda" -> FIN DE RAMA
    - SIN COINCIDENCIA -> vuelve a preguntar UNA sola vez con otras palabras; si sigue sin encajar, FIN DE RAMA.
```

Tres detalles que importan: **todo** nodo con opciones lleva brazo
`SIN COINCIDENCIA` (sin escape explícito los modelos entran en bucle repitiendo
la pregunta); las capturas se escriben como **literales cerrados**, para que el
extractor de n8n tenga una cadena exacta que buscar; y el bloque termina
diciendo que no reemplaza a los gates de sede, datos y disponibilidad.

**Desactivado ⇒ el bloque no existe.** No se emite un bloque diciendo "no hay
preguntas": eso gastaría tokens y ensuciaría el diff de publicación. Esa
ausencia es justo lo que hace posible "sin preguntas filtro" en los dos
objetivos.

### 5.2 Convivencia con los filtros que ya existían

`bre.filter_rules` y su `filters_block` **no se tocan**: siguen mandando los
gates operativos. Lo que cambia es que los dos filtros cableados de reuniones
(`product_or_need`, `qualification_filters`) se sustituyen por un único puntero
`qualifying_tree`, para ambos objetivos.

**Trampa del AI Brain**: acepta filtros de texto libre y con gusto vuelve a
emitir los dos retirados. Se descartan por clave (`RETIRED_QUALIFYING_FILTER_KEYS`).
Sin eso, un negocio que desactivó las preguntas se las encontraría de vuelta por
la puerta de atrás, y uno que las activó, duplicadas.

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

- 11 migraciones aplicadas. `bre_search_catalog` probada en vivo con la **prueba
  de cruce**: el mismo vector devuelve el fragmento del negocio correcto y nunca
  el del otro. Un rol `authenticated` recibe `42501`.
- `onboarding-bre-api` desplegada; el DTO expone `catalog` y `qualifyingTree`.
- Los dos workflows de n8n parcheados (citas 139→142 nodos, reuniones 154→157),
  activos, con `binaryMode`/`errorWorkflow` preservados y `verify:n8n` en verde.
- Worker de ingesta desplegado en Cloud Run. Formatos probados **en vivo**:
  XLSX, DOCX y MD, todos con estado `indexed` y embedding.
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

### 8.2 Estado de los cinco negocios de prueba

| # | Negocio | Objetivo | Catálogo | Preguntas filtro |
|---|---|---|---|---|
| 1 | Dentalgreen | citas | 4 fichas + 2 documentos | sí, captura producto |
| 2 | Hela Spa | citas | — | — |
| 3 | Coriesgos | citas | — | — |
| 4 | Muebles Valencia | reuniones | 5 fichas + 2 documentos | **no** |
| 5 | Ciudaris | reuniones | 4 fichas + 2 documentos | sí, producto + inversión |

Test 4 es el caso que **antes era imposible**: reuniones sin preguntas filtro.
Los documentos de prueba están versionados en `docs/qa/catalogo-rag/`.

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
