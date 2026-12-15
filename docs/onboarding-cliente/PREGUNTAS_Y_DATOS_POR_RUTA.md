# Preguntas filtro + datos del lead por ruta

| Campo | Valor |
|---|---|
| Versión | 1.3 |
| Fecha | 2026-12-15 |
| Estado | **En producción desde el 2026-10-26** (con confirmación del usuario): migración `20261026120000`, `onboarding-bre-api` v155 y `qualification-runtime-api` v28 (ambas con `verify_jwt = false`), frontend `6332132` en `simplialeads.com`. Los asistentes ya publicados no cambian hasta que cada negocio genere y publique de nuevo. |
| Alcance | Onboarding (`/configuracion-inicial`), Ajustes → Asistente de Ventas (mismo editor), motor de calificación (`qualification-runtime-api` + SQL) y compilador de prompt. |
| Origen | Pedido del negocio: GAP 1 («Datos que pedirá» aparecía después de «Qué preguntar antes» y nadie descubría que se podían pedir datos según la respuesta) y GAP 2 (nadie descubría que una respuesta podía llevar a otra pregunta), con el prototipo `Tu embudo de ventas.html` como guía de UI. |

## 1. Qué cambió para el negocio

1. **Orden del embudo**: objetivo → sedes (solo citas) → reglas de tiempo → tono y emojis → **qué preguntar antes** → **datos que pedirá** → revisa y crea. Antes las preguntas iban primero.
2. **«Qué preguntar antes» incluye los datos.** Con preguntas activas, el paso «Datos que pedirá» desaparece: los datos se eligen dentro del mismo editor.
   - **Datos generales**: se piden en toda ruta que llega a la agenda. Se editan una sola vez, en la ventana centrada «Datos generales», que recorre los datos por secciones (uno por pestaña, más «Datos propios») con «Anterior» / «Siguiente dato», igual que el paso «Datos que pedirá».
   - **Datos de esta ruta**: en cada respuesta que lleva a la agenda se marcan los datos extra que solo esa ruta necesita (p. ej. placa si eligió seguro vehicular). «＋ Agregar otro dato» abre una ventana para crear el dato ahí mismo (nombre, texto libre o número, y si es obligatorio para agendar); queda marcado en esa ruta. Un dato propio se crea una sola vez: si ya existe uno con el mismo nombre, se reutiliza en vez de duplicarse. Para no marcar lo mismo en cada respuesta, cada ruta ofrece botones «Copiar los datos extra de «X»» con una frase que explica para qué sirven (reemplazó al desplegable «Usar los mismos datos que…», que el negocio no entendía).
   - El último paso de cada pregunta («¿Qué datos pedirás para agendar?») es obligatorio si alguna respuesta va a la agenda, y termina con la frase «Cuando alguien llegue por «X» le pediremos: …».
3. **Sin preguntas**, «Datos que pedirá» sigue existiendo como paso propio, con la misma tarjeta de datos (`LeadFieldCard`) y la misma tabla.
4. **«＋ Crear nueva pregunta»** aparece siempre en «¿Qué pasa con cada respuesta?», también en la primera pregunta. Abre la hija en el mismo panel, con un breadcrumb («Pregunta 1 › «Seguro Vehicular» › Pregunta 2»). «Guardar y volver» devuelve a la pregunta de origen con el foco en esa respuesta; «Cancelar esta pregunta» la borra junto con lo creado dentro y restaura el destino anterior. Las preguntas que formarían un bucle aparecen deshabilitadas («crearía un bucle»).
5. **«Agregar otra pregunta»** desde el resumen pide «¿desde qué respuesta se llega?»: nunca se crea una pregunta que nadie alcanza.
6. **Desactivar las preguntas las archiva** y al reactivarlas se ofrece «Restaurar mis preguntas».
7. **Se eliminó «¿Cuándo debe pedir este dato?»** (siempre / solo si una respuesta coincide) del onboarding. Se conserva, renombrado «¿En qué momento lo pide?», el momento al inicio / al agendar de nombre e identificación.
8. «¿Cómo responde el cliente?» ofrece solo tres tipos: **Opciones** (elige una), **Varias opciones** y **Respuesta libre**. El atajo «Sí / No» de la primera versión se quitó a pedido del negocio (un Sí/No es una pregunta de Opciones con dos respuestas).
9. **Cada opción tiene «Sinónimos»** (2026-11-18): palabras separadas por comas («carro, auto» en «Seguro Vehicular») que cuentan como el nombre de la opción, también para cambiar de ruta durante los datos. Detalle en [`../catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md`](../catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md) §5.4.2.
10. **«Pedir los datos en varios mensajes»** (Ajustes → Asistente de Ventas → Datos del lead y, desde el 2026-11-19, el subpaso «Cómo conversa el asistente» del onboarding; un interruptor): con más de 5 datos, primero los generales y después los de la ruta, en tandas de 5 como máximo. El reparto lo decide el código; desde el 2026-11-19 el negocio ya no elige en qué mensaje va cada dato. Detalle en [`../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §18.
11. **«Pedir datos antes de pasar al equipo»** (2026-11-18; desde el 2026-11-19 en cualquier salida que pasa a una persona, también «Si no responde ninguna opción clara» y la respuesta libre): en «¿Qué pasa con cada respuesta?» esa salida tiene la casilla. Marcada, aparece en el paso de datos («… → pasa a tu equipo después de pedir los datos») con su propia lista de datos, que arranca con los generales de la agenda, y el aviso «pasa a una persona sin pedir datos» desaparece. Cambiar el destino de esa salida desmarca la casilla y borra su lista. Detalle: [`../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`](../qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §8.
12. **«Cómo conversa el asistente»** (2026-11-19): el último subpaso de los datos del onboarding, con preguntas filtro y sin ellas. Reúne «Pedir los datos en varios mensajes» y «Ofrecer contacto con un asesor sin agendar» con la conversación del negocio al lado; la vista simulada de las preguntas también muestra las respuestas que pasan al equipo pidiendo datos. Se puede saltar con «Ahora no». Detalle: manual §8 y §18.
13. **Cada salida al equipo elige sus datos** (2026-11-19): por ejemplo, en P1 «sin respuesta clara» solo el celular y en P2 «Otro seguro» solo el nombre. Se marcan de todos los datos definidos, o con «Agregar otro dato». El resumen muestra «Antes de avisar a tu equipo pide: …». Avisos: una salida al equipo sin ningún dato, y datos solo del equipo que ninguna salida pide (al guardar se apagan).
14. **El mapa de preguntas se ve a la vista** (2026-12-15): el resumen (onboarding y Ajustes → Asistente de Ventas) pinta el mapa debajo de «Mapa de tus preguntas» (`QualifyingMapDiagram`, zoom y scroll por dentro, altura acotada) y «Ampliar mapa» lo abre en el diálogo a pantalla amplia. Sin preguntas solo se ve el estado vacío. Antes era un botón pequeño «Ver mapa». Guarda: `qualifyingMapVisible.test.mjs`.

## 2. Modelo de datos

- **Una sola tabla**: `bre.lead_capture_fields`, una fila por dato. General = habilitado y sin condición.
- **Qué pide cada salida al equipo**: `bre.qualifying_options.handoff_field_keys` y, en la pregunta, `fallback_collect_data`/`fallback_handoff_field_keys` y `completion_collect_data`/`completion_handoff_field_keys` (migración `20261119150000_handoff_exit_field_keys.sql`), con las claves de los datos (`field_key`, o `custom_key` en uno propio). `NULL` = salida sin lista propia, que sigue la regla de antes. Un dato solo del equipo tiene `general_scope = 'handoff'` (migración `20261119130000`; CHECK: solo un dato sin condición que se pide al agendar puede ser distinto de `all`). `validateLeadFieldsPayload` conserva el alcance guardado si una pestaña vieja no lo manda (`loadStoredLeadFieldScopes`).
- **Dato de ruta**: columna nueva `condition_exit_refs jsonb` (migración `20261026120000_lead_field_exit_conditions.sql`): lista de salidas `{questionKey, exit: "option"|"completion"|"fallback", optionKey}` por **claves estables** (`node_key`/`option_key`), nunca por texto, ids ni número P1..Pn. CHECK: no convive con la condición antigua y exige `capture_timing = 'when_scheduling'`.
- **Condición antigua** (`condition_capture_variable` + `condition_values`, 2026-10-22) se sigue leyendo y evaluando igual, para siempre: la usan los snapshots publicados y las solicitudes abiertas. Solo se convierte a salidas cuando el negocio **edita ese dato** en el editor nuevo (todas las opciones que capturan ese valor; prueba de equivalencia en `tests/domain/qualifyingFlow.test.mjs`). Abrir y guardar sin tocar no reescribe nada.
- **`required` es por dato** (igual en todas las rutas donde se pide). No hay «obligatorio por ruta»: no hubo un caso real que lo pidiera.
- **Archivo**: `bre.qualifying_config.archived_flow jsonb` = `{archivedAt, tree, fieldConditions}`. Al desactivar, `saveQualifyingTree` guarda ahí el árbol y las condiciones, desactiva los datos de ruta y borra las filas del árbol **como antes**: el prompt, el runtime y `producto_valores` de n8n no notan diferencia. Lo único que lee el archivo es el editor.

## 3. Runtime

- `QualifyingRuntimeState.path` (opcional): un paso por pregunta respondida `{nodeKey, exit, optionKeys}`, en `src/domain/bre/qualifyingRuntime.ts` y su espejo Deno. Ninguna decisión del motor cambió.
- `leadFieldConditionMatches(field, captures, path)`: si el dato tiene salidas, se pide solo si el camino pasó por alguna; si no, regla antigua. Una solicitud sin `path` (abierta antes del despliegue) nunca hace coincidir un dato de ruta.
- SQL `qualification_field_condition_matches` (usada por `record_qualification_field_turn`, `skip_qualification_lead_field`, `authorize_qualification_booking`) hace lo mismo; la rama antigua quedó idéntica. Se validaron los 10 casos contra la base con una función temporal `pg_temp` antes de escribir la migración.
- Prompt: los datos de ruta quedan fuera de los requeridos y de las plantillas (igual que los antiguos) y su línea dice «pedir solo si el cliente eligió «X» en P2».
- **n8n no cambia**: no lee `lead_capture_fields` ni los snapshots; pregunta al runtime qué dato sigue (`missingFields`), cuya forma no cambió. Verificado sobre `n8n/workflows/*.json`.

## 4. Backend (`onboarding-bre-api`)

- Acción nueva `save_qualifying_flow {projectId, qualifying, fields}`: valida el árbol **y** los datos contra el árbol nuevo antes de escribir, guarda ambos, invalida el candidato y deja `current_step: "generate"`.
- `save_qualifying_tree`: ahora invalida el candidato (antes no) y, al guardar un árbol, poda las referencias de datos a salidas que ya no existen (un dato que se queda sin ninguna se desactiva, nunca pasa a pedirse a todos). Con «No», `current_step: "lead_fields"`.
- `invalidateFromAgenda` **ya no borra** `lead_capture_fields`: con el orden nuevo, corregir un horario borraba los datos de cada ruta. Cambiar el objetivo tampoco los borra (el texto de `ObjectiveSwitchCard` se corrigió; decía además que se borraba «Estilo», lo que nunca fue cierto).
- `current_step`: agenda → `style`, estilo → `qualifying`, datos → `generate`.
- Las cuatro traducciones fila→objeto escritas a mano se unificaron en `leadFieldRowToPayload` / `leadFieldToRow`.
- **Volver a guardar un árbol encadenado podía fallar (corregido el 2026-11-18).** Al copiar la configuración de PRODESEG a Prodeseg Test, `qualifying_flow` respondía «No pudimos completar la operación». Había dos causas, y las dos dependían del orden físico de las filas:
  - **El disparador de inquilino.** `saveQualifyingTree` borraba las preguntas de golpe, y las salidas son `ON DELETE SET NULL`. Ese borrado actualiza opciones de preguntas ya borradas en la misma sentencia. El disparador `assert_qualifying_option_tenant` lo tomaba por «otro proyecto» (23514). Ahora comprueba solo al insertar o cuando la columna cambia (migración `20261118160000`), y sigue rechazando un cruce real entre proyectos (probado).
  - **Los `CHECK`.** Una opción `continue`, o una pregunta con `fallback_outcome = 'continue'`, quedaba sin destino y violaba su `CHECK`. Ahora se borra en orden: primero las opciones, luego se sueltan las salidas de las preguntas y al final las preguntas.
  - **Riesgo sin verificar:** borrar un negocio va por cascada desde la organización y podría toparse con la misma trampa en un árbol encadenado (`PROJECT_STATUS.md`).

## 5. Frontend

- Dominio puro: `src/domain/bre/qualifyingFlow.ts` (salidas, datos efectivos por salida, conversión antigua, crear/cancelar/borrar pregunta, bucles). Solo frontend, sin espejo Deno.
- Editor: `src/shared/ui/qualifying-flow/{QualifyingFlowEditor, QualifyingFlowOverview, QuestionWizard, DestinationSelect, ExitLeadFieldsPanel, GeneralLeadFieldsDialog}.tsx`. La pila de edición vive en el borrador local `sl-onb-draft:<proyecto>:qualifying:nav` (sobrevive al refresco); árbol y datos en los slots `main` y `fields`. Nada va al servidor hasta «Guardar preguntas y datos».
- `LeadFieldCard` (tarjeta de un dato) y `applyLeadFieldPatch` (reglas de edición) son compartidos por «Datos que pedirá» y la ventana de datos generales.
- La vista simulada pide, al final de cada ruta que llega a la agenda, los datos que se pedirían ahí (misma función que el runtime).
- **Ajustes → Asistente de Ventas usa el mismo editor** (mismo día): la pestaña «Preguntas filtro» es ahora «Preguntas filtro y datos del lead», con interruptor para activarlas, «Restaurar mis preguntas» y el editor compartido; guarda con el módulo nuevo `qualifying_flow` de `update_bot_settings_module` (mismas validaciones que `save_qualifying_flow`; desactivar sigue usando el módulo `qualifying`, que archiva). La pestaña «Datos del lead» solo edita cuando no hay preguntas; con preguntas muestra un aviso que remite a «Preguntas filtro», para que no haya dos editores del mismo dato. Si el negocio vuelve a desactivar, `LeadFieldsForm` conserva `conditionExitRefs` al guardar.
- Para que las dos superficies compartan el editor sin importarse entre funciones: el editor vive en `src/shared/ui/qualifying-flow/` (`QualifyingFlowEditor`, `QualifyingFlowOverview`, `QuestionWizard`, `DestinationSelect`, `ExitLeadFieldsPanel`, `GeneralLeadFieldsDialog`, `LeadFieldCard`) y las reglas de los datos del lead en `src/domain/bre/leadCaptureFields.ts` (tipos, `applyLeadFieldPatch`, `validateLeadCaptureFields`, reuniones, restaurar archivo). `onboardingBreModel.ts` las re-exporta con los mismos nombres y `BreLeadCaptureFieldV1` es un alias del tipo de dominio.
- Se borró `GuidedQualifyingEditor.tsx` (código muerto). `QualifyingTreeEditor` (shared) ya no lo usa ninguna pantalla de configuración; se conserva porque `QualifyingMapDiagram` importa sus tipos.

## 6. Descartado y por qué

- **Datos por «valor guardado»** (sin tocar backend): solo funciona si alguna respuesta del camino guarda un valor, no distingue dos ramas que comparten pregunta y se rompe al editar el texto. El negocio eligió ruta real.
- **Modales anidados para la pregunta hija**: imposibles de usar en móvil y se pierde el contexto. Se eligió una pila en un solo panel.
- **Navegación por historial del navegador** para la pregunta hija: el «atrás» no sabe deshacer la conexión creada.
- **Borrar al desactivar** (comportamiento anterior): el negocio eligió archivar.
- **Tipos del prototipo** «Número» y el límite de 3 preguntas: no existen en producción; no se adoptaron. Tampoco la regla «el celular nunca se pide» (la regla real por canal vive en el prompt y en n8n y no se tocó).

## 7. Verificación hecha

- `npm run check` completo en verde (typecheck, `deno lint`, ratchet 34/34, pruebas, build).
- `tests/domain/qualifyingFlow.test.mjs` (16 pruebas: escenario de seguros, motor real vs editor, conversión con la forma real de PRODESEG, condición antigua rota, rama compartida, crear/cancelar sin huérfanos, borrar con reemplazo, bucles, poda) y nuevas aserciones en `qualifyingRuntime`, `leadFieldConditionsParity` y `onboardingStageParts`.
- Recorrido real en Chromium sobre el dev server con la cuenta de pruebas de «Clínica Buena Vida», bloqueando por red toda escritura (`save_*`, `generate_*`, `finalize_*`): 1440 px y 375 px, crear hija, breadcrumb, dato de ruta «Placa del vehículo», volver con el foco en la respuesta de origen, resumen con la placa, sin scroll horizontal, sin errores de la app. El proyecto de prueba tenía preguntas pero 0 datos (los había borrado la cascada vieja de agenda): el gating nuevo lo deja en «Qué preguntar antes» como paso pendiente.

### 7.1 Prueba del backend desplegado (2026-10-26, sin IA)

Contra el negocio de prueba «Clínica Buena Vida», con sesión real de su dueño y llamadas HTTP a `onboarding-bre-api` en producción: (1) `save_qualifying_flow` con un dato de ruta → 200 y `condition_exit_refs` guardado por claves; (2) una referencia a una respuesta inexistente → 400 «se pide en una respuesta que ya no existe»; (3) `save_qualifying_tree` desactivado → archivo con 1 pregunta y 1 condición, árbol borrado, dato de ruta desactivado; (4) restaurar → pregunta y dato de ruta de vuelta, archivo limpio; (5) limpieza → el negocio quedó con su pregunta y 3 datos generales (antes tenía 0: los había borrado la cascada vieja de agenda).

### 7.2 Ajustes de interfaz pedidos sobre PRODESEG (2026-10-26, segunda vuelta)

Revisando el editor con la configuración real de PRODESEG, el negocio pidió: (1) que «Editar datos generales» se abra en el centro y con secciones, no como panel lateral → `GeneralLeadFieldsSheet` se reemplazó por `GeneralLeadFieldsDialog`; (2) solo tres tipos de respuesta → se quitó el atajo «Sí / No» de `QuestionWizard`; (3) en el paso 4 de 4, un «Agregar otro dato» que abra una interfaz para crearlo → ventana «Nuevo dato para «X»» en `ExitLeadFieldsPanel`, con la píldora «Obligatorio / Opcional» por dato; (4) el desplegable «Seguro de Vida / Hogar…» no se entendía → botones «Copiar los datos extra de «X»» con explicación. Solo interfaz: sin cambios de backend, migraciones ni prompt. **En producción desde el 2026-10-26** (commit `4571dfb`, versión del Worker `d0f5535c`). Se desplegó a mano con `wrangler deploy` porque el push a `main` no disparó Workers Builds: GitHub mostraba 0 check-runs para ese commit diez minutos después, en medio de cortes de conexión con `api.github.com`. Si un push no aparece en `simplialeads.com` en un par de minutos, revisar los check-runs del commit antes de esperar más. Verificado en Chromium sobre el dev server (Clínica Buena Vida, escrituras bloqueadas por red): ventana centrada con 4 secciones, exactamente 3 tipos de respuesta, desplegable viejo ausente, 6 botones de copia en 3 rutas, dato «Placa del vehículo» creado como obligatorio y visible en la vista simulada, sin errores de la app.

### 7.3 Paso 4 plegable y sin copiar (2026-10-26, tercera vuelta)

- Se quitó el bloque «¿Esta respuesta necesita los mismos datos extra que otra?…».
- Cada respuesta que va a la agenda se pliega, con la primera abierta; la frase «Cuando alguien llegue por…» se ve siempre.
- La vista previa pide todos los datos en una sola burbuja y sin «(opcional)», igual que el asistente real (`CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md` §3).

## 8. Pendiente

- **Conversación real** que confirme que un dato de ruta solo se pide en su rama: la hace el usuario por su cuenta (exige el «aprobado» de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`).
- **Clips de ayuda** de `qualifying` / `lead_fields` (`onboardingMediaManifest`) muestran el editor anterior: hay que regrabarlos.
- Una condición antigua convertida que apunta a una pregunta anterior (p. ej. PRODESEG: «Seguro Vehicular» en P1) se muestra en las salidas siguientes como «se pedirá según la respuesta anterior»; para dejar de pedirla en una sola rama hay que quitarla desde esa respuesta.
