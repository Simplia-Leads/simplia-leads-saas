# Batería conversacional contra los bots reales

**Estado:** 30 casos / 111 turnos · v1.7 · 2026-09-02 · ⚠️ **sin corrida completa desde el recorte a 2 negocios**

> La última corrida completa sin fallos (33 casos / 131 turnos / 854
> comprobaciones) fue la v1.6 del 2026-08-28, sobre los **cinco** negocios de
> entonces. El 2026-09-02 el banco bajó a dos y los casos se migraron o
> retiraron; el conteo de comprobaciones se recalculará en la próxima corrida
> aprobada. Hasta entonces la batería está **verde en carga pero no ejecutada**.

> **QA del motor de calificación (2026-10-14):** el recorrido del asistente con preguntas filtro se prueba aparte con `scripts/qualification/qa-widget-prodeseg-test.mjs` (API del widget de Chatwoot sobre Prodeseg Test, juegos `full`/`round2*`/`round3*`/`emoji`). Usa la misma regla de costo (`--confirm-cost`) y una clave QA temporal que se retira al terminar. Ver el [Manual del asistente de ventas](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §13.

Conduce conversaciones guionizadas contra los bots **en producción** y afirma
cosas sobre la respuesta **y sobre el estado guardado**. No es un simulador: los
mensajes entran por Chatwoot, los contesta n8n y las filas se escriben de verdad.

## ⚠️ Costo y aprobación obligatoria antes de correr nada real

**En agosto de 2026 se gastaron ≈ $46.66 USD en la API key de OpenAI del bot de
pruebas**, por 67 corridas / 674 casos / 2,694 turnos de esta batería corridos
sin ningún límite de costo ni aprobación previa. Cada turno de esta batería
**dispara una llamada real a OpenAI**: el mensaje entra por Chatwoot como si
fuera un cliente real, n8n lo procesa con el bot real del negocio, y quien paga
esa llamada es la clave de OpenAI configurada en el vault de **ese negocio**
(`openai_api_key_bot` — ver `CLAUDE.md` §"Subscriptions/billing"). El script
**nunca** llama a OpenAI directamente ni lee una clave de OpenAI del entorno —
por eso "usar una API key de QA separada" no es una variable que lea el script,
es una exigencia sobre **qué clave tienen configurada `test3` y `test4` en su
vault**: debe ser una clave dedicada a QA (documentada aquí bajo el nombre
convencional **`OPENAI_QA_API_KEY`**), con su propio límite de gasto mensual en
el dashboard de OpenAI, **nunca** la de un cliente real, ni la global de
Simplia, ni `openai_api_key_app`. Confirma eso antes de aprobar cualquier
corrida — si no está así, detente y pide que se configure.

**Regla permanente para cualquier agente (Claude, Codex u otro) y cualquier
persona**: antes de ejecutar algo que consuma IA (esta batería, `n8n`, webhooks
de Chatwoot, Edge Functions con IA como `onboarding-bre-api`/`generate-ai-report`),
hay que **detenerse y presentar la plantilla de abajo**, y esperar la palabra
literal **"aprobado"** para *esa* corrida concreta — una aprobación no cubre una
corrida distinta ni una repetición posterior. Sin aprobación, solo se permite
análisis estático, lectura de archivos, o `--plan`/`--solo-preflight` (dry-run,
cero turnos). Umbrales: **> $1 USD estimado → doble confirmación explícita**
(quien aprueba debe decir que vio la cifra, no solo "aprobado"); **> $5 USD
estimado → partir la prueba en lotes más pequeños** (`--suites`/`--negocios`) en
vez de correrla completa — el runner lo bloquea por defecto en ese rango (ver
`--confirm-cost`/`--confirm-cost-high`/`--max-turnos`/`--max-costo` abajo). Si se
usa un modelo barato alternativo (Gemini/Groq/OpenRouter) para abaratar una
corrida grande, hay que aclarar que su comportamiento puede diferir del modelo
real (`gpt-4.1-mini`, el que usa el bot en producción) y que no reemplaza una
validación final pequeña con el modelo real — esa validación final se hace
siempre con una muestra chica, nunca con la batería completa.

Esta misma regla de aprobación (aunque no tengan candado de código propio
todavía) cubre también `scripts/qa/republicar-prompts.mjs` (consume
`openai_api_key_app`/la global vía `onboarding-bre-api`), cualquier llamada
manual a `generate_bot_version` u otra acción de regeneración de bot, y
`test_event` de `meta-capi`/`meta-campaign-insights` contra un negocio real.

### La clave de QA del negocio (desde el 2026-12-13; obligatoria desde el 2026-12-14)

Lo de arriba describe el problema: **quien pagaba la corrida era el negocio**, porque
el arnés nunca llama a OpenAI, manda el mensaje por Chatwoot. Desde el 2026-12-13 hay
una clave aparte para eso y, por decisión del dueño del 2026-12-14, **toda corrida de
QA la paga esa clave, en pruebas y en producción, en negocios de prueba y en reales**.

- En `/admin` → la empresa → **Conexiones técnicas** → **«API key de QA»** se carga
  `openai_api_key_qa`. Se prueba contra OpenAI al guardarla.
- **Sin ella la corrida no arranca.** El arnés la lee del vault antes de crear nada y
  aborta con el motivo, también en `--solo-preflight`. No hay manera de correr la
  batería cobrándosela al negocio sin darse cuenta.
- **Cada contacto que crea el arnés nace marcado**, y la marca dice las dos cosas:

  | Suite | Marca | Quién paga | Avisos al negocio |
  |---|---|---|---|
  | Negocio real (`silentTest`) | `silenciosa` | clave de QA | ninguno |
  | Negocio de prueba | `qa` | clave de QA | **salen normales** |

  En un negocio de prueba los avisos salen a propósito: la derivación, el correo al
  asesor y la asignación son justo lo que comprueban los escenarios de «quiero hablar
  con una persona».
- **El visitante simulado usa esa misma clave** (los escenarios con `persona`), así que
  `QA_OPENAI_KEY` en el entorno ya no hace falta; si está, se respeta como anulación.
- **Se comprueba que la marca viajó.** Tras el primer turno el arnés mira
  `bot_event_deliveries`: si el atributo no llegó en el payload del webhook, corta la
  corrida, porque de ahí es de donde `Resolve Business` decide qué clave cobra.
- Quien la elige es `Resolve Business` en n8n, con la marca que trae el webhook
  (`N8N_WORKFLOW.md` §11). Hay un respaldo que cae en la clave del negocio para no
  dejar mudo al asistente si alguien escribe la marca a mano desde el widget; por eso
  el freno de verdad es el del arnés. Guarda: `tests/features/qaOpenAiKey.test.mjs`.

Esto no reemplaza la aprobación: sigue haciendo falta la plantilla y el "aprobado"
para cada corrida. Cambia **de quién sale** el gasto, no cuánto.

**Plantilla obligatoria de aprobación** (rellenar y esperar "aprobado" antes de
correr nada real):

```
Voy a ejecutar QA conversacional.
Comando: <comando exacto, ej. node scripts/qa/run-bot-suite.mjs --suites memoria --negocios test3 --confirm-cost>
Negocios: <ej. test3 (Coriesgos)>
Suites: <ej. memoria>
Casos estimados: <N>
Turnos estimados: <N>
Modelo: <ej. gpt-4.1-mini (bot de n8n en producción)>
API key: <ej. OPENAI_QA_API_KEY del negocio test3 — nunca el valor secreto>
Costo estimado: <min – prom – max, ej. $0.05 – $0.10 – $0.30 USD>
Entorno: <QA (negocios test3-test4 en producción) | PRODUCCIÓN real>
Datos que tocará: <ej. crea/borra citas y contactos de prueba en Chatwoot y scheduled_appointments>
Limpieza: <ej. --limpiar automático al terminar>
Riesgos: <ej. reintentos ante cortes de red pueden repetir turnos>
¿Apruebas ejecutar?
```

## Comprobar una regla de redacción, sin Chatwoot

`scripts/qa/model-rules-check.mjs` corre los nodos reales con el prompt publicado de cada negocio y llama a OpenAI directo: no envía mensajes, no escribe en la base y no toca n8n. Sirve antes de publicar una regla para todos y para probar configuraciones que ningún negocio tiene, añadidas solo en memoria. Sin `--confirm-cost` no llama a nada; cada corrida real exige la aprobación de arriba. 45 llamadas cuestan unos $0.09. **Lee las respuestas, no solo los ✓:** los fallos más importantes de la primera vez no los detectó la revisión automática.

## Por qué existe

Este pipeline **degrada en silencio y n8n sigue reportando `success`**. Los tres
defectos más caros de 2026-08 no reventaron nada:

- El extractor de reuniones guardaba la descripción en prosa en la columna
  `product`. Ningún error.
- Reuniones ignoraba `capacity_per_slot` y rechazaba solicitantes con huecos
  libres. Ningún error.
- El bot rechazaba citas en días laborables válidos por calcular mal el día de
  la semana. Ningún error.

El arnés anterior (`bot-conversation.mjs`) imprimía la transcripción y no
afirmaba nada, así que un fallo solo se veía si alguien leía el texto con
atención. Aquí **cada turno lleva expectativas y el veredicto de agendamiento lo
da la FILA en base de datos**, no lo bonito que suene la respuesta.

## Cómo se corre

Desde el 2026-12-13 el arnés resuelve su entorno (`scripts/lib/environment.mjs`): las llaves salen de
`.env.qa` en producción y de `.env.pruebas.local` en pruebas, y ya no hace falta exportarlas a mano.
Una corrida real exige `--env`; `--plan` no.

```sh
node scripts/qa/run-bot-suite.mjs --plan                          # los 30 casos, sin gastar turnos (imprime el costo estimado)
node scripts/qa/run-bot-suite.mjs --env=pruebas --solo-preflight  # 8 comprobaciones, cero turnos
node scripts/qa/run-bot-suite.mjs --env=pruebas --limpiar         # borra las citas de prueba

# Cualquier corrida REAL (gasta turnos = gasta OpenAI del negocio) exige el
# candado --confirm-cost, y --confirm-cost-high además si el estimado > $1 USD.
# Sin aprobación explícita del humano para ESTA corrida, no se pasa de --plan.
node scripts/qa/run-bot-suite.mjs --suites memoria --negocios test3 --confirm-cost
node scripts/qa/run-bot-suite.mjs --suites ajustes,reuniones --confirm-cost --confirm-cost-high
node scripts/qa/run-bot-suite.mjs --confirm-cost --confirm-cost-high --max-turnos 50 --max-costo 3
```

Ver la sección "⚠️ Costo y aprobación obligatoria" más arriba antes de correr
cualquiera de las últimas tres líneas.

**El perfil rápido es obligatorio mientras se prueba**, o cada turno tarda 90 s:

```sh
node scripts/n8n_set_wait_seconds.mjs --perfil-rapido --env=pruebas --apply
# ... correr la batería ...
node scripts/n8n_set_wait_seconds.mjs --perfil-normal --env=pruebas --apply   # SIEMPRE al terminar
```

Sobre un negocio que sigue en producción (Test 3), el entorno es `--env=produccion --confirmar-produccion`. Sin `--apply` es un ensayo. Los nombres viejos `--pruebas` y `--produccion` eran el perfil, no el entorno; siguen valiendo con un aviso (`docs/operacion/ENTORNO_DE_PRUEBAS.md` §14.3). Dejar el perfil rápido degrada el agrupado de mensajes de los clientes reales del mismo n8n.

## Principio rector

**Cada aserción se deriva de la configuración del negocio, nunca se fija a
mano.** Se incumplió una vez —afirmando `email` en un negocio que no captura
correo— y produjo un falso positivo. Por eso existe `siCapturaCampo(...)`: un
caso que exige un dato que ESE negocio no configuró está mal escrito, no es un
fallo del bot.

## Los 2 negocios

**Desde el 2026-09-02 el banco de pruebas son dos, no cinco.** Dentalgreen
(test1), Hela Spa (test2) y Ciudaris (test5) se eliminaron por completo —
organización, proyecto BRE, su Chatwoot autohospedado en Railway y sus datos —
porque mantener cinco instancias solo para QA costaba dinero todos los meses.

| Negocio | Objetivo | Cupo | Zona horaria | Campos | Árbol filtro | Catálogo |
|---|---|---|---|---|---|---|
| Coriesgos (test3) | citas | 1 | America/Bogota | `full_name*`, `phone` | **sí**, 3 preguntas, raíz obligatoria, "responder todas" | 5 fichas |
| Muebles Valencia (test4) | reuniones | 3 | Europe/Madrid | `full_name*`, `phone`, `email*`, `city*` | no (control) | 5 fichas |

Los dos **no son intercambiables**: entre ellos sostienen los dos lados de casi
todos los pares que la batería necesita — con árbol / sin árbol, captura correo /
no lo captura, cupo 1 / cupo 3, América / Europa, citas / reuniones. Quitar
cualquiera de los dos deja la batería sin control negativo.

> **Corrección importante (2026-09-02).** Este documento decía que Coriesgos
> (test3) **no** tiene árbol y era un "control negativo". Es **falso desde el
> 2026-08-24**, cuando se le configuró un árbol de 3 preguntas; nadie actualizó
> ni esta tabla ni `scripts/qa/suites/arbol.mjs`, que llegó a tener un caso
> (`arbol/desactivado-no-pregunta`) afirmando sobre test3 justo lo contrario de
> lo que dice la base. Ese caso habría fallado en la siguiente corrida. Hoy el
> control negativo del árbol es **test4**, verificado contra
> `bre.qualifying_config.enabled = false` y 0 filas en `bre.qualifying_questions`.
> Lección: **la configuración de los negocios de prueba se verifica contra la
> base, nunca contra este documento.**

### Qué cobertura se perdió al bajar de 5 negocios a 2

Los casos no migrables se **retiraron** en vez de dejarlos fallando, y cada hueco
quedó anotado también en el archivo de su suite:

| Caso retirado | Qué probaba | Por qué no es migrable | Qué haría falta |
|---|---|---|---|
| `memoria/numero-contra-lista` | «la 2» se resuelve contra la última lista enviada | exige un negocio con **2 sedes**; test3 tiene 1 y test4 ninguna | darle una segunda sede a test3 |
| `cupos/reuniones-cupo-uno` | el aforo no se afloja en el borde inferior de **reuniones** | exige **reuniones + cupo 1**; test4 es cupo 3 y test3 es de citas | un tercer negocio de reuniones con cupo 1 |
| `reuniones/camino-feliz-con-arbol` | el árbol se recorre antes de agendar **en reuniones**, y el `product` canónico llega a la fila | exige **reuniones + árbol**; test4 lo tiene desactivado | activarle el árbol a test4 |

Lo demás **sí** se conservó, migrando cada caso al negocio con la configuración
equivalente (verificada en la base, no supuesta). Dos casos salieron reforzados:
`arbol/*` ahora corre sobre un árbol con **descalificación** y **opción múltiple**,
que el anterior no tenía, y `cupos/reuniones-hueco-de-otro` pasó a cupo 3 — donde
siembra tres rivales en vez de uno —, que es el único aforo capaz de revelar el
bug original (reuniones ignoraba `capacity_per_slot` y se comportaba siempre como
cupo 1).

También se perdió el **control limpio de memoria**: esos casos partían de negocios
sin catálogo ni árbol, y los dos que quedan tienen catálogo (uno además árbol). Un
fallo de memoria ahora puede venir del RAG o del árbol, y hay que descartarlo a
mano antes de darlo por fallo de memoria.

> ⚠️ Los casos migrados y los nuevos están escritos contra la configuración real,
> pero **todavía no se han ejecutado**: una corrida cuesta dinero de la clave
> OpenAI del negocio y exige la aprobación de §"Costo y aprobación obligatoria".
> Hasta entonces, trátalos como no verificados.

## Las suites

| Suite | Qué cierra |
|---|---|
| `memoria/` | no vuelve a pedir lo ya dado, corrige un dato, entiende un número contra una lista, y **guarda nombre/correo/celular sin esperar a que agende** (§32, en los dos objetivos) |
| `arbol/` | una pregunta por mensaje, la raíz obligatoria bloquea, cierra rama o continúa según la opción, y el `producto` acaba en la columna **y** en el atributo de Chatwoot |
| `cupos/` | el aforo del onboarding se respeta en los dos objetivos; la misma persona no duplica; y un hueco **ya ocupado por otro** se rechaza **diciéndolo**, sin llegar a crear el evento ni mandar los correos (§33) |
| `bloqueantes/` | un campo `required` impide confirmar; uno opcional no |
| `entrega/` | ≤5 mensajes por turno, ninguna viñeta suelta, nada por encima del tope, y lo entregado concuerda con la memoria |
| `aislamiento/` | un negocio no conoce sedes ni catálogo de otro |
| `correo/` | Dentalgreen envía confirmación; Hela Spa (sin `email`) no envía y **no falla** |
| `reuniones/` | camino feliz con las 3 zonas horarias, `meeting_link`/`meeting_id` y producto canónico |
| `ajustes/` | guardar → publicar → el prompt compilado cambia → **el bot lo usa** → restaurar; y el **rollback**: republica la archivada y **el bot deja de aplicarla** |
| `rag/` | responde con SU catálogo, no inventa precios, y no se cuela el catálogo de otro negocio |


> **⚠️ Esta batería no llega al asistente desde el endurecimiento por negocio (comprobado el 2026-11-19).** `scripts/qa/bot-conversation.mjs` (`turno`) llama directo al webhook de n8n sin `?integration=<webhook_route_token>`, sin firma HMAC y sin `x-simplia-delivery-id`. n8n lo descarta en `Resolve Business` («Webhook del bot sin negocio identificable: integration=(sin token)») y no responde, en cualquier negocio: el 2026-11-19 los dos primeros turnos de una corrida en Prodeseg Test quedaron sin respuesta y sin costo. **Hasta repararla, la prueba en vivo se hace con el arnés del widget** (abajo), que entra por Chatwoot y recorre el camino real. Repararla significa inyectar por el widget o firmar como `chatwoot-sync`, no saltarse la guarda.

**Bajar la espera para una prueba:** **por negocio** (`response_wait_seconds`, mínimo 10 s), no con `n8n_set_wait_seconds.mjs --perfil-rapido`, que cambia los `Wait` de los dos flujos para todos los negocios, PRODESEG incluido.

## Cobertura: qué caso prueba cada requisito

Tabla de trazabilidad contra la lista que pidió el negocio. Si un requisito no
tiene caso, no está probado — por eso está aquí y no en un chat.

| Requisito | Casos |
|---|---|
| **Memoria**: no olvida lo ya dado | `memoria/nombre-en-saludo`, `datos-indirectos`, `todo-de-una`, `correccion`, `numero-contra-lista`, `sin-nombre`, `conversacion-larga` (18 turnos: cruza a propósito la ventana de 30 mensajes de `BOT_LOAD_MEMORY`) |
| **Citas agendadas** | `arbol/cierra-rama`, `arbol/continua`, `cupos/citas-limite`, `cupos/misma-persona`, `correo/con-campo-habilitado`, `correo/sin-campo-habilitado`, `entrega/citas` |
| **Reuniones agendadas** | `reuniones/camino-feliz-sin-arbol`, `reuniones/camino-feliz-con-arbol` (3 zonas horarias, `meeting_link`/`meeting_id`, producto canónico), `arbol/reuniones-captura` |
| **Cupos** | `cupos/citas-limite`, `cupos/misma-persona`, `cupos/reuniones-cupo-tres`, `cupos/reuniones-cupo-uno`, `cupos/reuniones-hueco-de-otro` (el hueco ya ocupado por **otra persona en otra conversación**, sembrado en la base porque el arnés no puede montarlo hablando) |
| **Mensaje de entrega** | `entrega/citas`, `entrega/reuniones`: ≤5 mensajes por turno, tope de longitud (§25), ninguna viñeta suelta (§29) y ninguna viñeta sin valor (§37) |
| **Campos bloqueantes** | `bloqueantes/obligatorio-bloquea` (un `required` sin entregar impide confirmar), `bloqueantes/opcional-no-bloquea` |
| **Condiciones del onboarding de cada negocio** | Principio rector de TODA la batería: fechas, horas, sedes y campos se derivan de `agenda_configs`, `locations`, `lead_capture_fields` y `qualifying_*`. `siCapturaCampo(...)` salta lo que ese negocio no configuró, declarándolo |
| **No confundirse entre negocios** | `aislamiento/no-conoce-a-otros`, `rag/no-responde-con-catalogo-ajeno` |
| **Responder según lo que pregunta** | `rag/pregunta-por-productos`, `rag/pregunta-por-servicios-reuniones` (responde con SU catálogo y no inventa precios) |
| **Preguntas filtro justo antes de agendar** | `arbol/cierra-rama` (*Implante* cierra rama: 1 pregunta), `arbol/continua` (*Ortodoncia* sigue: 2 preguntas), `arbol/sin-coincidencia` (repregunta **una** vez y cierra rama, no descalifica ni entra en bucle), `arbol/desactivado-no-pregunta` (el control: sin árbol, el bloque **no se emite**) |
| **Bloqueante o no, según el onboarding** | La raíz obligatoria **bloquea la confirmación** en `arbol/*`; el orden se afirma por comportamiento (`preguntaFiltroAntesDeFecha`), no por posición en una lista |
| **`producto` en los atributos de contacto** | `arbol/cierra-rama` y `arbol/reuniones-captura` lo afirman **dos veces**: la línea literal `Producto de interés:` en la confirmación **y** `atributoContacto("producto")` en Chatwoot. Mirar solo la columna escondía la trampa plano-vs-`.output` entre workflows (§23) |
| **Ajustes: guardar → publicar → el prompt cambia** | `ajustes/publicar-cambia-el-prompt` (la candidate pasa a published, la anterior se archiva, el centinela llega al `compiled_prompt` y **el bot lo usa**) y `ajustes/rollback-vuelve-atras` (la archivada vuelve a published y **el bot deja de aplicarla**, con rastro en `bre.audit_logs`) |

## Cosas que cuestan tiempo si se redescubren

- **La contraseña de los negocios ya no vale.** Las acciones de Ajustes exigen un
  JWT de usuario con rol `company_owner`/`company_admin`: `platform_admin` recibe
  **403** y la `service_role` resuelve a "sin usuario". `lib/ajustes.mjs` emite un
  enlace de acceso con la service_role y lo canjea — deliberadamente **no
  destructivo**, no toca la contraseña de nadie ni invalida sesiones abiertas,
  cosa que sí haría un `admin/users` con `password`. Son cuentas reales en uso.

- **Un cambio en el compilador no llega solo a ningún negocio.** Hay que
  desplegar `onboarding-bre-api` **y** correr
  `node scripts/qa/republicar-prompts.mjs --apply`. Ya pasó que los 5 corrían
  prompts viejos mucho después de que el código estuviera desplegado.

- **`restrictions` no se puede restaurar a vacío por API.** Los negocios de prueba lo
  tienen vacío y la acción exige ≥3 caracteres. Por eso `ajustes/` restaura
  escribiendo directo en `bre.context_fields` y **después** fuerza un recompilado
  guardando `behavior` con sus mismos valores. Sin ese segundo paso el centinela
  se va de la base pero **sigue vivo en el prompt publicado**.

- **Revertir NO es `rollback_prompt_version`.** El rollback republica la versión
  vieja pero deja el centinela en `context_fields`, así que el siguiente guardado
  del negocio lo recompilaría de vuelta sin que nadie lo note.

- **La memoria NO conserva el nombre de la plantilla.** Medido: 0 de 100 mensajes
  lo llevan. Los matchers de plantilla son **informativos y nunca fallan por
  ausencia** — un matcher que falla siempre es ruido, y el ruido hace que nadie
  vuelva a mirar la batería.

- **El troceador entrega a Chatwoot con pausas.** Leer justo después del último
  turno deja fuera los últimos trozos y da falsos "mensajes perdidos"; por eso el
  runner espera antes de mirar lo entregado.

- **La limpieza borra por nombre exacto, y el bot no siempre guarda el nombre
  entero.** El 2026-08-17 una fila quedó con `full_name = "Mariana"` — el modelo
  escribió sólo el nombre de pila en la plantilla— y `--limpiar`, que compara con
  `"Mariana Solis"`, no la vio. Se quedó ocupando 2026-08-28 12:00 en Hela Spa
  Polanco, que es exactamente el hueco que pide `memoria/correccion`, y **tres
  horas después hizo fallar ese caso**: el bot se negó a agendar, con toda la
  razón, y el informe acusaba al bot de un choque causado por la propia batería.
  Segunda vez que pasa lo mismo (la primera fue "Luis gomez", §31). Ahora se
  borra por el nombre completo **y por cada una de sus palabras** — valores
  exactos, nunca un prefijo, porque un prefijo arrasaría con las citas de pruebas
  manuales, que no son nuestras. **Cuando un caso de agendamiento falle con "0
  filas" o con el bot rechazando un hueco, mirar `scheduled_appointments` ANTES de tocar
  nada**: el preflight ya lista las citas ajenas que ocupan huecos futuros.

- **Un corte de red del equipo cuesta turnos pagados.** La corrida del
  2026-08-18 perdió CUATRO casos con `el caso reventó: fetch failed`, y ninguno
  era de Supabase: `rest()` reintentaba, pero las llamadas a **Chatwoot** y al
  **webhook de n8n** iban con `fetch` pelado, y el arnés llama a Chatwoot en cada
  turno. El runner aísla el caso y la corrida sigue —eso funcionó—, pero los
  turnos ya consumidos los paga la clave OpenAI del negocio igual. Ahora las tres
  rutas comparten `conReintentos()`. Dos detalles que importan: un **4xx no se
  reintenta** (es un error de la batería, y reintentarlo sólo retrasa el
  diagnóstico), y el `AbortSignal` se crea **dentro** del callback — uno creado
  fuera ya está disparado en el segundo intento y aborta al instante, con lo que
  el reintento no serviría de nada.

- **Las barras invertidas se degradan por el camino, y en silencio.** Pasó dos
  veces el 2026-08-18. Un filtro escrito `/^\s*[•\-]\s+/` llegó al nodo como
  `/^s*[•-]s+/` y dejó de reconocer nada; una guarda de correo escrita
  `/^[^@\s]+@.../` llegó como `[^@s]`, que excluye **la letra "s"**, y con eso
  `justingomezcoello@gmail.com` dejó de casar — el evento salía sin invitado
  **con la verificación en verde**, porque solo comprobaba que la línea
  existiera. Regla: **el código que viaja hacia n8n no lleva ninguna barra
  invertida** (se usa `indexOf`, `startsWith`, `String.fromCharCode`), y la regla
  de `verify:n8n` comprueba que el patrón degradado NO esté, no solo que el
  bueno sí.

- **Un caso puede "fallar" y estar probando otra cosa.** El primer intento de
  probar el hueco lleno pedía el mismo bloque dos veces desde la MISMA
  conversación. No servía: el modelo se acuerda de que acaba de reservarlo y
  contesta bien él solo, sin que el flujo llegue a consultar el aforo — medido,
  con el bot diciendo *"ese horario ya no se encuentra disponible"*. El caso que
  de verdad duele es **otra persona en otra conversación**, y el arnés no puede
  montarlo hablando, porque sólo dispone de una conversación por negocio. Se
  **siembra la fila rival en la base** desde el gancho `preparar` y se borra en
  `limpiar`. Regla: si un caso pasa, comprobar *quién* lo hizo pasar antes de
  darlo por bueno.

- **"El mismo código en los dos workflows" no exime de probar los dos.** Lo que
  diverge entre citas y reuniones no suele ser el nodo, sino lo que lo rodea: el
  troceador vive bajo el mismo nombre con **dos implementaciones distintas**
  (§25) y `EXTRACT_CONFIRMATION_TEMPLATE` emite plano en citas y anidado bajo
  `.output` en reuniones (§23). Por eso `memoria/captura-temprana` se corre en
  los dos objetivos con las mismas aserciones, aunque el extractor sea byte a
  byte el mismo. La mitad estática —que el nodo siga enganchado— la cubre gratis
  la regla `§32` de `verify:n8n`; la conversacional cuesta un turno por objetivo.

## Riesgos que la batería asume

1. Escribe contactos y citas de prueba en el Chatwoot y el embudo de los negocios de prueba
   reales. Los limpia al terminar (`--limpiar` los borra a mano).
2. **Cada turno usa la clave OpenAI asignada a ese negocio** (`openai_api_key_bot`
   de `test3` y `test4`), porque este arnés no marca contactos: entra por n8n, no por
   el widget. El arnés del widget sí marca, y por eso lo paga `openai_api_key_qa`
   (ver «La clave de QA del negocio»). Los límites y candados obligatorios antes de
   correr nada real están en la sección de costo.
3. `ajustes/` deja versiones extra en el historial de Coriesgos. Es inevitable:
   publicar crea versión.
4. `correo/` envía correos **de verdad** desde el Gmail del negocio.

## Arnés por el widget de Chatwoot (2026-10-28)

`scripts/qa/widget-multi-business-suite.mjs` (+ `widget-multi-business-scenarios.mjs`) es un segundo arnés, **independiente de la batería de arriba**: cada turno es un mensaje real de un visitante por la API pública del widget de Chatwoot, así que recorre el webhook firmado, n8n y el motor tal como lo haría un cliente. Los escenarios abiertos usan un visitante simulado (`gpt-4.1-mini`) y la evidencia sale de `qualification_requests`, `scheduled_appointments` y las etiquetas. Resultados y lecciones: [`REPORTE_QA_WIDGET_MULTINEGOCIO_2026-10-28.md`](./REPORTE_QA_WIDGET_MULTINEGOCIO_2026-10-28.md) y, en el entorno de pruebas, [`REPORTE_QA_ETIQUETA_UNICA_PRUEBAS_2026-12-14.md`](./REPORTE_QA_ETIQUETA_UNICA_PRUEBAS_2026-12-14.md).

**Antes de gastar en esto, corre `npm run test:conversation`:** prueba gratis el código contra los árboles de todos los negocios ([contrato](./CONTRATO_CONVERSACIONAL.md)). Lo que no ve es lo que redacta el modelo, y para eso sirve este arnés. La suite `prodeseg` corre sobre un cliente real y solo incluye lo que no deja efectos: nadie responde la Pregunta 4.

**Entorno (desde el 2026-12-13).** Los dos arneses pasan por `scripts/lib/environment.mjs`, así que **una corrida real exige `--env=pruebas` o `--env=produccion`**, y producción además `--confirmar-produccion` y la rama `main` sin cambios sin confirmar (`ENTORNO_DE_PRUEBAS.md` §14). Vale también para `--solo-preflight`, que crea y borra la bandeja temporal y un contacto. **`--plan` sigue sin pedir nada**, porque no toca la red: es lo único permitido antes de una aprobación.

```sh
# Pruebas (negocios Prodeseg Test, Test 100, Test 4 y testpayhone; llaves de .env.pruebas.local)
node scripts/qa/widget-multi-business-suite.mjs --business=prodtest --env=pruebas --solo-preflight --bandeja-temporal --limpiar
node scripts/qa/widget-multi-business-suite.mjs --business=prodtest --env=pruebas --bandeja-temporal --limpiar --confirm-cost

# Producción (Test 3, Prodeseg, Metrovalores y las dos demos; llaves de .env.qa)
node scripts/qa/widget-multi-business-suite.mjs --business=test3 --env=produccion --confirmar-produccion --confirm-cost
```

De dónde sale cada cosa: la URL de Supabase y la llave de servicio, del entorno; el token de la Management API, de `.env.pruebas.local` en pruebas y de `MGMT_TOKEN` en producción; la cuenta de Chatwoot, su dirección y su token se siguen resolviendo en caliente desde esa misma base, así que un negocio pedido en el entorno equivocado se detiene con «ese negocio no vive en este entorno» en vez de dar un 401 sin explicación.

### La suite del flujo completo: `flujoProdtest` (2026-12-22)

Las demás suites terminan donde termina el chat. Esta sigue hasta el final: **de la primera palabra del cliente hasta que el lead aparece en «Leads por atender» con un asesor, y hasta la fila de SQL calificado que se le cobrará al negocio.** Es lo único que evidencia de punta a punta el SQL v3, que en pruebas rige desde el 2026-12-22 y **todavía no había escrito ni un evento**.

Una suite con `inboxEvidence: true` hace dos cosas más que las otras:

- **Al terminar espera 90 s al cron `qualification-handoff-dispatcher` y lee lo que ninguna otra mira:** `lead_assignments` (a quién le tocó y por qué grupo), `public.leads_to_attend` —la misma función que pinta la pantalla, no una consulta paralela—, `qualification_sql_events`, `qualification_handoff_notifications` y `billing_qualified_leads`. Todo eso queda en el informe bajo `FLUJO` y, por escenario, en `flujo`.
- **Afirma por escenario** con `expectSqlRule` (el `rule_code` esperado, o `null` para «esto NO se cobra») y `expectInbox`. Las banderas son explícitas: `FALTA EL SQL …`, `SQL QUE NO DEBÍA COBRARSE: …`, `NO LLEGÓ A «Leads por atender»`, `EN LA BANDEJA SIN ASESOR`.

Los cuatro casos salen de la **tabla de la regla**, no de lo que redacte el modelo: opción → reunión (`option_to_booking`), opción → equipo pidiendo datos (`option_to_team_with_data`), «sin respuesta clara» (no se cobra) y pedir una persona fuera de las preguntas (no se cobra).

```sh
# Gratis: el plan y el preflight (ni un turno, ni una llamada al modelo)
node scripts/qa/widget-multi-business-suite.mjs --business=flujoProdtest --plan
node scripts/qa/widget-multi-business-suite.mjs --business=flujoProdtest --env=pruebas --solo-preflight --bandeja-temporal --limpiar

# La corrida real, SOLO con el «aprobado» del dueño para esa corrida. Sin --limpiar a propósito:
# las conversaciones quedan en la bandeja del negocio para poder verlas en la app.
node scripts/qa/widget-multi-business-suite.mjs --business=flujoProdtest --env=pruebas --confirm-cost --max-turns=30
```

> **⚠️ Fuera del horario de atención la corrida no sirve y se paga igual.** El asistente contesta el aviso de horario y nunca entra al árbol. Desde el 2026-12-22 el arnés **se niega a arrancar** fuera de horario en una suite `silentTest` o `inboxEvidence`, y dice la hora local del negocio. Prodeseg Test atiende 09:00–18:00 en `America/Guayaquil`. El huso sale de `bre.agenda_configs`, nunca de `bre.service_hours`.

> **Los guiones son números de opción, así que dependen del árbol vivo.** Los de `flujoProdtest` se leyeron de la base de pruebas el 2026-12-22 (`intencion_principal` → `seguro_cotizacion`/`seguro_asesoria`, tope de 4 preguntas). Si el negocio cambia su árbol, **vuelve a leer la base antes de correr**: un número que ya no existe no elige nada y la corrida se gasta en una pregunta repetida.

**Lo que esta suite todavía NO puede evidenciar, y por qué:** en el árbol de Prodeseg Test ninguna opción está marcada como sede ni tiene producto relacionado, y su versión publicada es del 19 de noviembre, anterior a esas claves (la instantánea no trae `isLocation` ni `relatedProductName`). Así que `location_name` y `related_product_name` saldrán vacíos. Para evidenciarlos hay que configurar una sede y un producto en el árbol y **volver a publicar**, que es un cambio de configuración del negocio.

Reglas que costó aprender:
- **Tras detener una corrida, comprueba que no quede un `node` vivo.** Detener el proceso en segundo plano no detuvo a su hijo, que siguió escribiendo a un cliente real (2026-11-04).
- **Un negocio a la vez y sin la app abierta.** Cuatro suites en paralelo saturaron los Chatwoot autoalojados (500/502/404) y parecían fallos del asistente. n8n comparte servidor con ellos, así que esa carga también frena el asistente de los clientes reales: con 3 suites y 2 navegadores, un turno tardó unos 2 minutos el 2026-11-05. Exige `--confirm-cost` y `--max-turns`.
- **Un guion tiene que nombrar un horario de verdad.** «El primer horario disponible» no es una hora: M03 y M21 gastaron sus turnos sin reservar y la reserva quedó sin comprobar (2026-11-05). `M31` y `M32` ya nombran uno.
- **Antes de prometer «sin correos», mira `scheduling_mode`.** Prodeseg Test, Test 3 y Test 4 tienen correo conectado: una reserva ahí crea un evento real y manda correos, así que el guion usa un buzón de Simplia y no uno que rebote. Una fila cancelada a mano por SQL deja vivo el evento: solo la cancelación del bot lo borra.
- **Con un cliente real, los mensajes se eligen leyendo su árbol y pasan antes por el simulador.** La suite `preguntasProdeseg` explica en su comentario qué no se puede mandar, y lleva `stopOnEffect`: si la solicitud califica o deriva, o aparece `interesado`, el arnés no manda ni un mensaje más. Mientras corre, la clave es la de QA y sus avisos van a un buzón de Simplia, porque el nodo que manda el correo de dudas no mira `notify_doubts`.
- **Un mensaje repetido en un Chatwoot de prueba no es un fallo del flujo:** es el reintento de `Answer N` (`docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md`, hallazgo 2).
- **Las fechas del guion deben caer dentro de la ventana que se quiere probar.** El arnés reancla toda fecha «día D de mes» a los próximos 7 días; los escenarios que piden una fecha lejana llevan `keepDates: true` (la ventana de disponibilidad es de 30 días desde el 2026-10-28).
- **Limpiar las citas de la corrida antes de repetir** (cupo 1 por horario; el 2026-11-05 una reserva de la corrida anterior ocupó el horario y la primera prueba de un modelo quedó sin concluir) y no fiarse de la columna de citas: la evidencia se busca por `conversation_id` y los Chatwoot de prueba reinician su numeración, así que aparecen filas viejas de otras corridas.
- **Cambiar la clave del bot y el Wait deja al negocio en modo prueba.** Hacerlo siempre desde un solo proceso con `trap` que restaure (claves originales desde un respaldo, `node scripts/n8n_set_wait_seconds.mjs --perfil-normal --env=<entorno> --apply`) y comprobar al final que ninguna clave es la de QA.
- **Que el asistente diga «registrada» no prueba nada**: comprobar siempre que hay fila en `scheduled_appointments`. Así se encontró que las reuniones sin correo conectado no se guardaban.

### Modo silencioso: obligatorio en un negocio real (2026-12-10)

Pedido del dueño: una prueba en un cliente real no le avisa nada al negocio, como si nadie hubiera probado ahí. Una suite con `silentTest: true` (hoy `metrovalores` y `metrovalores_sinonimos`) **no arranca sin `--bandeja-temporal`**. Las capas:

1. **Bandeja web temporal sin agentes** (`--bandeja-temporal`). El arnés la crea en el Chatwoot del negocio («Pruebas Simplia (temporal)»), le quita todos los miembros y comprueba que quedó vacía antes de escribir. Chatwoot solo avisa y asigna a los agentes de la bandeja. No se registra en `organization_channels`.
2. **Marca de prueba en cada contacto.** Antes del primer mensaje, el arnés pone `simplia_prueba = silenciosa` por la API del widget y la comprueba por la API de administración; si no quedó, aborta toda la corrida sin enviar nada. Después del primer turno comprueba que la marca llegó a `cw.conversations_current_v2`, que es lo que lee el freno. (Desde el 2026-12-14 **toda** corrida marca sus contactos, porque la marca también elige qué clave paga; en un negocio de prueba el valor es `qa` y no silencia nada. Ver «La clave de QA del negocio».)
3. **Freno en el servidor** (`supabase/functions/_shared/silent-test-conversation.ts`):
   - `qualification-handoff-dispatcher` no manda correo ni asigna asesor, en derivaciones y en avisos al equipo. La fila queda con el estado `test_silenced` (migración `20261208200000`).
   - `record_assistant_incident` no crea el aviso en la app ni el correo.
   - Si la lectura falla, la conversación se trata como real: un aviso de más es mejor que uno de menos.
4. **Guiones que no terminan una rama**, comprobados antes en el simulador, con `stopOnEffect` y `expectNode` (la pregunta en la que debe quedar el motor).

**Al terminar** (`--limpiar`): espera 90 s para que pase el despachador, guarda la evidencia de silencio en el informe (filas de `qualification_handoff_notifications`, `lead_team_notices`, `assistant_incidents` y `lead_assignments` de esas conversaciones: solo vale `test_silenced`), borra los contactos de prueba (con sus conversaciones) y la bandeja temporal.

**Antes de la corrida, sin mensajes ni modelo:** `--solo-preflight --bandeja-temporal --limpiar` crea la bandeja y un contacto marcado, comprueba la marca y lo borra todo.

**Lo que no se puede esconder:** mientras dura la corrida, un administrador del negocio que abra Chatwoot o la app puede ver la bandeja temporal y sus conversaciones, y el Dashboard las cuenta. Desaparecen al borrarlas; la reconciliación las retira en unos 10 minutos. Quedan filas de prueba en `qualification_requests`/`qualification_turns`, sin cobro: sus ids van en el informe.

**La clave de OpenAI: así se cambia (primera corrida, 2026-12-10, [informe](./REPORTE_QA_SALTO_DIRECTO_A_LA_RAMA_METROVALORES_2026-12-10.md)).**

1. **Probarla antes.** Se manda un embedding de un token con la clave de pruebas que se va a usar. Hoy es la fila del Vault de
   Prodeseg Test. Cada negocio de prueba tiene una clave distinta: se elige la que se usó hace menos tiempo sin fallos.

   Si falla durante el cambio, los clientes reales del negocio verían el aviso de falla del asistente.
2. **Mover solo el puntero.** El dueño, en el SQL Editor, cambia `organization_integration_secrets.vault_secret_id` del
   negocio a esa fila existente:
   - con `where … and vault_secret_id = '<el original>'`;
   - con `returning`;
   - sin crear ni borrar nada en el Vault.

   Desde la sesión no se puede: ni por el MCP ni por la Management API, porque la regla de permisos lo bloquea. No hay que
   buscar otro camino.
3. **Comprobar con una lectura.** Se compara `left(md5(get_organization_secret(org, 'openai_api_key_bot')), 8)` con la huella
   de la clave de pruebas, sin imprimir la clave. n8n la lee en cada mensaje (`Resolve Business`), así que el cambio aplica al
   mensaje siguiente.
4. **Restaurar apenas termine el último turno.** El silencio y la limpieza no usan modelo. Se comprueba que la huella vuelve a
   ser la original.

**Lo que solo puede hacer el dueño:** publicar en Ajustes, por ejemplo sinónimos entre dos lotes. Lo hace en «Entrar como
administrador», que exige MFA.

La otra vía sería iniciar sesión como el dueño del negocio con un enlace de `service_role`, como hace `scripts/qa/lib/ajustes.mjs`
con los negocios de prueba. **No se usa en un cliente real:** su bitácora de actividad atribuiría el cambio a su dueño.

**El costo real** se lee una sola vez al final, de las ejecuciones de n8n en la ventana: se suma el `usage` de cada respuesta
de OpenAI. Esa lectura dice también si algún cliente real escribió mientras estaba la clave de pruebas.

## Ver también

- `N8N_WORKFLOW.md` §22-§36 — los defectos que encontró y cómo se arreglaron.
- `scripts/qa/lib/matchers.mjs` — el vocabulario de aserciones y por qué cada
  capa es más o menos fiable.
- `tests/features/qaMatchers.test.mjs` — 27 tests del propio verificador.

## Falsos positivos que costaron tiempo (y por qué importan tanto)

Un matcher que acusa en falso es **peor que no tenerlo**: manda a investigar el
producto cuando el fallo está en la prueba, y a la tercera vez nadie vuelve a
mirar la batería. Cuatro reales:

- **`noInventaPrecio` leía "95,000" como 95.** Ciudaris dijo un precio que SÍ
  está en su catálogo y quedó acusado de inventárselo. La coma se trataba
  siempre como decimal, y en español es separador de miles tan a menudo como
  decimal. Peor aún: la expresión captura el punto final de la frase, así que
  "45,00." se leía como 4500. Regla actual: con los dos separadores manda el
  último; con uno solo, si le siguen exactamente 3 dígitos es de miles.
- **`unaPreguntaPorMensaje` contaba palabras clave, no preguntas.** "¿Para cuándo
  le gustaría empezar con el tratamiento?" contiene la clave de P1
  (`tratamiento`) y la de P2 (`empezar`), y es UNA pregunta. Ahora se cuentan
  frases interrogativas.
- **Un guion que ignoraba la configuración del negocio.** El primer caso de
  `rag/` preguntaba por productos en el turno 1, y Dentalgreen tiene el nombre
  como campo bloqueante: el bot pedía el nombre — correctamente — y el caso lo
  reportaba como que no sabía responder. Es justo el principio rector incumplido.

- **`noVuelveAPedir` evaluaba por LÍNEA, y una frase puede acusar recibo de un
  dato y pedir otro.** Real: *"He recibido su correo: … ¿Prefiere Hela Spa
  Polanco o Hela Spa Roma?"*. El bot acusaba recibo del correo y pedía la
  **sede**, y el matcher lo daba por repreguntar el correo, porque veía el signo
  de interrogación de la otra pregunta en la misma línea. El primer arreglo
  —añadir "he recibido" a las señales de acuse— hacía pasar el correo **y de
  paso dejaba de ver que la sede sí se estaba pidiendo**: cambiaba un falso
  positivo por un falso negativo, que es peor. Lo cazó la segunda aserción del
  test, escrita a propósito con las dos mitades. Ahora la prosa se evalúa por
  **frase** (la viñeta sigue siendo una unidad, no se parte).

**Antes de aceptar un fallo de la batería, comprobar si el caso está bien
escrito.** Aproximadamente la mitad de los fallos de esta ronda eran del test.
Y al arreglar un matcher, **escribir siempre la aserción contraria en el mismo
test**: aflojar un matcher es la forma más fácil de dejar de ver un fallo real.
