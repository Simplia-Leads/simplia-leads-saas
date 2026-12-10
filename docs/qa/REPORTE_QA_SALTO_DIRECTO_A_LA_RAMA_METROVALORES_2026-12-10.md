# Informe de QA: ir directo a la rama de las preguntas filtro (Metrovalores)

| | |
|---|---|
| **Fecha** | 2026-12-10 |
| **Cambio** | El motor deduce lo de arriba del árbol cuando un solo camino lleva a lo que nombró el cliente ([manual](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §4, [mapa](../qualification/MAPA_DE_LA_CONVERSACION.md) «Ir directo a la rama») |
| **Negocio** | Metrovalores Casa de Valores (cliente real, producción). Árbol publicado v12 |
| **Modo** | Prueba silenciosa ([batería](./BATERIA_CONVERSACIONAL.md) «Modo silencioso»): bandeja temporal sin agentes, contactos marcados `simplia_prueba = silenciosa`, clave de OpenAI de pruebas de Simplia |
| **Estado** | Simulador: 14/14. En vivo: pendiente de la corrida aprobada |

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
comercial» y «Quiero papel comercial, no acciones» preguntan desde P1 sin deducir nada.

## Prueba en vivo

Pendiente de la aprobación de costo. Se completa aquí con:

- lo que respondió el asistente en cada turno y el camino guardado en `qualification_requests.state.path`;
- la evidencia de silencio (sin correos, avisos, incidentes ni asignaciones);
- los ids de conversaciones, contactos y bandeja borrados, y de las filas de prueba que quedan;
- el costo real.
