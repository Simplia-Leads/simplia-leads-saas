# Desbloqueo de la integración de pagos PayPhone: geo-restricción y opciones de solución

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-003 |
| Versión | 1.3 |
| Fecha | 2026-12-29 |
| Estado | **Para decisión de Dirección** (el cobro con tarjeta ya opera gratis en modo prueba — ver §1-bis) |
| Propietario | Producto y Tecnología |
| Aprobador | Dirección Simplia |
| Audiencia | Dirección, Tecnología, Finanzas |
| Documento relacionado | SL-PMO-002 §30.6 (Estrategia de Pagos) · SL-PMO-001 CON-11 · SL-PMO-006 (cobro recurrente tokenizado — depende de este proxy) |
| Confidencialidad | Uso interno Simplia |

**Historial:** v1.0 (2026-07-19) — diagnóstico del geo-bloqueo y 3 opciones como propuesta. · v1.1 (2026-07-20) — se implementó y activó la Opción C (Cajita): el cobro con tarjeta **ya opera gratis en modo prueba**; la decisión se reformula a *cuándo/con qué herramienta* migrar al proxy pagado (ver §1-bis, §7-bis, §9). · **v1.2 (2026-07-22)** — investigación de proveedores con precios reales verificados (**gotcha: "VPS Ecuador" de marketing ≠ IP ecuatoriana real**, ver §7-bis); nueva §7-ter (*por qué un VPS y no un proxy comercial u otra nube*); nuevo Anexo C (*cómo verificar en 10 min que la IP es de Ecuador antes de pagar*); se hace explícito el **segundo motor** del proxy: el **cobro recurrente tokenizado (SL-PMO-006) lo vuelve obligatorio**, no solo un upgrade de seguridad. · v1.3 (2026-12-29) — se retira la concesión de §5.3 en el checkout: lo que dice el navegador ya no aprueba un pago; sin confirmación del servidor queda «En verificación» y Simplia decide (`docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md` §5, C2).

---

## 1. Resumen ejecutivo

El **pago en línea con tarjeta** (vía PayPhone) ya está **construido y probado** en Simplia Leads, pero **no se puede cobrar todavía**: PayPhone **bloquea las peticiones que salen de nuestro servidor en la nube** (alojado en Estados Unidos) por una política de seguridad geográfica. PayPhone lo confirmó por escrito (ticket DOC-870) y recomienda **originar la integración desde una ubicación no restringida** (en la práctica, Ecuador).

No es un error de nuestro código: el mismo cobro **funciona perfecto cuando la petición sale desde una red en Ecuador** y **falla (error 500) cuando sale desde la nube**. Además, nuestro proveedor de servidores (Supabase) **no permite fijar una IP de salida**, así que no basta con "pedir que habiliten nuestra IP".

**La decisión que necesita tomar Dirección** es cómo resolverlo, entre tres caminos con distinto costo y riesgo:

| Camino | Costo mensual | Confiabilidad | Nota |
|---|---|---|---|
| **A. Servidor puente en Ecuador** (recomendado) | ~USD 17–24 | Alta (garantizada) | Pasa el bloqueo con seguridad; no depende de nadie. Costo real de un proveedor con **IP ecuatoriana verificada** (ver §7-bis/Anexo B) |
| **B. Servidor puente barato + pedir habilitación a PayPhone** | ~USD 4–6 | Media (incierta) | Depende de que PayPhone acepte una IP extranjera |
| **C. Cobro desde el navegador del cliente** (sin servidor puente) | USD 0 | Alta para el pago | Gratis, pero **baja la seguridad** (ver §5.3) |

> **Corrección de costo (v1.2):** la v1.0/1.1 estimaba ~USD 9–15 basándose en proveedores de USD 9 tipo EcuaVPS. Al verificar (§7-bis), esos proveedores baratos **no confirman IP física ecuatoriana** — su marca dice "Ecuador" pero sus servidores están en EE.UU./Canadá, lo que **no resolvería el bloqueo**. El costo real de un VPS con **IP ecuatoriana confirmada** (p. ej. AVANETCO, físicamente en Quito) es **~USD 17–24/mes**. Sigue siendo marginal.

**Recomendación:** **Opción A** con un proveedor de **IP ecuatoriana verificada** (o "B primero, y A si PayPhone se niega"). El costo (~USD 17–24/mes) es marginal frente a los ingresos por suscripción (un solo cliente Starter paga USD 149/mes) y es la única opción que **garantiza** el funcionamiento sin sacrificar seguridad.

**Dos motivos para el proxy — el segundo lo vuelve OBLIGATORIO, no opcional:**
1. **Seguridad del pago inicial**: re-verificar cada cobro server-side en vez de confiar en el navegador del cliente. La concesión de la Cajita (§5.3) se retiró el 2026-12-29: si el servidor no logra confirmar el pago con PayPhone, queda «En verificación» y Simplia lo decide (`docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md` §5). Esto es un *upgrade* — mientras el volumen sea bajo se puede revisar a mano.
2. **Cobro recurrente tokenizado** (roadmap, SL-PMO-006): el cobro mensual automático corre en un **cron sin navegador** (servidor puro). Ahí **no existe** la Cajita client-side como puente → el proxy es **la única forma** de que la petición salga desde Ecuador. **Ya se solicitó a PayPhone la habilitación de tokenización (2026-07-22)**; cuando la aprueben, el proxy pasa de "cuándo lo hacemos" a "sin él no hay cobro recurrente automático". Ambas compuertas (habilitación + proxy) son independientes y pueden avanzarse en paralelo.

Mientras se decide, **el cobro por transferencia bancaria + revisión manual sigue operando normalmente** — el negocio no está detenido.

---

## 1-bis. Estado actual — qué YA está operando (actualización v1.1)

> **Novedad desde la v1.0:** ya **implementamos y activamos la Opción C (cobro desde el navegador del cliente, "Cajita")** y **funciona**. Es decir: **el cobro con tarjeta hoy ya opera — gratis — en modo prueba.**

Qué significa esto en concreto:

- ✅ Un cliente puede pagar con tarjeta en el checkout y el sistema lo aprueba solo; se verificó de punta a punta con tarjeta de prueba (pago aprobado en PayPhone, sin reversión, cuenta y suscripción creadas). Costo de infraestructura: **USD 0**.
- ⚠️ **Pero es "modo prueba" y con una concesión de seguridad**: como el geo-bloqueo impide que **nuestro servidor** re-verifique el pago, el sistema **confía en lo que el navegador del cliente reporta**. Eso es aceptable para probar y para volumen bajo que el equipo revisa a mano en el panel de PayPhone, **pero no es lo bastante seguro para cobrar dinero real a escala** (un cliente técnico podría, en teoría, simular un "pago aprobado" sin pagar).

**Por lo tanto, la pregunta para Dirección ya NO es "¿construimos el cobro con tarjeta?" (ya está), sino:**

> ### ¿CUÁNDO invertimos ~USD 5–15/mes en el "servidor puente" (Opción A/B) para volver el cobro con tarjeta **seguro para dinero real**, y **con qué herramienta**?

- **Hoy (gratis):** Opción C / Cajita en modo prueba. Sirve para demos, primeros clientes controlados y no detener nada.
- **Mañana (pago, ~USD 5–15/mes):** proxy en Ecuador (o foráneo con whitelist) → el servidor vuelve a verificar cada pago él mismo → **seguro para dinero real y sin revisar a mano**.

La sección **§7-bis** propone los disparadores de "cuándo conviene dar el paso"; las secciones **§5–§6** y el **Anexo B** detallan las herramientas y costos para elegir **cuál**.

> **Observación puntual (2026-08-19, primer pago con TARJETA REAL en producción):** el smoke test con dinero real ($1.00, tarjeta propia, Anexo A de SL-PMO-004) quedó con `metadata.verified_by = "server"` — es decir, el Confirm server-side **sí funcionó** esta vez, sin proxy. Posible explicación no confirmada: el geo-bloqueo documentado en §3 se probó contra `pay.payphonetodoesposible.com/api/button/Prepare` (flujo Botón); el Confirm de la Cajita pega a un dominio distinto, `paymentbox.payphonetodoesposible.com/api/confirm`, que podría no estar sujeto al mismo bloqueo — o pudo ser simple casualidad de qué IP de salida le tocó a Supabase Edge Functions esa llamada (no hay IP fija, CLAUDE.md). **Es una sola observación (n=1), no un patrón confirmado** — no cambia la recomendación de este documento. Seguir registrando `verified_by` de cada pago real con tarjeta; si se repite en `server` de forma consistente, revisar si sigue siendo necesario el proxy para la re-verificación del pago inicial (el proxy seguiría siendo obligatorio para el cobro recurrente tokenizado igual, SL-PMO-006 §2).

---

## 2. El problema, en una frase

> Tenemos el cobro con tarjeta listo, pero **PayPhone rechaza las peticiones porque salen de un servidor en el extranjero**; para activarlo hay que hacer que esas peticiones salgan **desde Ecuador** (o convencer a PayPhone de habilitarnos), y eso implica una decisión de costo.

---

## 3. Qué está pasando (con evidencia)

Cuando un cliente intenta pagar con tarjeta, nuestro sistema le pide a PayPhone que genere el cobro. Esa petición **sale desde nuestro servidor en la nube** (Supabase, alojado en Amazon Web Services, región de Estados Unidos). PayPhone responde con un **error 500** y no deja continuar.

Para descartar que fuera un problema nuestro, se hizo una prueba controlada: **la misma petición exacta** (mismo comercio, mismo monto, mismos datos), enviada de dos formas distintas:

| Desde dónde se envía la petición | Resultado |
|---|---|
| Nuestro servidor en la nube (Amazon, IP `52.91.52.84`, **Estados Unidos**) | ❌ **Error 500** — el servidor de PayPhone rechaza/cae |
| Una computadora en una red de **Ecuador** (misma petición, mismos datos) | ✅ **Correcto (200)** — PayPhone genera el cobro sin problema |

La **única diferencia** entre las dos pruebas es **el país desde donde sale la petición**. Todo lo demás (credenciales, tipo de aplicación, monto, formato) se verificó idéntico y correcto.

### Respuesta oficial de PayPhone (ticket DOC-870)

PayPhone confirmó el diagnóstico. En resumen, su respuesta indica:

- Dado que la integración se ejecuta desde **infraestructura de AWS**, si el origen de las peticiones corresponde a una ubicación restringida por sus políticas de seguridad, **el tráfico es bloqueado automáticamente**.
- Su **recomendación textual**: *"alojar la integración en una región no sujeta a estas restricciones, con el fin de evitar bloqueos relacionados con la ubicación de origen"*.
- Ofrecen una vía de revisión: enviar un correo a `requests.docs@payphone.app` con la IP de origen, país y evidencia, para que su equipo de infraestructura analice si es un bloqueo legítimo o un falso positivo (ver **Anexo A**).

---

## 4. Por qué pasa (causa raíz, en simple)

Se combinan dos hechos:

1. **PayPhone bloquea por ubicación/IP.** Por seguridad y antifraude, PayPhone bloquea el tráfico que viene de servidores en el extranjero o de ciertos proveedores de nube. Es una política de ellos, no algo que podamos "apagar".

2. **Nuestro servidor no tiene una dirección de salida fija ni ecuatoriana.** Las funciones de Simplia Leads corren en Supabase, que usa una red global de Amazon: **cada petición puede salir por una IP distinta de Estados Unidos**. Esto es una limitación conocida y documentada de Supabase ([documentación oficial](https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0)). Por eso **ni siquiera sirve pedirle a PayPhone que "habilite nuestra IP"**: no tenemos una sola IP, y ninguna es de Ecuador.

**Conclusión:** para que PayPhone acepte nuestras peticiones, esas peticiones tienen que **salir por una dirección que PayPhone no bloquee** — idealmente una **IP de Ecuador**. La forma estándar de lograrlo (recomendada por la propia Supabase) es poner un **pequeño "servidor puente" (proxy)** con IP fija: nuestro sistema le habla al puente, y el puente le habla a PayPhone.

```
HOY (no funciona):
  Cliente → Simplia (servidor nube EE.UU.) → ❌ PayPhone (bloquea)

CON SERVIDOR PUENTE (opciones A y B):
  Cliente → Simplia (servidor nube) → Puente (IP fija/Ecuador) → ✅ PayPhone
```

---

## 5. Las opciones para resolverlo

### 5.1 Opción A — Servidor puente en Ecuador  ★ recomendada

**Cómo funciona:** se contrata un **mini-servidor (VPS) en Ecuador** con IP ecuatoriana. Todas las peticiones a PayPhone pasan por ese servidor, así que PayPhone las ve venir **desde Ecuador** y las acepta.

```
Simplia (nube) → Puente en Ecuador (IP ecuatoriana) → PayPhone ✅
```

| Aspecto | Detalle |
|---|---|
| **Costo mensual** | **~USD 17–24/mes** (VPS con **IP ecuatoriana verificada**; p. ej. AVANETCO físicamente en Quito ~USD 17–19. **OJO:** proveedores más baratos tipo EcuaVPS ~USD 9 **no confirman IP física en Ecuador** — ver §7-bis y verificar con Anexo C antes de comprar) |
| **Costo de desarrollo** | Una sola vez: ~1 día de trabajo (montar el puente + conectar el sistema + probar) |
| **Mantenimiento** | Bajo: ~unos minutos al mes (actualizaciones del servidor) |
| **Tiempo a producción** | 1–2 días una vez aprobado |
| **Confiabilidad** | **Alta / garantizada** — IP de Ecuador pasa el filtro con seguridad, sin depender de que PayPhone apruebe nada |
| **Seguridad** | **Se mantiene** — el token de PayPhone y los datos sensibles siguen en el servidor, nunca en el navegador |

**Pros:** funciona con certeza; no depende de la buena voluntad de PayPhone; mantiene la seguridad actual.
**Contras:** costo mensual fijo; hay que administrar un servidor pequeño (aunque es mínimo).
**Riesgos:** que el proveedor ecuatoriano tenga baja disponibilidad (se mitiga eligiendo uno serio); punto único de falla (se mitiga con monitoreo y, si crece, redundancia).

### 5.2 Opción B — Servidor puente barato en el extranjero + solicitud a PayPhone

**Cómo funciona:** se usa un servidor puente **más barato** (con IP fija, pero fuera de Ecuador — p. ej. Brasil o EE.UU.) y se **solicita formalmente a PayPhone** que habilite esa IP (usando el correo del Anexo A).

| Aspecto | Detalle |
|---|---|
| **Costo mensual** | **~USD 4–6/mes** (IP de salida fija en Fly.io ~USD 3.60 + servidor chico ~USD 2; o un VPS en São Paulo ~USD 5) |
| **Costo de desarrollo** | El mismo que la Opción A (~1 día) |
| **Confiabilidad** | **Media / incierta** — la respuesta de PayPhone enfatiza que bloquean **por región**; podrían negarse a habilitar una IP extranjera |
| **Seguridad** | Se mantiene (igual que A) |

**Pros:** más barato.
**Contras / riesgos:** **depende de que PayPhone acepte** habilitar una IP extranjera, cosa que su propio correo pone en duda. Si se niegan, se pierde tiempo y hay que ir igual a la Opción A. **No hay garantía.**

### 5.3 Opción C — Cobro desde el navegador del cliente (sin servidor puente)

**Cómo funciona:** en lugar de que nuestro servidor le hable a PayPhone, el cobro se genera **directamente desde el navegador del cliente** (que está en Ecuador). Así la petición ya sale de Ecuador, sin necesidad de puente.

| Aspecto | Detalle |
|---|---|
| **Costo mensual** | **USD 0** — no requiere infraestructura extra |
| **Costo de desarrollo** | Medio: hay que rehacer parte del flujo de cobro (~1–2 días) |
| **Confiabilidad** | Alta para iniciar el pago |

**Pros:** gratis.
**Contras y RIESGOS (importantes):**
- **El "token" de PayPhone tendría que viajar al navegador del cliente**, en vez de quedarse protegido en el servidor. Es una llave que hoy cuidamos con celo; exponerla baja el estándar de seguridad.
- **La confirmación del pago** (el paso que verifica que el cobro realmente se aprobó) **también sale del servidor** y volvería a chocar con el mismo bloqueo. La alternativa sería **confiar en el aviso automático de PayPhone sin re-verificarlo**, lo que es más frágil ante errores o intentos de fraude.
- En resumen: **es gratis pero sacrifica dos principios de seguridad** que definimos en la estrategia de pagos (SL-PMO-002 §10 y §4). Solo debería elegirse si el costo mensual fuera un impedimento absoluto.

### 5.4 Opción descartada — Servicio gestionado tipo QuotaGuard

Existen servicios que "alquilan" una IP fija (p. ej. QuotaGuard, ~USD 19/mes). Se **descartan** porque **sus IPs son de Estados Unidos** → volveríamos a caer en el mismo bloqueo de PayPhone. Más caro y no resuelve el problema.

---

## 6. Comparación lado a lado

| Criterio | A. Puente en Ecuador | B. Puente barato + whitelist | C. Navegador del cliente |
|---|---|---|---|
| Costo mensual | ~USD 17–24 (IP EC verificada) | ~USD 4–6 | USD 0 |
| Costo de desarrollo (una vez) | ~1 día | ~1 día | ~1–2 días |
| ¿Garantiza pasar el bloqueo? | ✅ Sí | ⚠️ Incierto (depende de PayPhone) | ✅ Sí (para el pago) |
| Seguridad (token/verificación) | ✅ Se mantiene | ✅ Se mantiene | ❌ Se reduce |
| Mantenimiento | Bajo | Bajo | Ninguno |
| Dependencia de terceros | Solo del hosting | De PayPhone **y** hosting | Del webhook de PayPhone |
| Tiempo a producción | 1–2 días | 1–2 días (+ espera a PayPhone) | 2–3 días |

---

## 7. Recomendación

**Opción A — servidor puente en Ecuador.**

Justificación:
- Es la **única opción que garantiza** el funcionamiento **sin depender de que PayPhone apruebe nada** ni de que un tercero cambie de política.
- **Mantiene la seguridad** que definimos (token protegido, cada cobro re-verificado).
- El costo (~USD 17–24/mes, con IP ecuatoriana verificada) es **marginal** frente a los ingresos por suscripción (un solo cliente Starter paga USD 149/mes).

**Variante válida si se quiere minimizar costo:** *"B primero, A si falla"* — intentar la Opción B (más barata) enviando el correo a PayPhone (Anexo A); si se niegan o no responden en un plazo razonable, ejecutar la Opción A. Esto ahorra unos dólares al mes **si** PayPhone coopera, con la Opción A como red de seguridad.

**Sobre la Opción C:** ya está **en uso como puente temporal gratis (modo prueba)** y sirve para no detener nada. **No se recomienda como estado final de producción** con dinero real a escala, por las concesiones de seguridad que implica (§5.3). Es decir: C es el "mientras tanto"; A (o B→A) es el destino.

---

## 7-bis. ¿Cuándo conviene pagar el proxy? (disparadores) y ¿con qué herramienta?

### Cuándo dar el paso (de C gratis → A/B pagado)

No hace falta pagar el proxy "ya"; conviene hacerlo cuando se cumpla **cualquiera** de estos disparadores:

| Disparador | Por qué |
|---|---|
| Entra el **primer cliente real pagando con tarjeta** (no demo) | A partir de ahí hay dinero real: la re-verificación server-side deja de ser opcional. |
| El **volumen** de pagos con tarjeta crece y revisar cada uno a mano deja de ser práctico | El proxy automatiza la verificación; se acaba el trabajo manual. |
| Se quiere **dejar de revisar a mano** cada transacción en el panel de PayPhone | Con el proxy, el sistema confirma solo, sin intervención. |
| Aparece **cualquier señal de intento de fraude** o inconsistencia | La concesión de la Opción C es la única puerta a ese riesgo; el proxy la cierra. |

**Mientras ninguno se cumpla**, la combinación **transferencia bancaria + Cajita en modo prueba (revisada a mano)** cubre la operación sin costo. El gasto del proxy (~USD 5–15/mes) es marginal frente a **un solo** cliente Starter (USD 149/mes), así que en cuanto haya ingresos reales por tarjeta, **conviene pagarlo sin dudar**.

### Con qué herramienta (qué investigar y por qué esa y no otra)

El criterio central es **desde qué país "sale" la petición hacia PayPhone**. Ese es todo el problema. Por eso:

| Herramienta candidata | Costo aprox. | ¿Sirve? | Por qué |
|---|---|---|---|
| **VPS en Ecuador con IP ecuatoriana** (Opción A) — proveedor con datacenter físico confirmado en EC | ~USD 17–24/mes (IP verificada) | ✅ **Garantizado (si el datacenter es físicamente ecuatoriano)** | La petición sale **desde Ecuador** → PayPhone la acepta sin depender de nadie. **Recomendada — ver Anexo B para el proveedor concreto y Anexo C para verificar.** |
| **VPS foráneo con IP fija + pedir whitelist a PayPhone** (Opción B) — p. ej. Fly.io (IP fija ~USD 3.60) + servidor chico, o VPS en São Paulo | ~USD 4–6/mes | ⚠️ **Incierto** | Más barato, pero **depende de que PayPhone acepte** habilitar una IP extranjera (su propio correo lo pone en duda). Si se niegan, toca ir a la A igual. |
| **Servicio de IP fija gestionada tipo QuotaGuard** | Desde ~USD 19/mes | ❌ **No sirve** | Sus IPs son de **EE.UU.** → caería en el mismo geo-bloqueo. Más caro y no resuelve. **Descartada.** |
| **Proxies gratuitos / VPN gratis** | USD 0 | ❌ **No sirve** | Inestables, se caen, IPs compartidas y a menudo bloqueadas por antifraude. No aptos para cobrar. |

**⚠️ GOTCHA encontrado al investigar (2026-07-22):** el nombre comercial "VPS Ecuador" **NO garantiza** que el datacenter esté físicamente en Ecuador ni que la IP geolocalice como ecuatoriana — varios proveedores usan el nombre/marketing solo por enfocarse en clientes ecuatorianos, mientras sus servidores están en EE.UU./Canadá con baja latencia hacia Ecuador (útil para velocidad web normal, **inútil para pasar el geo-bloqueo de PayPhone**, que es el único requisito real aquí). Antes de contratar cualquier plan hay que **verificar el país de la IP asignada** (ej. `curl ifconfig.me` desde el VPS + consultar esa IP en un geolocalizador, o directamente probar una llamada real a PayPhone desde ahí) — no confiar en el nombre de marca. Ver Anexo B para el detalle por proveedor.

**Criterios para elegir el proveedor (al investigar):** (1) **datacenter físicamente en Ecuador confirmado** (no solo "optimizado para LATAM" o "baja latencia"); (2) **uptime/disponibilidad** serio (SLA); (3) **soporte** que responda; (4) precio. La recomendación operativa es **"B primero si se quiere ahorrar, A si PayPhone se niega"**, o ir **directo a A** si se prioriza certeza sobre ahorrar unos dólares — y dentro de A, priorizar el proveedor con ubicación física confirmada sobre el más barato.

---

## 7-ter. ¿Por qué un VPS y no otra alternativa? (descarte razonado)

La pregunta natural es *"¿no hay algo más fácil/barato que alquilar un servidor?"*. Se evaluaron las alternativas reales y todas fallan por el **mismo criterio único**: la petición a PayPhone debe salir por una **IP fija, estable y ubicada en Ecuador**. Esto descarta casi todo:

| Alternativa | ¿Por qué NO sirve? |
|---|---|
| **Nubes grandes** (AWS, Google Cloud, DigitalOcean, Vultr, Azure, Oracle Cloud) | **Ninguna tiene región en Ecuador.** Sus IPs son de EE.UU./Brasil/etc. → caen en el mismo geo-bloqueo. Da igual lo baratas o gratis que sean. |
| **Servicios de proxy comercial con "IPs de Ecuador"** (IPRoyal, Bright Data, Mars Proxies…) | (1) **IPs rotativas** — cambian en cada petición, imposible dar una IP estable a PayPhone; (2) **residenciales/datacenter marcadas por antifraude** — las pasarelas de pago suelen **bloquear** rangos de proxy conocidos, justo lo contrario de lo que buscamos; (3) **facturación por consumo (GB)**, cara e impredecible; (4) están pensadas para scraping/anonimato, **no** para ser el origen estable de un comercio legítimo. Un proxy comercial nos haría ver *más* sospechosos ante PayPhone, no menos. |
| **QuotaGuard / IP fija gestionada** | IP fija ✅ pero **de EE.UU.** ❌ → mismo bloqueo. Además ~USD 19/mes, sin ventaja. |
| **VPN comercial** (NordVPN, etc.) | Pensadas para un dispositivo humano, no para que un servidor enrute tráfico saliente de forma programática y estable. IPs compartidas y a menudo bloqueadas. |
| **Pedirle a Supabase una IP fija** | Supabase **no lo permite** para Edge Functions ([documentado oficialmente](https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0)). Es la causa raíz (§4). |
| **VPS pequeño con IP fija ecuatoriana** ✅ | **Cumple las 4 condiciones:** IP fija + estable + ecuatoriana + control total, por un costo fijo bajo (~USD 17–24/mes). Es la vía **estándar y recomendada por la propia Supabase** para este problema. |

**Aclaración importante — esto NO es "evadir" una restricción:** Simplia S.A.S. es una empresa **ecuatoriana real** (RUC 1793224254001) con una **cuenta de comercio legítima** en PayPhone. La **propia PayPhone recomendó** (ticket DOC-870, textual) *"alojar la integración en una región no sujeta a estas restricciones"* — o sea, Ecuador. El VPS es **la forma técnica de cumplir esa recomendación**, no de saltarse un control de seguridad. Por eso se descarta un proxy comercial de anonimato (nos pondría del lado equivocado) y se elige un servidor propio con IP ecuatoriana transparente.

**En una frase:** el VPS gana no por ser lo más barato, sino por ser **lo único que da una IP ecuatoriana fija y legítima** — que es, literalmente, todo el problema.

---

## 8. Riesgos y consideraciones transversales

- **Dependencia de PayPhone:** PayPhone podría endurecer o cambiar sus políticas de seguridad en el futuro. Ninguna opción nos blinda al 100 % de un tercero; la Opción A es la que menos depende de ellos.
- **Latencia:** agregar un puente suma un pequeño retraso a la operación de cobro (fracciones de segundo), **solo en el momento del pago**, no en el resto de la app. Es imperceptible para el usuario.
- **Mantenimiento del servidor puente:** un VPS requiere actualizaciones ocasionales de seguridad. Es mínimo, pero es una responsabilidad operativa nueva.
- **Seguridad del medio de pago (PCI):** en las opciones A y B, los datos de la tarjeta los procesa PayPhone en su página segura y el token vive en el servidor — no manejamos datos de tarjeta. En la Opción C, el token va al navegador, lo que reduce ese estándar.
- **Punto único de falla:** el puente es un componente nuevo; si se cae, el cobro con tarjeta se detiene (pero la transferencia manual sigue). Se mitiga con monitoreo básico.

---

## 9. Decisión de Dirección

> **Decisión** (marcar una):
> - [ ] **Seguir por ahora en la Opción C (Cajita, gratis, modo prueba)** — *interino, ya operando* — y migrar al proxy cuando se cumpla un disparador de §7-bis. **Riesgo asumido:** el servidor no re-verifica el pago (§5.3); se revisa a mano cada transacción en el panel de PayPhone.
> - [ ] **A** — Migrar ya a servidor puente en Ecuador (~USD 17–24/mes, IP EC verificada) — *recomendada para dinero real y requisito del cobro recurrente tokenizado (SL-PMO-006)*
> - [ ] **B** — Servidor puente barato + solicitud de whitelist a PayPhone (~USD 4–6/mes)
> - [ ] **B → A** — Intentar B; si PayPhone se niega, pasar a A
>
> **Presupuesto mensual aprobado (si aplica):** USD ____________
> **Disparador acordado para migrar de C a A/B:** ____________________
> **Responsable de ejecución:** ____________________
> **Fecha de decisión:** _______________  **Firma:** _______________

---

## Anexo A — Correo de escalamiento a PayPhone (necesario para la Opción B)

Enviar a **`requests.docs@payphone.app`**, con el asunto que PayPhone exige:

**Asunto:** `Bloqueo: The request is blocked – 1793224254001`

```
Estimado equipo de PayPhone:

Solicitamos revisión de un bloqueo por origen de IP que afecta nuestra integración
del Botón de Pago.

RUC del comercio: 1793224254001
Nombre del comercio: Simplia S.A.S.
Giro del negocio: Servicios de tecnología, desarrollo de software y soluciones
Software as a Service (SaaS).

Motivo detallado:
- Servicio utilizado: Botón de Pago por redirección (POST /api/button/Prepare y
  /api/button/V2/Confirm).
- Flujo de integración: nuestro backend (Simplia Leads SaaS) llama a /api/button/Prepare
  con el Token del comercio para generar la URL de pago; el cliente paga en la página
  hospedada de PayPhone y, al volver, el backend confirma con /api/button/V2/Confirm.
- Punto específico del error: la llamada a /api/button/Prepare responde HTTP 500
  ("Runtime Error") cuando se origina desde nuestro servidor en la nube. La misma
  petición, con el mismo Token/StoreID/monto, responde HTTP 200 correctamente cuando
  se ejecuta desde una red en Ecuador.

Información técnica del origen de las solicitudes:
- Dirección IP pública de origen de las solicitudes HTTP POST: 52.91.52.84
- País de origen: Estados Unidos (Amazon Web Services, región us-east-1)
- StoreID: fb0c0adb-6472-43c9-afe8-7016e00beaad
- Confirmamos que NO se utiliza VPN, proxy ni aplicativo que enmascare el origen real;
  la IP corresponde directamente a la infraestructura de nube donde corre el servicio.

Solicitud concreta:
- Solicitamos habilitar (whitelist) la IP de salida indicada para el StoreID señalado, o
  bien confirmar los requisitos para que nuestra integración desde servidor sea aceptada.

Información de contacto:
- Nombre: Justin Gomezcoello
- Teléfono: 0980267544
- Correo electrónico: justin.gomezcoello@simpliaconsulting.com

Evidencia: adjuntamos capturas del error 500 y de la respuesta exitosa desde Ecuador.

Quedamos atentos.
Saludos cordiales,
Justin Gomezcoello
Simplia S.A.S.
```

> **Nota:** si PayPhone confirma una IP fija a habilitar, esa IP debe ser la del **servidor puente** (no la de Supabase, que cambia). Por eso la Opción B ya asume montar el puente con IP fija antes de enviar este correo.

---

## Anexo B — Costos y fuentes de referencia

**Investigación de proveedores actualizada 2026-07-22** (precios reales verificados en sitio del proveedor; ver gotcha sobre ubicación física en §7-bis). Nuestro caso de uso es un proxy mínimo (relay de peticiones HTTP, un solo endpoint, sin carga real) — el plan más chico de cualquier proveedor sobra en recursos; el criterio de elección es **ubicación física real**, no potencia.

| Proveedor | Plan más barato | Precio/mes | Datacenter físico | Veredicto |
|---|---|---|---|---|
| **AVANETCO** | Jupiter (1GB/1 core/30GB) | **USD 19** | ✅ **Confirmado en sitio: "Physically Located in Ecuador Quito"** | ✅ **Recomendado** — es el único candidato barato con ubicación física confirmada por el propio proveedor en la página de producto |
| **VPS'N Server / VPSandServer** | Plan base | USD 23.99 | Datacenter "Tier III" en Quito (según su marketing) | ⚠️ Candidato válido, verificar ubicación al contratar (no se pudo confirmar con la misma certeza que AVANETCO) |
| **Servicomecuador** | No publicado (403 al hacer scraping, pedir cotización directa) | Variable | Empresa ecuatoriana, +20 años; el propio sitio ofrece **"IP de Ecuador o de EE.UU."** (elegir la de Ecuador explícitamente al contratar) | ⚠️ Candidato válido — contactar directamente, y **pedir explícitamente la IP de Ecuador**, no la de EE.UU. |
| **EcuaVPS** | Plan base | USD 9 | ⚠️ **Marketing dice "VPS Ecuador" pero fuentes indican servidores físicos en EE.UU.**, "optimizado para LATAM" con ~90ms de latencia a Ecuador — NO confirma IP ecuatoriana | ❌ **No usar sin antes verificar la IP real del servidor contratado** (`curl ifconfig.me` + geolocalizador, o probar una llamada real a PayPhone) — el precio bajo no compensa si no resuelve el geo-bloqueo |
| **CloudingHost** | V4 (4GB/2vCPU/70GB) | USD 6.95 | ❌ **Confirmado: datacenters en Virginia (EE.UU.) y Montreal (Canadá)**, ninguno en Ecuador | ❌ **Descartado** — no resuelve el geo-bloqueo pese al nombre/enfoque en Ecuador |
| **TheServerHost** | Plan base "Ecuador (Quito)" | USD 69 | Dice Quito, sin verificar en detalle | ❌ Descartado por precio — 3-7x más caro que AVANETCO sin ventaja clara |
| Fly.io — IP de salida fija (Opción B, foránea) | Static egress IP | ~USD 3.60 + servidor chico ~USD 2 | EE.UU./global — **requiere que PayPhone acepte whitelist** (incierto) | Solo si se opta por Opción B |
| QuotaGuard — IP fija gestionada | — | Desde USD 19 | EE.UU. | ❌ Descartada (mismo bloqueo) |

**Recomendación concreta:** **AVANETCO (USD 19/mes)** como primera opción por tener ubicación física en Quito confirmada directamente en su página de producto, sin necesidad de contactar ventas. Alternativa: **Servicomecuador**, pidiendo explícitamente la IP de Ecuador (no la de EE.UU. que también ofrecen) — puede salir más barato pero requiere cotización manual. **Antes de comprometerse con cualquiera**, hacer la verificación de una sola vez: levantar el plan más chico, correr `curl ifconfig.me` (o similar) desde el VPS, confirmar que la IP geolocaliza como Ecuador, y si es posible hacer una llamada de prueba real a la API de PayPhone desde ahí antes de construir el proxy completo.

**Fuentes:**
- Supabase Edge Functions sin IP de salida fija: https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0
- Fly.io pricing: https://fly.io/docs/about/pricing/
- QuotaGuard pricing: https://www.quotaguard.com/products/pricing
- AVANETCO: https://www.avanetco.com/ecuador-vps-hosting/
- EcuaVPS: https://www.ecuavps.com/vps-ecuador
- CloudingHost: https://www.cloudinghost.com/ecuador/vps-barato/
- Servicomecuador: https://www.servicomecuador.com/servidores-virtuales-alojamiento-con-ip-ecuador-quito/ (bloqueó scraping automatizado, visitar directo)
- VPS'N Server / VPSandServer: https://vpsandserver.com/ecuador-vps.html
- TheServerHost: https://theserverhost.com/vps/ecuador

---

## Anexo C — Cómo verificar en ~10 min que la IP es realmente ecuatoriana (ANTES de comprometerse)

El riesgo #1 de esta compra es pagar un plan "VPS Ecuador" cuya IP resulte estar en EE.UU. (§7-bis). La verificación es barata y rápida: casi todos los proveedores cobran por mes con cancelación a fin de mes, así que se contrata el **plan más chico**, se verifica, y si no sirve se cancela. **No construir el proxy completo hasta pasar esta verificación.**

**Paso 1 — Ver el país de la IP asignada.** Al crear el VPS te dan una IP pública. Desde el propio servidor (SSH) o pegando la IP en un geolocalizador:

```sh
# desde el VPS por SSH:
curl https://ipinfo.io          # devuelve country, region, city, org (ASN)
# o simplemente:
curl https://ifconfig.me        # devuelve la IP; luego pégala en ipinfo.io / iplocation.net
```

- ✅ **Sirve** si `country` = `EC` (Ecuador) y el `org`/ASN es un proveedor ecuatoriano.
- ❌ **No sirve** si `country` = `US`/`CA`/`BR` u otro — cancelar y probar otro proveedor.

**Paso 2 (definitivo) — Prueba real contra PayPhone.** La geolocalización de bases de datos a veces se equivoca; la prueba **autoritativa** es hacer la misma llamada que hoy falla desde la nube, ahora desde el VPS:

```sh
# desde el VPS, una llamada mínima a /api/button/Prepare con el Token/StoreID reales:
curl -i -X POST https://pay.payphonetodoesposible.com/api/button/Prepare \
  -H "Authorization: bearer <PAYPHONE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{ "amount": 100, "amountWithoutTax": 100, "clientTransactionId": "test-vps-001", "storeId": "<PAYPHONE_STORE_ID>", ... }'
```

- ✅ **Sirve** si responde **HTTP 200** (genera el pago) — es el mismo request que da **500** desde la nube de EE.UU. (§3). Si pasa a 200, el VPS resuelve el bloqueo: contratar y construir el proxy.
- ❌ **No sirve** si sigue dando **500** — la IP no está siendo aceptada por PayPhone; cancelar.

> **Regla de oro:** solo se declara "elegido" un proveedor cuando el **Paso 2 da 200**. El Paso 1 es un filtro rápido; el Paso 2 es la prueba que importa. Documentar el resultado (proveedor, IP, código HTTP, fecha) al retomar la construcción del proxy (`infra/payphone-proxy/`, ya existe el relay — ver SL-PMO-006 §4).

---

Confidencial — Uso interno Simplia