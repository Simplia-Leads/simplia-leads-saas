# Reporte QA — Etiqueta única en el entorno de pruebas (Prodeseg Test, 2026-12-14)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-14 |
| Entorno | **Pruebas** (`fhbprhcqynsqfafceuxk`, `pruebas.simplialeads.com`, flujos « - Entorno Pruebas» en `n8n-padre`) |
| Negocio | Prodeseg Test (`chatwoot-test3`), objetivo **reuniones** |
| Arnés | `scripts/qa/widget-multi-business-suite.mjs --business=prodtest --env=pruebas --confirm-cost --bandeja-temporal --limpiar --max-turns=35 --only=S02,S03,S04,S05,S06,S08,S10` |
| Qué se probaba | La **etiqueta única** (fase 1 del anexo del plan del gran cambio), desplegada en pruebas el 2026-12-13 |
| Aprobación | Plantilla de costo presentada y «aprobado» del dueño para esta corrida |
| Evidencia cruda | [`evidencia_etiqueta_unica_pruebas_2026-12-14/qa-prodtest.json`](evidencia_etiqueta_unica_pruebas_2026-12-14/qa-prodtest.json) |

## 1. Resultado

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

## 3. Lo que esta corrida no cubrió

- **S01 y S09**, los dos escenarios con visitante simulado. Con el arreglo de arriba ya no necesitan una variable de entorno: pagan la clave de QA del negocio.
- **Citas:** ninguna reserva llegó a guardarse, así que `scheduled_appointments` no se ejercitó. Hace falta una corrida con un escenario que agende, comprobando la fila (no basta con que el asistente diga «registrada»).
- **El objetivo `citas`:** Prodeseg Test es de reuniones. La etiqueta única en el flujo de citas sigue probada solo por el simulador.
