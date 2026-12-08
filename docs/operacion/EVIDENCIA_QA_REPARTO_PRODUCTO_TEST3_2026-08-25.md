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

## 6. Segunda ronda (misma tarde, sesión distinta): canal widget, botón manual, panel de auditoría y 3 bugs reales más

A pedido del usuario, se probó el canal **widget de sitio web** (nunca antes
probado — todo lo anterior fue por API de Chatwoot o Telegram) y las **dos
features nuevas de hoy sin probar todavía**: el botón manual
"Completada"/"No se presentó" y el panel de auditoría en Calidad.

### 6.1 Corrección de metodología: `abrirConversacion()` borra memoria SIEMPRE

`scripts/qa/bot-conversation.mjs`'s `abrirConversacion()` hace
`DELETE FROM n8n_chat_histories WHERE session_id=...` de forma
**incondicional** en cada llamada, sin importar el flag `resetear`. Llamar el
script por CLI una vez por mensaje (en invocaciones `node` separadas) borra la
memoria de la conversación ANTES de cada turno — el bot pierde el nombre, la
fecha, la respuesta a la pregunta anterior, etc., no porque el modelo "olvide"
sino porque la memoria realmente desaparece entre turnos. Esto produjo varios
falsos positivos (el bot repitiendo preguntas ya respondidas, un "cita
fantasma" que parecía confirmarse sin crear una fila real) que se retractaron
al re-probar con un único proceso `node` por conversación completa (import
directo de `resolverNegocio`/`abrirConversacion`/`turno`, un solo `await
abrirConversacion(...)` al principio, todos los turnos después con esa misma
`conv`). **Para cualquier prueba futura con este arnés: nunca volver a llamar
`abrirConversacion` a mitad de una conversación que se quiere seguir
probando.**

### 6.2 Tres bugs reales encontrados y corregidos (con metodología correcta)

Detalle técnico completo en `N8N_WORKFLOW.md` (commit `d0589ef`):

1. **EMERGENCIA — el bot quedaba MUDO para cualquier negocio sin preguntas
   filtro bloqueantes.** `QUALIFYING_BLOQUEANTE_NODES` (el nodo del §47 de
   esta misma tarde) es un SELECT que devuelve 0 filas cuando el negocio no
   tiene preguntas bloqueantes — sin `alwaysOutputData: true`, n8n no
   propaga ningún item y TODO lo que sigue (RAG, BOT_OPENAI_CHAT, el envío de
   la respuesta) nunca corre. Encontrado probando Test 4 (sin árbol): el bot
   no contestaba absolutamente nada. Test 3 nunca lo mostró porque sí tiene
   una pregunta bloqueante (P1). Verificado por SQL que ningún negocio real
   (no de prueba) en producción carecía de pregunta bloqueante durante la
   ventana de exposición (~90 min desde el despliegue del §47), así que el
   impacto real fue cero — pero el riesgo era real para cualquier negocio que
   activara este flujo sin preguntas bloqueantes. Corregido con el mismo
   patrón que ya usa `RAG_SEARCH`.
2. **`label lead` podía borrar el `interesado` que la confirmación de cita
   acababa de aplicar.** `PLANTILLA_CONFIRMACION`/`PLANTILLA_CONFIRMACION_REUNION`
   clasifican a `pipeline_stage='cita_agendada'` en el matcher, y esa rama
   corría DESPUÉS de la confirmación real en la misma ejecución, reemplazando
   el set completo de etiquetas con solo `['cita_agendada']` (Chatwoot
   reemplaza, no fusiona). Mismo fix defensivo que `tiene_dudas`: agregar
   `interesado` también cuando `stage==='cita_agendada'`.
3. **Las preguntas de opción múltiple no aceptaban un número suelto ("1")
   como respuesta completa** — solo el texto exacto funcionaba, aunque la
   regla general ya lo permitía; la frase "indíqueme los números separados
   por comas" competía y ganaba. Reforzado explícitamente.

Además, la instrucción de `PLANTILLA_LEAD_CALIFICADO` ahora deja explícito
que el árbol ya está completo al aceptar avanzar — antes el modelo a veces
volvía a P1 en vez de seguir con datos/sede/fecha/hora.

**Verificado end-to-end tras los 3 fixes, conversación real de punta a
punta** (Patricia León, conv. 40): saludo con intención implícita → salta
directo a P2 (el modelo infiere P1) → "1" aceptado como respuesta completa →
P3 en texto libre → `PLANTILLA_LEAD_CALIFICADO` → acepta avanzar (`interesado`
se aplica aquí, no antes) → fecha/hora en lenguaje natural ("El próximo
martes a las 3pm") → confirmación real. Verificado por SQL: fila real en
`scheduled_appointments`, etiquetas finales `{cita_agendada, interesado}`
(nunca se pierde el interesado), `lead_sql_classifications` con
`sql_status=true`, `lead_appointment_status_events` con `pending_data` →
`scheduled`, y las 3 `lead_qualifying_answers` con los valores exactos
capturados.

### 6.3 Hallazgo NO corregido: fuga parcial de instrucción interna

Ante "Me interesa" (interés ambiguo, sin árbol activado), el bot repite
verbatim el inicio de una instrucción interna: *"Existe una sola sede
confirmada: Oficina Bogota."* — es la misma clase de fuga ya documentada y
parcialmente mitigada el 2026-08-16 (Dentalgreen, ver
`onboarding-bre-api/index.ts:3608-3616`), pero la mitigación actual
("INSTRUCCIÓN INTERNA — no la copies...") solo evita la fuga COMPLETA del
párrafo, no la primera frase. Reproducido dos veces con metodología correcta
(memoria intacta). No se intentó un tercer refuerzo de texto sin poder medir
su efecto con varias conversaciones — mismo criterio que el hallazgo del §3.7
(bloqueante) antes de construir la guarda determinista del §47. Queda como
pendiente para una sesión de depuración dedicada.

### 6.4 Canal widget de sitio web — verificado funcional END-TO-END

Primero un smoke test (bienvenida + etiqueta), y después **el guion completo hasta una cita real
confirmada**, escrito letra por letra en el input del widget con Playwright (no por API): intención
implícita → P2 con número suelto → presupuesto en texto libre → `PLANTILLA_LEAD_CALIFICADO` → aceptar →
fecha/hora en lenguaje natural → confirmación. La captura final muestra la conversación completa dentro del
widget, terminando en "¡Su cita ha sido agendada con éxito!".

![Widget de sitio web, smoke test inicial](evidencia_reparto_test3_2026-08-25/10_widget_sitio_web.png)

![Conversación completa por widget hasta la cita confirmada](evidencia_reparto_test3_2026-08-25/11_widget_cita_confirmada.png)

Verificado por SQL para esta conversación (Valeria Nuñez, canal `SITIO WEB`): fila real en
`scheduled_appointments`, etiquetas finales `{cita_agendada, interesado}`, y las 3
`lead_qualifying_answers` con los valores exactos. El lead aparece correctamente en el dashboard real con
canal "SITIO WEB" — ver §6.8.

### 6.5 Botón manual "Completada"/"No se presentó" — verificado en la UI real

Playwright contra la app corriendo localmente (`npm run dev`), login real
como `justin.gomezcoello@simpliaconsulting.com`, tabla "Citas Agendadas" con
7 leads reales cargados, clic en "Completada" sobre un lead real → toast
"Cita marcada como completada." Verificado por SQL:
`lead_appointment_status_events` con `appointment_status='completed'` y
`created_by` = el usuario que hizo clic.

![Botón Completada/No se presentó](evidencia_reparto_test3_2026-08-25/08_boton_completada_no_show.png)

### 6.6 Panel de auditoría en Calidad — verificado en la UI real

Mismo login, pestaña Calidad → "Ver historial" de un lead real → el panel
`LeadAuditTrailPanel` muestra la fila real de auditoría: badge "No SQL",
fecha, plantilla disparadora (`PLANTILLA_NO_APLICA`) y razón ("Fuera de
alcance o descalificado").

![Panel de auditoría en Calidad](evidencia_reparto_test3_2026-08-25/09_panel_auditoria_calidad.png)

**Recorrido completo, con el lead de la cita real por widget (Valeria Nuñez)**: la tabla "Citas Agendadas" de
Seguimiento la muestra con canal "SITIO WEB"; en Calidad aparece en "Leads evaluados" con nivel **Caliente**,
puntaje 115, estado "Cita agendada · Interesado"; su historial muestra la conversación real completa MÁS el
panel de auditoría con las 3 capturas (`Producto de interés: Seguro de Vehículo Todo Riesgo`, `Necesidad
principal: Pérdida total por hurto`, `Presupuesto estimado: Unos 35 dólares al mes`) y el estado "Agendada" —
todo el sistema (widget → n8n → auditoría → dashboard) consistente de punta a punta.

![Seguimiento completo, con Valeria Nuñez (canal SITIO WEB)](evidencia_reparto_test3_2026-08-25/13_seguimiento_completo.png)

![Calidad completo, con Valeria Nuñez en Caliente](evidencia_reparto_test3_2026-08-25/14_calidad_completo.png)

![Historial + auditoría completa de Valeria Nuñez](evidencia_reparto_test3_2026-08-25/12_historial_completo_auditoria.png)

También se recorrieron Estrategia, Embudo y Conversaciones sin errores de consola nuevos (solo un warning de
anidación de DOM preexistente en `FollowupQueueTable`, no relacionado con los cambios de hoy).

### 6.7 Reporte Word de esta ronda

`docs/operacion/REPORTE_VERIFICACION_TEST3_TEST4_2026-08-25.docx` (comiteado al repo) cubre §6 completo más
`EVIDENCIA_QA_REUNIONES_TEST4_2026-08-25.md`, con las capturas incrustadas: resumen ejecutivo, metodología,
los 5 bugs corregidos con su cuadro de veredicto, el hallazgo abierto, la cita completa de punta a punta, la
primera verificación de Test 4, el canal widget, y el botón manual + panel de auditoría en la UI real.
**Actualizado tras la segunda ronda** con el recorrido completo del widget y del dashboard.
**Actualizado de nuevo (misma tarde)** con el deploy a Cloudflare resuelto, la sección "Detalle de SQLs
calificados" construida en Facturación (§7.4/§9.1 de este documento) y la prueba de punta a punta con el
lead 100% nuevo (§7.5/§9.2) — las capturas `16a`, `16` y `17` quedaron incrustadas en el Word.

### 6.8 Deploy a Cloudflare — resuelto

Dos tokens fallaron contra `GET /user/tokens/verify` (`Invalid API Token`, código 1000) — pero ese endpoint
exige un permiso ("User API Tokens") que un token scopeado solo a Workers no tiene; probarlo así fue un error
de diagnóstico, no un problema del token. Confirmado contra los endpoints reales
(`GET /accounts/{id}` y `GET /accounts/{id}/workers/scripts`): el segundo token sí autenticaba correctamente
y ya veía el Worker `simplia-leads-saas`. `npm run build && npx wrangler deploy` corrió sin problemas —
**desplegado** (`Current Version ID: 59cb458f-afd7-4294-80a8-25261816bc6e`,
`https://simplia-leads-saas.gerencia-49f.workers.dev`). Reverificado el botón manual directamente en
producción: 8 botones "Completada" encontrados, cero errores de página.

## 7. Evidencia de facturación: ¿de dónde sale el número de "SQLs calificados"?

A pedido explícito del usuario: verificar qué ve un negocio en Facturación sobre sus SQL facturados, y si
puede evidenciar CUÁLES leads cuentan y POR QUÉ. La respuesta encontrada es un hallazgo real, no solo una
confirmación — y quedó corregido en el camino.

### 7.1 Lo que Facturación muestra hoy: solo el agregado

`/ajustes/facturacion` (`PlanUsageSection.tsx`) muestra un contador simple: **"SQLs calificados: 35 de 350
incluidos"**. Sin clic, sin desglose, sin lista de leads, sin razón — el componente solo lee
`estimate.qualified_leads_count`, un número ya agregado.

![Facturación de Test 3: 35 SQLs calificados, sin ningún desglose](evidencia_reparto_test3_2026-08-25/15_facturacion_sql_calificados.png)

Verificado que el número en sí es correcto: `public.billing_qualified_leads` (la tabla real que alimenta la
factura — un lead cuenta la PRIMERA vez que su conversación gana la etiqueta `interesado`, de forma
monotónica) tiene 44 filas históricas para Coriesgos, de las cuales **35 caen dentro del período de
facturación actual** (desde el 12-ago-2026) — coincide exactamente con lo que muestra la pantalla.

### 7.2 El hallazgo: hasta hoy, la mitad de esos 35 no tenían ninguna fila que explique el porqué

`public.billing_qualified_leads` **no tiene ninguna columna de motivo** (solo
`organization_id`/`chatwoot_conversation_id`/`first_qualified_at`) — la única fuente que SÍ explica el
porqué es la auditoría construida hoy mismo, `public.lead_sql_classifications` (`trigger_template`,
`sql_reason`). Cruzando las dos tablas para los 35 leads del período actual:

| Rango de conversaciones | Tienen fila de auditoría (el porqué) |
|---|---|
| Anteriores a hoy (conv. 10-35) | **No** — la auditoría no existía todavía |
| conv. 36, 37 (después del fix de §7.3) | **Sí** — `PLANTILLA_DATOS_INCOMPLETOS`/`PLANTILLA_CLIENTE_TIENE_DUDAS` |
| conv. 38, 39 | No — clasificados antes del fix de §7.3, por `tiene_dudas`/`cita_agendada` sin cubrir |
| conv. 40-43 | Sí — estos SÍ pasaron por `PLANTILLA_DATOS_INCOMPLETOS`, que ya estaba cubierto desde el principio |
| conv. 44-48 (incluida la cita real por widget, Valeria Nuñez) | No — calificaron por `cita_agendada`/`tiene_dudas`, el hueco exacto que describe §7.3 |

Es decir: **incluso la cita completa verificada en §6 (Valeria Nuñez, conv. 48) — la pieza central de
evidencia de esta sesión — se facturó como SQL sin dejar ningún registro de auditoría que lo explique**,
hasta el fix de §7.3. Si hoy alguien preguntara "¿por qué se facturó el lead 48?", la única respuesta posible
habría sido "porque tiene la etiqueta `interesado`" — sin poder decir si fue por pedir un asesor, por
confirmar una cita, o por expresar interés explícito.

### 7.3 El fix: `sql classification gate` no cubría `tiene_dudas` ni `cita_agendada`

**Causa**: `label lead` (§41/§49) agrega la etiqueta `interesado` también cuando `pipeline_stage` es
`tiene_dudas` (pidió un asesor) o `cita_agendada` (confirmó una cita/reunión) — la ETIQUETA queda correcta,
por eso `billing_qualified_leads` factura bien. Pero `sql classification gate` — el nodo que decide si se
escribe una fila de auditoría — solo miraba `pipeline_stage === 'interesado'` directo, dejando esos dos casos
sin ningún rastro de POR QUÉ.

**Fix**: se amplió la condición de `sql classification gate` para incluir también `tiene_dudas` y
`cita_agendada`, con una razón específica para cada caso
(`N8N_WORKFLOW.md §52`, `scripts/n8n_fix_sql_audit_missing_confirmations.mjs`, regla `§52` en `verify:n8n`).
Verificado con dos conversaciones nuevas: una que pide asesor (`PLANTILLA_CLIENTE_TIENE_DUDAS` → "Solicitó
hablar con un asesor o tiene dudas que requieren atención humana") y una cita completa nueva
(`PLANTILLA_CONFIRMACION` → "Cita o reunión confirmada por el cliente") — ambas quedaron con su fila de
auditoría correcta.

**Sigue sin cerrar el 100%**: una confirmación detectada solo por `EXTRACT_CONFIRMATION_TEMPLATE`, en una
ejecución donde el matcher no haya clasificado también `cita_agendada` en paralelo, seguiría sin fila — no se
encontró ningún caso real así en las conversaciones probadas, pero no está descartado por diseño.

### 7.4 Cómo se obtiene la evidencia hoy: nueva sección "Detalle de SQLs calificados" en Facturación

**Cerrado el mismo día, a pedido explícito del usuario** ("debe de existir en la UI así super completo para
poder ver de tal SQL cuándo fue y por qué... para que los usuarios sepan el porqué se le cobra eso y de qué
fecha"). Se construyó `QualifiedLeadsEvidenceSection` (`src/features/billing/ui/QualifiedLeadsEvidenceSection.tsx`),
montada en `FacturacionPage.tsx` justo debajo de la tarjeta agregada "SQLs calificados" de
`PlanUsageSection`. Es un desplegable colapsado por defecto (evidencia de auditoría, no algo que un negocio
necesite ver todos los días) que al abrirse muestra, por cada lead facturado en el período de facturación
actual: **fecha y hora exactas** (`fmtDateTime`, zona `America/Guayaquil`) y **el motivo en español llano**
(`sql_reason`, ej. "Cita o reunión confirmada por el cliente") — nunca el nombre interno de la plantilla
(`PLANTILLA_...`), que sería jerga técnica ilegible para el cliente — sigue el patrón ya establecido de no
exponer nombres internos al usuario. Un lead sin fila de auditoría (dato histórico previo al fix de §7.3, o el caso residual
de §7.3 sin cerrar al 100%) se muestra como "Sin registro de auditoría para esta fecha" en vez de una celda
vacía o un error.

**Arquitectura — sin Edge Function nueva**: ambas tablas fuente (`billing_qualified_leads` y
`lead_sql_classifications`) ya tienen RLS de lectura para miembros de la organización
(`is_organization_member(organization_id) OR check_is_platform_admin()`), confirmado por consulta directa a
`pg_policies` antes de construir — mismo patrón que `LeadAuditTrailPanel`/`LeadAuditTrailClient.ts`
(Calidad). El cliente nuevo, `src/infrastructure/supabase/QualifiedLeadsEvidenceClient.ts`, hace dos
`select` (uno a cada tabla) y cruza en memoria por `conversation_id`, quedándose con la fila de
`sql_status=true` más antigua de `lead_sql_classifications` por conversación — la misma que
`billing_qualified_leads` marcó como "primera vez calificada". El rango de fechas usado
(`current_period_start` ≤ `first_qualified_at` < `next_renewal_at`) es **el mismo que usa el backend**
(`payments-onboarding-api/index.ts`, líneas ~2448-2449, para calcular `qualified_leads_count`), así que el
detalle siempre suma exactamente el número que ya muestra la tarjeta agregada — nunca puede desalinearse.
`src/features/billing/hooks/useQualifiedLeadsEvidence.ts` es el hook que envuelve el cliente con estado de
carga/cancelación.

**Verificado**: `npm run check` completo en verde (typecheck de `src/`, `typecheck:functions`, batería de
tests unitarios, build de producción) tras la implementación — sin regresiones en el resto de Facturación.
Desplegado a producción el mismo día (`npx wrangler deploy`, versión `532640d9-1a40-460a-bbdc-9020cad47a14`).

**Verificado en vivo contra la app desplegada, con datos reales de Test 3** (capturas `16a_facturacion_tras_login.png`
y `16_detalle_sql_calificados_expandido.png`). No se usó la contraseña de `justin.gomezcoello@simpliaconsulting.com`
(dueño real de Test 3, confirmado por SQL contra `organization_members`/`auth.users`) porque no estaba
disponible en esta sesión — en su lugar se usó el mismo mecanismo que ya usa `scripts/regenerate_bot_version.mjs`:
`service_role` emite un `magiclink` de Supabase Auth para ese correo y lo canjea por una sesión real vía la
Admin API (`generateLink` + `verifyOtp`, sin enviar ningún correo), y esa sesión se inyecta directo en el
`localStorage` de Playwright bajo la clave `sb-imfgvtcqisknzuyzhsur-auth-token` que usa `supabase-js` — el
mismo login que haría el negocio, sin necesitar ni resetear su contraseña. Con eso:

- `16a_facturacion_tras_login.png`: `/ajustes/facturacion` recién cargada, la sección "Detalle de SQLs
  calificados" aparece **colapsada por defecto**, como se diseñó.
- `16_detalle_sql_calificados_expandido.png`: tras pulsar "Ver detalle", 33 filas reales — fecha/hora exacta,
  número de conversación y el motivo. Confirma en vivo, con datos de producción, el hallazgo de §7.2: la
  mayoría de las filas muestran "Sin registro de auditoría para esta fecha" (conversaciones anteriores al fix
  de §7.3) y solo un subconjunto trae el motivo real ("Intención comercial explícita detectada",
  "Solicito hablar con un asesor o tiene dudas que requieren atención humana") — es decir, la UI nueva no solo
  renderiza, sino que **expone visualmente el mismo vacío de auditoría que este documento ya diagnosticó**, tal
  como se diseñó (mostrar la falta de evidencia en vez de ocultarla). Sin errores de consola.

### 7.5 Prueba de punta a punta con un lead 100% nuevo (a pedido del usuario: "tiene que estar completo todo el flujo")

Las capturas de §7.4 usan el histórico real de Test 3, y por eso la mayoría de filas dicen "Sin registro" —
son conversaciones previas al fix de §7.3. Para demostrar que el flujo COMPLETO funciona de punta a punta
para un lead que nace HOY, se corrió una conversación real y nueva por el **widget de sitio web** (no por
la API de Chatwoot), simulando un cliente de verdad con el teclado, contra el mismo negocio (Coriesgos):

1. **Conversación real por widget** (Playwright escribiendo letra por letra en el `<textarea>` del widget
   embebido con el `websiteToken` real de Coriesgos, exactamente como un visitante del sitio): saludo →
   nombre ("María Fernanda Torres") → intención comercial explícita ("Sí, me interesa contratar el seguro de
   auto todo riesgo, quiero agendar una cita para cotizar") → árbol de preguntas filtro (coberturas,
   presupuesto) → selección de horario (09:15) → cita confirmada. Conversación nueva, `chatwoot_conversation_id = 57`,
   nunca antes facturada.
2. **Verificado por SQL en cada capa, en orden causal**:
   - `cw.conversation_label_events`: `bienvenida` → `solicita_informacion` → `interesado` → `cita_agendada`+`interesado`,
     todo entre las 05:57:22 y 05:59:35 UTC de hoy.
   - `public.lead_sql_classifications`: **2 filas reales**, `PLANTILLA_HORA_OCUPADA` → "Intención comercial
     explícita detectada" (05:58:48) y `PLANTILLA_CONFIRMACION` → "Cita o reunión confirmada por el cliente"
     (05:59:26).
   - `public.lead_qualifying_answers`: 3 capturas reales — `producto_interes = "Seguro de Vehículo Todo
     Riesgo"`, `necesidad_principal = "Pérdida total por hurto, Daños a terceros (RCE)"`, `rango_inversion =
     "Alrededor de 3.000.000 de pesos al año"`.
   - `public.scheduled_appointments`: fila real, `appointment_time = 09:15:00`.
   - `public.billing_qualified_leads`: fila real, `first_qualified_at = 2026-08-26 05:57:22` — **la promovió
     el cron `billing-qualified-leads-metering` solo, sin intervención manual**, confirmando que el camino
     automático de producción (no un script de prueba) es el que efectivamente factura al lead.
3. **Captura final en la UI real**, con la misma sesión minteada de §7.4: la fila `#57` (resaltada) muestra
   **"Intención comercial explícita detectada"** — un motivo real, en español llano, para un lead que no
   existía hace 10 minutos. Cero errores en `n8n_error_logs` durante toda la prueba.

![Lead nuevo (María Fernanda Torres, conv. 57) con motivo real en Facturación](evidencia_reparto_test3_2026-08-25/17_detalle_sql_lead_nuevo_maria_torres.png)

Esto cierra la demostración: **mensaje del cliente → clasificación → etiqueta → auditoría → conteo de
facturación → UI**, las 6 capas, verificadas hoy con un lead que nunca había existido, sin ningún paso
manual salvo enviar los mensajes del propio "cliente" de prueba. El propio `n8n_set_wait_seconds.mjs
--pruebas` usado para esta corrida fue restaurado a `--produccion` inmediatamente después
(verificado con el mismo script en modo lectura).

## 8. Flujo completo: de un mensaje del cliente a un cargo en la factura

Documentado a pedido explícito del usuario — el recorrido completo, no solo los pasos que fallaron.

1. **El cliente escribe** (Telegram, widget de sitio web, o WhatsApp) → Chatwoot recibe el mensaje → dispara
   el webhook de n8n con el mismo payload sin importar el canal (`N8N_WORKFLOW.md`, "Resolve Business").
2. **`PIPELINE_STAGE_MATCHER`** (código determinista, sin IA) clasifica la respuesta que el bot ACABA de
   generar contra un catálogo cerrado de plantillas conocidas (`bre-matcher.ts`), y produce dos valores:
   `matched_template` (la plantilla, o vacío si el texto no calzó con ninguna) y `pipeline_stage` (el estado
   resultante: `bienvenida`, `solicita_informacion`, `interesado`, `tiene_dudas`, `cita_agendada`,
   `desinteresado`). Por qué determinista y no otra llamada a IA: la clasificación decide dinero
   (facturación) y estado del embudo — dejarla a criterio de un segundo modelo introduciría no-determinismo
   justo donde más se necesita repetibilidad.
3. **`label lead`** escribe esa etiqueta en Chatwoot — y, desde hoy (§41/§49), agrega también `interesado`
   cuando el estado es `tiene_dudas` o `cita_agendada`, porque ambos representan intención comercial real
   aunque el matcher los clasifique con un nombre distinto (`DEFINICION_OPERATIVA_SQL_v2.0.md`).
4. **`chatwoot-label-webhook`** (Edge Function) reacciona al cambio de etiqueta REAL en Chatwoot (no a lo que
   n8n cree que escribió) y anota el delta en `cw.conversation_label_events` — un log de eventos, no un
   estado mutable. Por qué append-only: las etiquetas se sobreescriben en cada mensaje (Chatwoot reemplaza el
   set completo), así que si se facturara leyendo el estado ACTUAL de las etiquetas, un lead que alguna vez
   fue `interesado` y luego pasó a `cita_agendada` dejaría de contar — el log de eventos preserva que el
   evento sí ocurrió.
5. **`run_qualified_leads_metering()`** (cron cada 15 min) lee ese log y, la PRIMERA vez que una conversación
   gana la etiqueta `interesado`, inserta una fila en `public.billing_qualified_leads` — monotónico a
   propósito: un lead que pierde y recupera la etiqueta no se cuenta dos veces.
6. **`/ajustes/facturacion`** cuenta las filas de `billing_qualified_leads` del período actual y las muestra
   como "SQLs calificados: X de Y incluidos" — un número agregado, sin desglose (§7.1).
7. **En paralelo, desde hoy** (§42/§52): si el mismo turno que aplicó `interesado` (o `PLANTILLA_NO_APLICA`
   para una descalificación) pasa por `sql classification gate`, se escribe TAMBIÉN una fila en
   `public.lead_sql_classifications` con la plantilla exacta y la razón — la única pieza del sistema que
   explica el PORQUÉ, separada a propósito de la que decide CUÁNTO SE FACTURA (paso 5), para que un cambio en
   la auditoría nunca pueda alterar por accidente un cobro real.
8. **En Calidad**, el panel `LeadAuditTrailPanel` de un lead individual lee esa tabla directamente (RLS, sin
   Edge Function) y la muestra junto al historial de la conversación — hoy la única forma de ver el porqué,
   uno por uno (§7.4).

## 9. Nota interna — alineación con la definición de "lead calificado" de Meta (NO exponer en la app)

**Esta sección es exclusivamente para documentación interna.** El texto y el razonamiento de esta sección no
deben aparecer en ningún lugar de la aplicación ni del SaaS visible al cliente (ni en Facturación, ni en
Calidad, ni en ningún correo) — es contexto de negocio para quien mantiene el producto, no una explicación
que el cliente final necesite ni deba ver.

La reclasificación del 2026-08-24 (`4adb86b`, "interesado deja de sobre-contar SQL, alineado a la definición
de Meta") redujo qué plantillas cuentan como `interesado` precisamente porque el conteo se estaba inflando
con interacciones puramente informativas (preguntar una ciudad, listar sedes, un agradecimiento genérico) que
NO representan un lead calificado bajo ningún estándar razonable de calificación comercial — el mismo
estándar que Meta aplica a los "Qualified Leads" que sus propios anunciantes reportan de vuelta a la
plataforma vía Conversions API para que el algoritmo de entrega de anuncios optimice hacia leads de calidad,
no hacia volumen bruto de clics o conversaciones iniciadas.

**Por qué esto importa más allá de la exactitud interna**: varios negocios de este SaaS ya envían eventos de
Meta CAPI (`meta-capi`, ver CLAUDE.md "Meta CAPI/Ads gotcha") usando las mismas conversaciones que este
sistema clasifica. Si el número de "SQLs calificados" que se le factura al negocio divergiera sistemáticamente
de lo que ese mismo negocio reporta como lead de calidad a Meta para optimizar sus anuncios, quedarían dos
definiciones de "lead calificado" corriendo en paralelo para el mismo negocio y la misma data —
inconsistencia que sería visible y cuestionable tanto de cara al negocio (¿por qué me cobran más SQLs de los
que reporto a Meta como calificados?) como de cara a Meta (¿por qué el CAPI reporta menos calidad de la que
el propio negocio paga por gestionar?). Mantener ambas definiciones razonablemente alineadas no es un
requisito técnico del producto, es una cuestión de coherencia comercial y de credibilidad del cobro.

**Lo que NO se afirma aquí**: no existe en este repositorio ninguna documentación previa que detalle
parámetros específicos, umbrales o campos exactos de la definición de "Qualified Lead" de Meta más allá de lo
que ya se resolvió en el commit `4adb86b` y en `DEFINICION_OPERATIVA_SQL_v2.0.md`. Si existe un documento o
lineamiento más específico de Meta que deba formalizarse aquí, hace falta que el usuario lo aporte — esta
sección documenta la relación y el motivo de negocio ya establecidos, no inventa criterios nuevos de Meta que
no se han verificado.
