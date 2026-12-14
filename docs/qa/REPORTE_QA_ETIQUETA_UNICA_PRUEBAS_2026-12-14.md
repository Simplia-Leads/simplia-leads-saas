# Reporte QA — Etiqueta única en el entorno de pruebas (Prodeseg Test, 2026-12-14)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-14 |
| Entorno | **Pruebas** (`fhbprhcqynsqfafceuxk`, `pruebas.simplialeads.com`, flujos « - Entorno Pruebas» en `n8n-padre`) |
| Negocio | Prodeseg Test (`chatwoot-test3`), objetivo **reuniones** |
| Arnés | `scripts/qa/widget-multi-business-suite.mjs --business=prodtest --env=pruebas --confirm-cost --bandeja-temporal --limpiar --max-turns=35 --only=S02,S03,S04,S05,S06,S08,S10` |
| Qué se probaba | La **etiqueta única** (fase 1 del anexo del plan del gran cambio), desplegada en pruebas el 2026-12-13 |
| Aprobación | Plantilla de costo presentada y «aprobado» del dueño para esta corrida |
| Evidencia cruda | corrida 1: [`qa-prodtest.json`](evidencia_etiqueta_unica_pruebas_2026-12-14/qa-prodtest.json) · corrida 2: [`qa-prodtest-corrida2.json`](evidencia_etiqueta_unica_pruebas_2026-12-14/qa-prodtest-corrida2.json) (correo y celular de prueba enmascarados: el repositorio es público) |

> Este documento cubre **tres corridas del mismo día**: la primera (§1-§3), que pasó la etiqueta única pero la pagó la clave del negocio; la segunda (§4), cortada en el primer turno al descubrir que la marca no llegaba al webhook; y la tercera (§5), la buena.

## 1. Resultado de la corrida 1

**Pasó: cada conversación terminó con una sola etiqueta.** 7 escenarios, 30 turnos, salida 0, sin ninguna bandera de fallo y sin citas creadas.

| Escenario | Qué hace | Etiqueta final |
|---|---|---|
| S02 | Pregunta concreta primero | `interesado` |
| S03 | Pide hablar con una persona | `tiene_dudas` |
| S04 | Consulta general | `solicita_informacion` |
| S05 | Consulta general | `solicita_informacion` |
| S06 | Consulta general | `solicita_informacion` |
| S08 | Consulta general | `solicita_informacion` |
| S10 | Pide hablar con una persona | `tiene_dudas` |

Ninguna conversación con dos etiquetas: la consulta a la base después de la corrida devolvió **0 filas** con más de una.

Comprobaciones alrededor de la corrida:

- Perfil rápido de espera aplicado solo en los flujos de pruebas y **restaurado al terminar** (`n8n_set_wait_seconds.mjs --perfil-normal --env=pruebas --apply`, verificado en citas y reuniones).
- Bandeja web temporal creada sin agentes y borrada al final.
- S03 y S10 derivaron de verdad: **2 avisos `sent`** (con `provider_message_id` de SES, motivo «El visitante solicitó atención de una persona del equipo.») y **2 asesores asignados**. En un negocio de prueba eso es lo correcto, y en pruebas el guardián de correo solo deja salir a `EMAIL_ALLOWED_RECIPIENTS` y con «[PRUEBAS]» en el asunto.

## 2. Hallazgo: la corrida la pagó la clave del negocio

**La clave de QA (`openai_api_key_qa`), que el dueño cargó ese mismo día, no se usó.** Los 30 turnos salieron de `openai_api_key_bot`.

Cómo se vio:

| Comprobación | Resultado |
|---|---|
| Conversaciones creadas | 7 (118 a 124) |
| Con marca `simplia_prueba` | **0** |
| Marca en el payload de `bot_event_deliveries` | **ausente** en los tres sitios donde podría venir |
| Huellas de las dos claves del negocio en pruebas | QA `cf675484`, bot `93a77945` (distintas); con marca → QA, sin marca → bot |

**Causa.** La clave de QA del 2026-12-13 estaba atada a la marca `simplia_prueba = silenciosa`, y esa marca existía para **callar los avisos** en un negocio real. Por eso el arnés solo la ponía en las suites `silentTest`:

```js
if (!suite.silentTest && !PREFLIGHT) return { headers, contactId: null };
```

`prodtest` no es `silentTest` —es un negocio de prueba, donde los avisos deben salir—, así que no se marcaba ningún contacto y `Resolve Business` caía en la clave del negocio. No fue un fallo del parche: hacía exactamente lo que se le pidió. El error fue de diseño, por hacer que una sola marca significara dos cosas.

**Decisión del dueño (2026-12-14):** «tanto los negocios de prueba como los de producción, las cosas que sean de QA deben cobrar el API key que está seteado en el campo de QA. Y si todavía no hay ningún valor en ese campo, debe de pedir obligatoriamente».

**Arreglo**, documentado en [`ENTORNO_DE_PRUEBAS.md`](../operacion/ENTORNO_DE_PRUEBAS.md) §14.8 y [`BATERIA_CONVERSACIONAL.md`](BATERIA_CONVERSACIONAL.md):

- marca nueva `qa`, que cobra la clave de QA **sin** silenciar; `silenciosa` sigue haciendo las dos cosas;
- el arnés marca toda corrida y **aborta si el negocio no tiene clave de QA cargada**, también en `--solo-preflight`;
- el visitante simulado usa esa misma clave, lo que desbloquea S01 y S09, que no corrieron aquí por falta de `QA_OPENAI_KEY` en el entorno;
- segundo parche de n8n, `scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs`;
- regresión en `tests/features/qaOpenAiKey.test.mjs`: falla si el arnés vuelve a marcar solo las suites silenciosas.

## 3. Lo que la corrida 1 no cubrió

- **S01 y S09**, los dos escenarios con visitante simulado. Con el arreglo de arriba ya no necesitan una variable de entorno: pagan la clave de QA del negocio.
- **Citas:** ninguna reserva llegó a guardarse, así que `scheduled_appointments` no se ejercitó. Hace falta una corrida con un escenario que agende, comprobando la fila (no basta con que el asistente diga «registrada»).
- **El objetivo `citas`:** Prodeseg Test es de reuniones. La etiqueta única en el flujo de citas sigue probada solo por el simulador.

## 4. Corrida 2: el primer mensaje de cada conversación lo pagaba el negocio

Con el arreglo de §2 ya desplegado, la corrida se **cortó sola en el turno 1** con el flag
`MARCA NO LLEGÓ AL WEBHOOK (null)`, que es justo lo que el guardián nuevo debía hacer.

**La causa, leída en la fila real de `bot_event_deliveries`** (conversación 125):

| Ruta en el payload | Valor |
|---|---|
| `conversation.meta.sender.custom_attributes` | `{"simplia_prueba":"qa"}` |
| `sender.custom_attributes` | `{"simplia_prueba":"qa"}` |
| `conversation.messages[0].sender.custom_attributes` | **null** |

La expresión del webhook leía **solo la tercera**, que en el PRIMER webhook de una conversación
nueva viene vacía. Comprobado de forma directa: con la expresión vieja, el primer mensaje
devolvía `['tok','7','']` y el segundo `['tok','7','qa']`; con la nueva, el primero ya devuelve
`['tok','7','qa']`.

**Alcance real del defecto:** no era solo de la marca `qa`. **El primer turno de cada
conversación lo pagaba la clave del negocio, también con `silenciosa`** — es decir, desde que
existe el enrutado por marca. Arreglado con el tercer parche,
`scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs`, que lee las tres rutas con respaldo en
cascada. El guardián del arnés ahora mira esas mismas tres rutas sobre la **primera** entrega de
la conversación, no sobre cualquiera.

## 5. Corrida 3: pasó

| Campo | Valor |
|---|---|
| Arnés | `--business=prodtest --env=pruebas --confirm-cost --bandeja-temporal --limpiar --max-turns=45` (los 9 escenarios, sin `--only`) |
| Resultado | salida 0, 45 turnos consumidos, «Limpieza: 9 contactos, bandeja 7» |

| Escenario | Qué hace | Etiqueta final | Notas |
|---|---|---|---|
| S01 | Bienvenida, nombre, pregunta, reserva | `gestion_humana` | el árbol deriva; ver abajo |
| S02 | Pregunta concreta primero | `interesado` | |
| S03 | Pide una persona y sigue respondiendo | `tiene_dudas` | |
| S04 | Respuestas sin sentido | `solicita_informacion` | |
| S05 | Fuera de tema | `solicita_informacion` | |
| S06 | Primer mensaje con todo, luego el nombre | `solicita_informacion` | |
| S08 | Deriva por respuestas sin sentido y una opción lo retoma | `solicita_informacion` | |
| S09 | Cambia de vehicular a médico durante los datos | `interesado` | cortado por `MAX_TURNS` |
| S10 | Preguntar por otro producto no cambia la ruta | — | **no corrió**: se agotaron los 45 turnos |

**Lo que queda probado:**

1. **La clave de QA paga toda la corrida.** Ninguno de los 8 escenarios que corrieron levantó
   `MARCA NO LLEGÓ AL WEBHOOK`. Como ese guardián mira la primera entrega de cada conversación,
   un solo turno cobrado al negocio habría cortado la corrida, igual que en §4.
2. **Una sola etiqueta, en los 8.** Nunca dos juntas, y el reparto por motivo es el diseñado:
   `tiene_dudas` cuando el cliente pide una persona (S03) y `gestion_humana` cuando la que deriva
   es una opción del árbol (S01, `handoffReason: configured_option`).
3. **Las derivaciones siguen saliendo** en un negocio de prueba, que es lo correcto: `qa` cobra la
   clave de QA sin silenciar nada.

**Hallazgo menor, no es regresión:** S01 repitió el mismo mensaje cuatro veces al final. Es el
`booking_unreachable` ya documentado — el estado trae `reopenCount: 2`, el tope de `resolveReentry`,
y en el árbol de Prodeseg Test la opción «Quiero asesoría» pasa al equipo, así que por esa rama no
hay agenda que alcanzar. El asistente no puede reabrir y responde siempre lo mismo. Existía antes
de este cambio; queda anotado para revisarlo con una conversación propia.

**Lo que sigue sin cubrirse:** `scheduled_appointments` (ninguna reserva llegó a guardarse en las
tres corridas), S10, y el objetivo `citas`. Para S10 y una reserva hace falta subir `--max-turns`
en la siguiente corrida, con su aprobación de costo.
