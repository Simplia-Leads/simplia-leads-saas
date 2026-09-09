# Cobros en el Chat — Servicios

**SL-PMO-016 · v1.0 · 8 de septiembre de 2026**

Documento de investigación y decisión. Analiza si SimpliaLeads debe permitir que el bot conversacional cobre al cliente final por cuenta del negocio, con qué alcance, con qué reglas, y qué cambiaría en el producto. Alcance de este documento: **servicios**. Productos se analiza en SL-PMO-017; recordatorios de pago en SL-PMO-018.

---

## 1. Resumen ejecutivo

### 1.1 La pregunta que se hizo, y la que había que hacerse

La pregunta original fue *"¿podemos hacer que el bot venda y cobre?"*. La respuesta corta es sí. Pero durante la investigación quedó claro que esa no es la pregunta que más valor tiene, y que responderla tal cual llevaría a construir el producto correcto por la razón equivocada.

**El valor real no es "ahora podemos vender". Es que aproximadamente 1 de cada 4 citas agendadas no se presenta, y hoy SimpliaLeads agrava ese problema en lugar de resolverlo.** El producto es muy eficaz llenando la agenda de un negocio, y el negocio descubre después que buena parte de esa agenda era aire. Un anticipo cambia eso de forma medida y documentada.

### 1.2 Los números

| Situación | Tasa de inasistencia |
|---|---|
| Promedio de la industria de servicios | ~23 % |
| Negocios que **no** cobran nada al agendar | 12 % – 18 % |
| Negocios que piden anticipo | **5 % – 7 %** |

El anticipo típico en la industria es del **25 % al 30 %** del valor del servicio. Las reducciones reportadas por sector van del 29 % al 70 %.

Lo importante para SimpliaLeads es que **este efecto se puede demostrar con datos que el producto ya tiene**: la tabla `scheduled_appointments` junto con los eventos `completed` / `no_show` que se registran desde el 25 de agosto de 2026 permiten medir el antes y el después por negocio, sin instrumentación nueva.

El argumento comercial deja de ser *"te vendemos un botón de pago"* y pasa a ser *"te devolvemos las citas que hoy se te caen, y te lo demostramos con tus propios números"*.

### 1.3 Veredicto

| Pregunta | Respuesta |
|---|---|
| ¿Es técnicamente posible? | **Sí**, sin bloqueantes técnicos. Las piezas principales ya existen en el repositorio. |
| ¿Aporta valor real al negocio? | **Sí**, pero por la reducción de inasistencias, no por "vender por chat". |
| ¿Debe ser un objetivo nuevo del bot? | **No.** Es un módulo que se activa sobre citas y reuniones. |
| ¿Hay bloqueantes no técnicos? | **Sí, dos**, y son serios: una duda regulatoria ecuatoriana sin resolver y una restricción legal de reembolsos. Sección 19. |
| ¿Se recomienda construirlo? | **Sí, con la secuencia de la sección 21** y resolviendo antes la consulta legal. |

### 1.4 Las cinco decisiones que estructuran el diseño

1. **Es un módulo, no un tercer objetivo.** El objetivo operativo (citas / reuniones) sigue siendo inmutable. El cobro es una compuerta que se inserta antes de confirmar.
2. **Se llama "Cobros"** de cara al cliente. No "Asistente de Ventas" (ese nombre ya está tomado por el módulo de configuración del bot) ni "Pagos" (colisiona con lo que el negocio le paga a Simplia).
3. **El estado "pagado" vive fuera del embudo.** El embudo no se toca. Razón técnica en la sección 13.5.
4. **La inteligencia artificial nunca aprueba un pago.** Extrae y puntúa; un administrador humano decide.
5. **Multi-país y multi-moneda desde el día uno**, porque habrá negocios fuera de Ecuador y readaptarlo después es más caro que hacerlo bien ahora.

---

## 2. Cómo leer este documento

Está escrito para ser leído por un equipo mixto: dirección, producto, tecnología y operaciones. No hace falta leerlo entero de corrido.

| Si eres… | Lee al menos |
|---|---|
| Dirección | Secciones 1, 3, 19, 20, 21 |
| Producto | 1, 4, 5, 6, 8, 13, 14, 15 |
| Tecnología | 5, 6, 7, 11, 12, 13, 16, 19 |
| Operaciones / soporte | 8, 9, 10, 14, 15, 20 |
| Legal / contabilidad | 3.4, 15, 16, 17, 19 |

**Convención de evidencia.** Este documento distingue tres calidades de afirmación y las marca siempre:

- **[VERIFICADO]** — comprobado contra fuente primaria (documentación oficial del proveedor, texto legal, código del propio repositorio).
- **[VENDOR]** — dato publicado por una empresa que se beneficia de la conclusión. Se cita con atribución y no se usa como base de ninguna decisión.
- **[NO VERIFICADO]** — no se pudo confirmar. Se dice qué se intentó, qué impacto tiene si sale mal y quién puede resolverlo. La sección 19 los reúne todos.

---

## 3. El problema, en detalle

### 3.1 Qué hace hoy el producto

El bot conversacional de SimpliaLeads tiene dos objetivos operativos posibles, y son inmutables una vez elegidos:

- **`citas`** — el cliente agenda una visita a una sede física del negocio.
- **`reuniones`** — el cliente agenda una reunión remota, con evento de Google Calendar y enlace de Meet.

Ambos terminan igual: el cliente confirma, se crea la cita, se etiqueta la conversación como `cita_agendada` y el negocio la ve en su tablero. **En ningún punto del recorrido existe un momento en el que el cliente le pague algo al negocio.**

### 3.2 Por qué eso es un problema y no solo una función faltante

El caso que originó esta investigación es concreto: un despacho de abogados que no agenda una reunión hasta que el cliente deposita. Sin cobro, el bot le llena la agenda de reuniones que el abogado no cobra y a las que la mitad no se presenta.

Ese patrón no es exclusivo de servicios legales. Aplica a consultas médicas y odontológicas, sesiones de estética, clases y talleres con cupo, asesorías, peritajes, servicios a domicilio, y cualquier servicio donde el costo de una inasistencia lo absorbe el proveedor.

**El producto es bueno en la mitad fácil del problema (conseguir que alguien agende) y hoy no participa en la mitad cara (conseguir que alguien aparezca).**

### 3.3 Evidencia sobre inasistencias

**[VERIFICADO — agregados de industria]** La tasa media de inasistencia en negocios de servicios ronda el 23 %. Los negocios que no cobran nada al momento de agendar reportan entre 12 % y 18 %; los que exigen anticipo, entre 5 % y 7 %. El monto habitual de anticipo se sitúa entre el 25 % y el 30 % del valor del servicio.

**[VERIFICADO — estudio clínico revisado por pares]** Un estudio de mejora de calidad en una clínica de heridas y quemaduras redujo la inasistencia pediátrica del 15,75 % al 9,41 % en un año, y la de adultos del 1,44 % al 0,32 %. Importante: **ese resultado se logró con protocolos de llamada personal, no con anticipos.** Se cita para dar contexto honesto: los recordatorios también funcionan, y SimpliaLeads ya los tiene vía el módulo de Campañas. El anticipo es aditivo, no sustituto.

**[VENDOR]** Diversos proveedores de software de agendamiento reportan reducciones del 29 % al 70 %, y una plataforma afirma un aumento del 32 % en citas efectivas equivalente a unos USD 1.000 mensuales adicionales por profesional. Se registran por completitud; **no se usan para dimensionar el negocio**, porque el proveedor que los publica vende exactamente esa función.

### 3.4 Evidencia sobre fricción en el cobro

Esto importa porque define las reglas de negocio, no solo la expectativa.

**[VERIFICADO — Baymard Institute, agregado de 49 estudios entre 2006 y 2023, más pruebas de usabilidad propias con protocolo de pensamiento en voz alta]** El abandono medio documentado en carritos es del **70,19 %**. Las causas declaradas, en orden:

| Causa de abandono | % |
|---|---|
| Costos extra demasiado altos (envío, impuestos) | 48 % |
| Obligar a crear una cuenta | 26 % |
| Proceso de pago demasiado largo o complicado | 22 % |
| Desconfianza en la seguridad del pago | 18 % |
| No se muestra el costo total por adelantado | 17 % |

**Y el dato que hay que tener presente para no prometer de más: aproximadamente el 42,5 % de los abandonos son "solo estaba mirando" y son inevitables.** Ninguna mejora de producto los recupera. Eso pone un techo real a cualquier proyección.

La lectura útil de Baymard para este proyecto es que **las cuatro primeras causas son precisamente las fricciones que una conversación elimina**: en un chat no hay costos sorpresa (el bot dice el total), no hay que crear cuenta, no hay formulario de ocho campos, y el pago ocurre en un canal que el cliente ya usa. Ese es un argumento más sólido que cualquier tasa de recuperación publicada por un proveedor.

De ahí salen dos reglas de negocio que el diseño respeta como innegociables (RN-03 y RN-21, sección 9): **mostrar el total completo antes de pedir pagar**, y **no pedir datos de facturación hasta después de que el pago esté confirmado**.

### 3.5 Dónde la venta conversacional no funciona

Sería deshonesto presentar solo el lado favorable.

**[VERIFICADO — Contentsquare, encuesta a 2.000 consumidores en Estados Unidos y Francia, publicada el 2 de septiembre de 2026]** Cuando una recomendación asistida por inteligencia artificial va seguida de una experiencia decepcionante, solo el **3 % completa la compra**, el **23 % se va a un competidor** y el 16 % abandona por completo.

**[VERIFICADO — Forbes, 2023]** El 30 % de los clientes, tras una mala experiencia con un bot, lleva su compra a otra marca, la abandona, o se lo cuenta a conocidos.

**[VERIFICADO — Akeneo, 1.000 consumidores]** Solo el 45 % declara algún nivel de confianza en recomendaciones y bots asistidos por inteligencia artificial.

**[VERIFICADO — literatura académica revisada por pares]** Un estudio en *Journal of Business Research* (2026) sobre fallos de bots en posventa encontró que las deficiencias de competencia **aumentan directamente las quejas a terceros**, mediadas por una percepción de hipocresía corporativa. Y dos trabajos independientes (*Humanities and Social Sciences Communications*, 2024; *Acta Psychologica*, 2025) coinciden en que **lo único que mitiga de forma fiable el fallo de un bot es que el cliente perciba que hay un humano disponible**.

Tres consecuencias directas para este diseño:

1. **Vender eleva el costo del error.** Un bot que responde mal una pregunta molesta; un bot que cobra mal quema al cliente y expone al negocio.
2. **La salida humana debe estar siempre armada.** La casilla `agente` que ya existe en el producto, y que silencia al bot para ese contacto, es exactamente esa palanca, y el módulo de Cobros debe respetarla en todo momento.
3. **Nunca bloquear la conversación.** Se desarrolla en la sección 5.6.

---

## 4. Alternativas de arquitectura evaluadas

Se evaluaron cuatro formas de meter el cobro en el producto. Se descartaron tres.

### 4.1 Alternativa A — Tercer objetivo operativo `ventas` · DESCARTADA

Añadir un tercer valor al objetivo, al mismo nivel que `citas` y `reuniones`.

**Por qué se descartó.** El objetivo se expresa hoy en el compilador de prompts como un booleano `isAppointments`, y ese booleano carga toda la generación. Un tercer valor lo rompe en aproximadamente veinte puntos, entre ellos:

| Punto que se rompe | Archivo |
|---|---|
| Rama principal del compilador y sus 14 bifurcaciones internas | `supabase/functions/onboarding-bre-api/index.ts:4232` |
| Clasificador de plantillas a etapa | `supabase/functions/_shared/bre-matcher.ts:125` |
| Construcción de la configuración del clasificador | `supabase/functions/_shared/bre-matcher.ts:291` |
| Bloque del árbol de preguntas filtro | `supabase/functions/_shared/qualifying-tree.ts:473` |
| Guardas de navegación del asistente de configuración | `src/features/onboarding-bre/ui/OnboardingBreRoute.tsx:3615` |
| Mapa de webhooks del bot | `supabase/functions/onboarding-bre-api/index.ts:6593` |

Además exigiría un tercer texto de prompt compilado de unas 400 líneas literales, unas 55 plantillas nuevas, y **un tercer flujo de n8n de unos 160 nodos**. Los dos flujos actuales ya divergen entre sí de forma peligrosa: el mismo nodo `EXTRACT_CONFIRMATION_TEMPLATE` devuelve una estructura plana en `citas` y anidada bajo `.output` en `reuniones`. Un tercero triplica el costo de cada corrección futura sobre la parte más frágil del sistema.

**Y sobre todo: es innecesario.** El pago no cambia *qué* agenda el bot, solo *cuándo* se le permite confirmar. Es ortogonal al objetivo.

### 4.2 Alternativa B — Producto separado · DESCARTADA

Un módulo de cobros independiente, sin relación con el bot, donde el negocio genera links a mano.

**Por qué se descartó.** No resuelve el problema. El valor está en que el cobro ocurra *dentro* de la conversación, en el momento en que el cliente ya dijo que sí. Un link generado a mano y enviado aparte es lo que el negocio ya puede hacer hoy sin nosotros.

### 4.3 Alternativa C — Pasarela propia de SimpliaLeads · DESCARTADA

Que Simplia sea el comercio ante la pasarela, cobre por cuenta de sus clientes y les liquide después.

**Por qué se descartó, y es la más importante de las tres.** Convierte a Simplia en custodio de fondos de terceros, lo que casi con certeza activa requisitos de licencia como entidad de servicios de pago, obligaciones de prevención de lavado, y responsabilidad directa sobre contracargos y disputas. Es un negocio distinto al que Simplia opera, con un perfil de riesgo distinto. Además, **ninguna pasarela ecuatoriana ofrece hoy onboarding programático de sub-comercios** que lo haría viable: el modelo de split de Kushki está en beta y se habilita manualmente.

### 4.4 Alternativa D — Módulo de pago sobre los objetivos existentes · ELEGIDA

Una compuerta opcional que se activa por negocio y se inserta antes del paso de confirmación, funcionando igual para `citas` y para `reuniones`. Las credenciales de la pasarela son del negocio; **Simplia nunca toca el dinero**.

**Por qué gana.**

- El caso real que originó todo esto (el despacho de abogados) es literalmente `reuniones` más una compuerta de pago. No hace falta inventar un objetivo.
- Un negocio sin cobros activos no ve absolutamente ningún cambio. Eso es verificable y se verifica (sección 13.1).
- El motor que se construye lo reutilizan después productos (SL-PMO-017) y recordatorios (SL-PMO-018). Empezar por servicios no es trabajo desechable.
- Simplia queda como intermediario técnico, no como procesador de pagos, que es la posición defendible.

---

## 5. Diseño funcional

### 5.1 Dónde se inserta el cobro

Hoy el recorrido termina así:

```
… → el cliente confirma → se crea la cita → se etiqueta cita_agendada → correos
```

Con cobros activos pasa a ser:

```
… → el cliente confirma
     → se calcula el monto
     → se reserva el cupo (estado pending_payment)
     → se ofrece método de pago
     → se emiten los datos o el link
     → [ESPERA]
         ├─ pago confirmado  → se libera la cita → se etiqueta → correos → comprobante
         ├─ pago rechazado   → se libera el cupo → la conversación continúa
         └─ plazo vencido    → se libera el cupo → la conversación continúa
```

**El cupo se reserva antes de cobrar, no después.** Si no, dos clientes pagan el mismo horario y el negocio tiene que devolverle el dinero a uno. Detalle técnico en 11.6.

### 5.2 Los métodos de cobro y la simplificación que los ordena

Se soportan cinco métodos. Pero **no hay cinco máquinas de estado: hay una sola, con dos disparadores distintos**. Ésta es la observación que ordena todo el diseño.

| Método | Confirmación | Quién fija el monto | ¿Existen pago parcial o cuenta equivocada? |
|---|---|---|---|
| Transferencia con comprobante | Revisión humana | Lo declara el cliente | **Sí, todos** |
| Link manual (pegado por el negocio) | Revisión humana | Lo declara el cliente | Sí |
| PayPhone Link | Webhook | Lo fija el link | **No, por construcción** |
| Kushki Link | Webhook | Lo fija el link | No |
| **Datafast** | Webhook **+ consulta de estado** | Lo fija el link | No |
| DeUna | Sin API pública; solo vía agregador. Ver 5.10 | — | — |

**Conclusión operativa: los links de pago eliminan de raíz los casos de pago parcial, monto incorrecto y cuenta destino equivocada.** El precio que se paga a cambio es depender de un webhook, con todo lo que eso implica (sección 8.4).

### 5.3 La capa de adaptadores

Cada método se implementa como un adaptador que cumple un contrato común:

```ts
interface PaymentProviderAdapter {
  id: "bank_transfer" | "payphone_link" | "kushki_link"
     | "datafast_link" | "deuna_link" | "manual_link";

  confirmationMode: "webhook" | "human_review";
  amountAuthority:  "provider" | "declared";

  createCharge?(ctx): Promise<{ payUrl; providerReference; expiresAt }>;
  verifyWebhook?(req, secret): Promise<VerifiedEvent | null>;
  reconcile?(ctx): Promise<ProviderStatus>;
}
```

**`reconcile` es opcional a propósito, y eso no es un descuido.** PayPhone **no tiene** endpoint de consulta de estado para links de pago; Kushki sí. Esa asimetría tiene que estar expresada en el tipo, con un comentario que explique por qué, o alguien la "arreglará" dentro de seis meses y romperá algo.

Las credenciales de pasarela van al almacén cifrado por organización, nunca a una tabla de configuración. Los datos bancarios sí van en la tabla: se le envían al cliente por chat, así que no son secretos en el mismo sentido.

### 5.4 Cómo se calcula el monto

Tres modos, configurables por negocio:

1. **Monto fijo** — el mismo anticipo para todo. El más simple y el que se recomienda para empezar.
2. **Porcentaje del servicio** — requiere que el servicio tenga precio en el catálogo. Es el modo que corresponde al 25–30 % de anticipo que usa la industria.
3. **Precio del catálogo** — se cobra el total de la ficha seleccionada. Para servicios de pago completo por adelantado.

Si el árbol de preguntas filtro o el catálogo no permitieron determinar un servicio concreto — o determinaron más de uno, porque el cliente mencionó dos servicios en el mismo mensaje — **se cae al monto fijo, nunca se adivina cuál de los dos cobrar.** Es la misma regla que ya rige en el árbol de preguntas: un número inexistente es sin coincidencia, no una opción inventada.

**Regla de moneda cuando el modo es "precio del catálogo": manda la moneda de la ficha, no la de la organización.** Cada ficha de catálogo tiene su propia moneda (`bre.catalog_items.price_currency`), y puede no coincidir con la moneda por defecto de la configuración de cobros — por ejemplo, un negocio con default en USD que tiene un servicio cotizado en otra moneda por acuerdo con un proveedor. La ficha es la fuente de verdad del precio, así que su moneda viaja con él. En los modos "monto fijo" y "porcentaje", manda la moneda de la configuración de cobros, porque ahí no hay ficha de la que heredarla.

**Nunca se le pide al cliente que diga cuánto va a pagar**: eso abre el caso de monto declarado en un método que no lo necesita.

### 5.5 Qué le dice el bot al cliente

Diez plantillas nuevas, todas editables por el negocio como las actuales, y **emitidas solo si el negocio tiene cobros activos**. Esa ausencia es lo que mantiene el prompt de los demás negocios byte a byte idéntico al de hoy.

| Plantilla | Cuándo |
|---|---|
| `PLANTILLA_PAGO_METODO` | Ofrecer las opciones disponibles |
| `PLANTILLA_PAGO_DATOS_TRANSFERENCIA` | Enviar los datos bancarios |
| `PLANTILLA_PAGO_LINK` | Enviar el link de pago |
| `PLANTILLA_PAGO_COMPROBANTE_RECIBIDO` | Acusar recibo de la imagen |
| `PLANTILLA_PAGO_COMPROBANTE_ILEGIBLE` | Pedir una foto mejor |
| `PLANTILLA_PAGO_EN_REVISION` | Avisar que lo está revisando una persona |
| `PLANTILLA_PAGO_CONFIRMADO` | Confirmar y liberar la cita |
| `PLANTILLA_PAGO_PARCIAL` | Falta saldo |
| `PLANTILLA_PAGO_RECHAZADO` | No procede, con motivo |
| `PLANTILLA_PAGO_EXPIRADO` | Venció el plazo, se liberó el cupo |
| `PLANTILLA_PAGO_RECORDATORIO` | Recordatorio programado |

### 5.6 Comportamiento del bot mientras espera el pago

**Compuerta blanda, nunca bloqueo duro.** El bot sigue respondiendo todo lo que el cliente pregunte. Lo único que no hace es avanzar a confirmar y agendar hasta que el pago esté aprobado, y cierra cada turno recordando lo que queda pendiente.

Hay dos razones, y ninguna es estética:

1. **Histórica.** Este producto ya implementó una compuerta dura con salida inalcanzable —la pregunta filtro bloqueante— y dejó conversaciones colgadas indefinidamente. Está documentado en `N8N_WORKFLOW.md` §47 y §48. No se repite esa clase de error.
2. **Comercial.** Un cliente que pregunta "¿aceptan Diners?" o "¿puedo pagar mañana?" mientras está por pagar está haciendo una pregunta que salva la venta. Un bot mudo la pierde.

**Si el cliente cambia de servicio a mitad del pago**, se cancela la intención abierta, se libera el cupo y **se recorre el árbol de preguntas filtro desde la primera pregunta**, exactamente como ya se hace para un segundo agendamiento en la misma conversación. Eso ya es comportamiento establecido del producto, no una regla nueva.

### 5.7 La verificación del comprobante

Cuando el cliente sube la foto de una transferencia, ocurren tres cosas en orden, y el orden importa:

**Paso 1 — Extracción (la hace un modelo con visión).** Devuelve un objeto estructurado:

```json
{
  "monto": 150.00,
  "moneda": "USD",
  "fecha_pago": "2026-09-08",
  "banco_origen": "Pichincha",
  "cuenta_destino_ultimos4": "4821",
  "numero_comprobante": "998877",
  "confianza": 0.91
}
```

**Paso 2 — Verificaciones deterministas (no las hace la inteligencia artificial).** Código, no modelo:

| Verificación | Qué corta |
|---|---|
| ¿El monto coincide con el esperado? | Pago parcial o de más |
| ¿La cuenta destino es una del negocio? | Comprobante de un pago a otra persona |
| ¿El número de comprobante ya se usó antes? | **Reenvío del mismo comprobante** |
| ¿La fecha es coherente con la intención? | Comprobante viejo reciclado |
| ¿La moneda coincide? | Pago en otra divisa |

**Paso 3 — Decisión. Dos caminos distintos, y aquí es donde la versión anterior de este documento era ambigua.**

No todo pasa por un humano de la misma forma. Las verificaciones del paso 2 se dividen en dos clases:

| Clase | Verificaciones que caen aquí | Qué pasa | Quién decide |
|---|---|---|---|
| **Inequívocas** — no hay ambigüedad posible | Cuenta destino ajena al negocio · moneda distinta a la esperada · número de comprobante repetido | **Rechazo automático e inmediato**, con el motivo dicho al cliente en el momento | Sistema |
| **Ambiguas** — requieren criterio comercial | Monto distinto al esperado (falta o sobra) · fecha extraña · cualquier caso donde el negocio podría querer aceptarlo igual | Va a la cola de revisión | Humano |

**Por qué está bien que el sistema rechace solo, sin romper RN-02.** RN-02 dice que la inteligencia artificial nunca *aprueba* un pago — pero rechazar algo inequívocamente mal no es aprobar nada, es lo contrario. Decirle a un cliente "esa cuenta no es la nuestra" no arriesga darle un servicio gratis; **solo la aprobación necesita el criterio de una persona.** Hacerlo así además evita que el negocio tenga que revisar a mano algo que no admite dos lecturas, y le da al cliente una respuesta en segundos en vez de dejarlo esperando sin saber qué pasó.

**Lo ambiguo sí espera a un humano**, porque ahí sí hace falta criterio: un pago de menos puede ser un error del cliente, o el negocio puede decidir aceptarlo como adelanto igual. Eso no lo puede decidir ni el sistema ni la IA.

**Por qué la inteligencia artificial nunca aprueba, ni siquiera cuando está segura.** Los comprobantes de transferencia se falsifican con generadores públicos que existen y son gratuitos, y el fraude está documentado en prensa ecuatoriana con casos de septiembre de 2026. Un modelo con visión lee lo que hay en la imagen; no puede saber si esa imagen corresponde a una transferencia que ocurrió. **Confundir "extraer bien" con "verificar" es el error de diseño más caro posible en este módulo.** Nótese que esto es distinto del rechazo automático de arriba: rechazar por cuenta ajena es una comparación de dos cadenas de texto, no un juicio sobre si el pago es legítimo.

El índice único sobre el número de comprobante es, de todos los controles, el que mejor relación costo-beneficio tiene: no cuesta nada y corta el fraude más frecuente, que es reenviar el mismo comprobante en varias conversaciones.

### 5.7-bis Qué le dice el bot al cliente en cada caso, con el texto real

Esto no estaba escrito en detalle y hace falta, porque la diferencia entre un mensaje genérico y uno que guía de verdad es la diferencia entre que el cliente mande un comprobante válido al segundo intento o al décimo.

**Foto que no es un comprobante en absoluto (comida, captura random, sticker) — confianza y campos vacíos:**

> "Esa imagen no parece ser un comprobante de pago. Para que podamos verificarlo, por favor abre la app de tu banco, busca la transacción y usa la opción **Compartir** o **Enviar comprobante** — así nos llega el comprobante oficial, no una captura de pantalla."

**Foto borrosa o cortada, pero sí parece un intento de comprobante:**

> "La imagen no se ve completa o está borrosa y no logramos leer los datos. ¿Puedes volver a enviarla con más luz, o compartir el comprobante directamente desde la app de tu banco?"

**Al segundo intento fallido (de cualquiera de los dos casos), se activa el traspaso a humano:**

> "Vamos a pasar tu caso a una persona del equipo para que te ayude directamente con el comprobante. En un momento te contactan."
> → se marca la casilla `agente`, la conversación queda visible en la pestaña Cobros como "por revisar", y el bot deja de insistir.

**Rechazo automático por cuenta destino incorrecta:**

> "El comprobante que enviaste corresponde a una cuenta distinta a la nuestra. Verifica los datos que te compartimos anteriormente e inténtalo de nuevo, o contáctanos si tienes dudas."

**Pago parcial, en revisión — dice el monto exacto que falta:**

> "Recibimos tu pago de $[monto_detectado]. El total es $[monto_esperado], así que quedan $[diferencia] pendientes. Un miembro del equipo va a confirmar contigo cómo completarlo."

**Este último es el que responde directo la pregunta de si se notifica cuánto falta: sí, con el monto exacto, no con un "tu pago es incorrecto" genérico.**

### 5.8 Por qué en Ecuador la revisión humana no es una preferencia

**[VERIFICADO]** México tiene el CEP de Banxico y la clave de rastreo: un tercero puede verificar de forma independiente que una transferencia SPEI ocurrió, y hay APIs comerciales que lo hacen.

**Ecuador no tiene equivalente.** El Banco Central opera el Sistema de Pagos Interbancarios en **tres ciclos diarios por lotes** (09:00, 13:00 y 16:45) y no expone ningún portal de consulta pública. No existe forma de que un tercero confirme que una transferencia ocurrió.

**Conclusión: la revisión humana no es una decisión de diseño que se pueda optimizar. Hoy, en Ecuador, es la única opción física.** Todos los controles que recomienda la prensa especializada son del lado del cobrador (revisar la propia aplicación bancaria, el correo automático del banco), nunca del comprobante.

Esto además valida el flujo de comprobante que el producto ya implementa en su propio checkout.

### 5.9 El horizonte que cambia esto, y por qué importa ahora

**[VERIFICADO]** Ecuador está a unos tres meses de tener un riel de pagos instantáneos equivalente al Pix brasileño. La Resolución JPRM-2024-029-M establece un sistema 24/7, con códigos QR interoperables y llaves de pago, tope de **USD 470** por transacción, y **estándar de mensajería obligatorio para el 30 de noviembre de 2026**.

**Implicación estratégica: no conviene sobre-invertir en infraestructura de reconocimiento óptico de comprobantes que un riel de 2027 vuelve innecesaria para buena parte de los casos.** Esto no cambia el diseño, porque la arquitectura de adaptadores absorbe un riel nuevo como un adaptador más, pero sí cambia la prioridad: la verificación por visión debe construirse bien pero sin sobre-ingeniería, y el esfuerzo debe concentrarse en la máquina de estados y la cola de revisión, que sirven igual con cualquier riel.

### 5.10 Cuadro comparativo de pasarelas (investigación cerrada 2026-09-08)

Se investigaron a fondo las pasarelas relevantes. **Este cuadro corrige dos afirmaciones de la primera versión de este documento.**

| | PayPhone | Kushki | **Datafast** | Link manual |
|---|---|---|---|---|
| Plataforma | Propia | Propia | **OPPWA (ACI Worldwide)** | — |
| API de link o checkout | Sí | Sí | **Sí** | — |
| **Consulta de estado** | **NO** | Sí | **SÍ** | — |
| Firma en el webhook | **NO** | Sí | Sí (`notificationUrl`) | — |
| **Reembolso por API** | Solo mismo día hasta 20:00, **solo total** | Sí, **parciales en crédito**, 90-120 días | **Sí** (`paymentType: "RF"`) | — |
| **Tokenización** | Sí (`cardToken`) | Sí | **Sí** (`createRegistration=true`) | — |
| **¿Token desde flujo alojado?** | **NO** | **NO**, exige embebido | **SÍ** | — |
| Gestiona el calendario recurrente | No | **Sí** | No | — |
| Onboarding de plataforma | No | Beta, manual | No | — |
| Países | EC | EC, CO, PE, CL, MX | EC | — |

**Datafast, en detalle [VERIFICADO contra su portal de desarrolladores]:**

```
Crear checkout:   POST https://oppwa.com/v1/checkouts          (pruebas: test.oppwa.com)
Consultar estado: GET  https://oppwa.com/v1/checkouts/{id}/payment?entityId=...
Cargo con token:  POST https://oppwa.com/v1/registrations/{registrationId}/payments
Autenticacion:    Authorization: Bearer <token>   +   entityId
Credenciales del comercio: Bearer token, entityId, MID, TID, parametro de riesgo
Parametros:       amount, currency, paymentType ("DB" compra / "RF" reembolso),
                  merchantTransactionId, notificationUrl,
                  customParameters[SHOPPER_MID] / [SHOPPER_TID] / [SHOPPER_PSERV]
```

**Conclusión que cambia la recomendación: Datafast es superior a PayPhone en las dos cosas que más dolían.** Tiene **endpoint de consulta de estado**, así que un webhook perdido se puede reconciliar automáticamente y no solo a mano (elimina la parte más incómoda del caso 20), y tiene **reembolsos por API** sin la ventana de las 20:00.

Sigue siendo cierto que PayPhone ya tiene plumbing en el repositorio y su proxy anti-geobloqueo resuelto. Por eso la recomendación práctica es **implementar los dos**: PayPhone porque el camino está hecho, Datafast porque es técnicamente mejor.

> **[VERIFICADO EN VIVO el 9 de septiembre de 2026 — hueco cerrado]** Se desplegó una función de borde real y temporal en el proyecto de producción de Supabase, que llamó a `POST /api/Links` con credenciales de una aplicación de PayPhone en modo Prueba. **Resultado: HTTP 200 en 232 ms, PayPhone devolvió un link real.** La petición llegó sin ningún problema — **la API de Links NO sufre el geo-bloqueo que sí afecta al Botón de Pago.**
>
> **Consecuencia práctica: el proxy de PayPhone (`infra/payphone-proxy/`) NO hace falta para este módulo.** Es una asimetría real entre los dos productos de la misma pasarela — probablemente porque `/api/Links` no es el mismo servicio ni el mismo origen de validación que `Prepare`/`Confirm`. Esto simplifica la Fase 3: la función de borde llama a PayPhone directo, sin capa intermedia.

**DeUna: se resolvió la ambigüedad de nombres, y el resultado es que hoy no hay adaptador que construir.** `deuna.ec`, la billetera de Banco Pichincha, **no tiene API pública**; el camino es a través de un agregador (Pagomedios). `deuna.com` / `api.deuna.io` es un orquestador de checkout distinto y ajeno, que no cubre Ecuador. **Un adaptador "DeUna" en v1 sería en realidad un adaptador de agregador**, que es una decisión distinta a integrar una pasarela y debe tomarse como tal.

---

## 6. Máquina de estados

### 6.1 Los estados

| Estado | Significado | ¿Terminal? |
|---|---|---|
| `draft` | Se calculó el monto, aún no se ofreció método | No |
| `awaiting_method` | El bot preguntó cómo quiere pagar | No |
| `awaiting_payment` | Se enviaron datos o link. El reloj corre | No |
| `proof_submitted` | Subió comprobante, la extracción ya corrió | No |
| `under_review` | En la cola del negocio, esperando decisión humana | No |
| `paid` | Confirmado. Se libera la cita | **Sí** |
| `partially_paid` | Pagó de menos. Requiere decisión humana | No, ver 6.3 |
| `rejected` | El negocio lo rechazó, con motivo | **Sí** |
| `expired` | Venció el plazo sin pago | **Sí** |
| `canceled` | El cliente desistió o cambió de servicio | **Sí** |
| `refunded` | Se devolvió el dinero | **Sí** |

### 6.2 Transiciones válidas

```
draft ──────────► awaiting_method ──────► awaiting_payment
                                                 │
                    ┌────────────────────────────┼──────────────────┐
                    │ (webhook)                  │ (humano)         │
                    ▼                            ▼                  ▼
                  paid                    proof_submitted        expired
                    │                            │                  │
                    │                            ▼                  │
                    │                      under_review             │
                    │                     ┌──────┼──────┐           │
                    │                     ▼      ▼      ▼           │
                    │                   paid  partial rejected      │
                    │                            │                  │
                    │                            ▼                  │
                    │                   (nuevo cobro por el saldo)  │
                    ▼                                               ▼
                refunded                          (cupo liberado, sigue el chat)

En cualquier momento antes de paid:  ──►  canceled
```

Toda transición no listada es inválida y se rechaza con error explícito. **Las transiciones se registran en una tabla de auditoría de solo inserción**, con quién o qué las causó. Sin eso, una disputa con un cliente no se puede resolver.

### 6.3 Por qué `partially_paid` no es terminal

Un pago parcial no es un final: es una situación que exige que alguien decida. El negocio puede aceptarlo como suficiente y liberar la cita, generar un cobro por el saldo, o rechazarlo y devolver.

Modelarlo como terminal obligaría a inventar un estado nuevo para cada salida. Modelarlo como pendiente de decisión refleja la realidad y deja la cola de revisión como el único lugar donde se resuelve.

**Regla que faltaba precisar: los comprobantes se acumulan sobre la misma intención, no se abre una nueva por cada uno.** Si el cliente manda un comprobante parcial y después manda uno segundo por la diferencia, el segundo se registra como otro `lead_payment_proof` contra la **misma** `lead_payment_intent`, y el monto confirmado es la suma de los comprobantes aceptados. Cuando esa suma alcanza o supera lo esperado, un humano puede marcarla `paid`. Abrir una intención nueva por cada comprobante obligaría a reconciliar dos filas separadas para un solo cobro, y complicaría sin necesidad algo que ya tiene dónde vivir.

**Regla que tampoco estaba explícita: una intención en revisión (`under_review` o `proof_submitted`) NUNCA se expira automáticamente, aunque se cumpla la ventana de pago o se venza el plazo de revisión del negocio.** El plazo de revisión (24 h hábiles por defecto) dispara una alerta por correo si se incumple, pero **no libera el cupo ni cancela nada solo**: el cliente ya mandó su comprobante y puede haber pagado de verdad, así que quitarle la reserva a mitad de la revisión sería peor que la demora. El cupo se queda retenido hasta que un humano decide, por lento que tarde en decidir.

### 6.4 Idempotencia

Es el modo de fallo característico de los pagos automatizados: **los sistemas automáticos reintentan de forma agresiva**, y sin protección se cobra dos veces.

Tres controles:

1. **Índice único** sobre `(organization_id, provider, provider_reference)`. Dos webhooks del mismo pago no crean dos filas.
2. **Clave de idempotencia** por intención, enviada a la pasarela donde el proveedor la soporte.
3. **Índice único de reclamo** en el motor de recordatorios, con `INSERT ... ON CONFLICT DO NOTHING`. Es el mismo mecanismo que ya garantiza entrega como máximo una vez en el módulo de Campañas: **la garantía la da el índice, no que haya una sola ejecución viva**.

Esto no es teórico en este sistema: el motor de n8n corre con política de reinicio automático y **sin guarda de idempotencia reejecuta el flujo desde el primer nodo tras una caída del worker**. Si ya había emitido el cobro, lo emite otra vez.

---

## 7. Tiempos, y por qué cada número

Todos configurables por negocio. Los valores por defecto están justificados, no elegidos al azar.

| Parámetro | Defecto | Rango | Por qué |
|---|---|---|---|
| Ventana de pago | **24 h** | 1–72 h | El parámetro `expireIn` de PayPhone se expresa en horas. 24 h encaja dentro de la ventana de servicio de WhatsApp, así que el último recordatorio todavía es gratuito |
| Recordatorios | **60 min y 360 min** | 0–3 | El primero mientras la intención sigue fresca; el segundo como último toque. **Nunca más de dos**: pasado ese punto deja de ser recordatorio y empieza a parecer acoso |
| Plazo de revisión del negocio | **24 h hábiles** | 4–72 h | Reutiliza el calculador de horas hábiles que ya existe para los acuerdos de nivel de servicio de soporte |
| Escalamiento por plazo vencido | correo a las direcciones de notificación | — | Ya están configuradas en el onboarding, no hace falta mecanismo nuevo |
| Reserva del cupo | = ventana de pago | — | Si la reserva durase menos que la ventana, el cliente podría pagar y no tener cupo |
| Zona horaria del plazo | `business_timezone` del negocio | — | La misma que ya gobierna la agenda. Al cliente se le muestra la hora convertida a la suya, igual que ya se hace en la confirmación de citas — nunca se calcula el vencimiento en la zona del cliente |

### 7.1 La regla dura de WhatsApp, y la decisión que la simplifica para v1

**[VERIFICADO]** WhatsApp abre una ventana de 24 horas cada vez que el cliente escribe. Dentro de ella el negocio responde libremente, con texto normal. Fuera de ella, solo con plantillas aprobadas por Meta.

**Y hay un cambio de precios relevante: desde el 1 de octubre de 2026 Meta cobra las plantillas de tipo utility incluso dentro de esa ventana**, que hasta ahora era gratuita.

**Decisión de alcance para v1: ningún mensaje automático de cobro sale fuera de la ventana de 24 h.** No se construye ni se envía ninguna plantilla aprobada por Meta en esta fase. Eso significa aceptar una consecuencia real a cambio de eliminar por completo la logística de aprobación (envío a revisión, espera, gestión de rechazo, y luego automatizarlo por cuenta de cada negocio — ver SL-PMO-018 §4-bis, que documenta esa vía para cuando se retome):

- **Los dos recordatorios de esta sección (1 h y 6 h) ya caían dentro de la ventana por diseño**, así que no cambian.
- **El aviso de vencimiento (7.2) ahora está condicionado a lo mismo**: si el plazo vence y todavía hay ventana abierta, se avisa con texto normal. Si la ventana ya se cerró, **no se envía nada automático**: la intención expira en silencio.
- **Si el cliente vuelve a escribir después**, la ventana se reabre y la conversación sigue con normalidad, mostrando el estado real del cobro (expirado, y puede iniciar uno nuevo).

**Consecuencia que hay que aceptar a ojos abiertos:** un cliente que se queda callado más de 24 h **no recibe ningún aviso de que su pago venció ni ningún recordatorio**, hasta que él mismo retome la conversación. Es la misma limitación que ya tiene hoy el motor de campañas de seguimiento fuera de su propia ventana, así que no es un estándar nuevo y más débil, es el mismo que el producto ya acepta en otro lado.

En Telegram y en el widget web **no existe ninguna ventana**, así que esta restricción no aplica: se puede escribir siempre. Esa distinción ya está resuelta en el producto (`src/domain/conversation/messaging.ts` marca `applies: false` para esos canales) y se reutiliza en lugar de escribir una condición nueva.

### 7.2 Qué pasa al vencer

Al expirar: se libera el cupo, y **si la ventana de 24 h sigue abierta**, se avisa al cliente con `PLANTILLA_PAGO_EXPIRADO`. **Si ya se cerró, no se avisa: la intención simplemente expira.** En ambos casos, **la conversación vuelve a la normalidad**. No es un final. El cliente puede pedir otra fecha y se genera una intención nueva, y si escribe de nuevo después de que la ventana se cerró, el bot le informa el estado real al retomar.

Diseñarlo como final sería perder un lead que sigue interesado por no haber pagado en seis horas.

---

## 8. Catálogo de casos de uso

Cincuenta y dos casos. Para cada uno: qué lo dispara, cómo responde el sistema, qué se guarda y quién decide. Los marcados **★** son los que más veces se olvidan en diseños de este tipo.

### 8.1 Flujo normal

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 1 | Paga completo por link | Webhook confirma, se libera la cita, se envían correos y comprobante | `paid`, evento de webhook | Automático |
| 2 | Paga completo por transferencia | Extracción, verificaciones, cola de revisión, aprobación, se libera | `under_review` → `paid` | Humano |
| 3 | Elige método y luego cambia | Se cancela la intención, se crea otra con el método nuevo | Ambas, encadenadas | Cliente |
| 4 | Pide más tiempo | Se extiende la ventana si el negocio lo permite; el cupo sigue reservado | Extensión auditada | Regla del negocio |

### 8.2 Problemas de monto

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 5 | Paga de menos | `partially_paid`. El bot informa el saldo, no libera la cita | Monto real y esperado | Humano |
| 6 | Paga de más | Va a revisión con alerta. **No se libera automáticamente**: puede ser error o intento de generar una devolución | Ambos montos | Humano |
| 7 | Paga en otra moneda | Se rechaza con motivo claro. No se convierte automáticamente | Moneda detectada | Humano |
| 8 ★ | Paga el monto de una cotización vieja | Las verificaciones lo detectan por monto y fecha. Revisión | Los dos montos | Humano |
| 9 | Discute el monto | El bot no negocia. Ofrece hablar con una persona y marca la casilla `agente` | Traspaso registrado | Humano |

### 8.3 Problemas del comprobante

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 10 | Comprobante ilegible | Plantilla de comprobante ilegible. **Dos intentos, luego a un humano.** Nunca bucle infinito | Cada intento | Sistema, luego humano |
| 11 | Manda una foto que no es un comprobante | Se detecta por baja confianza y campos vacíos. Se pide de nuevo, mismo límite de dos | La imagen y la extracción | Sistema |
| 12 ★ | **Reenvía un comprobante ya usado** | **El índice único lo rechaza.** Alerta al negocio. Es el fraude más común | El intento, marcado | Sistema, alerta a humano |
| 13 | Comprobante falsificado | La extracción no lo detecta. Las verificaciones sí, si el destino no coincide. Si no, lo ve el humano | Todo, para disputa | Humano |
| 14 | Comprobante a nombre de otra persona | Se acepta: pagar por un tercero es legítimo. Se registra la discrepancia | Titular declarado | Humano |
| 15 | Cuenta destino ajena al negocio | Rechazo con motivo. Puede ser estafa o error | Cuenta detectada | Sistema |
| 16 | Manda PDF en vez de imagen | Se acepta. El validador admite PNG, JPEG y PDF, igual que el flujo ya existente | El archivo | Sistema |
| 17 | Manda un audio explicando que pagó | El bot pide el comprobante. **No cuenta como pago** | La transcripción | Sistema |
| 18 | Manda el comprobante después de que expiró | Se acepta a revisión. **El dinero salió de verdad**: negarse crea un conflicto peor | Fuera de plazo, marcado | Humano |
| 19 ★ | Manda varios comprobantes de un solo pago | Se agrupan bajo la misma intención. No se suman automáticamente | Todos | Humano |

### 8.4 Problemas del proveedor de pago

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 20 ★ | **Webhook perdido** | El cobro queda colgado. **Por eso existe "Marcar como pagado" en el tablero.** En PayPhone no hay consulta de estado, así que no hay reintento automático posible | Sin evento | Humano, a la fuerza |
| 21 | Webhook duplicado | El índice único lo absorbe. Sin efecto | Un solo evento | Automático |
| 22 | Webhook fuera de orden | Se ordena por marca de tiempo del proveedor. Un estado terminal no se revierte por un evento anterior | Todos los eventos crudos | Automático |
| 23 | Webhook falso | Se verifica la firma donde el proveedor la ofrece. **PayPhone no firma sus webhooks**, así que se re-consulta contra el proveedor | Evento y resultado | Automático |
| 24 | La pasarela se cae al crear el link | No se crea la intención. El bot ofrece transferencia | El intento fallido | Sistema |
| 25 | La pasarela se cae después de emitir | El link sigue vivo. El webhook llegará tarde o no llegará: caso 20 | Intención abierta | Humano si hace falta |

### 8.4-bis El caso 20 en detalle: qué ve el cliente, y una mitigación real que corrige el diseño

**Qué experimenta el cliente mientras el cobro está colgado: nada distinto de lo normal, y ahí está el riesgo.** Él pagó de verdad. Vio la pantalla de éxito de PayPhone, quizás hasta le llegó un correo del propio PayPhone. **Desde su punto de vista, terminó.** El problema es enteramente interno: el aviso que debía decirle a SimpliaLeads "esto se pagó" no llegó, así que la intención sigue en `awaiting_payment` como si nada hubiera pasado.

**El riesgo concreto que eso crea, y que la versión anterior de este documento no resolvía: el motor de recordatorios de §7 no sabe que el cliente ya pagó, y podría enviarle un recordatorio pidiéndole pagar algo que ya pagó.** Es un mensaje molesto en el mejor caso, y una señal de que el sistema no funciona en el peor — justo cuando el cliente hizo todo bien.

**Mitigación: antes de enviar cualquier recordatorio automático, si el adaptador de la pasarela soporta consulta de estado, se consulta primero, en silencio, y solo se envía el recordatorio si de verdad sigue sin pagar.**

| Pasarela | ¿Se puede aplicar la mitigación? |
|---|---|
| **Datafast** | **Sí.** Tiene `GET /v1/checkouts/{id}/payment`. Se consulta antes de cada recordatorio (60 min y 6 h) y antes del aviso de vencimiento. Si ya está pagado, se cancela el recordatorio y se procesa como si el webhook hubiera llegado |
| **Kushki** | Sí, tiene consulta de estado, mismo tratamiento |
| **PayPhone** | **No se puede.** No tiene endpoint de consulta. **Éste es el riesgo que queda aceptado, no resuelto**, y es un argumento más a favor de priorizar Datafast sobre PayPhone para este módulo específico, más allá de que ya tenga el camino técnico hecho |
| Transferencia bancaria | No aplica: no hay pasarela que consultar, el estado lo decide un humano |

**Y el botón "Marcar como pagado" del tablero sigue siendo necesario incluso con esta mitigación** — cubre el caso en que ni el webhook ni la consulta de estado llegan a tiempo (ambos canales de la misma pasarela caídos a la vez), que es raro pero no imposible.
| 26 | Credencial revocada por el negocio | El método se desactiva solo. Los cobros vivos se honran | Cambio de estado del método | Sistema |
| 27 | La pasarela revoca la credencial | Igual, más alerta al negocio | Igual | Sistema |

### 8.5 Problemas de agenda

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 28 ★ | **Dos clientes al mismo cupo** | El primero lo reserva. El segundo recibe alternativas **antes** de pagar | Reserva con dueño | Automático |
| 29 ★ | Paga y el cupo ya no está | **No debería ocurrir** porque se reserva antes de cobrar. Si ocurre: se honra el pago, se ofrece reprogramar, se devuelve si el cliente no acepta | Incidente completo | Humano |
| 30 | Expira y libera un cupo que otro quería | El cupo vuelve a estar disponible sin intervención | Liberación auditada | Automático |
| 31 ★ | **El negocio cancela una cita ya pagada** | Se dispara devolución. **Ver 8.7: la ley da 15 días hábiles, PayPhone da hasta las 20:00 del mismo día** | Cancelación y devolución | Humano |
| 32 | El cliente cancela una cita ya pagada | Según la política de devolución del negocio, que se le mostró antes de pagar | Solicitud y decisión | Regla del negocio |
| 33 | Reprograma una cita ya pagada | El pago se mantiene, se mueve el cupo. No se cobra otra vez | Cambio auditado | Automático |

### 8.6 Problemas de conversación

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 34 | Desaparece tras recibir los datos | Recordatorios, luego expira | Cada recordatorio | Automático |
| 35 ★ | Se sale de la ventana de 24 h de WhatsApp | **v1: no se le escribe nada automático.** La intención expira en silencio; si el cliente vuelve a escribir, retoma con el estado real. Sin plantillas en esta fase. **En Telegram y web no aplica** | Intento y resultado | Automático |
| 36 | Cambia de servicio a mitad del pago | Se cancela, se libera el cupo, **se recorre el árbol de preguntas desde P1** | Ambas intenciones | Cliente |
| 37 | Pregunta cosas mientras paga | **El bot responde todo.** Compuerta blanda | Conversación normal | Automático |
| 38 ★ | Un humano toma la conversación a medio pago | La casilla `agente` silencia al bot. **El cobro sigue vivo**: el humano lo ve y lo cierra desde el tablero | Traspaso | Humano |
| 39 | Dice "ya pagué" sin comprobante | Se le pide. Si insiste, va a revisión con la declaración | La declaración | Humano |
| 40 | Pide factura antes de pagar | Se le explica que se emite al confirmar. Se le adelanta qué datos se le pedirán | La solicitud | Automático |
| 41 | Se niega a dar datos de facturación | Se emite consumidor final donde la ley lo permite | La negativa | Regla del país |
| 42 | Paga dos veces por error | Se detecta por monto y referencia. Alerta y devolución del duplicado | Ambos pagos | Humano |
| 43 | Vuelve semanas después | Intención vencida. Se crea una nueva con precio actualizado | Ambas | Automático |

### 8.7 Devoluciones

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 44 ★ | Devolución el mismo día antes de las 20:00 | Reverso por API de PayPhone. **Solo total, no parcial** | Reverso y respuesta | Humano |
| 45 ★ | **Devolución fuera de esa ventana** | **No hay camino por API.** Transferencia manual con registro. **Éste es el caso normal, no la excepción** | Obligación de devolver | Humano |
| 46 | Devolución parcial | **PayPhone no la soporta.** Kushki sí, en tarjeta de crédito. Si no, manual | Monto y método | Humano |
| 47 ★ | El negocio quiere dar saldo a favor | **Prohibido en Ecuador.** La ley obliga a devolver dinero. Multa mínima USD 120 | La solicitud, rechazada | Sistema |
| 48 | Devolución con la pasarela caída | Se encola como obligación pendiente. **No se marca devuelto hasta que se devolvió** | Estado pendiente | Humano |

### 8.8 Ciclo de vida y administración

| # | Caso | Comportamiento | Persiste | Decide |
|---|---|---|---|---|
| 49 ★ | **Desactivan Cobros con pagos en vuelo** | Sección 14.3. Resumen: se honra todo lo emitido, no se emiten nuevos | Motivo y alcance | Administrador |
| 50 ★ | El negocio baja de plan | Igual: se honra lo vivo, se bloquea lo nuevo. **Cobrar y no entregar es peor que cualquier bloqueo** | Cambio de plan | Sistema |
| 51 | Cambian la cuenta bancaria con cobros vivos | Los emitidos conservan la cuenta que se le mostró al cliente | Ambas cuentas | Sistema |
| 52 ★ | Eliminan el negocio con pagos en vuelo | Se advierte con el detalle. Al purgar se borran también las tablas de cobros y los comprobantes del almacenamiento | Registro de purga | Administrador |

---

## 9. Reglas de negocio

Numeradas para poder citarlas. Cada una con su porqué y qué pasa si se rompe.

### 9.1 Sobre el dinero

**RN-01 — Simplia nunca custodia fondos.** Las credenciales son del negocio y el dinero va directo a su cuenta.
*Por qué:* custodiar fondos de terceros activa requisitos de licencia y responsabilidad sobre contracargos.
*Si se rompe:* Simplia pasa a ser una entidad financiera sin licencia.

**RN-02 — La inteligencia artificial nunca aprueba un pago.** Extrae y puntúa; decide un humano con rol administrativo.
*Por qué:* los comprobantes se falsifican y un modelo con visión no puede verificar que la transferencia ocurrió.
*Si se rompe:* se aprueban pagos falsos y el negocio presta el servicio gratis.

**RN-03 — El total se muestra completo antes de pedir pagar.** Sin cargos que aparezcan después.
*Por qué:* es la primera causa de abandono, con 48 %.
*Si se rompe:* se pierde casi la mitad de los cobros en el último paso.

**RN-04 — Un pago confirmado nunca se revierte por un evento posterior de menor jerarquía.** Solo una devolución explícita cambia `paid`.

**RN-05 — Nunca se convierte moneda automáticamente.** Un pago en otra moneda va a revisión.
*Por qué:* la tasa de cambio es una decisión comercial del negocio, no del software.

### 9.2 Sobre el cupo

**RN-06 — El cupo se reserva antes de cobrar, nunca después.**
*Si se rompe:* dos clientes pagan el mismo horario y hay que devolverle a uno.

**RN-07 — La reserva dura al menos lo que la ventana de pago.**

**RN-08 — Al expirar o cancelar se libera el cupo automáticamente.**
*Por qué:* si no, un negocio con muchos abandonos ve su agenda bloqueada por citas fantasma.

**RN-09 — Una reserva vencida deja de contar sin necesidad de un proceso de limpieza.** La disponibilidad se calcula como capacidad menos reservas cuya expiración sigue en el futuro.
*Por qué:* es el diseño de Shopify, y significa que el sistema es correcto aunque el proceso de limpieza falle. El barrido es higiene, no corrección.

### 9.3 Sobre la conversación

**RN-10 — El bot nunca deja de responder por haber un cobro pendiente.** Compuerta blanda.

**RN-11 — Máximo dos intentos de comprobante ilegible, luego humano.**

**RN-12 — Máximo dos recordatorios.**
*Por qué:* más deja de ser recordatorio y empieza a parecer acoso, con costo reputacional y, en algunos países, legal.

**RN-13 — Ningún mensaje automático de cobro, sea recordatorio o aviso de vencimiento, sale fuera de la ventana de 24 h contada desde el último mensaje del cliente.** Solo aplica a WhatsApp. Fuera de esa ventana no se envía nada: no hay plantillas en v1. La intención simplemente expira en silencio.

**RN-14 — Expirar no cierra la conversación.**

**RN-15 — Si el cliente cambia de servicio, se recorre el árbol de preguntas desde la primera.**

**RN-16 — La casilla `agente` tiene prioridad sobre todo.** Si un humano tomó la conversación, el bot calla aunque haya un cobro pendiente.

### 9.4 Sobre la verificación

**RN-17 — Un número de comprobante no se acepta dos veces en la misma organización.**

**RN-18 — La cuenta destino debe ser una de las registradas por el negocio.**

**RN-19 — Todo cambio de estado queda auditado con su causante.**
*Si se rompe:* una disputa con un cliente no se puede resolver.

**RN-20 — Los webhooks se verifican por firma donde el proveedor la ofrezca; donde no, se re-consulta contra el proveedor.**

### 9.5 Sobre facturación y datos

**RN-21 — Los datos de facturación se piden después de confirmar el pago, jamás antes.**
*Por qué:* pedir datos por adelantado es la segunda causa de abandono, con 26 %.

**RN-22 — El emisor legal del documento es el negocio, nunca Simplia.**

**RN-23 — No se entrega saldo a favor en lugar de dinero cuando corresponde devolver.**
*Por qué:* está expresamente prohibido por la ley ecuatoriana de defensa del consumidor.

**RN-24 — Se guarda el mínimo dato necesario, por el tiempo mínimo necesario.**

### 9.6 Sobre el ciclo de vida

**RN-25 — Activar Cobros no es retroactivo.** Solo aplica a conversaciones con actividad posterior a la activación.
*Por qué:* es exactamente la guarda que el módulo de Campañas necesitó. Sin ella, encender la función mandó de golpe a seguimiento humano a todas las conversaciones dentro de la ventana.

**RN-26 — Desactivar Cobros nunca borra una obligación existente.**

**RN-27 — Bajar de plan o suspender la suscripción bloquea cobros nuevos pero honra los vivos.**
*Por qué:* cobrarle a un cliente final y no entregarle el servicio es peor que cualquier problema de facturación entre Simplia y el negocio.

---

## 10. Quién verifica qué, y por qué

Tres capas, y ninguna puede hacer el trabajo de otra.

| Capa | Qué hace | Qué **no** puede hacer |
|---|---|---|
| **Modelo con visión** | Leer la imagen y devolver campos estructurados con una confianza | Saber si la transferencia ocurrió de verdad |
| **Verificaciones deterministas** | Comparar contra lo esperado y contra el histórico. Código, no modelo | Juzgar un caso ambiguo |
| **Administrador del negocio** | Decidir: aprobar, parcial, rechazar | Escalar a cientos de casos por día sin ayuda de las dos capas anteriores |

### 10.1 Por qué el humano es del negocio y no de Simplia

Es el negocio quien conoce su propia cuenta bancaria, su relación con el cliente y su política comercial. Además, si Simplia aprobara pagos ajenos asumiría responsabilidad sobre decisiones económicas de terceros. **La responsabilidad sigue al dinero, y el dinero es del negocio.**

### 10.2 Por qué solo administradores

Los roles con permiso de aprobación son `company_owner`, `company_admin` y `project_admin`. El rol `operator` ve la cola pero no aprueba.

*Por qué:* el `operator` suele ser el mismo asesor que atiende la conversación y tiene incentivo directo a cerrar. Separar quien vende de quien aprueba el cobro es control interno básico. Los negocios pequeños donde el dueño es todo pueden trabajar igual, porque el dueño es `company_owner`.

**La restricción se aplica en la base de datos, no en la interfaz.** Esconder un botón no es un control: cualquiera con la consola del navegador lo evade.

### 10.3 La auto-aprobación, y por qué queda documentada pero desactivada

Es tentador auto-aprobar cuando las tres verificaciones deterministas pasan. El diseño lo contempla como opción por negocio, **desactivada por defecto**, y con las tres condiciones exigidas simultáneamente: monto exacto, cuenta destino propia, y número de comprobante nunca visto.

Aun así **no se recomienda activarla en Ecuador hoy**, por la sección 5.8: sin verificación independiente posible, las tres condiciones se pueden satisfacer con un comprobante falsificado bien hecho. Cuando exista el riel instantáneo de la sección 5.9, la conversación cambia.

---

## 11. Base de datos

### 11.1 La regla de nombres que evita el error más caro

Todas las tablas nuevas van en el esquema `public` con el prefijo **`lead_payment_`**.

**Nunca se reutilizan `payment_intents`, `payment_proofs`, `payment_reviews` ni `tax_documents`.** Esas tablas ya existen y significan *"el negocio le debe dinero a Simplia"*. Las nuevas significan *"el cliente final le debe dinero al negocio"*. Son dos direcciones opuestas del dinero.

Mezclarlas en una sola tabla es exactamente la clase de trampa que este repositorio ya documentó haber pisado varias veces: un campo que parece vivo porque tiene lectura y escritura completas pero que nadie llena nunca, o un valor que significa dos cosas según el contexto. Aquí el costo sería peor que un error de programación: sería confundir la contabilidad de Simplia con la de sus clientes.

### 11.2 Las seis tablas

**`organization_payment_settings`** — configuración por negocio.

```sql
create table public.organization_payment_settings (
    organization_id        uuid primary key references public.organizations(id) on delete cascade,
    enabled                boolean     not null default false,
    enabled_at             timestamptz,              -- lo escribe un trigger; ver RN-25
    enabled_methods        text[]      not null default '{}',
    default_currency       text        not null default 'USD',
    amount_mode            text        not null default 'fixed'
        check (amount_mode in ('fixed', 'percentage', 'catalog_price')),
    fixed_amount_cents     integer     check (fixed_amount_cents is null or fixed_amount_cents > 0),
    percentage_bps         integer     check (percentage_bps is null
                                              or percentage_bps between 100 and 10000),
    bank_accounts          jsonb       not null default '[]'::jsonb,
    payment_window_hours   integer     not null default 24  check (payment_window_hours between 1 and 72),
    reminder_offsets_min   integer[]   not null default '{60,360}',
    review_sla_hours       integer     not null default 24  check (review_sla_hours between 4 and 72),
    auto_approve_enabled   boolean     not null default false,
    refund_policy_text     text,
    updated_by             uuid references auth.users(id),
    created_at             timestamptz not null default now(),
    updated_at             timestamptz not null default now()
);
```

`percentage_bps` está en puntos base (2500 = 25 %) para evitar coma flotante. Los montos siempre en **centavos enteros**, nunca en decimales: el dinero en coma flotante acumula errores de redondeo que después nadie sabe explicar.

**`lead_payment_intents`** — la fila central.

```sql
create table public.lead_payment_intents (
    id                     uuid primary key default gen_random_uuid(),
    organization_id        uuid not null references public.organizations(id) on delete cascade,
    bre_project_id         uuid references bre.projects(id) on delete set null,
    conversation_id        text not null,
    contact_id             text,
    provider               text not null
        check (provider in ('bank_transfer','payphone_link','kushki_link',
                            'datafast_link','deuna_link','manual_link')),
    status                 text not null default 'draft'
        check (status in ('draft','awaiting_method','awaiting_payment','proof_submitted',
                          'under_review','paid','partially_paid','rejected',
                          'expired','canceled','refunded')),
    currency               text    not null,
    amount_expected_cents  integer not null check (amount_expected_cents > 0),
    amount_confirmed_cents integer check (amount_confirmed_cents is null
                                          or amount_confirmed_cents >= 0),
    concept                text    not null,
    catalog_item_id        uuid references bre.catalog_items(id) on delete set null,
    provider_reference     text,
    short_reference        text,     -- <= 15 caracteres; ver 11.5
    pay_url                text,
    bank_account_snapshot  jsonb,    -- la cuenta que se le MOSTRO al cliente; ver caso 51
    expires_at             timestamptz,
    reminders_sent         integer not null default 0,
    claimed_at             timestamptz,
    claimed_until          timestamptz,
    reviewed_by            uuid references auth.users(id),
    reviewed_at            timestamptz,
    review_note            text,
    metadata               jsonb not null default '{}'::jsonb,  -- incluye pending_appointment
    created_at             timestamptz not null default now(),
    updated_at             timestamptz not null default now()
);
```

**`lead_payment_proofs`** — un comprobante subido.

```sql
create table public.lead_payment_proofs (
    id                     uuid primary key default gen_random_uuid(),
    lead_payment_intent_id uuid not null references public.lead_payment_intents(id) on delete cascade,
    organization_id        uuid not null references public.organizations(id) on delete cascade,
    storage_bucket         text not null default 'lead-payment-proofs',
    storage_path           text not null,
    content_type           text not null,
    file_size_bytes        integer not null check (file_size_bytes > 0
                                                   and file_size_bytes <= 10485760),
    vision_payload         jsonb,
    extracted_amount_cents        integer,
    extracted_paid_at             date,
    extracted_currency            text,
    extracted_bank                text,
    extracted_account_last4       text,
    extracted_document_number     text,
    extracted_confidence          numeric(4,3),
    check_amount_matches          boolean,
    check_account_is_ours         boolean,
    check_document_number_unused  boolean,
    check_currency_matches        boolean,
    status                 text not null default 'submitted'
        check (status in ('submitted','accepted','rejected','illegible','duplicate')),
    submitted_at           timestamptz not null default now(),
    metadata               jsonb not null default '{}'::jsonb
);
```

**`lead_payment_events`** — auditoría de solo inserción. Una fila por transición: estado anterior, nuevo, causante (`bot` / `webhook` / `user:<uuid>` / `cron`), y el motivo.

**`lead_payment_webhook_events`** — callbacks crudos del proveedor, con el cuerpo y las cabeceras completas, su estado de procesamiento y el error si falló. **Tabla propia, no la existente `provider_webhook_events`**, por la misma razón de dirección del dinero de 11.1.

**`lead_sales_documents`** — el comprobante o factura que el negocio le emite a su cliente. Paralela a `tax_documents`, no la misma. Detalle en la sección 15.

### 11.3 Los índices que son controles, no optimización

```sql
-- Idempotencia: dos webhooks del mismo pago no crean dos filas
create unique index lead_payment_intents_provider_ref_uidx
    on public.lead_payment_intents (organization_id, provider, provider_reference)
    where provider_reference is not null;

-- ANTI-REPLAY: el mismo comprobante no se acepta dos veces en la organizacion.
-- Es el control con mejor relacion costo/beneficio de todo el modulo.
create unique index lead_payment_proofs_document_number_uidx
    on public.lead_payment_proofs (organization_id, extracted_document_number)
    where extracted_document_number is not null;

-- Una sola intencion viva por conversacion: evita dos cobros simultaneos al mismo cliente
create unique index lead_payment_intents_one_open_per_conversation_uidx
    on public.lead_payment_intents (organization_id, conversation_id)
    where status in ('draft','awaiting_method','awaiting_payment',
                     'proof_submitted','under_review','partially_paid');
```

### 11.4 Las funciones de reclamo

Se sigue la regla arquitectónica que este producto ya adoptó en el módulo de Campañas y que no debe invertirse: **Postgres decide quién necesita atención; n8n solo ejecuta.**

`public.claim_due_lead_payments(p_limit int)` devuelve únicamente lo vencido en este ciclo, ya resuelto con la URL de Chatwoot, el token del almacén cifrado y el texto a enviar, y **lo reclama** con `INSERT ... ON CONFLICT DO NOTHING`. Eso da entrega como máximo una vez sin depender de que exista una sola ejecución viva, lo que permite escalar corriendo *más* ejecuciones en paralelo.

`public.release_lead_payment_claim(...)` la cierra con `sent`, `skipped` o `failed`. Un `failed` **borra** el reclamo para que el siguiente ciclo reintente dentro de la ventana de gracia; `sent` y `skipped` lo conservan como evidencia.

> **Advertencia operativa que ya costó tiempo en el módulo de Campañas: `claim_due_lead_payments` NO es de solo lectura.** Ejecutarla a mano "solo para ver" reclama de verdad, y esa fila queda reclamada para siempre porque ningún flujo la va a cerrar. Para inspeccionarla hay que envolverla en `begin; … rollback;`.

### 11.5 La referencia corta, y por qué no es un capricho

**[VERIFICADO]** El campo `clientTransactionId` de la API de links de PayPhone acepta **máximo 15 caracteres**. Un identificador único estándar tiene 36. No cabe.

Y **no se puede truncar**: los primeros 15 caracteres de dos identificadores distintos pueden coincidir. Se genera una referencia corta propia, derivada de una secuencia numérica codificada en base 36, garantizada única por índice.

Es un detalle pequeño que, si se descubre al integrar en vez de al diseñar, obliga a migrar datos ya emitidos.

### 11.6 El cambio a la tabla de citas

Para reservar el cupo antes de cobrar hacen falta dos cambios en `public.scheduled_appointments`:

```sql
-- 1. El estado nuevo
alter table public.scheduled_appointments
    drop constraint scheduled_appointments_status_check,
    add  constraint scheduled_appointments_status_check
         check (status in ('scheduled','cancelled','rescheduled',
                           'completed','no_show','pending_payment'));

-- 2. EL QUE SE OLVIDA: incluirlo en el indice unico parcial.
--    Hoy solo cubre ('scheduled','rescheduled'). Sin este cambio,
--    dos clientes pueden reservar y pagar el MISMO cupo.
drop index scheduled_appointments_activa_unica;
create unique index scheduled_appointments_activa_unica
    on public.scheduled_appointments
       (bre_project_id, appointment_date, appointment_time,
        coalesce(contact_id, conversation_id))
    where status in ('scheduled','rescheduled','pending_payment');
```

**El segundo cambio es el importante y es fácil pasarlo por alto.** El índice existe precisamente para evitar que la misma persona ocupe dos veces un cupo; si el estado nuevo queda fuera, la reserva previa al pago no está protegida por nada.

### 11.7 Almacenamiento de comprobantes

Bucket privado nuevo `lead-payment-proofs`, accesible solo mediante URLs firmadas emitidas por el servidor. Se reutiliza íntegro el patrón que el producto ya aplica a los comprobantes que los negocios le suben a Simplia:

- **Validación de bytes de cabecera**, no solo del tipo declarado. Un archivo que dice ser PNG y no lo es se rechaza.
- Tope de tamaño y de cantidad por intención.
- **Borrado compensatorio**: si el registro en base de datos falla después de subir el archivo, el archivo se elimina. Sin eso el bucket acumula huérfanos que nadie sabe de quién son.

> **Detalle a no replicar:** en el flujo existente hay un desalineamiento entre el límite de la base de datos (5 MB) y el de la función (10 MB). Las tablas nuevas deben declarar el mismo número en los dos lados.

### 11.8 Purgado del negocio

**Esto no es opcional y tiene una prueba automática que lo vigila.** El repositorio tiene un test que lee la última migración que define `purge_organization_data` y **falla si una tabla que referencia organizaciones con `on delete set null` no tiene su borrado explícito**.

Las seis tablas nuevas deben entrar en el purgado, y el bucket `lead-payment-proofs` debe sumarse a los cinco que la función ya devuelve. Si no, borrar un negocio deja filas sin dueño y comprobantes bancarios de clientes reales en el almacenamiento para siempre.

Ese test existe porque ya ocurrió: se encontraron diez tablas colgando de organizaciones con `on delete set null` cuyas filas quedaban con la organización en nulo, y comprobantes de pago que sobrevivían al borrado del negocio.

---

## 12. Datos del cliente final: qué se guarda y qué lo protege

### 12.1 Qué se guarda

| Dato | Dónde | Por qué |
|---|---|---|
| Nombre, teléfono, correo | Ya existen en el contacto de Chatwoot | Identificar al cliente |
| Monto, moneda, concepto | `lead_payment_intents` | Es la obligación |
| Método elegido | `lead_payment_intents` | Trazabilidad |
| Imagen del comprobante | Bucket privado | Evidencia ante disputa |
| Últimos 4 dígitos de la cuenta destino | `lead_payment_proofs` | Verificar que el pago llegó al negocio |
| Número de comprobante | `lead_payment_proofs` | Anti-replay |
| Banco de origen | `lead_payment_proofs` | Contexto para la revisión |
| Identificación fiscal y dirección | `lead_sales_documents` | Obligación legal de facturación |

### 12.2 Qué NO se guarda, deliberadamente

- **Número completo de cuenta bancaria del cliente.** Se guardan los últimos cuatro dígitos de la cuenta *destino* (la del negocio, para verificar), nunca la del cliente completa.
- **Datos de tarjeta.** Nunca pasan por nuestros sistemas: el cliente los introduce en la página de la pasarela.
- **Credenciales bancarias.** Bajo ninguna circunstancia, ni "temporalmente".

### 12.3 Alcance PCI-DSS

**[VERIFICADO]** Si el pago ocurre íntegramente por redirección a una página del proveedor y nunca tocamos datos de tarjeta, el cuestionario aplicable es **SAQ A**, el más liviano. La versión 4.0.1 eliminó varios requisitos pero añadió un criterio sobre ataques a scripts.

> ⚠️ **Trampa real que hay que decidir explícitamente.** El checkout que Simplia ya opera para cobrarse a sí misma **inyecta el componente de PayPhone dentro de la propia página** (en un contenedor `#pp-button`). Eso es integración **embebida, no redirección**, y debilita el argumento de alcance SAQ A. Si el módulo de Cobros reutiliza ese patrón, hereda el problema. **Recomendación: para Cobros usar exclusivamente redirección**, aunque la experiencia sea marginalmente peor, y dejar el componente embebido solo donde ya está.

### 12.4 Protección de datos: Ecuador y más allá

**[VERIFICADO]** La Ley Orgánica de Protección de Datos Personales del Ecuador está vigente desde el Registro Oficial 459 del 26 de mayo de 2021, con régimen sancionador aplicable desde mayo de 2023 y **multas de hasta el 1 % de la facturación anual**. Está inspirada en el reglamento europeo y adopta un enfoque de responsabilidad proactiva: no basta con proteger los datos, hay que poder demostrarlo.

Consecuencias concretas para este módulo:

1. **Base de licitud.** El tratamiento se apoya en la ejecución de una relación contractual (el cliente quiere pagar un servicio), no en consentimiento genérico. Eso es más sólido, pero exige que el dato recogido sea el necesario para esa finalidad.
2. **Minimización.** Ver 12.2. Cada campo debe poder justificarse.
3. **El bloque de aviso legal que el prompt ya emite** debe mencionar el tratamiento de datos de pago. Hoy no lo hace porque no había pagos.
4. **Retención.** Los comprobantes son evidencia contable y ante disputas. Se propone conservarlos el plazo de prescripción de acciones civiles del país correspondiente (en Ecuador, doce meses desde la recepción del servicio, con margen), y purgarlos después de forma automática.
5. **Encargado del tratamiento.** Simplia procesa datos por cuenta del negocio. Eso debe estar reflejado en el contrato entre Simplia y sus clientes, no solo en la práctica.

**Para negocios fuera de Ecuador el marco cambia y no es equivalente.** La sección 16 lo desarrolla; aquí basta decir que el diseño guarda el país del negocio y aplica reglas por país en vez de asumir Ecuador.

---

## 13. Cambios en el dashboard y en la aplicación

Esta sección responde pantalla por pantalla. Para cada cambio: **qué** cambia, **dónde exactamente**, **por qué**, **qué ve cada rol**, y **qué pasa si el negocio no tiene cobros activos**.

### 13.1 La garantía que hay que dar primero

**Un negocio sin cobros activos no ve ningún cambio en ninguna pantalla.** No es una aspiración: es un requisito verificable, y se verifica así:

| Superficie | Cómo se garantiza |
|---|---|
| Pestañas del tablero | La pestaña Cobros solo se agrega a la lista si la configuración está activa |
| Prompt del bot | El bloque de pago y sus diez plantillas **no se emiten**. El prompt sale byte a byte idéntico al de hoy |
| Flujos de n8n | Las compuertas nuevas evalúan un campo que llega en falso y derivan al camino actual sin tocarlo |
| Rama de imágenes | Sigue rechazando imágenes con el mensaje cortés de siempre |
| Reportes | La columna nueva sale vacía; el resto no cambia |
| Etiquetas de Chatwoot | Las dos nuevas se aprovisionan pero nunca se aplican |

Esa última fila es deliberada: las etiquetas se crean en todas las cuentas aunque no se usen, porque el aprovisionamiento es idempotente y hacerlo condicional añade una rama que se puede desincronizar.

### 13.2 Pestaña nueva "Cobros"

**Dónde.** En la lista de pestañas del tablero, que hoy tiene nueve: Estrategia · Embudo · Operación · Seguimiento · Rendimiento Humano · Tendencias · Calidad · Conversaciones · Reportes. La nueva va **entre Seguimiento y Rendimiento Humano**, quedando diez.

**Por qué ahí.** Porque Seguimiento es la pestaña operativa donde el asesor trabaja su cola diaria, y Cobros es la continuación natural de ese trabajo. Ponerla al final, junto a Reportes, la convertiría en un archivo que nadie abre; ponerla al principio desplazaría las pestañas de estrategia que la dirección usa a diario.

**Tres secciones:**

**A. Por revisar** — intenciones en `under_review` y `partially_paid`. Es la bandeja de trabajo y es lo primero que se ve.

| Columna | Por qué está |
|---|---|
| Cliente | Identificar de quién se habla |
| Monto esperado | Referencia de comparación |
| Monto detectado | Lo que dice el comprobante. **En rojo si difiere** |
| Método | Cambia qué se puede hacer |
| Comprobante | Miniatura que abre la imagen |
| Verificaciones | Tres indicadores: monto, cuenta, número de comprobante |
| Antigüedad | Cuánto lleva esperando, contra el plazo acordado |
| Acciones | Aprobar · Parcial · Rechazar |

La columna de verificaciones es la que hace la pantalla útil. Sin ella el administrador tiene que comparar a mano y acaba aprobando por cansancio.

**B. Esperando pago** — intenciones en `awaiting_payment` con **cuenta regresiva visible**. Sirve para dos cosas: ver el embudo de cobros vivo, y **cerrar a mano un webhook perdido** (caso 20).

**C. Historial** — todo lo terminal, con filtros por estado, método, fecha y rango de monto. Es la pantalla de conciliación contable.

**Estados vacíos.** Cada sección tiene su mensaje propio. "No hay comprobantes por revisar" es distinto de "todavía no has recibido ningún pago", y confundirlos hace que un negocio nuevo crea que algo está roto.

**Móvil.** Las tablas van dentro de un contenedor con desplazamiento horizontal propio; el cuerpo de la página nunca se desplaza en horizontal. El visor de comprobantes usa el mismo diálogo a pantalla completa que ya se usa en el historial de conversaciones, con unidades `dvh` y no `vh` porque en móvil la barra de direcciones cambia la altura real.

### 13.3 Por qué Cobros lee la tabla y no las etiquetas

Es una desviación deliberada del patrón dominante del producto y conviene dejarla explicada.

Hoy la tabla "Citas Agendadas" de Seguimiento **no lee `scheduled_appointments`**: se deriva en memoria filtrando conversaciones de Chatwoot por etiqueta. Funciona, y para citas es aceptable.

**Para dinero no es aceptable.** Una etiqueta es un estado de presentación: se puede sobrescribir, se puede perder en una carrera entre dos escrituras, y no tiene monto. La pestaña Cobros lee `lead_payment_intents` directamente por políticas de seguridad a nivel de fila, y la etiqueta queda como espejo para que el negocio la vea en Chatwoot.

**Regla: el dinero se lee del libro mayor, no de una etiqueta.**

### 13.4 Cambios en Seguimiento

**El botón "Venta exitosa" pre-llena el monto desde el pago real** en vez de que un humano lo escriba.

Hoy ese botón abre un diálogo que pide `monto_operacion` y `fecha_monto_operacion` a mano. Con cobros activos, si la conversación tiene una intención en `paid`, los dos campos llegan rellenos y bloqueados.

**Qué se gana.** El monto deja de ser una cifra que alguien recuerda y pasa a ser el dinero que efectivamente entró. Todos los indicadores que hoy dependen de `monto_operacion` (ticket promedio, ingresos detectados, los reportes de IA) pasan a estar respaldados por un pago verificable.

**Qué se rompe si un negocio usa los dos caminos.** Si alguien marca "Venta exitosa" a mano en una conversación que además tiene un cobro, se pueden contar dos veces. Mitigación: cuando existe una intención `paid`, el diálogo muestra el monto del cobro y **no permite escribir otro**; si no existe, funciona como hoy.

### 13.5 Por qué el embudo no se toca

Se evaluó añadir "Pagado" como cuarta etapa del embudo. **Se descartó**, y la razón es concreta:

| Qué se rompería | Dónde |
|---|---|
| Cálculo de conversión con **índices posicionales** `[0]`, `[1]`, `[2]` | `src/features/dashboard/components/FunnelLayer.tsx:65-77` |
| Un segundo cálculo de conversión, distinto | `src/features/dashboard/hooks/useDashboardData.ts:206-215` |
| Un tercero, genérico, en reportes | `src/features/reporting/model/reportExportModel.ts:247-261` |
| Un cuarto: duplicado del anterior, en el servidor | `supabase/functions/send-scheduled-reports/index.ts:931` |
| Un quinto, propio, en tendencias históricas | `src/features/dashboard/components/HistoricalTrendLayer.tsx:203` |
| La unión cerrada de etapas de lead | `src/domain/lead/types.ts:3` |
| La unión de hitos y su cascada | `src/application/dashboard/metrics/kpiMetrics.ts:43` |
| La restricción de etapas elegibles de Campañas | migración `20260805150000` |

**Cinco cálculos de conversión sin sincronizar, uno de ellos con índices posicionales.** Insertar una etapa en medio da resultados incorrectos en silencio en varios de ellos.

**Decisión:** el embudo sigue siendo Leads → SQL → Cita agendada → Venta exitosa. El pago es una **dimensión propia** con su pestaña y sus métricas.

**Y hay una ganancia lateral que conviene notar:** hoy "Venta exitosa" se marca a mano y el monto lo escribe una persona. Con Cobros, esa etapa final del embudo pasa a estar respaldada por dinero real sin haber tocado el embudo.

### 13.6 Qué cambia en las demás pestañas

| Pestaña | Cambia | Por qué |
|---|---|---|
| **Estrategia** | Nada | Es panorama ejecutivo del embudo, que no se toca |
| **Embudo** | Nada | Sección 13.5 |
| **Operación** | Nada | Mide velocidad de respuesta y SLA, ajeno al cobro |
| **Seguimiento** | Sí, 13.4 | El monto pasa a venir del pago real |
| **Rendimiento Humano** | Nada en v1 | **Limitación consciente**, ver 19.7 |
| **Tendencias** | Nada | Evolución histórica de demanda y conversión |
| **Calidad** | Opcional, ver 13.7 | Un pago es la señal de intención más fuerte que existe |
| **Conversaciones** | Nada estructural | El historial ya muestra todo, incluidas las imágenes |
| **Reportes** | Sí, 13.8 | Columna nueva |

Se enumeran también las que **no** cambian, porque afirmar "no cambia" es una decisión que hay que poder defender, no un olvido.

### 13.7 Calidad y la puntuación del lead

La puntuación **no se calcula** en el producto: se **lee** de un atributo numérico de Chatwoot que el negocio elige, y se agrupa en tramos.

Eso da dos caminos:

1. **Sin código.** Aprovisionar un atributo numérico `monto_pagado` y dejar que el negocio lo seleccione como campo de puntuación. Aparece solo en el selector. **Pero la puntuación es de un solo atributo**, así que elegirlo significa renunciar a `score_interes`.
2. **Con código.** Añadir una dimensión de pago. La dimensión actual solo admite etiqueta o campaña, y no existe ningún motor de puntuación compuesta al que engancharse.

**Recomendación v1: ninguno de los dos.** Se documenta que un pago es la señal de intención más fuerte disponible y se deja como mejora posterior, porque sacrificar la puntuación de interés por el monto es un intercambio malo y construir puntuación compuesta es un proyecto aparte.

### 13.8 Reportes: la advertencia que evita un fallo silencioso

Añadir una columna "Monto pagado" **exige tocar seis lugares**, y dos están en el servidor:

| # | Dónde | Qué pasa si se omite |
|---|---|---|
| 1 | Catálogo de columnas de reporte | La columna no se puede seleccionar |
| 2 | Extractores de datos de reporte | La columna sale vacía |
| 3 | Exportación rápida a Excel | El botón rápido no la incluye |
| 4 | Exportación de ventas de Seguimiento | Ese export no la incluye |
| 5 | **`send-scheduled-reports` (servidor)** | **Los reportes programados por correo no la traen** |
| 6 | **`_shared/ai-reporting.ts` (servidor)** | **Los reportes de IA no la ven** |

**Un cambio solo en el frontend compila, pasa las pruebas, funciona al descargar a mano, y falla en silencio en los reportes programados y de IA.** Es exactamente la clase de fallo verde que este repositorio ya sufrió con las funciones de borde no cubiertas por la verificación de tipos.

Para los reportes de IA hay que añadir el campo al conjunto de datos, al resumen agregado y **al texto del prompt**: el modelo no comenta un dato que nadie le nombró.

### 13.9 Barra lateral y navegación

**No se añade nada a la barra lateral del cliente.** Sigue siendo Dashboard · Ayuda · Ajustes · Asistente de Ventas · Integraciones · Campañas.

Cobros es una pestaña **dentro** de Dashboard, y su configuración vive en Integraciones. Se evita así una colisión de nombres real y peligrosa:

| Nombre | Qué significa hoy | Dirección del dinero |
|---|---|---|
| **Asistente de Ventas** | Configuración del bot | Ninguna |
| **Facturación** (en Ajustes) | Lo que el negocio le paga a Simplia | Negocio → Simplia |
| **Cobros** (nuevo) | Lo que el cliente le paga al negocio | Cliente → Negocio |

Llamar "Pagos" a lo nuevo habría puesto el mismo sustantivo sobre dos flujos de dinero opuestos en el mismo producto, y el equipo interno se confundiría antes que el cliente.

### 13.10 Onboarding

**Paso nuevo `payments`**, opcional, entre `objective` y `locations`/`agenda`. Disponible para los dos objetivos.

Contiene: activar o no · métodos · datos bancarios · modo y monto · ventana y recordatorios · política de devolución.

**Y es opcional de verdad, no "opcional pero obligatorio".** El requisito se declara con la marca de opcional, así que **no bloquea la solicitud de activación**.

**Por qué esto importa tanto:** ya pasó. Meta Ads y Meta CAPI eran requisitos bloqueantes del onboarding, y **un negocio que no hacía publicidad en Meta quedaba encerrado permanentemente fuera de su propio tablero**. Se corrigió haciéndolos opcionales. Repetir el patrón con Cobros dejaría fuera a todo negocio que no cobra por adelantado, que son la mayoría.

### 13.11 Integraciones

**Pestaña nueva "Cobros"** en `/integraciones`, que hoy tiene dos (Canales y Meta Ads y CAPI). Se reutiliza el mecanismo de pestaña por parámetro de URL que ya existe.

**Por qué toda la configuración vive junta ahí y no partida entre Ajustes e Integraciones.** Porque replica exactamente el modelo de Meta Ads: el onboarding lo *prepara*, e Integraciones lo *posee* a largo plazo. Partir la configuración entre dos módulos es lo que este repositorio advierte explícitamente que genera instrucciones contradictorias, y ya ocurrió con la configuración del embudo.

Contiene, además de lo del onboarding: credenciales por pasarela (con prueba de conexión), botón de revocar por método, y estado de salud por método.

### 13.12 Prueba gratuita

**Cobros es exclusivo de plan pagado.** Tres capas:

1. Superposición de bloqueo en la interfaz.
2. **La verificación de plan dentro de la política de escritura de la tabla de configuración.** Ésta es la real.
3. De nuevo dentro de `claim_due_lead_payments` y como rechazo en la función de borde.

**La capa 2 es la que cuenta.** El negocio escribe esa tabla directamente contra la API de datos, igual que la configuración de notificaciones, así que un bloqueo solo en la interfaz se evade desde la consola del navegador. Es la misma arquitectura de tres capas que ya se usó en Campañas, por el mismo motivo.

**Por qué se bloquea:** una prueba gratuita cobrando dinero real a consumidores reales es un vector de abuso y una responsabilidad legal que no se puede aceptar. Alguien podría registrar una prueba, cobrar a diez personas y desaparecer, dejando a Simplia como el intermediario técnico visible.

### 13.13 Permisos por rol

| Rol | Ve la pestaña | Aprueba | Configura |
|---|---|---|---|
| `platform_admin` | Sí (viendo como) | Sí | Sí |
| `company_owner` | Sí | **Sí** | Sí |
| `company_admin` | Sí | **Sí** | Sí |
| `project_admin` | Sí | **Sí** | Sí |
| `marketing` | No | No | No |
| `operator` | **Sí, solo lectura** | **No** | No |
| `viewer` | No | No | No |

**El `operator` ve pero no aprueba** por la separación de funciones de 10.2. **`marketing` y `viewer` no ven la pestaña** porque contiene datos financieros de clientes finales que no necesitan para su trabajo, y el principio es de mínimo privilegio.

**Todo esto se impone en la base de datos.** La interfaz esconde el botón por comodidad; la política de seguridad a nivel de fila es la que lo hace cierto.

### 13.14 Cambios en el prompt del bot

**Bloque nuevo `payment_block`**, que lleva los bloques de prompt de trece a catorce. Toca cuatro sitios que deben moverse juntos: la restricción de la tabla de bloques (migración), la unión de tipos en el frontend, las etiquetas del editor de Ajustes, y la prueba de paridad que compara los cuatro.

**Y una advertencia que es el riesgo número uno de todo este diseño.**

Hay que revisar que **ninguna plantilla de bienvenida contradiga el paso de pago**. Esto no es hipotético: ya ocurrió con el árbol de preguntas filtro. La plantilla de bienvenida de `citas` anunciaba *"ahora puedo ayudarle a elegir la sede y revisar una fecha"* aunque el negocio tuviera árbol configurado, y **el bot se saltaba el árbol la mitad de las veces con la misma entrada**. Hubo dos intentos de arreglarlo por el lado equivocado (endurecer la regla del árbol) antes de encontrar la causa.

La regla aprendida y pagada quedó escrita así: **cuando una instrucción del prompt compite con una frase que el propio bot acaba de decir, gana la frase.** Antes de endurecer cualquier regla de pago, hay que comprobar si alguna plantilla la contradice.

### 13.15 Etiquetas y atributos de Chatwoot

**Dos etiquetas nuevas**, de 10 a 12: `pago_pendiente` y `pago_en_revision`. Se **reutilizan** `venta_exitosa` (pagado) y `venta_perdida` (rechazado o expirado sin recuperar), que ya existen.

> ⚠️ **Toda escritura de etiquetas REEMPLAZA el conjunto completo.** Está verificado sobre los flujos vivos: ningún nodo lee las etiquetas actuales antes de escribir. Por tanto `pago_pendiente` debe escribirse como `["pago_pendiente", "interesado"]`, arrastrando explícitamente todo lo que deba sobrevivir. Es la misma lección que obligó a corregir una carrera en el nodo que escribe la etapa del embudo.

**Seis atributos de contacto nuevos**, de 21 a 27: `metodo_pago`, `monto_a_pagar`, `moneda_pago`, `estado_pago`, `referencia_pago`, `fecha_pago`. Se añaden al catálogo de aprovisionamiento, que es idempotente y ya trata el conflicto como "ya existe".

**Nota sobre facturación de SQL:** quien está pagando es inequívocamente un lead calificado, así que arrastrar `interesado` no infla indebidamente el conteo facturable. Pero `interesado` **es** el conteo facturable, así que el cambio debe pasar formalmente por el documento de definición operativa de SQL antes de tocar el clasificador.

### 13.16 Cambios en n8n

**A los dos flujos existentes, unos doce nodos cada uno:**

1. **Rama de imagen.** Hoy las imágenes van a un rechazo cortés. Se antepone una condición: si hay cobros activos **y** existe una intención esperando comprobante, va a la cadena de visión; si no, al rechazo de siempre. **El comportamiento de todo negocio sin cobros queda idéntico.**
2. **Compuerta de pago** después del nodo que detecta la confirmación: si hay cobros activos, crea la intención, reserva el cupo, emite datos o link, etiqueta, y **no** crea la cita.
3. **Cadena de visión**: descarga del archivo, llamada al modelo con visión usando la clave de OpenAI del propio negocio, y persistencia con las verificaciones deterministas. **Especificación que faltaba, calcada del patrón que ya usa la llamada de chat del bot** (`BOT_OPENAI_CHAT`): modelo `gpt-4o-mini` con visión (el más barato que soporta imágenes; se puede subir de gama después si la precisión de extracción lo justifica), `retryOnFail` 3 intentos con 2000 ms de espera, `timeout` 120 s. Sin esto, la cadena de visión sería el único punto de la arquitectura sin política de reintento — sale caro si el modelo tiene un fallo transitorio justo cuando el cliente manda su comprobante.
4. El nodo que resuelve el negocio y el que expone variables ganan los campos de cobros.

**Decisión de arquitectura que no estaba explícita y evita una clase entera de bug ya conocida en este producto: los datos de cobro (cuentas bancarias, métodos activos, monto configurado) se resuelven EN VIVO en cada mensaje, igual que el token de Chatwoot o las credenciales de Meta — nunca se hornean dentro del prompt compilado.**

La alternativa —incrustarlos en el texto compilado, como ya se hace con la agenda y las sedes— tiene una trampa real: un negocio que actualiza su cuenta bancaria en Integraciones seguiría viendo el bot ofrecer la cuenta **vieja** hasta que alguien recuerde volver a generar el bot. Para agenda y sedes esa demora es tolerable. **Para una cuenta bancaria no lo es**: significa dinero yendo al lugar equivocado, y es exactamente el tipo de bug silencioso que este producto ya pagó caro en otros contextos (`autoTagGroups` nunca promovido a las listas activas, columnas `weekday_*` que nadie leía). Por eso `Resolve Business` gana estos campos como consulta en vivo, con la misma disciplina que ya usa para `plan_tier`, `meta_capi_access_token` y el token de Chatwoot — un cambio del negocio en Integraciones surte efecto en el siguiente mensaje, sin pasar por "Generar".

**Flujo nuevo `Cobros`**, de unos veinte nodos, **generado por script** siguiendo el patrón del flujo de Campañas: nunca editado a mano, siempre con simulación antes de aplicar, con respaldo automático, y creado desactivado. Ciclo de cinco minutos: reclama lo vencido y enruta a recordatorio, expiración, plazo de revisión vencido, o cumplimiento posterior al pago.

**Costo nuevo para el negocio que hay que declarar:** hoy el bot usa tres modelos y **ninguno tiene visión**. La verificación de comprobantes añade una llamada a un modelo con visión, pagada con la clave del propio negocio. Debe quedar registrado en el documento de modelo de costos de IA.

### 13.17 El cumplimiento posterior al pago

Cuando se aprueba el pago, algo tiene que crear la cita que la compuerta difirió. Hay una decisión de arquitectura aquí y conviene tomarla a la vista.

El nodo que crea el evento de Google Calendar en el flujo de reuniones es grande (intercambio de credenciales, API de Calendar, enlace de Meet, invitados). **Copiarlo a un tercer sitio garantiza que las tres copias se desincronicen**, que es exactamente el problema que ya tienen los dos flujos actuales.

**Opción recomendada.** La compuerta guarda el detalle de la cita en el campo de metadatos de la intención y reserva el cupo con una fila en `pending_payment`. Al aprobar, una función de borde nueva la pasa a `scheduled` y dispara el calendario y los correos.

- Para **citas** es trivial: no hay evento de Calendar, solo fila y correos.
- Para **reuniones** exige un cliente de Google Calendar en el entorno de las funciones de borde, que sería el primero del repositorio. Es más trabajo, pero la credencial ya está en el almacén cifrado y elimina la tercera copia.

**Opción alternativa,** si se prefiere no construirlo ahora: que el flujo de Cobros lleve su propia copia del nodo, asumiendo la deuda de forma explícita y anotada.

Al expirar, **se libera el cupo** poniendo la fila en `cancelled`.

---

## 14. Activar y desactivar Cobros: el ciclo de vida completo

Esta sección responde una pregunta que suena simple y tiene más aristas de las que parece.

### 14.1 Cómo se activa

**Dónde:** en el paso `payments` del onboarding, o después en `/integraciones` → Cobros.

**Quién:** `company_owner`, `company_admin` o `project_admin`. Nunca `operator`.

**Qué se exige antes de poder activarlo:**

| Requisito | Por qué |
|---|---|
| Plan pagado | Sección 13.12 |
| Chatwoot ya activado | Sin canal no hay conversación donde cobrar |
| Al menos un método configurado y validado | Activar sin método deja al bot prometiendo algo que no puede hacer |
| Monto definido (fijo, porcentaje o catálogo) | Sin monto no hay nada que cobrar |
| Política de devolución escrita | El cliente tiene derecho a saberla **antes** de pagar |
| Correos de notificación | Ya se piden en el onboarding |

El último requisito es una decisión de producto, no un trámite: **un negocio que no ha pensado su política de devolución no está listo para cobrar por adelantado**, y obligarlo a escribirla evita el conflicto con su primer cliente.

### 14.2 Qué pasa en el instante de activar

**No es retroactivo.** Un disparador registra la marca de tiempo de activación, y solo las conversaciones con actividad **posterior** a ese momento entran al flujo de cobro.

**Por qué esta guarda existe:** el módulo de Campañas la necesitó exactamente por esto. Al encenderlo sin ella, **todas las conversaciones que caían dentro de la ventana de traspaso se fueron de golpe a seguimiento humano**. Con Cobros el equivalente sería peor: conversaciones a mitad de agendar recibirían de pronto un requisito de pago que nadie les anunció.

Una conversación ya en curso termina con las reglas con las que empezó. La siguiente empieza con las nuevas.

### 14.3 Qué pasa al DESACTIVAR con pagos en vuelo

**Éste es el caso que se olvida en todo diseño de este tipo, y el que más daño hace.** Se responde entero.

Al desactivar se muestra un resumen de lo que hay vivo y se aplica esta tabla:

| Estado al desactivar | Qué se hace | Por qué |
|---|---|---|
| `paid` | **Se honra completo.** Se libera la cita, se emite el comprobante, se envían los correos | El cliente pagó. No entregarle es la peor falla posible |
| `under_review` / `proof_submitted` | **Se mantiene la cola abierta** hasta resolverse. El negocio sigue viendo la pestaña | El dinero puede haber salido de verdad. Cerrar la cola sin decidir deja al cliente sin respuesta y sin servicio |
| `partially_paid` | Se mantiene. Requiere decisión | Igual |
| `awaiting_payment` con **link ya emitido** | **El link sigue vivo.** No podemos revocarlo en el teléfono de nadie. Si el cliente paga, se procesa | Un link emitido es una promesa. Y en muchas pasarelas tampoco se puede anular |
| `awaiting_payment` con datos bancarios enviados | Igual: si llega el comprobante, se procesa | Idéntico razonamiento |
| `draft` / `awaiting_method` | Se cancelan. Se avisa al cliente y **se agenda sin cobro** | Todavía no se le pidió dinero. Lo correcto es no pedirlo |

**Reglas que gobiernan lo anterior:**

- **Desactivar no emite cobros nuevos.** Es lo único que cambia de inmediato.
- **Desactivar nunca borra una obligación.** Ni la del cliente de pagar lo que ya se comprometió, ni la del negocio de entregar lo que ya cobró.
- **La pestaña Cobros no desaparece mientras haya algo vivo.** Se queda visible con un aviso de que el módulo está desactivado y solo se están cerrando pendientes. Esconderla dejaría dinero cobrado sin forma de gestionarlo.
- Cuando el último pendiente se cierra, la pestaña desaparece.

**Qué se le dice al cliente.** Para `draft` y `awaiting_method`, un mensaje explícito de que ya no hace falta pagar y la cita queda confirmada. Para el resto, nada: su proceso sigue igual y avisarle solo generaría dudas.

### 14.4 Desactivar un método sin desactivar el módulo

Es la operación más frecuente y debe ser barata.

Al quitar un método de la lista de activos: los cobros ya emitidos con él **se honran**; los nuevos ya no lo ofrecen. Si era el único método, quitarlo equivale a desactivar el módulo y se advierte con esas palabras.

Si el cliente estaba a mitad de elegir método y el que iba a elegir desapareció, el bot le presenta los que quedan. Si no queda ninguno, agenda sin cobro.

### 14.5 Credenciales revocadas

**Si el negocio revoca la credencial:** el método pasa a un estado de no disponible, deja de ofrecerse, y los cobros vivos con link ya emitido se siguen honrando. Se avisa al negocio con el detalle de cuántos cobros quedan colgando de esa credencial, **porque revocarla también puede impedir procesar el webhook de un pago que sí ocurrió.**

**Si la pasarela la revoca** (vencimiento, incumplimiento, fraude): igual, más una alerta con prioridad alta, porque el negocio probablemente no lo sabe.

### 14.6 Baja de plan o suspensión de la suscripción

| Situación | Cobros nuevos | Cobros vivos |
|---|---|---|
| Baja a plan sin Cobros | Bloqueados | **Se honran todos** |
| Suscripción suspendida por mora | Bloqueados | **Se honran todos** |
| Suscripción cancelada | Bloqueados | Se honran; se avisa con plazo para cerrar la cola |

**El principio, y no se negocia: cobrarle a un cliente final y no entregarle el servicio es peor que cualquier problema de facturación entre Simplia y el negocio.** El cliente final no es parte de esa disputa y no puede ser quien la pague.

### 14.7 Cambiar datos con cobros vivos

**Cambiar la cuenta bancaria.** Los cobros ya emitidos conservan la cuenta **que se le mostró al cliente**, guardada en el campo de instantánea de la intención. Si no se guardara, la verificación de "cuenta destino correcta" fallaría contra la cuenta nueva y rechazaría pagos legítimos.

**Cambiar el monto o el modo de cálculo.** Solo afecta a intenciones nuevas. Una intención emitida es un precio comprometido.

**Cambiar la ventana de pago.** Solo a nuevas. Acortar la de una intención viva sería cambiar las reglas a mitad del partido.

### 14.8 Eliminar el negocio con pagos en vuelo

El diálogo de eliminación —que ya exige escribir el nombre del negocio— añade un resumen explícito: cuántos cobros vivos hay, cuántos pagados sin cita liberada, y cuánto dinero representan.

Al purgar se borran las seis tablas nuevas y **los comprobantes del bucket** (sección 11.8). Es irreversible y el diálogo lo dice.

**Y hay un caso que el sistema no puede resolver solo:** si hay pagos confirmados cuyo servicio no se prestó, el negocio tiene una obligación con esos clientes que sobrevive a la eliminación de su cuenta en SimpliaLeads. El diálogo lo advierte por escrito. **No es responsabilidad del software, pero sí es responsabilidad del software decirlo.**

---

## 15. Facturación: qué se pide, cuándo y cómo

### 15.1 La aclaración que hay que hacer primero

Durante la conversación que originó este documento apareció la pregunta *"la factura generada vía API, pero no entiendo para qué es la API de esto"*. **Son dos APIs distintas y no tienen ninguna relación:**

| API | Para qué sirve | De quién es |
|---|---|---|
| **API de facturación electrónica** (Dátil, Contífico, Factuplan, AutorizadorEC) | Firmar y autorizar el documento tributario ante el organismo fiscal | Del negocio, con su propia credencial y firma electrónica |
| **API del negocio** (la que se menciona para productos) | Consultar su catálogo y su inventario | Del negocio, es su sistema interno |

La primera es de esta sección. La segunda es de SL-PMO-017 y no interviene en servicios.

### 15.2 Estado real, sin adornos

**Simplia tampoco emite documentos tributarios hoy.** En el módulo de administración, los campos de clave de acceso y número de autorización fiscal son **campos deshabilitados**, marcadores para una fase futura. Lo que existe es un flujo manual: se genera un PDF y un administrador registra a mano el número del documento que emitió por fuera.

Eso significa que **no se puede prometer emisión automática al cliente final en la versión 1**, porque no existe ni para uso interno.

### 15.2-bis La emisión fiscal automática SÍ es posible (verificado 2026-09-08)

**Esto corrige el alcance de la sección anterior.** Se investigó si un proveedor puede emitir por cuenta de muchos contribuyentes distintos, y la respuesta es sí: **es un producto que ya existe y está comercializado precisamente para plataformas como ésta.**

| Proveedor | Modelo multi-inquilino | Cómo se selecciona el contribuyente |
|---|---|---|
| **Factuplan** | Una clave de API por espacio de trabajo, y **un espacio de trabajo admite varios RUC**, cada uno con su propia firma `.p12`. Cada RUC mantiene catálogo, clientes, secuenciales e informes independientes | **Cabecera `x-taxpayer-ruc`** en cada petición |
| **AutorizadorEC** | Cuenta **Multi-Empresa**: N empresas, cada una con su RUC, certificado, plan y clave de API. Declaran gestionar cientos de RUC | Clave de API por empresa |

Los dos se posicionan explícitamente para **SaaS vertical, marketplaces y plataformas que facturan por cuenta de terceros**. Factuplan describe su "Modo A" como: genera el XML, lo firma con tu `.p12`, lo autoriza ante el SRI, genera el PDF y envía el correo al cliente.

**Y hay un detalle que resulta favorable: el certificado `.p12` se sube al panel del proveedor, no a SimpliaLeads.** Eso significa que **Simplia nunca custodia la firma electrónica de sus clientes**, lo que elimina el riesgo que la sección 15.12 planteaba. El negocio autoriza al proveedor directamente.

**Consecuencia para el roadmap:** la emisión fiscal automática pasa de "fase futura indefinida" a **"integración concreta con un proveedor identificado"**. Sigue sin entrar en la v1 —el comprobante de cobro es suficiente para empezar y no añade dependencias— pero deja de ser un desconocido.

> **[NO VERIFICADO]** Sigue sin confirmarse si subir el `.p12` de un contribuyente a un tercero contraviene los términos de ese certificado. Que sea el modelo de negocio establecido de varios proveedores autorizados es evidencia de que es práctica aceptada, **no es una confirmación legal**. La pregunta va en la misma consulta de 19.1.

### 15.3 Qué sí se puede hacer en v1

Un **comprobante de cobro** en PDF, generado por el servidor, con la identidad del negocio como emisor.

Se reutiliza casi todo lo que ya existe: los primitivos de generación de PDF y el modelo de dos títulos. Ese modelo ya resuelve elegantemente el problema: **el mismo registro se titula "Comprobante de cobro" hasta que se le registra un número fiscal real, y en ese momento pasa a titularse "Factura"**. Nunca hay dos documentos para un mismo cobro.

**Qué hay que generalizar.** Hoy la identidad del vendedor está fija en Simplia. Para Cobros, el emisor y la banda de marca tienen que ser parámetros, con los datos del negocio.

**Qué NO hace la v1.** No transmite nada a ningún organismo fiscal. El comprobante es un acuse de recibo, útil y legítimo, pero **no sustituye legalmente a una factura**.

### 15.4 La restricción que cambió en 2026

**[VERIFICADO]** La Resolución NAC-DGERCGC25-00000017, vigente desde el 1 de enero de 2026, **eliminó el plazo de gracia de cuatro días hábiles** para transmitir comprobantes electrónicos al Servicio de Rentas Internas del Ecuador. Ahora la transmisión es inmediata.

**Implicación operativa directa: no se puede acumular facturación y transmitirla de noche en lote.** Cualquier diseño que asuma un proceso nocturno está desactualizado. Cuando se integre un emisor, la emisión tiene que ocurrir en el momento de la aprobación del pago, sincrónicamente o con una cola de reintentos muy corta.

Un comprobante no fiscal **no sustituye** a la factura: solo la acompaña. Que es exactamente lo que el modelo de dos títulos ya expresa.

### 15.5 Cuándo se piden los datos

**Después de confirmar el pago. Nunca antes.** Es la regla RN-21 y tiene respaldo: obligar a dar datos es la segunda causa de abandono en checkout, con el 26 %.

Secuencia:

```
pago confirmado
   → el bot confirma la cita PRIMERO   ← lo que el cliente vino a buscar
   → luego pide los datos de facturación
   → si los da     → se emite y se envía
   → si no los da  → consumidor final donde la ley lo permita
```

**El orden importa.** Confirmar primero la cita y pedir los datos después convierte la petición en un trámite posterior a algo bueno, en vez de en un peaje antes de conseguirlo.

### 15.6 Campo por campo

| Campo | Obligatorio | Se deriva | Si falta |
|---|---|---|---|
| Nombre o razón social | Sí | Del contacto de Chatwoot si existe | Se pide |
| Identificación fiscal | Depende del país | No | Consumidor final donde se permita |
| Tipo de identificación | Sí si hay identificación | Del formato, cuando es inequívoco | Se pregunta |
| Dirección | Depende del país | No | Se pide solo si el país lo exige |
| Correo electrónico | Sí | Del contacto | Se pide: es el canal de entrega |
| Teléfono | No | Del contacto | Se omite |
| Concepto | Sí | **Del servicio agendado** | Nunca falta |
| Monto, impuestos, total | Sí | **Del pago confirmado** | Nunca falta |

Los cuatro campos que se derivan son la diferencia entre pedir ocho datos y pedir dos.

### 15.7 Validación de identificación fiscal por país

Se reutiliza el validador **agnóstico de país** que el producto ya tiene: para Ecuador delega en la validación específica del registro único de contribuyentes; para el resto aplica una forma genérica alfanumérica de 5 a 20 caracteres.

Y se reutiliza el componente de interfaz que combina selector de país e input, ya usado en el checkout.

**Para operar fuera de Ecuador hay que ampliar el validador país por país.** La forma genérica evita rechazar identificaciones válidas, pero tampoco detecta las inválidas. Es una decisión consciente: **es mejor aceptar un dato dudoso que rechazar uno válido**, porque el primero lo corrige el negocio y el segundo pierde la venta.

### 15.8 Consumidor final sin identificación fiscal

Es el caso mayoritario en servicios al público, no la excepción.

En Ecuador se puede emitir a consumidor final por debajo de cierto monto. **Ese umbral y su existencia varían por país**, así que el diseño lo modela como una regla por país y no como una constante.

Si el país exige identificación siempre y el cliente no la da, el bot lo explica y ofrece dos salidas: darla, o recibir solo el comprobante de cobro con la advertencia de que no es una factura. **Lo que no se hace es bloquear el servicio que ya pagó.**

### 15.9 Datos incorrectos o de otra persona

**Incorrectos y detectados antes de emitir:** se pide corrección. Barato.

**Incorrectos y detectados después:** ver 15.10.

**Correctos pero de otra persona** (paga con la identificación de su empresa, o un familiar): es **legítimo y frecuente**. No se bloquea. Se registra que el pagador y el titular de la factura difieren, y se deja visible en el detalle del cobro para que el negocio lo vea.

### 15.10 Corregir una factura ya emitida

**Una factura emitida no se edita. Nunca.** Se emite una **nota de crédito** que la anula total o parcialmente, y después el documento correcto. Es el requisito legal en Ecuador y en la mayoría de jurisdicciones, y también la razón por la que el diseño **archiva** versiones en vez de sobrescribirlas.

En v1, con solo comprobantes de cobro y sin emisión fiscal, esto se reduce a marcar el comprobante como anulado y generar uno nuevo. **Cuando se integre un emisor real, la nota de crédito es funcionalidad obligatoria, no opcional.**

Esto conecta con RN-23 y con la sección 8.7: en Ecuador **no se puede entregar una nota de crédito en lugar del dinero** cuando corresponde devolver. La nota de crédito corrige un documento; no reemplaza una devolución.

### 15.11 Si el negocio no tiene emisor configurado

Es el estado de todos los negocios en la v1.

**Qué se le entrega al cliente:** el comprobante de cobro en PDF, con el detalle completo y una leyenda explícita de que no constituye comprobante de venta autorizado. Esa leyenda ya existe en el producto y se reutiliza literal.

**Qué NO es:** un sustituto legal de la factura. El negocio sigue obligado a emitirla por sus medios.

**Qué se le dice al negocio:** al activar Cobros, con claridad, que la emisión fiscal es su responsabilidad y que SimpliaLeads le entrega los datos listos para emitirla. **No se insinúa que el módulo factura.**

### 15.12 Quién es el emisor legal

**El negocio. Nunca Simplia.** Es su venta, su cliente y su obligación tributaria.

Para que Simplia emita en su nombre haría falta, como mínimo: un emisor autorizado integrado, la firma electrónica del negocio o un modelo de emisión por terceros que el organismo fiscal acepte, y un mandato contractual explícito.

> **[NO VERIFICADO]** No se pudo confirmar si el Servicio de Rentas Internas del Ecuador permite la emisión por terceros en este esquema, ni si subir el certificado de firma electrónica de un contribuyente a un SaaS incumple los términos de ese certificado. **Mecánicamente funciona; legalmente está sin confirmar.** Ver 19.3.

---

## 16. Multi-país y multi-moneda

Se diseña para varios países desde el principio porque readaptarlo después sale más caro, y porque estas cuatro cosas **cambian por país** y no son parametrizables a posteriori sin migrar datos.

### 16.1 Las cuatro dimensiones que varían

| Dimensión | Ecuador | Qué cambia fuera |
|---|---|---|
| **Rieles de pago** | PayPhone, Kushki, Datafast, DeUna | Kushki cubre Colombia, Perú, Chile y México. Stripe **no opera en Ecuador**: en la región solo Brasil y México |
| **Ley de consumidor** | 15 días hábiles de devolución, prohibido el saldo a favor | Plazos y remedios distintos en cada país |
| **Facturación** | Transmisión inmediata al SRI | Régimen, formato y plazo propios |
| **Protección de datos** | Ley Orgánica de Protección de Datos Personales | Marco distinto, sanciones distintas |

### 16.2 Cómo se modela

Se guarda el **país del negocio** y se resuelven las reglas contra una tabla de configuración por país, no contra constantes. El código nunca asume Ecuador.

```
resolvePaymentRules(countryCode) → {
  availableProviders,
  consumerRefundWindowDays,
  storeCreditAllowedInsteadOfRefund,
  taxIdRequired, taxIdValidator, finalConsumerThreshold,
  invoicingRegime,
  dataRetentionMonths
}
```

**Lo importante no es la estructura, es la disciplina:** ninguna regla de país se escribe en línea en el código. Ecuador es la primera fila de la tabla, no el caso por defecto disfrazado.

### 16.3 Moneda

La columna de moneda existe desde el primer día en todas las tablas y los montos van en centavos enteros de esa moneda.

**Regla dura: nunca se convierte moneda automáticamente** (RN-05). Un pago en moneda distinta a la esperada va a revisión humana. La tasa de cambio es una decisión comercial del negocio, y aplicar una tasa nuestra nos haría responsables de una diferencia que no nos corresponde.

Con montos multi-moneda, el conflicto entre monedas dentro de una misma organización se evita fijando la moneda a nivel de la configuración del negocio, no de la intención.

### 16.4 El arreglo técnico que multi-moneda obliga a hacer

**[VERIFICADO en el código]** El generador de PDF del producto está limitado a la codificación WinAnsi: filtra todo carácter fuera de un rango estrecho. **Eso significa que cualquier símbolo de moneda distinto de `$` sale corrupto** en los reportes exportados.

No es hipotético: es una función de filtrado activa. Si se van a manejar euros, soles, pesos o reales, hay que ampliar la codificación del generador **antes** de emitir el primer documento con esos símbolos. Un comprobante de cobro con el símbolo de moneda roto es un documento que el cliente no acepta.

Mitigación intermedia y barata: usar el código de tres letras (`USD`, `COP`, `PEN`) en lugar del símbolo. Es menos elegante y funciona en todos los casos.

---

## 17. Casos de uso extendidos

El mismo motor sirve para más cosas que el anticipo de una cita. Se documentan aquí con su valor y su esfuerzo relativo para que la priorización sea informada.

### 17.1 Renovaciones

**El caso con mejor encaje de todos, y ya hay un cliente para probarlo.** Coriesgos, uno de los negocios de prueba del producto, **vende seguros**. La renovación anual con cobro es su ciclo natural de negocio.

Disparador: fecha de vencimiento de la póliza. Reutiliza el motor de cobros más el motor de campañas. **Esfuerzo incremental bajo, valor alto.** Detalle en SL-PMO-018.

### 17.2 Reserva con anticipo

Restaurantes, eventos, talleres con cupo limitado. Es literalmente el caso de servicios de este documento, con el anticipo como garantía de que el cupo se usa. **Esfuerzo cero adicional:** ya está cubierto.

### 17.3 Saldo pendiente

Anticipo al agendar y saldo al terminar el servicio. Requiere una segunda intención vinculada a la primera y un disparador manual desde el tablero.

**Esfuerzo medio.** El modelo de datos ya lo soporta (dos intenciones en la misma conversación, encadenadas por metadatos); falta la interfaz para dispararlo.

### 17.4 Membresías y cuotas

**CORRECCIÓN respecto a la primera versión de este documento.** Se afirmó que el cobro recurrente estaba bloqueado porque "el flujo de redirección no devuelve un token de tarjeta". **Eso es cierto para PayPhone, pero falso para Datafast.**

Lo que la investigación del 8 de septiembre estableció:

| Pasarela | ¿Se puede tokenizar? | Desde flujo alojado | Notas |
|---|---|---|---|
| **PayPhone** | Sí, `cardToken` | **No.** Solo pagos directos con tarjeta | **Exige autorización previa de PayPhone.** Solo Visa y Mastercard. Y su tokenización **no es un sistema de recurrencia**: entrega el token y el calendario lo implementa el comercio |
| **Kushki** | Sí | **No.** Exige su biblioteca o su widget embebido | **Sí gestiona el calendario** (diario, semanal, mensual, trimestral). Hace un micro-cargo de verificación que reversa solo. **Pero el embebido cambia el alcance PCI**, ver 12.3 |
| **Datafast / OPPWA** | Sí, `createRegistration=true` | **SÍ, funciona con el formulario alojado** | Cargos posteriores a `POST /v1/registrations/{id}/payments` sin datos de tarjeta. Requiere marcar `standingInstruction` (`type=RECURRING`, `mode=INITIAL`/`REPEATED`, `source=CIT`/`MIT`) y **arrastrar `initialTransactionId`** de la primera transacción a todas las siguientes |

**Conclusión: membresías y cuotas pasan de "bloqueado" a "posible", por dos vías.** La limpia es **Datafast**, porque tokeniza desde el formulario alojado y no obliga a asumir alcance PCI adicional. La cómoda es **Kushki**, porque gestiona el calendario, a cambio de integración embebida.

**Sigue sin recomendarse para la v1**, pero por una razón distinta y menos grave: es alcance, no imposibilidad. El motor de cobros de este documento es el prerrequisito, y una suscripción añade su propio ciclo de vida (pausar, reactivar, cambiar de plan, gestionar el impago del cliente final) que merece su propio análisis.

**Hallazgo lateral que conviene registrar:** PayPhone ofrece también **split de pagos**. No se usa en este diseño porque RN-01 impide que Simplia custodie fondos, pero es la pieza que haría técnicamente viable un modelo de marketplace si alguna vez se reconsidera la alternativa C de la sección 4.3.

### 17.5 Recordatorios de pago

Deuda ya originada por el negocio. Tiene documento propio (SL-PMO-018) **porque cruza una frontera regulatoria que exige tratamiento aparte**: Meta prohíbe explícitamente la cobranza de deudas en WhatsApp.

---

## 18. Riesgos

| # | Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|---|
| R-01 | **Una plantilla contradice el paso de pago y el bot lo salta** | **Alta** | Alto | Revisión explícita de plantillas antes de liberar. Ya ocurrió con el árbol de preguntas (13.14) |
| R-02 | Webhook perdido deja cobros colgados | **Alta** | Medio | Botón de conciliación manual. Es obligatorio, no opcional |
| R-03 | Se aprueba un comprobante falso | Media | Alto | Tres verificaciones deterministas, anti-replay, revisión humana. **No se elimina: se reduce** |
| R-04 | Dos clientes pagan el mismo cupo | Baja | Alto | Reserva antes de cobrar más el índice único parcial (11.6) |
| R-05 | **Duda regulatoria sobre si somos pasarela de pagos** | Media | **Muy alto** | Consulta legal **antes** de liberar. Ver 19.1 |
| R-06 | Devolución imposible por API fuera de ventana | **Certeza** | Medio | Se diseña el camino manual como el normal (8.7) |
| R-07 | El negocio no revisa y el cliente queda esperando | Media | Medio | Plazo con escalamiento por correo |
| R-08 | Costo de IA con visión sorprende al negocio | Media | Bajo | Declararlo en el documento de costos y en la activación |
| R-09 | Columna de reportes solo en frontend | Media | Bajo | La advertencia de 13.8 y una prueba que cubra los seis sitios |
| R-10 | Se cuenta doble una venta manual más un cobro | Media | Medio | Bloqueo del campo cuando hay pago confirmado (13.4) |
| R-11 | Un negocio activa Cobros sin política de devolución | Media | Medio | Es requisito para activar (14.1) |
| R-12 | Prueba gratuita cobrando a consumidores reales | Baja | **Muy alto** | Bloqueo de tres capas, la real en base de datos (13.12) |

---

## 19. Limitaciones, supuestos y lo que no se pudo verificar

**Este capítulo no es un anexo.** Es material de decisión, y algunos puntos deben resolverse **antes** de escribir código.

Para cada uno: qué se intentó, por qué no se cerró, qué pasa si sale mal, y quién lo resuelve.

### 19.0 Estado de los pendientes al 8 de septiembre de 2026

Una segunda ronda de investigación cerró parte de lo que la primera dejó abierto. Éste es el estado real, sin maquillar:

| Pendiente | Estado | Dónde |
|---|---|---|
| API de Datafast: endpoints, credenciales, reembolsos | **CERRADO.** Corre sobre OPPWA. Tiene consulta de estado y reembolsos por API | 5.10 |
| Ambigüedad de DeUna | **CERRADO.** Sin API pública; solo vía agregador | 5.10 |
| Tokenización y cobro recurrente | **CERRADO, y corrige este documento.** Datafast tokeniza desde flujo alojado | 17.4 |
| Agregación bancaria (Prometeo) | **CERRADO. Descartado**, y por dos razones, no una | 19.6 |
| Emisión fiscal multi-inquilino (un proveedor emitiendo para muchos RUC) | **CERRADO. Sí es posible** y está productizado (Factuplan, AutorizadorEC). El `.p12` lo custodia el proveedor, no Simplia | **15.2-bis** |
| Elegibilidad de catálogo y carrito de WhatsApp en Ecuador | **PARCIAL.** No hay lista oficial por país, pero se confirmó algo más decisivo: **el carrito no aparece en catálogos servidos por la Cloud API**. Ver SL-PMO-017 §3.5 | 19.2 |
| Estructura real del webhook de pedido de Meta | **SIGUE ABIERTO** | 19.4 |
| ¿Somos "pasarela de pagos"? | **SIGUE ABIERTO — requiere abogado, no investigación** | 19.1 |
| ¿Meta aprueba plantillas utility de recordatorio? | **SIGUE ABIERTO — requiere enviarlas a revisión** | SL-PMO-018 §10.1 |
| Verificación independiente de transferencias en Ecuador | **CERRADO como imposible hoy.** No es limitación nuestra, es del país | 5.8, 19.5 |

**Los cuatro que siguen abiertos por investigación** (emisión fiscal multi-inquilino, elegibilidad de catálogo, webhook de pedido, y open finance) **no bloquean la fase 1 de servicios.** Los dos que sí bloquean —la consulta legal y la revisión de Meta— no se resuelven investigando: se resuelven preguntando a un tercero.

### 19.1 ¿Es SimpliaLeads una "pasarela de pagos" ante la ley ecuatoriana?

**[NO VERIFICADO — y es el bloqueante más importante del documento.]**

**Qué se intentó.** Localizar en la Resolución JPRM-2024-018-M y en la normativa asociada del Banco Central si un proveedor tecnológico que genera links de pago **sin custodiar fondos** entra en la definición de entidad de servicios auxiliares de pago. Se confirmó que "servicios de pasarela de pagos" **sí** figura como servicio autorizado, pero las definiciones están en un documento cuyo contenido no se pudo extraer, y no se encontró análisis jurídico que aclare el caso del intermediario técnico.

**Qué pasa si sale mal.** Si la respuesta es que sí califica, el módulo requiere autorización regulatoria antes de operar. **Eso no es un ajuste: es un permiso.**

**Quién lo resuelve.** Abogado ecuatoriano especializado en regulación financiera. **Pregunta exacta a formularle:**

> ¿Una empresa de software que, mediante la API de una pasarela autorizada y usando las credenciales del propio comercio, genera links de pago y recibe notificaciones de resultado, sin custodiar ni enrutar fondos en ningún momento, requiere autorización como entidad de servicios auxiliares del sistema financiero bajo la Resolución JPRM-2024-018-M o normativa conexa?

**Recomendación: resolver esto antes de la fase 2.** El diseño no cambia según la respuesta, pero el permiso para operar sí.

### 19.2 Disponibilidad de catálogo y carrito en una cuenta de WhatsApp ecuatoriana

**[NO VERIFICADO]** Relevante sobre todo para SL-PMO-017, pero se registra aquí porque afecta a cualquier función de comercio.

**Qué se intentó.** Localizar la lista oficial de países elegibles para las funciones de comercio de WhatsApp. La lista que se cita habitualmente (Brasil, Alemania, India, Indonesia, México, Reino Unido, Estados Unidos) proviene de un anuncio de **2019** sobre la aplicación WhatsApp Business, **no sobre la API en la nube**, y está desactualizada.

**Cómo se resuelve.** Probando con una cuenta real ecuatoriana. Es verificación de campo, no de escritorio.

### 19.3 Emisión fiscal por terceros

**[NO VERIFICADO]** Ver 15.12. Dos preguntas abiertas: si el organismo fiscal permite que un tercero emita por cuenta del contribuyente en este esquema, y si subir el certificado de firma electrónica a un SaaS incumple los términos de ese certificado.

**Si sale mal:** la facturación automática es imposible y el módulo se queda con el comprobante de cobro, que es lo que la v1 hace igualmente. **Impacto acotado**, por eso no bloquea.

**Quién lo resuelve.** Contador o abogado tributario ecuatoriano, más consulta al emisor elegido.

### 19.4 Estructura real del webhook de pedido de WhatsApp

**[NO VERIFICADO]** Los nombres de campo coinciden en tres fuentes secundarias independientes, pero no se pudo consultar la referencia primaria de Meta porque sus páginas se renderizan del lado del cliente.

**Por qué importa aquí:** es exactamente la clase de error que este repositorio ya pagó. Un cambio en la profundidad de un campo del historial de chat dejó a tres consumidores leyendo vacío durante tres días, **sin ningún error visible**, y el resultado fue que el bot confirmaba citas que nunca se creaban.

**Cómo se resuelve.** Capturando un webhook real antes de escribir el analizador.

### 19.5 Verificación bancaria independiente en Ecuador

**[VERIFICADO como imposible hoy]** No es una limitación de nuestro diseño, es del país. Ver 5.8. La consecuencia asumida es que la revisión humana es obligatoria.

**Se registra como limitación porque tiene fecha de caducidad:** el riel instantáneo de noviembre de 2026 (5.9) puede cambiarlo. Conviene revisar esta sección en el primer trimestre de 2027.

### 19.6 Agregación bancaria: Prometeo queda descartado, y ahora está verificado

**[VERIFICADO 2026-09-08 — antes era una sospecha, ahora es un hecho]** Se evaluó si un proveedor de agregación bancaria permitiría verificar transferencias en Ecuador y cerrar así el hueco de la sección 5.8.

Prometeo declara **65 % de cobertura de cuentas empresariales en Ecuador**, ofrece validación de cuentas y links de pago, y cubre 283 instituciones en 10 países. Pero su modelo de conexión es el que importa: **su endpoint `/login` autentica credenciales del usuario final**. Es agregación basada en credenciales de banca en línea, no consentimiento OAuth del banco. Manejan autenticación multifactor y devuelven una clave de sesión, y afirman no almacenar las credenciales.

**Queda descartado por dos razones independientes, y la segunda es la definitiva:**

1. Pedirle a una PyME el usuario y la contraseña de su banca en línea es una responsabilidad que no se debe asumir, con independencia de las garantías del proveedor.
2. **Y aunque se asumiera, no resuelve el problema.** Verificaría los movimientos de la cuenta *del negocio*, no que la transferencia *del cliente* ocurrió y corresponde a este cobro. Sería un extracto, no una confirmación.

**Conclusión: la sección 5.8 se mantiene sin cambios.** En Ecuador, hoy, la revisión humana sigue siendo la única opción, y el horizonte que lo cambia es el riel instantáneo de 5.9, no la agregación bancaria.

**[NO VERIFICADO]** Sigue sin confirmarse la existencia de una resolución que haría obligatorias las APIs de open finance desde abril de 2026. No se localizó en el registro del Banco Central y solo aparece en una fuente secundaria. Se trata como no confirmada.

### 19.7 Limitaciones conscientes de la v1

No son cosas sin verificar: son decisiones de alcance, tomadas a propósito.

| Limitación | Por qué se acepta |
|---|---|
| **Rendimiento Humano no filtra por cobros** | Muestra el total del negocio, igual que ya hace con el reparto de leads por producto. Cerrarlo es un cambio de políticas de seguridad aparte |
| **Sin puntuación compuesta con señal de pago** | Sección 13.7. Sacrificar la puntuación de interés es un mal intercambio |
| **Sin cobro recurrente** | 17.4. Requiere tokenización, que el flujo de redirección no da |
| **Sin emisión fiscal automática** | 15.2. No existe ni para uso interno de Simplia |
| **Devolución parcial solo con Kushki** | PayPhone no la soporta. Con otras pasarelas es manual |
| **Auto-aprobación desactivada** | 10.3. Sin verificación independiente no es prudente |

### 19.8 Supuestos de diseño que conviene discutir

Se listan explícitamente para que el equipo los cuestione en la lectura, no después.

1. **El negocio revisa comprobantes en horas, no en días.** Si en la práctica tarda días, la experiencia se degrada mucho y habría que replantear los plazos.
2. **El anticipo no espanta más clientes de los que salva en inasistencias.** La evidencia de la industria dice que no, pero **conviene medirlo por negocio** antes de recomendarlo como estándar.
3. **La mayoría preferirá link de pago sobre transferencia.** Si en Ecuador domina la transferencia, la carga de revisión humana será mayor que la prevista.
4. **Un solo cobro por conversación es suficiente.** El índice único de 11.3 lo impone. Si aparece el caso de dos servicios en una conversación, hay que revisarlo.
5. **La reserva de cupo con la misma duración que la ventana de pago es correcta.** Con agendas muy demandadas, 24 h de cupo bloqueado por alguien que no ha pagado puede ser demasiado.

---

## 20. Métricas de éxito

Sin esto no se puede saber si el módulo funcionó.

### 20.1 La métrica principal

**Reducción de la tasa de inasistencia**, medida por negocio, comparando antes y después de activar Cobros.

Se calcula con datos que **ya existen**: la tabla de citas y los eventos de completada / no se presentó. La línea base son los tres meses anteriores a la activación.

Es la métrica principal porque es el argumento de valor. Si no se mueve, el módulo no cumplió su promesa aunque cobre perfectamente.

### 20.2 Métricas del embudo de cobro

| Métrica | Qué diagnostica |
|---|---|
| Tasa de conversión de cobro (emitidos → pagados) | Salud general |
| Tiempo medio hasta el pago | Si los recordatorios están bien calibrados |
| Tasa de expiración | Si la ventana es demasiado corta |
| Distribución por método | Qué usa la gente de verdad |
| Tasa de rechazo por método | Si un método tiene un problema |
| Tiempo medio de revisión del negocio | Si el plazo se cumple |
| Comprobantes ilegibles al primer intento | Calidad de la instrucción del bot |
| Comprobantes duplicados detectados | Presión de fraude real |
| **Webhooks perdidos** (cerrados a mano) | **Fiabilidad del proveedor** |

La última es la más valiosa operativamente: es evidencia directa para decidir si un proveedor sirve.

### 20.3 Contra-métricas

Lo que hay que vigilar por si el módulo hace daño.

| Contra-métrica | Señal de alarma |
|---|---|
| Tasa de abandono tras pedir el pago | El anticipo espanta más de lo que salva |
| Conversaciones que llegan a agendar | Si baja, el cobro está filtrando demasiado |
| Quejas o traspasos a humano en el paso de pago | Fricción o desconfianza |
| Devoluciones sobre pagos | Se está cobrando mal |
| Tiempo hasta el primer cobro de un negocio nuevo | La configuración es demasiado compleja |

**La primera es la que puede invalidar el módulo entero para un negocio concreto**, y por eso se mide desde el primer día y no cuando alguien se queja.

---

## 21. Fases de implementación

| Fase | Contenido | Criterio de "listo" |
|---|---|---|
| **0** | **Consulta legal (19.1)** y captura de un webhook real | Respuesta escrita del abogado |
| **1** | Migración: 6 tablas, funciones de reclamo, bucket, cambios a la tabla de citas **y su índice**, purgado | `npm run check` verde. Prueba de cobertura de purgado pasa |
| **2** | Dominio puro más espejo para el entorno de funciones de borde, con pruebas de paridad | Paridad verde |
| **3** | Función de borde, adaptadores, receptor de webhooks, PDF de comprobante | Cobro real de extremo a extremo en un negocio de prueba |
| **4** | Onboarding e Integraciones | Un negocio se configura solo, sin ayuda |
| **5** | Prompt: bloque, plantillas, clasificador | **Previa revisión de contradicción de plantillas (13.14)** |
| **6** | n8n: compuertas más flujo nuevo generado | `verify:n8n` con reglas nuevas. Export sin desviaciones |
| **7** | Pestaña Cobros y ajustes a Seguimiento y Reportes | Los seis sitios de reportes cubiertos |
| **8** | Batería conversacional con negocio de prueba nuevo | Casos verdes. **Requiere aprobación de costo explícita** |

**El orden de las fases 5 y 6 no es arbitrario.** El prompt tiene que estar antes que n8n, porque las compuertas de n8n reaccionan a lo que el bot dice, y si las plantillas no existen todavía las compuertas no se pueden probar.

**La fase 0 va primero de verdad.** Construir siete fases y descubrir después que hace falta una autorización regulatoria sería el peor resultado posible de este documento.

---

## 22. Fuentes

**Plataformas y competencia**
- Jelou — Pagos en chat: https://jelou.ai/en/payments
- Jelou — Centro de ayuda, pagos en chat: https://help.jelou.ai/en/collections/12481485-pagos-en-chat

**Pasarelas de pago**
- PayPhone — API Link: https://docs.payphone.app/api-link
- PayPhone — Links de pago: https://docs.payphone.app/links-de-pago
- PayPhone — API Reverse: https://docs.payphone.app/api-reverse
- Kushki — Credenciales pública y privada: https://soporte.kushkipagos.com/hc/en-us/articles/360051935573-Public-and-private-API-key
- Kushki — Devoluciones, anulaciones y reembolsos: https://docs.kushki.com/cl/card-payments/refunds/manage-voids-and-refunds/

**WhatsApp y mensajería**
- Ventana de 24 horas: https://www.ycloud.com/blog/whatsapp-24-hour-conversation-window-explained
- Cambios de precios 2026: https://mmdsmart.com/blog/whatsapp-business-pricing-changes-2026-how-to-prepare/

**Evidencia independiente**
- Baymard Institute — Causas de abandono de carrito: https://baymard.com/blog/ecommerce-checkout-usability-report-and-benchmark
- Contentsquare (vía PPC Land) — Abandono tras experiencia deficiente con IA: https://ppc.land/bad-websites-lose-23-of-ai-referred-shoppers-to-rivals-contentsquare-finds/
- Forbes — Una mala experiencia con bot aleja al 30 %: https://www.forbes.com/sites/gilpress/2023/02/01/one-negative-chatbot-experience-drives-away-30-of-customers/
- Journal of Business Research — Fallos de bots en posventa: https://www.sciencedirect.com/science/article/abs/pii/S0148296326002651
- Nature (Humanities and Social Sciences Communications) — Estilo comunicativo y confianza: https://www.nature.com/articles/s41599-024-03212-0
- Acta Psychologica — Reacciones a fallos de bots: https://www.sciencedirect.com/science/article/pii/S0001691825000204
- Estudio clínico de reducción de inasistencia: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11023498/
- Consecuencias económicas de la inasistencia: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4714455/

**Legal y cumplimiento**
- Ley Orgánica de Defensa del Consumidor (Ecuador): https://www.dpe.gob.ec/lotaip/pdfenero/JURIDICO/a2/a2_ley_org_defen_consum.pdf
- Superintendencia de Protección de Datos Personales (Ecuador): https://spdp.gob.ec/politica-de-proteccion-de-datos/
- Guía LOPDP Ecuador: https://orizontel.ec/guia-lopdp-ecuador/

**Facturación electrónica Ecuador**
- Comparativa de emisores: https://factuplan.com.ec/blog/los-10-mejores-facturadores-electronicos-ecuador
- AutorizadorEC: https://autorizadorec.com/
- Factuplan API: https://docs.factuplan.com.ec/

**Datos de proveedor (citados con atribución, no usados como base de decisión)**
- Estadísticas de anticipos: https://schedulingkit.com/statistics/appointment-deposit-statistics
- Estadísticas de inasistencia: https://schedulingkit.com/statistics/no-show-statistics

---

## 23. Control del documento

| Control | Valor |
|---|---|
| Código y versión | SL-PMO-016 · v1.0 |
| Fecha | 8 de septiembre de 2026 |
| Estado | **Investigación y diseño. No implementado.** |
| Audiencia | Dirección, Producto, Tecnología, Operaciones, Legal |
| Documentos relacionados | SL-PMO-017 (productos), SL-PMO-018 (recordatorios de pago) |
| Bloqueante para avanzar | **Consulta legal de la sección 19.1** |
| Próxima revisión | Al recibir la respuesta legal, y en el primer trimestre de 2027 por el riel instantáneo (5.9) |
