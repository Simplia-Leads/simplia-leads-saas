# Informe de QA: ir directo a la rama de las preguntas filtro (Metrovalores)

| | |
|---|---|
| **Fecha** | 2026-12-10 |
| **Cambio** | El motor deduce lo de arriba del árbol cuando un solo camino lleva a lo que nombró el cliente ([manual](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §4, [mapa](../qualification/MAPA_DE_LA_CONVERSACION.md) «Ir directo a la rama») |
| **Negocio** | Metrovalores Casa de Valores (cliente real, producción). Árbol publicado v12 (lote A) y v13 con los sinónimos (lote B) |
| **Modo** | Prueba silenciosa ([batería](./BATERIA_CONVERSACIONAL.md) «Modo silencioso»): bandeja temporal sin agentes, contactos marcados `simplia_prueba = silenciosa`, clave de OpenAI de pruebas de Simplia |
| **Estado** | Simulador: 14/14. En vivo: 14/14, sin ningún aviso al negocio, US$0,018 |

## Por qué

En la conversación 26 del 2026-12-09, un cliente de Metrovalores escribió «Buen día, por favor quiero invertir en papel comercial
AAA o AA+». El asistente le preguntó «¿deseas comprar o vender algún instrumento financiero?», aunque «Papel Comercial» solo
existe en la rama Comprar. El motor nunca deducía hacia arriba: guardaba lo nombrado y empezaba siempre por la Pregunta 1.

## El árbol real

| Pregunta | Opciones |
|---|---|
| `pregunta_1` «¿deseas comprar o vender…?» | Comprar → `pregunta_5` · Vender → `pregunta_8_2` |
| `pregunta_5` (comprar) | Papel Comercial → `pregunta_6` · Obligaciones → `pregunta_7` · Bonos de Jubilados → `pregunta_8` · Bonos de Proveedores → `pregunta_9` · Acciones → `pregunta_10` · Notas de crédito → equipo (pide datos antes) |
| `pregunta_8_2` (vender) | Acciones → `pregunta_9_2` · Notas de crédito → `pregunta_10_2` · Bonos de Jubilados → `pregunta_14_2` · Bonos de proveedores → `pregunta_12` · Papel Comercial - Mercado secundario → `pregunta_13` · Obligaciones - Mercado secundario → `pregunta_14` |

Todas las preguntas de más abajo son de texto libre (monto, emisor, características) y pasan al equipo. **Casi todos los
instrumentos existen en las dos ramas**: por eso la regla tiene que respetar la ambigüedad.

## Escenarios y resultado en el simulador

Mismo código que producción, árbol real, sin modelo y sin base (`tests/conversation/simulator.mjs`). Lote B con los
sinónimos que aprobó el dueño: «invertir» en Comprar y «bono del estado» en Bonos de Jubilados (las dos ramas).

| Id | Guion | Esperado | Simulador | Camino |
|---|---|---|---|---|
| A1 | «Buen día, por favor quiero invertir en papel comercial AAA o AA+» (conv. 26 literal) | `pregunta_6` (monto) | ✅ | Comprar (deducido) → Papel Comercial |
| A2 | «Me interesa el papel comercial» | `pregunta_6` | ✅ | Comprar (deducido) → Papel Comercial |
| A3 | «Hola buenas tardes !» → «Tengo una nota de crédito de $392 que me gustaría negociar» → «Vender» (conv. 25 literal) | Bienvenida, P1 por ambigüedad, luego `pregunta_10_2` | ✅ | Vender → Notas de crédito (guardada) |
| A4 | «Quiero acciones» → «Papel comercial» | P1, luego `pregunta_6` | ✅ | Comprar (deducido) → Papel Comercial |
| A5 | «Quiero comprar» → «Mejor quiero vender acciones» | `pregunta_5`, luego `pregunta_9_2` | ✅ | Vender → Acciones |
| A6 | «Hola» → «Quiero vender una nota de crédito» | Bienvenida, luego `pregunta_10_2` | ✅ | Vender → Notas de crédito |
| A7 | «¿Cuál es la rentabilidad del papel comercial?» | Responde y queda en `pregunta_6` | ✅ | Comprar (deducido) → Papel Comercial |
| A8 | «¿Cuánto pagan por las acciones?» → «Vender» | Responde y P1; luego `pregunta_9_2` | ✅ | Vender → Acciones (guardada de la pregunta) |
| A9 | «Quiero comprar» → «¿Qué son las obligaciones?» | `pregunta_5`; responde y sigue ahí | ✅ | Comprar |
| A10 | «Hola, ¿qué alternativas de inversión tienen?» | Responde y P1 | ✅ | — |
| A11 | «Quiero cotizar papel comercial del mercado secundario» | P1 (está en las dos ramas) | ✅ | — |
| B1 | «Quiero invertir en acciones» | `pregunta_10` | ✅ | Comprar («invertir») → Acciones |
| B2 | «Quiero vender un bono del estado» | `pregunta_14_2` | ✅ | Vender → Bonos de Jubilados («bono del estado») |
| B3 | «Quiero invertir en bonos del estado» | `pregunta_8` | ✅ | Comprar → Bonos de Jubilados |

Ningún escenario deriva, califica ni pide datos: nadie contesta la pregunta de texto libre del final, nadie elige «Notas de
crédito» comprando (deriva) y nadie pide un asesor.

**Huecos que quedan, comprobados en el simulador:** la negación anula todo el mensaje. «No quiero comprar, quiero papel
comercial» y «Quiero papel comercial, no acciones» preguntan desde P1 sin deducir nada. El dueño decidió no tocarlo sin un caso
real: en 60 días, ninguno de los 28 mensajes de clientes que nombraban una opción traía un «no» (`PROJECT_STATUS.md`).

## Prueba en vivo

Corrida aprobada por el dueño el 2026-12-10, entre las 19:04 y las 19:27 de Ecuador (00:04–00:27 UTC del 11), con
`scripts/qa/widget-multi-business-suite.mjs --bandeja-temporal --limpiar`. Cada turno entró por la API del widget a una bandeja
temporal del Chatwoot de Metrovalores y recorrió el camino real: webhook firmado → n8n → `qualification-runtime-api` (v57).

### Preparación

1. **Clave de pruebas.**
   - Antes del cambio se probó la clave de pruebas de Simplia (la de Prodeseg Test) con un embedding de un token: HTTP 200.
   - El dueño movió el puntero `organization_integration_secrets.vault_secret_id` de Metrovalores a esa fila del Vault, que
     ya existía. El secreto original no se tocó.
   - Se comprobó con una lectura: la huella resuelta pasó a ser la de la clave de pruebas.
   - El cambio por la Management API lo bloqueó la regla de permisos de la sesión; lo hizo el dueño en el SQL Editor.
2. **Preflight.** `--solo-preflight` sin mensajes ni modelo:
   - creó la bandeja 165196 sin agentes;
   - marcó el contacto 1268920810 con `simplia_prueba = silenciosa` y lo comprobó por la API de administración;
   - borró las dos cosas.
3. **Horario.** El asistente estaba encendido y dentro del horario (`service_hours_open_at`).

### Lote A: el motor (sin sinónimos, árbol v12)

Bandeja temporal 165202. 11 escenarios, 18 turnos. Camino = `pregunta=opción:fuente` guardado por el motor en vivo.

| Id | Conv. | Cliente → asistente (literal) | Nodo final | Camino | |
|---|---|---|---|---|---|
| A1 | 30 | «Buen día, por favor quiero invertir en papel comercial AAA o AA+» → «Con gusto le ayudo. Listo, ¿Cuál es el monto estimado de tu inversión?» | `pregunta_6` | Comprar:`inferred` > Papel Comercial:`mention` | ✅ |
| A2 | 31 | «Me interesa el papel comercial» → «Con gusto le ayudo. Listo, ¿Cuál es el monto estimado de tu inversión?» | `pregunta_6` | Comprar:`inferred` > Papel Comercial:`mention` | ✅ |
| A3 | 32 | «Hola buenas tardes !» → bienvenida · «Tengo una nota de crédito de $392 que me gustaría negociar» → «Perfecto, lo tengo presente. Primero, para orientarle mejor: ¿deseas comprar o vender algún instrumento financiero?» · «Vender» → «Para prepararte una cotización, indícame el valor de la nota de crédito que deseas vender.» | `pregunta_10_2` | Vender:`code` > Notas de crédito:`mention` | ✅ |
| A4 | 33 | «Quiero acciones» → «¿deseas comprar o vender…?» · «Papel comercial» → «Listo, ¿Cuál es el monto estimado de tu inversión?» | `pregunta_6` | Comprar:`inferred` > Papel Comercial:`mention` | ✅ |
| A5 | 34 | «Quiero comprar» → «¿en qué instrumento estás interesado para comprar…?» · «Mejor quiero vender acciones» → «Perfecto, cambiamos a Vender. Para enviarte una cotización, indícame la empresa (el emisor) y el número de acciones que deseas vender.» | `pregunta_9_2` | Vender:`code` > Acciones:`mention` | ✅ |
| A6 | 35 | «Hola» → bienvenida · «Quiero vender una nota de crédito» → «…indícame el valor de la nota de crédito que deseas vender.» | `pregunta_10_2` | Vender:`code` > Notas de crédito:`mention` | ✅ |
| A7 | 36 | «¿Cuál es la rentabilidad del papel comercial?» → explica el instrumento, «no puedo proporcionar cifras específicas de rentabilidad», y «Para continuar: Listo, ¿Cuál es el monto estimado de tu inversión?» | `pregunta_6` | Comprar:`inferred` > Papel Comercial:`mention` | ✅ |
| A8 | 37 | «¿Cuánto pagan por las acciones?» → explica dividendos y precio, y pregunta comprar o vender · «Vender» → «…indícame la empresa (el emisor) y el número de acciones que deseas vender.» | `pregunta_9_2` | Vender:`code` > Acciones:`mention` | ✅ |
| A9 | 38 | «Quiero comprar» → «¿en qué instrumento…?» · «¿Qué son las obligaciones?» → explica y sigue en la misma pregunta | `pregunta_5` | Comprar:`code` | ✅ |
| A10 | 39 | «Hola, ¿qué alternativas de inversión tienen?» → lista las alternativas y pregunta comprar o vender | `pregunta_1` | — | ✅ |
| A11 | 40 | «Quiero cotizar papel comercial del mercado secundario» → «Con gusto le ayudo. ¿deseas comprar o vender algún instrumento financiero?» | `pregunta_1` | — | ✅ |

**La fuente `inferred` aparece justo donde debe:** A1, A2, A4 y A7. En A3, A8 y A11 lo nombrado existe en las dos ramas y el
asistente preguntó. En A3 y A8 guardó el producto, y con «Vender» no volvió a preguntar el instrumento.

### Sinónimos publicados (árbol v13)

Después del lote A, el dueño publicó desde Ajustes, en modo «Entrar como administrador»:

- «invertir» en Comprar;
- «bono del estado» en Bonos de Jubilados, en las dos ramas.

Se comprobó que la instantánea publicada (`qualifying_tree_snapshot` de la v13) trae exactamente esos tres sinónimos.

### Lote B: sinónimos

Bandeja temporal 165210. 3 escenarios, 3 turnos.

| Id | Conv. | Cliente → asistente (literal) | Nodo final | Camino | |
|---|---|---|---|---|---|
| B1 | 41 | «Quiero invertir en acciones» → «Con gusto le ayudo. Listo. ¿Cuál es el monto estimado de tu inversión?» | `pregunta_10` | Comprar:`code` («invertir») > Acciones:`mention` | ✅ |
| B2 | 42 | «Quiero vender un bono del estado» → «Perfecto. Para enviarle una cotización de el valor a recibir por el bono, indícame por favor sus características: valor nominal, fecha de emisión, fecha de vencimiento y tasa…» | `pregunta_14_2` | Vender:`code` > Bonos de Jubilados:`mention` | ✅ |
| B3 | 43 | «Quiero invertir en bonos del estado» → «Con gusto le ayudo. Listo. ¿Cuál es el monto estimado de tu inversión?» | `pregunta_8` | Comprar:`code` («invertir») > Bonos de Jubilados:`mention` | ✅ |

Sin «invertir», B1 habría preguntado comprar o vender: «acciones» está en las dos ramas. «de el valor» en B2 es el texto
de la pregunta que configuró el negocio, no del asistente.

### Silencio: al negocio no le llegó nada

Leído 90 s después del último turno de cada lote, para las 14 conversaciones:

- **0 filas** en `qualification_handoff_notifications` y en `lead_team_notices`: no hubo derivación ni aviso al equipo, así que
  tampoco correo;
- **0 filas** en `assistant_incidents`;
- **0 filas** en `lead_assignments`: ningún asesor recibió nada;
- **0 filas** nuevas en `billing_qualified_leads`;
- las bandejas temporales no tenían agentes: Chatwoot no avisó ni asignó a nadie de Metrovalores.

La marca `simplia_prueba` y el estado `test_silenced` no llegaron a usarse, porque ningún escenario derivó: siguen siendo la
red por si uno deriva por error.

### Limpieza y lo que queda

- **Borrado por `--limpiar`, sin errores:**
  - bandejas 165202 y 165210, con sus conversaciones 30 a 43;
  - los 14 contactos:
    - lote A: 1268939182, 1268940037, 1268940760, 1268942904, 1268944322, 1268945717, 1268947085, 1268948168, 1268949833,
      1268951489, 1268952463;
    - lote B: 1268962804, 1268963530, 1268964111.
- **La copia en `cw.conversations_current_v2`** de las conversaciones 30–40 ya no estaba a los pocos minutos. La de 41–43 la
  retira el siguiente paso de la reconciliación (cada 5 min).
- **Quedan como evidencia, sin cobro:** 14 filas de `qualification_requests` y sus 21 `qualification_turns` (Metrovalores,
  conversaciones 30–43).
- **La clave se restauró** a las 00:26 UTC: el dueño devolvió el puntero y se comprobó que la huella resuelta volvió a ser la
  original. Estuvo cambiada 22 minutos.

### Costo real

Leído una sola vez de las ejecuciones de n8n en la ventana: 21 ejecuciones, todas de la prueba. **Ningún cliente real de
Metrovalores escribió mientras estaba la clave de pruebas.**

| Modelo | Llamadas | Tokens de entrada (en caché) | Tokens de salida | Costo |
|---|---|---|---|---|
| `gpt-4.1-mini` | 4 | 52 719 (13 056) | 531 | US$0,0180 |
| `text-embedding-3-small` | 4 | 38 | 0 | US$0,0000 |
| **Total** | | | | **US$0,018** (estimado: 0,02 – 0,05 – 0,20) |

Solo 4 de los 21 turnos llamaron al modelo de chat: las preguntas del cliente (A7 a A10). Los otros 17 los resolvió el
código, también el salto a la rama.

## Sinónimos: lo que se puso y lo que no

| Sinónimo | Dónde | Efecto | Riesgo |
|---|---|---|---|
| «invertir» (puesto) | Comprar | «quiero invertir en acciones» deja de preguntar comprar o vender | Casi ninguno: nadie dice «invertir» para vender |
| «bono del estado» (puesto) | Bonos de Jubilados, en las dos ramas | «bono del estado» elige el instrumento en cualquiera de las dos ramas | Un bono del Estado también puede ser de Proveedores. En sus conversaciones, 2 de 2 eran de Jubilados |
| «papel comercial» (no se puso) | «Papel Comercial - Mercado secundario» (Vender) | — | **Rompería A1 y A2:** «papel comercial» pasaría a existir en las dos ramas y el asistente volvería a preguntar comprar o vender |
| «obligaciones» (no se puso) | «Obligaciones - Mercado secundario» (Vender) | — | El mismo problema con «quiero obligaciones» |

**Regla para el negocio:** un sinónimo en una sola rama ayuda a ir directo; el mismo texto en las dos ramas obliga a
preguntar.
