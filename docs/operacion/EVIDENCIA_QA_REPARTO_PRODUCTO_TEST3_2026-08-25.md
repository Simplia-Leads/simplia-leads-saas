# Evidencia QA — Reparto de leads por producto (Test 3 · Coriesgos)

**Fecha:** 2026-08-25
**Negocio:** Test 3 · Coriesgos Corredores de Seguros (`d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7`)
**Runbook de la feature:** `docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md`
**Guía de prueba manual (árbol de preguntas filtro):** `D:\tmp\GUIA_PRUEBA_TEST3_CORIESGOS.md`
**Reporte completo en Word (mismo contenido, formato para compartir, con todas las capturas incrustadas):** `docs/operacion/REPORTE_QA_PREGUNTAS_FILTRO_CATALOGO_RAG_Y_REPARTO_TEST3_2026-08-25.docx`

Este documento es el registro de QA de las tres entregas probadas juntas contra
Test 3 el 2026-08-25: **ajustes de UX del árbol de preguntas filtro**
(bloqueante/no bloqueante, opciones numeradas, "Responder todas"), **catálogo
de productos/servicios + RAG**, y **reparto de leads por producto y asesor**
— más el fix de arquitectura de §3.9 que salió de esta misma ronda de pruebas.

Este documento recoge la verificación end-to-end del reparto de leads por
producto/asesor y de dos bugs reales encontrados y corregidos en el camino,
con capturas reales tomadas entrando a la app (no mockups).

---

## 1. Dos bugs de producción corregidos

Durante la prueba conversacional aparecieron 2 ejecuciones fallidas en
`Technical Support Simplia Leads` (el workflow de errores):
`.../workflow/lwvhKbhFCKEPXJth/executions/22499` y `.../22503`.

**Causa raíz**: 5 nodos Postgres nuevos en `citas` y `reuniones`
(`log sql classification`, `log appointment status`,
`log appointment status cancelled`, `log appointment progress`,
`log qualifying answers` — instrumentación para auditar la reclasificación de
SQL del 2026-08-24, ver CLAUDE.md "SQL/`interesado` reclassification") escribían
`queryReplacement` como una lista de `{{ }}` sueltos incrustados en texto
literal (`=["{{ expr1 }}", "{{ expr2 }}"]`). Ese patrón concatena texto en vez
de producir un array real, y el nodo Postgres termina enviando menos
parámetros de los que la consulta espera (`there is no parameter $N`).

**Verificado en producción antes del fix**: las tres tablas destino
(`lead_sql_classifications`, `lead_qualifying_answers`,
`lead_appointment_status_events`) estaban en **0 filas cada una**, para
**todos los negocios**, desde que existe esa instrumentación — no era un
problema de Test 3 ni de las dos ejecuciones puntuales que se reportaron: los
5 nodos fallan siempre, en los dos workflows.

**Fix**: `scripts/n8n_fix_lead_logging_queryreplacement.mjs` — reescribe los 5
nodos al patrón ya probado en este mismo workflow (`RAG_SEARCH`, para el
embedding de 1536 dimensiones): **un solo** `{{ }}` envolviendo un array
literal de JS real, sin comillas ni `{{ }}` por elemento:

```
={{ [ $('Variables').first().json.project_id, ... ] }}
```

Aplicado y verificado en `citas` (156 nodos) y `reuniones` (167 nodos) —
`node scripts/n8n_fix_lead_logging_queryreplacement.mjs --apply`.

**Verificado después del fix**, con una conversación real (Maria Lopez, Test
3, producto Seguro de Vehículo Todo Riesgo): las tres tablas recibieron sus
filas correctamente —

```sql
select * from public.lead_sql_classifications order by created_at desc limit 5;
select * from public.lead_qualifying_answers order by created_at desc limit 10;
select * from public.lead_appointment_status_events order by created_at desc limit 5;
```

`lead_qualifying_answers` guardó las 3 variables capturadas
(`producto_interes`, `necesidad_principal`, `rango_inversion`) con el valor
exacto que el bot confirmó. `lead_appointment_status_events` guardó
`pending_data` y luego `scheduled`. `lead_sql_classifications` guardó
`sql_status=true`, `sql_reason='Intencion comercial explicita detectada'`.

---

## 2. Decisión: no adelantar la escritura de `producto`/`nombre_completo` turno a turno

Se observó que `producto` y `nombre_completo` quedan vacíos mientras la
conversación avanza, y solo se llenan al confirmar la cita. Evaluado y
**decidido dejarlo así**, no es un defecto:

- `nombre_completo` solo se detecta temprano si el cliente usa una frase
  explícita ("me llamo X", "mi nombre es X", "habla X"). Un "Juan Pérez" a
  secas no cuenta a propósito: el código ya documenta que un nombre mal
  adivinado es peor que uno tardío (`extraerNombre`, comentario en
  `EXTRAER_DATOS_TEMPRANO`).
- `producto` solo se detecta temprano si el cliente lo **menciona por
  nombre** en texto libre. Responder con el número de una opción ("2") no se
  puede resolver sin saber qué pregunta estaba activa — adivinar sería peor
  que no saber, así que se descarta a propósito.
- El hueco real (alguien responde por número y abandona antes de confirmar)
  ya tiene una salida segura y visible: el lead entra a la cola en la bandeja
  **"Sin asignar"**, no desaparece ni se le asigna un producto adivinado.
  Cerrar ese hueco del todo requeriría tocar el nodo de enrutamiento del
  árbol (generado, central, de alto riesgo) para un beneficio marginal frente
  al mecanismo de reparto, que ya degrada de forma segura. Se prioriza no
  tocarlo.

---

## 3. Reparto por producto y asesor — verificado en vivo

### 3.1 Datos de la prueba

Tres leads reales, generados hablándole a la API de Chatwoot (dispara el
mismo webhook que Telegram):

| Lead | Producto detectado | Asesor asignado |
|---|---|---|
| Maria Lopez (conv. 7) | Seguro de Vehículo Todo Riesgo | `qvncq5nqh3@gmeenramy.com` |
| Ana Torres (conv. 8) | Plan de Salud Prepagada | `dxpitunhuv@ruutukf.com` |
| Carlos Ruiz (conv. 9) | — (sin producto, simulando un lead manual) | — (Sin asignar) |

Los tres se movieron a `seguimiento_humano` manualmente (simulando el
traspaso automático de campañas a las 16 h) para verificar el disparo real del
reparto.

### 3.2 Ajustes → Equipo: asignar productos

Antes de asignar — nadie tiene productos, banner de aviso todavía no aplica:

![Equipo antes](evidencia_reparto_test3_2026-08-25/01_equipo_antes.png)

Diálogo de asignación, agrupado por categoría del catálogo:

![Diálogo de productos](evidencia_reparto_test3_2026-08-25/03_dialogo_productos_qvncq5nqh3_marcado.png)

Después de asignar — cada asesor muestra su producto, y el banner amarillo
avisa de leads sin cobertura:

![Equipo después](evidencia_reparto_test3_2026-08-25/04_equipo_despues.png)

### 3.3 Seguimiento — vista del administrador

Los 3 leads, cada uno con su asesor correcto (o "Sin Asignar") mostrado justo
bajo el nombre del lead:

![Seguimiento admin](evidencia_reparto_test3_2026-08-25/05_seguimiento_admin.png)

Verificado por SQL en paralelo (`lead_assignments`):

```
conversation_id=7 -> Seguro de Vehículo Todo Riesgo -> qvncq5nqh3@gmeenramy.com
conversation_id=8 -> Plan de Salud Prepagada        -> dxpitunhuv@ruutukf.com
conversation_id=9 -> (sin producto)                  -> sin asignar
```

### 3.4 Seguimiento — vista de cada asesor

`qvncq5nqh3@gmeenramy.com` (cubre Vehículo) ve **solo** su lead — "1 lead
filtrado" en la Cola de Trabajo Diaria, aunque "Citas Agendadas" (que no se
filtra, por diseño) sigue mostrando el total del negocio:

![Asesor vehículo](evidencia_reparto_test3_2026-08-25/06_seguimiento_asesor_vehiculo.png)

`dxpitunhuv@ruutukf.com` (cubre Salud) ve solo el suyo:

![Asesor salud](evidencia_reparto_test3_2026-08-25/07_seguimiento_asesor_salud.png)

### 3.5 Qué queda confirmado

- El reparto respeta el producto que el árbol/catálogo detectó.
- Un lead sin producto reconocible cae en "Sin asignar", visible solo al
  admin — no se pierde ni se asigna al azar.
- Cada asesor ve únicamente la Cola de Trabajo de sus productos; Citas
  Agendadas y Reportes siguen mostrando el total, tal como se decidió en el
  diseño original (no es un olvido).
- El diálogo de Ajustes → Equipo agrupa por categoría del catálogo y avisa de
  leads sin cobertura.

### 3.6 Nota operativa: cuenta de prueba sin contraseña confirmada

`qvncq5nqh3@gmeenramy.com` es una de las direcciones cuya invitación se quedó
en "Sent" (no "Delivered") en Resend — nunca llegó a fijar contraseña. Para
esta demo se le fijó la contraseña que el usuario indicó
(`auth.admin.updateUserById`, cuenta de prueba, acción reversible) para poder
iniciar sesión y mostrar la vista del asesor. No se hizo en cuentas reales de
ningún cliente.

---

## 3.7 Segunda ronda: onboarding, captura de datos y 8 escenarios conversacionales

A pedido del usuario, se amplió la verificación para cubrir también la
configuración de origen (onboarding) y más escenarios del árbol de preguntas
filtro. Reporte completo en Word (con las ~20 capturas):
`D:\tmp\Reporte_Completo_Test3_Coriesgos_2026-08-25.docx`.

**Onboarding (entrando como `platform_admin` → Suscripciones → Pruebas/Clientes
→ "Ver onboarding")**: el catálogo (5 fichas + un Excel con 10 más, ya indexado
— "3 fragmentos indexados", estado "Listo") y el árbol de 3 preguntas
coinciden exactamente con lo que el bot pregunta en producción.

![Catálogo](evidencia_reparto_test3_2026-08-25/onboarding_productos_y_servicios.png)
![Preguntas filtro](evidencia_reparto_test3_2026-08-25/onboarding_preguntas_filtro.png)

**8 escenarios conversacionales probados** (contra la API de Chatwoot, mismo
webhook que Telegram): flujo completo con P2 "varias" (Maria Lopez), flujo con
salto directo a P3 (Ana Torres), descalificación por la opción 3
(criptomonedas), pregunta NO bloqueante que no insiste y continúa, número de
opción inexistente que no se inventa, pregunta de detalle específico que se
deriva a un asesor (no es una limitación del RAG, es la regla de negocio de un
bróker regulado), y un lead sin producto ni conversación de bot (simulando una
carga manual). **7 de 8 correctos**, con captura de Chatwoot cada uno.

![No bloqueante continúa](evidencia_reparto_test3_2026-08-25/cw_escenario_C_no_bloqueante_bottom.png)
![Número inexistente](evidencia_reparto_test3_2026-08-25/cw_escenario_D_numero_invalido_bottom.png)
![Sin producto](evidencia_reparto_test3_2026-08-25/cw_conv9_sin_producto_bottom.png)

**Hallazgo pendiente (el 8vo escenario)**: una pregunta BLOQUEANTE con una
respuesta que no tiene nada que ver dio un resultado distinto en 3 intentos
con esperas generosas entre mensajes — una vez reformuló correctamente, dos
veces el bot dijo "¡Hasta pronto!" y cerró la conversación en la PRIMERA
respuesta ajena, en vez de reformular e insistir hasta dos veces antes de
darla por perdida (como sí hace en el resto del árbol). También se observó que
a veces la lista de opciones de P1 tarda un turno extra en aparecer después de
"Ahora puedo hacerle unas preguntas rápidas..." — se recupera sola con el
siguiente mensaje del cliente, no queda atascada.

![Hallazgo bloqueante](evidencia_reparto_test3_2026-08-25/cw_escenario_A_bloqueante_bottom.png)

**No se intentó un fix apresurado.** El nodo de enrutamiento del árbol de
preguntas es generado, central para el bot, y compartido por todos los
negocios — cambiarlo sin el tiempo para verificarlo con cuidado es más riesgo
que beneficio frente a un caso que, aunque inconsistente, nunca deja la
conversación atascada. Queda como pendiente para una sesión de depuración
dedicada.

## 3.8 El dashboard y las etiquetas que ahora se agregan en vez de sobrescribirse

Duda planteada por el usuario: desde que la auditoría SQL (§42-44 de
`N8N_WORKFLOW.md`) empezó a AGREGAR y QUITAR etiquetas individuales
(`Simplia added interesado`, `Simplia removed solicita_informacion`, etc. —
visto en todas las capturas de este documento), una misma conversación puede
tener varias etiquetas de "estado" coexistiendo a la vez (`interesado` +
`cita_agendada` + `seguimiento_humano`, verificado en varias de las
conversaciones de prueba). ¿El dashboard sabe interpretar eso correctamente?

**Revisado el código fuente de la clasificación de embudo**
(`src/domain/lead/stage.ts`, `resolveLeadStage`): **sí, ya está preparado
para esto** — no asume una sola etiqueta activa, resuelve por una cascada de
prioridad explícita (venta > cita > no calificado > seguimiento humano > SQL
> otro), evaluada en orden sin importar cuántas etiquetas coexistan:

```ts
if (hasAnyLabel(labels, getSaleStageLabels(tags))) return "sale";
if (hasAnyLabel(labels, getAppointmentStageLabels(tags))) return "appointment";
if (hasAnyLabel(labels, tags.unqualifiedTags || [])) return "unqualified";
if (hasAnyLabel(labels, tags.humanFollowupQueueTags || [])) return "followup";
if (hasAnyLabel(labels, tags.sqlTags || [])) return "sql";
```

Una conversación con `interesado` (sql) + `cita_agendada` (appointment) +
`seguimiento_humano` (followup) a la vez se clasifica correctamente como
**"appointment"** — la más avanzada de las presentes —, no como una mezcla
confusa ni como la última etiqueta añadida. No se necesitó ningún cambio de
código: el diseño ya contemplaba múltiples etiquetas simultáneas antes de que
existiera la auditoría SQL.

## 3.9 Actualización — la guarda determinista sí resolvió el hallazgo de §3.7

A pedido explícito del usuario se encaró el cambio de arquitectura que en
§3.7 se había dejado como pendiente. Detalle técnico completo en
`N8N_WORKFLOW.md` §47. Resumen: 2 nodos deterministas nuevos (sin IA) en cada
workflow, insertados en serie antes de generar la respuesta, que detectan
cuándo una pregunta bloqueante del árbol sigue sin una respuesta válida y le
inyectan al modelo una instrucción específica para ESE turno — reformular
primero, cerrar recién al segundo intento fallido.

Dos bugs de despliegue se encontraron y corrigieron en el camino (una rama
paralela que disparaba la generación dos veces, y una reasignación de una
constante) — ambos rompieron producción brevemente y se revirtieron de
inmediato desde el backup automático antes de aplicar el fix correcto.

**Medido en vivo, 10 conversaciones nuevas contra Coriesgos: 10 de 10
reformularon correctamente** (antes: ~20-33%), con la escalada al segundo
fallo cerrando con `PLANTILLA_NO_APLICA` como corresponde. Verificado sin
regresiones en los demás escenarios de este documento (§3.7) y en una cita
completa de punta a punta.

## 4. Estado dejado en Test 3

Los 3 leads de esta demo, la asignación de productos a los 2 asesores y el
banner de "Sin asignar" **se dejaron tal cual** para que el usuario pueda
entrar directamente y verlos sin volver a generarlos. Si se quiere limpiar
antes de la prueba manual por Telegram, avisar y se resetea igual que se hizo
el 2026-08-24.

## 5. Reporte Word para compartir

`docs/operacion/REPORTE_QA_PREGUNTAS_FILTRO_CATALOGO_RAG_Y_REPARTO_TEST3_2026-08-25.docx`
es la versión formateada de este mismo QA (resumen ejecutivo, metodología de
prueba, capturas incrustadas por escenario y conclusión), pensada para
compartir fuera del repo sin tener que abrir el Markdown y las carpetas de
capturas por separado. Se regenera con el script en la carpeta scratchpad de
la sesión que lo generó (docx + image-size) — si hace falta actualizarlo,
editar ese script y volver a copiarlo aquí encima, no editar el `.docx` a mano.
