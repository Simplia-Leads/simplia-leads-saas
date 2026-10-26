# Preguntas filtro + datos del lead por ruta

| Campo | Valor |
|---|---|
| Versión | 1.0 |
| Fecha | 2026-10-26 |
| Estado | Implementado y verificado en el repositorio (`npm run check` en verde, recorrido real en navegador). **No desplegado**: requiere migración + Edge Functions + frontend, con confirmación previa (PRODESEG es cliente real). |
| Alcance | Onboarding (`/configuracion-inicial`), Ajustes → Asistente de Ventas (mismo editor), motor de calificación (`qualification-runtime-api` + SQL) y compilador de prompt. |
| Origen | Pedido del negocio: GAP 1 («Datos que pedirá» aparecía después de «Qué preguntar antes» y nadie descubría que se podían pedir datos según la respuesta) y GAP 2 (nadie descubría que una respuesta podía llevar a otra pregunta), con el prototipo `Tu embudo de ventas.html` como guía de UI. |

## 1. Qué cambió para el negocio

1. **Orden del embudo**: objetivo → sedes (solo citas) → reglas de tiempo → tono y emojis → **qué preguntar antes** → **datos que pedirá** → revisa y crea. Antes las preguntas iban primero.
2. **«Qué preguntar antes» incluye los datos.** Con preguntas activas, el paso «Datos que pedirá» desaparece: los datos se eligen dentro del mismo editor.
   - **Datos generales**: se piden en toda ruta que llega a la agenda. Se editan una sola vez (hoja «Datos generales»).
   - **Datos de esta ruta**: en cada respuesta que lleva a la agenda se marcan los datos extra que solo esa ruta necesita (p. ej. placa si eligió seguro vehicular). Un dato propio se crea una sola vez y se reutiliza.
   - El último paso de cada pregunta («¿Qué datos pedirás para agendar?») es obligatorio si alguna respuesta va a la agenda, y termina con la frase «Cuando alguien llegue por «X» le pediremos: …».
3. **Sin preguntas**, «Datos que pedirá» sigue existiendo como paso propio, con la misma tarjeta de datos (`LeadFieldCard`) y la misma tabla.
4. **«＋ Crear nueva pregunta»** aparece siempre en «¿Qué pasa con cada respuesta?», también en la primera pregunta. Abre la hija en el mismo panel, con un breadcrumb («Pregunta 1 › «Seguro Vehicular» › Pregunta 2»). «Guardar y volver» devuelve a la pregunta de origen con el foco en esa respuesta; «Cancelar esta pregunta» la borra junto con lo creado dentro y restaura el destino anterior. Las preguntas que formarían un bucle aparecen deshabilitadas («crearía un bucle»).
5. **«Agregar otra pregunta»** desde el resumen pide «¿desde qué respuesta se llega?»: nunca se crea una pregunta que nadie alcanza.
6. **Desactivar las preguntas las archiva** y al reactivarlas se ofrece «Restaurar mis preguntas».
7. **Se eliminó «¿Cuándo debe pedir este dato?»** (siempre / solo si una respuesta coincide) del onboarding. Se conserva, renombrado «¿En qué momento lo pide?», el momento al inicio / al agendar de nombre e identificación.
8. El atajo «Sí / No» precarga dos opciones en un `single_choice`; no es un tipo nuevo de respuesta.

## 2. Modelo de datos

- **Una sola tabla**: `bre.lead_capture_fields`, una fila por dato. General = habilitado y sin condición.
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

## 5. Frontend

- Dominio puro: `src/domain/bre/qualifyingFlow.ts` (salidas, datos efectivos por salida, conversión antigua, crear/cancelar/borrar pregunta, bucles). Solo frontend, sin espejo Deno.
- Editor: `ui/steps/qualifying/{QualifyingFlowEditor, QualifyingFlowOverview, QuestionWizard, DestinationSelect, ExitLeadFieldsPanel, GeneralLeadFieldsSheet}.tsx`. La pila de edición vive en el borrador local `sl-onb-draft:<proyecto>:qualifying:nav` (sobrevive al refresco); árbol y datos en los slots `main` y `fields`. Nada va al servidor hasta «Guardar preguntas y datos».
- `LeadFieldCard` (tarjeta de un dato) y `applyLeadFieldPatch` (reglas de edición) son compartidos por «Datos que pedirá» y la hoja de datos generales.
- La vista simulada pide, al final de cada ruta que llega a la agenda, los datos que se pedirían ahí (misma función que el runtime).
- **Ajustes → Asistente de Ventas usa el mismo editor** (mismo día): la pestaña «Preguntas filtro» es ahora «Preguntas filtro y datos del lead», con interruptor para activarlas, «Restaurar mis preguntas» y el editor compartido; guarda con el módulo nuevo `qualifying_flow` de `update_bot_settings_module` (mismas validaciones que `save_qualifying_flow`; desactivar sigue usando el módulo `qualifying`, que archiva). La pestaña «Datos del lead» solo edita cuando no hay preguntas; con preguntas muestra un aviso que remite a «Preguntas filtro», para que no haya dos editores del mismo dato. Si el negocio vuelve a desactivar, `LeadFieldsForm` conserva `conditionExitRefs` al guardar.
- Para que las dos superficies compartan el editor sin importarse entre funciones: el editor vive en `src/shared/ui/qualifying-flow/` (`QualifyingFlowEditor`, `QualifyingFlowOverview`, `QuestionWizard`, `DestinationSelect`, `ExitLeadFieldsPanel`, `GeneralLeadFieldsSheet`, `LeadFieldCard`) y las reglas de los datos del lead en `src/domain/bre/leadCaptureFields.ts` (tipos, `applyLeadFieldPatch`, `validateLeadCaptureFields`, reuniones, restaurar archivo). `onboardingBreModel.ts` las re-exporta con los mismos nombres y `BreLeadCaptureFieldV1` es un alias del tipo de dominio.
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

## 8. Pendiente

- **Despliegue** (con confirmación): migración → `onboarding-bre-api` y `qualification-runtime-api` (verificar `verify_jwt` antes) → frontend. Los asistentes publicados no cambian hasta que cada negocio genere y publique de nuevo.
- **Prueba de backend sin IA** contra un negocio de prueba (`save_qualifying_flow`, archivo y restauración) y **conversación real** que confirme que la placa solo se pide en la rama vehicular: esta última exige el «aprobado» de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`.
- **Clips de ayuda** de `qualifying` / `lead_fields` (`onboardingMediaManifest`) muestran el editor anterior: hay que regrabarlos.
- Una condición antigua convertida que apunta a una pregunta anterior (p. ej. PRODESEG: «Seguro Vehicular» en P1) se muestra en las salidas siguientes como «se pedirá según la respuesta anterior»; para dejar de pedirla en una sola rama hay que quitarla desde esa respuesta.
