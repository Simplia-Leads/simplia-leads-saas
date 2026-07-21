# Desbloqueo de la integración de pagos PayPhone: geo-restricción y opciones de solución

| Campo | Valor |
|---|---|
| Código documental | SL-PMO-003 |
| Versión | 1.1 |
| Fecha | 2026-07-20 |
| Estado | **Para decisión de Dirección** (el cobro con tarjeta ya opera gratis en modo prueba — ver §1-bis) |
| Propietario | Producto y Tecnología |
| Aprobador | Dirección Simplia |
| Audiencia | Dirección, Tecnología, Finanzas |
| Documento relacionado | SL-PMO-002 §30.6 (Estrategia de Pagos) · SL-PMO-001 CON-11 |
| Confidencialidad | Uso interno Simplia |

**Historial:** v1.0 (2026-07-19) — diagnóstico del geo-bloqueo y 3 opciones como propuesta. · **v1.1 (2026-07-20)** — se implementó y activó la Opción C (Cajita): el cobro con tarjeta **ya opera gratis en modo prueba**; la decisión se reformula a *cuándo/con qué herramienta* migrar al proxy pagado (ver §1-bis, §7-bis, §9).

---

## 1. Resumen ejecutivo

El **pago en línea con tarjeta** (vía PayPhone) ya está **construido y probado** en Simplia Leads, pero **no se puede cobrar todavía**: PayPhone **bloquea las peticiones que salen de nuestro servidor en la nube** (alojado en Estados Unidos) por una política de seguridad geográfica. PayPhone lo confirmó por escrito (ticket DOC-870) y recomienda **originar la integración desde una ubicación no restringida** (en la práctica, Ecuador).

No es un error de nuestro código: el mismo cobro **funciona perfecto cuando la petición sale desde una red en Ecuador** y **falla (error 500) cuando sale desde la nube**. Además, nuestro proveedor de servidores (Supabase) **no permite fijar una IP de salida**, así que no basta con "pedir que habiliten nuestra IP".

**La decisión que necesita tomar Dirección** es cómo resolverlo, entre tres caminos con distinto costo y riesgo:

| Camino | Costo mensual | Confiabilidad | Nota |
|---|---|---|---|
| **A. Servidor puente en Ecuador** (recomendado) | ~USD 9–15 | Alta (garantizada) | Pasa el bloqueo con seguridad; no depende de nadie |
| **B. Servidor puente barato + pedir habilitación a PayPhone** | ~USD 4–6 | Media (incierta) | Depende de que PayPhone acepte una IP extranjera |
| **C. Cobro desde el navegador del cliente** (sin servidor puente) | USD 0 | Alta para el pago | Gratis, pero **baja la seguridad** (ver §5.3) |

**Recomendación:** **Opción A** (o "B primero, y A si PayPhone se niega"). El costo (~USD 9–15/mes) es marginal frente a los ingresos por suscripción y es la única opción que **garantiza** el funcionamiento sin sacrificar seguridad.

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
| **Costo mensual** | **~USD 9–15/mes** (mini-VPS ecuatoriano; p. ej. EcuaVPS desde ~USD 9) |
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
| Costo mensual | ~USD 9–15 | ~USD 4–6 | USD 0 |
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
- El costo (~USD 9–15/mes) es **marginal** frente a los ingresos por suscripción (un solo cliente Starter paga USD 149/mes).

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
| **VPS en Ecuador con IP ecuatoriana** (Opción A) — p. ej. EcuaVPS / proveedores con datacenter en EC | ~USD 9–15/mes | ✅ **Garantizado** | La petición sale **desde Ecuador** → PayPhone la acepta sin depender de nadie. **Recomendada.** |
| **VPS foráneo con IP fija + pedir whitelist a PayPhone** (Opción B) — p. ej. Fly.io (IP fija ~USD 3.60) + servidor chico, o VPS en São Paulo | ~USD 4–6/mes | ⚠️ **Incierto** | Más barato, pero **depende de que PayPhone acepte** habilitar una IP extranjera (su propio correo lo pone en duda). Si se niegan, toca ir a la A igual. |
| **Servicio de IP fija gestionada tipo QuotaGuard** | Desde ~USD 19/mes | ❌ **No sirve** | Sus IPs son de **EE.UU.** → caería en el mismo geo-bloqueo. Más caro y no resuelve. **Descartada.** |
| **Proxies gratuitos / VPN gratis** | USD 0 | ❌ **No sirve** | Inestables, se caen, IPs compartidas y a menudo bloqueadas por antifraude. No aptos para cobrar. |

**Criterios para elegir el proveedor (al investigar):** (1) **IP ecuatoriana real** (no "LATAM" genérico); (2) **uptime/disponibilidad** serio (SLA); (3) **soporte** que responda; (4) precio. La recomendación operativa es **"B primero si se quiere ahorrar, A si PayPhone se niega"**, o ir **directo a A** si se prioriza certeza sobre ahorrar unos dólares.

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
> - [ ] **A** — Migrar ya a servidor puente en Ecuador (~USD 9–15/mes) — *recomendada para dinero real*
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

| Concepto | Costo | Fuente |
|---|---|---|
| Supabase Edge Functions — sin IP de salida fija (por eso hace falta un puente) | — | https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0 |
| Fly.io — IP de salida fija (static egress IP) | ~USD 3.60/mes + servidor chico ~USD 2/mes | https://fly.io/docs/about/pricing/ |
| QuotaGuard — IP fija gestionada (descartada, IP de EE.UU.) | Desde USD 19/mes | https://www.quotaguard.com/products/pricing |
| EcuaVPS — VPS en Ecuador con IP ecuatoriana | Desde ~USD 9/mes | https://www.ecuavps.com/vps-ecuador |
| Otros proveedores con datacenter en Ecuador | Variable | TheServerHost, VPS'N Server, Servicomecuador (búsqueda "VPS Ecuador IP local") |

Confidencial — Uso interno Simplia