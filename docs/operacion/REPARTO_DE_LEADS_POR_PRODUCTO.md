# Reparto de leads por producto y asesor

| | |
|---|---|
| **Versión** | 1.0 |
| **Fecha** | 2026-08-25 |
| **Estado** | Desplegado. Falta la prueba end-to-end en vivo con dos asesores reales. |
| **Alcance** | Cola de Trabajo Diaria, Ajustes → Equipo, `chatwoot-label-webhook`, workflows de citas y reuniones |

## 1. Qué problema resuelve

La "Cola de Trabajo Diaria" mostraba **todos** los leads con `seguimiento_humano`
a cualquiera que viera la pestaña. Los negocios reales tienen asesores
especializados por producto y necesitan que cada uno vea solo lo suyo, con
reparto equitativo cuando dos cubren el mismo producto.

## 2. Qué es "un producto"

El **valor canónico exacto**: el nombre de una ficha del catálogo o el valor que
captura el árbol de preguntas filtro. Es lo único que el bot sabe detectar.

La lista se **deriva en cada lectura**, no se guarda
(`src/domain/products/assignableProducts.ts` y su espejo Deno). Añadir una ficha
al catálogo crea el producto asignable de inmediato, sin sincronizar nada.
Guardarla como tabla habría que mantenerla al día desde tres sitios, y el modo de
fallo sería un asesor adscrito a un producto que ya no existe.

Los cuatro escenarios de configuración funcionan sin ramas especiales:

| Configuración | Productos asignables |
|---|---|
| catálogo + árbol | unión de los dos, deduplicada |
| solo catálogo | los nombres de las fichas |
| solo árbol | los `capture_value` |
| ninguno | ninguno; **todo** cae en "Sin producto" |

En la UI se agrupan por **categoría del catálogo**, con "marcar toda la
categoría" de un clic. Es lo que hace usable un catálogo de 60 fichas, y lo que
evitó inventar un nivel de "áreas comerciales" aparte — otra pantalla de
configuración que se desincronizaría del catálogo.

## 3. El camino completo de un lead

```
El cliente escribe "quiero el seguro de vehiculo"
  → EXTRAER_DATOS_TEMPRANO empareja contra producto_valores (cada turno)
  → escribe `producto` = "Seguro de Vehículo Todo Riesgo" en Chatwoot
       (solo si estaba vacío; nunca pisa)

El lead deja de responder
  → el workflow de Campañas aplica `seguimiento_humano`
  → Chatwoot dispara el webhook de etiquetas
  → chatwoot-label-webhook llama a assign_lead_to_advisor()
       → resuelve el producto contra la lista canónica
       → elige al asesor de ese producto con MENOS leads abiertos
       → escribe lead_assignments + refleja `responsable`/`asesor_id` en Chatwoot

El asesor entra a Seguimiento
  → solo ve los leads asignados a él
```

## 4. Los dos disparadores del reparto

**Desde el 2026-11-26 hay dos, no uno.**

**(a) El webhook de etiquetas.** Verificado sobre los JSON vivos: **citas y reuniones NO aplican
`seguimiento_humano`** (solo aparece en una nota adhesiva). El único escritor automático es el
workflow de Campañas. Pero además hay vías manuales (cambio de estado desde el dashboard) e
importación. `chatwoot-label-webhook` es el punto único por el que pasan esas cuatro.

**(b) La derivación del asistente** (`qualification-handoff-dispatcher` → `assignLeadOnHandoff`).
Hizo falta porque (a) depende de que **una persona** aplique `seguimiento_humano`, y eso en
producción no había pasado desde el 2026-08-25: comprobado en `cw.conversation_label_events_v2`, esa
etiqueta **no se ha aplicado nunca**, y `lead_assignments` tenía 3 filas en total, todas de la QA de
ese día. El reparto por producto estaba, de hecho, apagado. El asistente etiqueta `tiene_dudas`, no
`seguimiento_humano`.

El reparto va **antes** de resolver el destinatario del aviso, para que un negocio que silenció el
correo (`notify_doubts = false`) igual tenga sus leads repartidos.

**No se duplica:** `assign_lead_to_advisor` retorna antes si ya hay una fila `open`, así que la vía
(a) después de la (b) sobre el mismo lead no reasigna ni mueve `assigned_at` — justamente lo que
necesita el reloj del asesor en «Tiempo de respuesta»
(`docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`).

Por la vía (b) **no se refleja** `responsable`/`asesor_id` en el contacto de Chatwoot (`chatwoot:
null`): `lead_assignments` es la fuente de verdad, y leer el token de Chatwoot ahí pondría una
llamada externa en el camino del correo. Si el lead entra luego a la cola, (a) lo refleja.

### Límite de la vía (b): sin producto en las capturas del motor, no hay asesor

**Comprobado el 2026-11-30.** La vía (b) resuelve el producto **solo** desde `state.captures` del
motor (`qualification-handoff-dispatcher/index.ts`, `producto_interes || product || producto`), y esas
capturas se escriben **únicamente** desde las preguntas filtro: el `capture_variable` de una pregunta
o de una opción (`_shared/qualifying-runtime.ts`). Consecuencia:

| Caso | ¿Hay asesor? | ¿A quién llega el correo? |
|---|---|---|
| **Sin preguntas filtro**, aunque haya asesores con producto | **No** | solo al negocio |
| Con árbol, pero la derivación ocurre **antes** de capturar `producto_interes` | **No** | solo al negocio |
| Con árbol y `producto_interes` ya capturado | Sí | asesor **+** negocio |

Sin producto, `assign_lead_to_advisor` se salta entero el bloque `if v_product is not null`, devuelve
NULL y la fila nace en «Sin asignar». El correo entonces no tiene asesor que añadir.

Evidencia en producción (20 derivaciones): Test 3 Leads SaaS —0 preguntas filtro, 5 fichas de catálogo
y 2 asesores con producto— derivó dos veces con `captures: {}`. De las 18 derivaciones de negocios
**con** árbol, solo 4 llevaban `producto_interes`.

**El dato sí existe, pero en otro sitio:** `EXTRAER_DATOS_TEMPRANO` de n8n empareja cada mensaje
contra `producto_valores` —que se deriva del catálogo, con árbol o sin él— y escribe `producto` en los
atributos del contacto de Chatwoot. La vía (a) lo usa; la vía (b) lo ignora a propósito («la captura
del propio motor es más fiable que el atributo de Chatwoot»), y ese comentario solo se sostiene cuando
el motor capturó algo. **Pendiente, no implementado**: que (b) caiga al atributo de Chatwoot cuando
las capturas no traigan producto.

### El aviso llega al asesor

Hasta el 2026-11-26 el correo de «un lead necesita una persona» **nunca llegaba al asesor**:
`resolveHandoffRecipient` solo miraba `doubts_email → bot_events_email → dueño`, y `lead_assignments`
no se consultaba en ningún punto del envío. Ahora va al **asesor asignado y además** a esos correos
(`resolveHandoffRecipients`). Sin asesor, el destinatario es idéntico al de antes; si el correo del
asesor rebota, se reenvía sin él y el motivo queda en `last_error`.

**Nada de esto arranca sin productos cubiertos.** Un negocio sin filas en
`organization_member_products` recibe la fila con `assigned_user_id` nulo (bandeja «Sin asignar») y
el aviso sale como siempre. Es la primera cosa que revisar cuando alguien diga «no me llegó al
asesor»: el 2026-11-26, Prodeseg tenía 0 productos cubiertos.

Todo ese camino es **best-effort**: ese webhook alimenta el dashboard entero. Un
lead sin asesor cae a la bandeja del admin y se recupera; un webhook que revienta
pierde el evento. Y solo corre cuando el cambio de etiquetas **toca** la cola, no
en cada mensaje entrante.

Todo ese camino es **best-effort**: ese webhook alimenta el dashboard entero. Un
lead sin asesor cae a la bandeja del admin y se recupera; un webhook que revienta
pierde el evento. Y solo corre cuando el cambio de etiquetas **toca** la cola, no
en cada mensaje entrante.

## 5. El reparto no lleva contador

`assign_lead_to_advisor` elige al asesor elegible con **menos asignaciones
abiertas**. Se autoequilibra solo: con dos asesores a cero, el primer lead va a
uno al azar y el segundo va forzosamente al otro. Un contador explícito habría
que mantenerlo al cerrar, traspasar y eliminar asesores; esto no puede
desincronizarse.

`random()` solo desempata, cuando dos están exactamente igual de cargados.

**Medido contra la base real** (en transacción revertida): 10 leads del mismo
producto con 2 asesores → **5 y 5 exactos**.

`close_lead_assignment` es lo que mantiene sano ese contador. Sin cerrar al salir
de la cola, un asesor que ya resolvió 50 leads seguiría contando 50 abiertos y
dejaría de recibir.

## 6. Los huecos, que existen y se ven

Un lead cuyo producto **no cubre nadie** —o que no tiene producto— se guarda
igualmente con `assigned_user_id` nulo. Aparece en la bandeja **"Sin asignar"**,
que solo ve el admin, y Ajustes → Equipo avisa de cuántos hay.

Si esa fila no se creara, el lead sería invisible para todo el mundo. Es un hueco
de cobertura, no un fallo.

## 7. Al eliminar un asesor

El diálogo **obliga** a elegir destino si tiene leads abiertos: pasarlos a otro
asesor concreto, o devolverlos al reparto automático. Son conversaciones vivas
con clientes esperando; dejarlas caer en silencio a una bandeja que nadie mira es
la peor opción.

**Orden crítico**: primero se desactiva la membresía, luego se traspasa.
`assign_lead_to_advisor` solo considera miembros `active`, así que desactivar
antes es lo que garantiza que el reparto no le devuelva sus propios leads.

## 8. Decisiones que conviene no revertir

- **El sub-rol NO vive en `user_profiles`.** Su policy `update_self_profile` deja
  a cualquier usuario escribir su propia fila sin mirar qué columna toca: un
  operador podría auto-asignarse los productos del resto. Va en
  `organization_member_products`, que hereda la RLS de owner/admin.
- **`update_member_role` escribe LAS DOS tablas** (`organization_members` y
  `user_profiles`). El frontend lee una y las Edge Functions la otra; actualizar
  solo una deja permisos distintos según por dónde entre el usuario. Es un bug
  que ya existe para el fundador (`company_admin` vs `company_owner`) y que no
  conviene multiplicar.
- **El filtro por asignación se aplica ANTES que el buscador.** No es una protección —desde
  2026-11-27 un asesor puede cambiar de pastilla y ver los leads de otro a propósito— sino para que
  nadie llegue a un lead ajeno *sin querer*, por escribir un nombre en el buscador.
- **El `fold` de comparación está en TRES sitios** (dominio, espejo Deno, y el
  `jsCode` de n8n) y tiene que ser idéntico. Si divergen, el lead queda asignado
  a un producto que la cola no sabe filtrar, sin ningún error de por medio. Lo
  comprueba `tests/features/assignableProductsParity.test.mjs` contra el fuente
  del canonicalizador.

## 9. Límites conocidos

- **Una respuesta «2» a secas no se detecta.** Sin saber qué pregunta del árbol
  estaba activa, un número no se mapea. Se recupera al confirmar la cita.
- **Rendimiento Humano y Reportes siguen mostrando el total del negocio.** Se
  decidió filtrar solo la Cola de Trabajo. Calidad tampoco lleva el selector de asesor todavía (su
  «Responsable» es texto libre, no enlazable con `auth.users`).
- **La RLS de `cw.*` es ciega al rol, y eso ya es la política, no un agujero.** Cualquier miembro
  activo puede leer las conversaciones del negocio; el selector de asesor lo hace explícito en vez de
  aparentar lo contrario con un filtro de pantalla. Lo que da cuentas es el registro: toda acción
  sobre un lead queda con su actor y con el dueño del lead en `organization_action_log`
  (`PERFILES_DE_ASESOR_EN_LA_APP.md`). La ESCRITURA de `cw.conversation_label_events_v2` ya está
  cerrada: `authenticated` solo tiene `SELECT` (comprobado el 2026-11-30), aunque su política diga
  `ALL` — en Postgres hacen falta los dos.
- **Si el negocio renombra una ficha del catálogo**, la adscripción del asesor
  queda apuntando al nombre viejo. No se pierde en silencio: sale marcada como
  huérfana, en ámbar, en el diálogo de productos.

## 10. Verificación

```sh
npm run check        # typecheck, deno lint, ratchet 19/19, tests, build
npm run verify:n8n   # reglas §40 incluidas
```

En vivo, sobre Test 3 (Coriesgos): invitar dos operadores con productos
distintos, conversar por Telegram hasta `seguimiento_humano`, y comprobar
`lead_assignments`, los atributos `responsable`/`asesor_id` en Chatwoot y que
cada operador solo ve lo suyo.

**Verificado en vivo 2026-08-25** — dos asesores, dos productos, tres leads
reales (incluida la bandeja "Sin asignar"), con capturas de pantalla del
admin y de cada asesor: `docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md`.
Esa misma sesión encontró y corrigió un bug de producción sin relación directa
con este reparto pero descubierto probándolo: 5 nodos Postgres nuevos de
auditoría SQL (`log sql classification`, `log qualifying answers`, etc., en
`citas` y `reuniones`) llevaban desde su creación sin escribir una sola fila
en `lead_sql_classifications`/`lead_qualifying_answers`/`lead_appointment_status_events`
por un `queryReplacement` mal formado — corregido con
`scripts/n8n_fix_lead_logging_queryreplacement.mjs`, ver el documento de
evidencia para el detalle.
