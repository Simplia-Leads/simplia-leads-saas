# SIMPLIALEADS — Definición operativa de SQL

Qué se cobra como SQL calificado y cuándo el asistente marca a un lead como «interesado»

| **Versión** | 3.0 |
|----|----|
| **Fecha** | 21 de diciembre de 2026 |
| **Estado** | Vigente. Las reglas anteriores (v1.0 «primera vez interesado», v2.0 «la cita que agenda el asistente») siguen cobrando el tramo de tiempo que les corresponde y sus filas se conservan como evidencia |
| **Aplicación** | Cobro, evidencia de facturación, agentes, plantillas, dashboard y reportería de SimpliaLeads |
| **Documento legal** | `docs/legal/SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md` (código `simplialeads-sql-calificado`) |

## Control del documento

| Versión | Fecha | Cambio |
|----|----|----|
| 1.0 | 2026-08-24 | Definición oficial: SQL = lead con intención comercial clara («interesado»), y ese mismo evento se cobraba. |
| 2.0 | 2026-12-08 | Decisión del dueño: **el SQL cobrable es la cita o reunión agendada por el asistente**. «Interesado» sigue siendo la etiqueta de intención comercial, pero ya no cobra. Se quita «Marcar SQL». |
| 2.1 | 2026-12-08 | Una sola etiqueta por conversación (`docs/operacion/BANDEJAS_Y_APROBACIONES.md`): pedir una persona da `tiene_dudas` y la derivación que decide el árbol da `gestion_humana`; ninguna de las dos suma «interesado». |
| 3.0 | 2026-12-21 | Decisión del dueño: **el SQL cobrable es la salida de «Qué preguntar antes» hacia la cita, la reunión o el equipo humano**, no la reserva. La regla se publica como documento legal propio (SL-LEGAL-002). La tarjeta «Leads calificados» de Estrategia pasa a mostrar los SQL que se cobran. |
| 3.1 | 2026-12-22 | Decisión del dueño: la frontera v2 → v3 es **una sola fecha global**, igual para todos, sin aceptación por negocio; estar dentro de la app ya cuenta como haber aceptado. Se añade **objetar un SQL** (SL-LEGAL-002 §9): ida y vuelta, una sola vez, y aceptarla quita el SQL del cobro. Los tres documentos legales quedan aprobados por el dueño. |

| **SQL calificado (lo que se cobra).** El lead que respondió las preguntas del negocio y llegó a una salida hacia la cita, la reunión o el equipo humano. Hacia la cita, la reunión o el equipo con «Pedir datos», cuenta con el primer dato que comparte; hacia el equipo sin pedir datos, apenas responde. |
|----|

## 0. SQL calificado: qué se cobra

La regla la fija SL-LEGAL-002 §2 y la implementa `public.qualification_sql_rule` ↔ `sqlRuleForExit` (`src/domain/bre/qualifiedSqlRule.ts` ↔ `supabase/functions/_shared/qualified-sql-rule.ts`): **los tres son la misma regla, se cambian juntos** y `tests/features/qualificationSqlV3.test.mjs` los compara salida por salida.

| Salida del árbol de preguntas | ¿Es SQL cobrable? | `rule_code` |
|----|----|----|
| Opción elegida → cita o reunión | **Sí**, con el primer dato que comparte el cliente | `option_to_booking` |
| Opción elegida → equipo humano, con «Pedir datos» | **Sí**, con el primer dato | `option_to_team_with_data` |
| Opción elegida → equipo humano, sin «Pedir datos» | **Sí**, apenas responde | `option_to_team` |
| Respuesta libre → cita, reunión o equipo | **Sí**, igual que arriba | `free_text_to_*` |
| Otra pregunta, o «No aplica» (queda `desinteresado`) | No | — |
| «Si no responde ninguna opción clara», con cualquier destino | No | — |
| Pide un asesor fuera de las preguntas | No | — |

Da igual **cómo** se reconoció la opción (número, nombre exacto, palabras del cliente, mención arrastrada, deducción `inferred` o lectura del modelo): `exit.source` lo registra, pero no cambia el cobro.

**Qué es «el primer dato»** (`countsAsLeadDatum`): cualquier campo de «Datos del lead» con valor, compartido por el cliente. No cuentan las claves internas del motor (las que empiezan con `_`), el número que entrega el canal (`source = 'integration'`) ni lo que anota una persona del equipo (`source = 'human'`).

**SQL repetido del mismo lead.** Cuenta otra vez solo si el caso anterior ya cerró: la cita o reunión ya pasó, o el equipo lo resolvió y salió de «Leads por atender». Reagendar nunca cuenta. Cualquier duda se resuelve a favor del negocio (`public.qualification_sql_case_open` devuelve «abierto» ante la duda, y entonces no cobra). El lead es el **contacto**, no la conversación: si escribe desde otra conversación, sigue siendo el mismo lead.

| Caso | ¿Cuenta? | Por qué |
|----|----|----|
| Vuelve meses después, responde las preguntas y llega a una salida válida | **Sí, otra vez** (`lead_sequence = 2`) | Su caso anterior ya cerró. |
| Vuelve a pasar por las preguntas con una cita por delante | **No** (`same_open_case`) | El caso sigue abierto. |
| Cambia la hora o cancela y vuelve a agendar | **No** | Reagendar no cobra otra vez. |
| Cancela después de calificar | **Sí, ya contó** | La calificación ocurrió. |
| Conversación de prueba silenciosa de Simplia (`simplia_prueba = silenciosa`) | **No** (`silent_test`) | No es un lead del negocio. |
| Una persona registra la cita (`cita_agendada_humano`) o la venta | No | No es calificación de la IA. |
| Venta manual o lead importado | No | No pasó por el asistente. |

### La frontera: una sola fecha, igual para todos

**La v3 tiene un corte global** (decisión del dueño, 2026-12-22): `billing_settings.sql_rule.v3.effective_at`, que lee `public.qualified_sql_v3_effective_at()`. **No hay aceptación negocio por negocio**: estar dentro de la app ya cuenta como haber aceptado los términos, así que todos pasan a la regla nueva el mismo día y ningún negocio se queda atrás por no haber vuelto a tocar sus preguntas. Null (la fila sin `v3`) = la v3 todavía no rige en ese proyecto y cobra la v2.

La migración `20261221140000` escribe la fecha con `now()`, es decir el día en que se aplica en ese proyecto. Moverla es un `update` sobre esa fila, **nunca una migración nueva**.

| Tramo | Regla | `rule_source` |
|----|----|----|
| Antes de `billing_settings.sql_rule.effective_at` | v1: primera vez «interesado» | `legacy_label` (206 filas, evidencia, no se tocan) |
| Entre ese corte y `sql_rule.v3.effective_at` | v2: la cita o reunión que agenda el asistente | `bot_booking` |
| Desde `sql_rule.v3.effective_at` | v3: la salida de las preguntas | `qualified_sql` |

**Nunca el mismo caso dos veces al cruzar la frontera.** Una cita creada **después** de esa fecha ya no se evalúa como `bot_booking`. Y un SQL v3 de una conversación que ya cobró (como `legacy_label` o `bot_booking`) dentro del período abierto queda `already_counted`; ese crédito se usa una sola vez, así que un segundo SQL posterior de la misma conversación sí cobra.

**El documento se lee, no se acepta.** SL-LEGAL-002 desarrolla la sección 13 de SL-LEGAL-001 y se acepta con los términos generales (§11 del propio documento). La app lo muestra **al final de «Qué preguntar antes»**, en el onboarding y en Configuración del asistente, con un aviso que dice «Aceptados», su versión y desde cuándo rige, y el botón «Leer documento» (`SqlTermsNotice` + `SqlTermsDialog` en `src/shared/ui/legal/`, hook `useSqlTerms`, acción `get_sql_terms`). Guardar preguntas y datos no depende de nada de eso.

### Prueba gratuita

**Se registra y no se cobra.** El SQL calificado queda en `qualification_sql_events` con toda su evidencia, para que el negocio vea desde el primer día cuánto consumiría, y `billing_sql_decisions` lo deja en `trial`. No se traslada a ninguna factura, **tampoco al convertir**: la decisión mira si el negocio estaba en prueba *en el momento del SQL* (`public.organization_was_on_trial_at`, que lee `organization_trials.converted_at`), no hoy.

### Cómo se mide

`public.run_qualified_leads_metering()`, cron `billing-qualified-leads-metering` cada 15 min (migraciones `20261208110000` y `20261221140000`). Tres etapas, una por regla:

1. **v1** — eventos de etiqueta anteriores al corte global → `legacy_label`.
2. **v2** — cada cita del asistente entre el corte global y `sql_rule.v3.effective_at`, en el orden en que se agendó, con una decisión por cita en `public.billing_appointment_decisions`: `rescheduled` (reagendó una reserva cuya fecha no había llegado), `already_counted` (la conversación ya cobró como «interesado» en el período), `objected` (Simplia aceptó la objeción del negocio) o `billed`.
3. **v3** — cada fila de `qualification_sql_events` con `counts = true` y `qualified_at >= sql_rule.v3.effective_at`, con una decisión por SQL en `public.billing_sql_decisions`: `trial`, `already_counted`, `objected` o `billed`. El motor ya descartó antes lo que no cumple la regla, el caso abierto y las pruebas silenciosas.

Cada cita y cada SQL se deciden **una sola vez**: lo que no cobró no cobra al cambiar de período, y los períodos ya cerrados no se recalculan (`close_due_billing_periods()` cuenta filas de `billing_qualified_leads` dentro del período y guarda el número en el snapshot, así que no necesitó ningún cambio para la v3).

> **Trampa de `on conflict`:** la llave única de `billing_qualified_leads` es **parcial** — una por conversación en `legacy_label`, una por cita en `bot_booking`, una por evento en `qualified_sql`. Todo `on conflict` lleva su predicado o Postgres responde 42P10 y la medición entera falla.

### Evidencia para el negocio

Ajustes → Facturación → **«SQLs calificados»** (`public.qualified_leads_evidence`, solo propietario, administrador del negocio y Simplia): **una fila por SQL**, de modo que las filas suman exactamente lo que se cobra (lo comprueba `tests/features/sqlBillingV3.test.mjs` contra la medición real). Cada fila trae:

- nombre del lead, día y hora en que calificó;
- **qué regla del documento cumplió** (`sqlEvidenceRuleText`, texto por `rule_code`);
- la marca **«2.º SQL de este lead»** cuando corresponde (`lead_sequence`);
- **«Ver conversación»**, que abre el historial con los mensajes que lo calificaron resaltados (el que eligió la opción y el del primer dato: `exit_message_id` y `first_data_message_id`).

Lo que **no** cobró también se lista con su motivo: citas `rescheduled`/`already_counted` y SQL `sql_trial`/`sql_already_counted`. Las filas de las reglas anteriores dicen «Cuenta (cita del asistente)» y «Cuenta (regla anterior)»; no guardan el mensaje exacto, porque esas reglas no lo registraban.

**Tarjeta «Leads calificados» de Estrategia.** Muestra los **mismos SQL que se cobran**, leídos de `billing_qualified_leads` en el rango elegido (`useBilledQualifiedSqlCount` → `qualifiedSqlCountClient`). Si no se puede leer (sin negocio resuelto, sin período o sin permiso), cae al hito acumulado del embudo en vez de pintar un cero falso. El hito acumulado («interesado alguna vez») sigue existiendo: es la etapa del embudo y lo usa la reportería, pero ya no es lo que se cobra.

**Se quitó «Marcar SQL»** (regla alternativa de `qualification_billing_cutovers`, nunca activada en producción): las funciones `record_human_qualification` y `record_qualification_billing_event`, el botón de Seguimiento y las acciones `human_eligibility`/`mark_human_sql` de `qualification-runtime-api`. `qualification_billing_events` (77 eventos que nunca cobraron) queda congelada, sin escritores.

**Los T&C sí cambiaron.** SL-LEGAL-001 pasó a v1.2 (y la variante FUNDADOR100 a v1.4) para que su §13 diga que SL-LEGAL-002 prevalece sobre esa sección y que **un SQL puede contar sin que el lead haya compartido dato alguno de contacto** cuando la configuración del negocio pasa al equipo sin pedirlos. La v1.1 excluía expresamente esos registros. **Los tres documentos los aprobó el dueño el 2026-12-22** (`metadata.requires_legal_approval = false`, `approved_by = 'owner'`): no queda revisión externa pendiente.

### Objetar un SQL (SL-LEGAL-002 §9)

**Ida y vuelta, una sola vez** (decisión del dueño, 2026-12-22). El negocio abre una fila de «SQLs calificados» y usa **«Objetar este SQL»** explicando por qué; Simplia responde una vez y el caso se cierra. No es un chat: no hay dónde volver a escribir, a propósito.

- **Dónde vive:** `public.qualified_sql_objections` (una por SQL, `unique (organization_id, qualified_lead_id)`), migración `20261222120000`.
- **El negocio objeta** con `submit_qualified_sql_objection`, que llama la acción `submit_sql_objection` de `payments-onboarding-api` **con el cliente del usuario**, no con `service_role`: la función comprueba el rol con `has_organization_role` y firma con `auth.uid()`, que un cliente de servicio no resuelve. Después la función crea el ticket de soporte (prioridad `high`, `ticketDueDates`, módulo Facturación) con `service_role`. Si el ticket falla, la objeción queda guardada igual y sigue saliendo en la bandeja: nunca se pierde.
- **Simplia responde** en `/admin` → Soporte → **Objeciones de SQL** (`SqlObjectionsPanel`), con los dos botones. Va por `support-api` → `resolve_qualified_sql_objection`, que exige `manage_support` o `manage_finance` (no basta `agent_support`: aceptar quita un cobro). El actor viaja como **argumento**, por lo mismo de arriba.
- **Aceptar hace dos cosas, y las dos hacen falta:** borra la fila de `billing_qualified_leads` **y** pone la decisión en `objected` (`billing_sql_decisions` o `billing_appointment_decisions`, con `related_billing_id = null` y el `objection_id` en `evidence`). Sin lo segundo, la medición volvería a crear el cobro en la siguiente pasada.
- **No se objeta la regla v1** (`legacy_label`): no tiene tabla de decisiones y quitar su cobro obligaría a borrar su evento de etiqueta, que es evidencia de un período cerrado. La función lo rechaza con un mensaje propio.
- **El negocio lee la respuesta** en la misma fila, desde `qualified_leads_evidence`, que ahora devuelve `qualified_lead_id`, `objection_status`, `objection_reason`, `objection_note` y `objection_at`.
- Guarda: `tests/features/qualifiedSqlObjections.test.mjs` (13 casos sobre la migración real en PGlite).

---

# Lead calificado por intención: la etiqueta «interesado»

Lo que sigue es la regla con la que el asistente marca «interesado». Ya **no cobra** y ya **no es** la tarjeta «Leads calificados» (desde la v3.0 esa tarjeta muestra los SQL que se cobran), pero sigue siendo la etapa de intención comercial del embudo y la base de la reportería.

| **Definición central.** Un lead «interesado» es un lead cuya necesidad puede ser atendida, que cumple los filtros obligatorios aplicables, no presenta una condición de descalificación y ha expresado una intención comercial clara mediante la solicitud o aceptación de un siguiente paso con ventas. |
|----|

## 1. Propósito

Este estándar define cuándo SimpliaLeads debe marcar una conversación como «interesado». Su objetivo es priorizar oportunidades accionables para el equipo comercial sin inflar la métrica con personas que únicamente están solicitando información.

La clasificación «interesado» no significa que el lead ya compró ni que la venta está asegurada. Significa que existe suficiente evidencia para que ventas lo atienda con prioridad.

## 2. Regla de clasificación

Un lead se clasifica como «interesado» únicamente cuando se cumplen todas las condiciones aplicables:

1. **Necesidad resoluble.** La necesidad, interés o caso del lead puede ser atendido por la oferta configurada para el cliente.
2. **Filtros aprobados.** El lead cumple las preguntas o criterios obligatorios definidos durante el onboarding, si esos filtros existen.
3. **Sin descalificación.** No aparece una condición excluyente definida por el negocio, como zona no atendida, producto no disponible o perfil expresamente fuera del alcance.
4. **Intención y siguiente paso.** El lead solicita o acepta avanzar con una cita, reunión, visita, llamada, cotización formal u otro contacto comercial equivalente. Si lo que pide es hablar con una persona del equipo, la etiqueta es «tiene_dudas» (§3).

| **Regla sin filtros.** Cuando el flujo no tenga preguntas filtro, estas no deben inventarse ni convertirse en un requisito. En ese caso, «interesado» exige una necesidad resoluble, ausencia de descalificación y una acción explícita para avanzar con ventas. |
|----|

## 3. Evidencias que sí activan «interesado»

| **Señal del usuario** | **Interpretación operativa** | **Resultado** |
|----|----|----|
| Solicita o acepta una cita, reunión, visita o llamada | Acepta un siguiente paso comercial accionable | interesado |
| Pide hablar con un asesor o ser contactado | Solicita intervención directa de ventas: el lead pasa a «Leads por atender» | tiene_dudas (reemplaza a «interesado», una sola etiqueta) |
| Confirma que desea comprar, contratar, reservar o inscribirse y avanzar | Existe intención comercial explícita y acción de avance | interesado |
| Propone o comparte fecha y hora | Inició o aceptó el proceso de agendamiento | interesado |
| Selecciona sede o disponibilidad dentro de un agendamiento | La selección forma parte de un paso comercial ya aceptado | interesado |
| Entrega parte o todos los datos solicitados para una cita | El agendamiento ya fue iniciado o aceptado | interesado |

## 4. Situaciones que no activan «interesado»

| **Situación** | **Por qué no basta** | **Clasificación** |
|----|----|----|
| Bienvenida o saludo | No demuestra necesidad ni intención comercial | Sin clasificar |
| Pide información general | Está explorando; aún no acepta avanzar | solicita_informacion |
| Pregunta precio, disponibilidad o formas de pago sin confirmar avance | La consulta aislada no constituye un siguiente paso | solicita_informacion |
| Consulta ciudades, sectores, sedes, direcciones u horarios | Ubicación y horario pueden ser solo información | solicita_informacion |
| Recibe un listado de ubicaciones | La salida del bot no prueba intención del usuario | solicita_informacion |
| Dice "me interesa" sin contexto suficiente | La frase es ambigua y no confirma una acción | solicita_informacion |
| Recibe un cierre genérico o una oferta de ayuda | Una plantilla de salida no califica por sí sola | Sin clasificar |
| No cumple un filtro obligatorio o presenta una exclusión | No corresponde al perfil comercial configurado | no_calificado |
| Elige una respuesta del filtro que pasa al equipo (con o sin «Pedir datos antes de pasar al equipo»), o el árbol lo deriva por «sin respuesta clara» | Dejar datos para que lo contacten no es pedir una persona; la derivación la configuró el negocio | gestion_humana. Mientras deja sus datos sigue en solicita_informacion; si en ese tramo pide una persona, tiene_dudas |

| **Criterio conservador.** Ante una señal ambigua, clasificar como solicita_informacion. No debe marcarse «interesado» por inferencia débil. |
|----|

## 5. Intención y estado de la cita son campos distintos

La intención comercial y la ejecución del agendamiento deben registrarse por separado. El campo sql_status responde si la oportunidad merece atención prioritaria; appointment_status informa en qué punto se encuentra la cita.

| **Campo** | **Pregunta que responde** | **Ejemplos de valores** |
|----|----|----|
| sql_status | ¿El lead tiene intención comercial clara («interesado»)? La columna conserva su nombre histórico | true / false |
| appointment_status | ¿En qué estado está la cita? | not_started, proposed, pending_data, scheduled, completed, cancelled, no_show |

Ejemplo: una persona pide hablar con un asesor y propone el martes a las 10:00. Puede ser «interesado» desde ese momento, aunque appointment_status permanezca en pending_data hasta completar y confirmar la reserva.

## 6. Regla para plantillas y automatizaciones

La clasificación debe apoyarse en el mensaje o evento del usuario que disparó la respuesta, no únicamente en el nombre o contenido de la plantilla enviada por el bot.

| **Plantilla o evento** | **Regla** |
|----|----|
| PLANTILLA_CLIENTE_INTERESADO | Marcar «interesado» solo si el mensaje previo contiene un disparador inequívoco de avance comercial. |
| PLANTILLA_DATOS_CITA | Sí puede marcar «interesado» porque aparece después de que el usuario solicitó o aceptó agendar. |
| PLANTILLA_DATOS_INCOMPLETOS | Marcar «interesado» solo si el usuario ya inició el agendamiento y entregó parte de la información. |
| PLANTILLA_CLIENTE_TIENE_DUDAS | No marcar «interesado» por una duda informativa; hacerlo únicamente si el usuario pidió un asesor o contacto comercial. |
| Plantillas de bienvenida, información o ubicaciones | No marcar «interesado» por la plantilla. Esperar una acción explícita del usuario. |

## 7. Lógica de decisión

1. ¿La necesidad puede ser atendida por la oferta configurada? Si no, no_calificado.
2. ¿Existen filtros obligatorios? Si existen, verificar que todos estén aprobados; si no existen, continuar.
3. ¿Existe alguna condición de descalificación? Si sí, no_calificado.
4. ¿El usuario solicitó o aceptó un siguiente paso con ventas? Si sí, «interesado»; si no, solicita_informacion o sin clasificar según el contexto.

## 8. Datos mínimos de auditoría

Cada cambio a «interesado» debe poder explicarse y reconstruirse. Se recomienda almacenar:

- sql_status y qualified_at.
- sql_reason con una razón breve y específica.
- trigger_message_id o referencia al mensaje/evento que produjo la clasificación.
- Resultado de cada filtro aplicable y cualquier causal de descalificación.
- appointment_status como campo independiente.
- Versión de la regla o configuración utilizada.

## 9. Ejemplos de aplicación

| **Mensaje o contexto** | **Decisión** | **Motivo** |
|----|----|----|
| "¿Tienen proyectos en Cumbayá?" | No «interesado» | Consulta de ubicación sin aceptación de avance. |
| "Sí, quiero visitar el proyecto. ¿Puede ser el jueves a las 16:00?" | interesado | Acepta visita y propone fecha/hora. |
| "¿Cuánto cuesta?" | No «interesado» | Pregunta informativa aislada. |
| "Me interesa el plan premium. Quiero que un asesor me llame hoy." | interesado | Necesidad concreta y solicitud de contacto comercial. |
| "Me interesa." | No «interesado» | Señal ambigua sin contexto ni siguiente paso. |
| El bot solicita datos de cita y el usuario envía nombre y fecha, pero falta email | interesado | El usuario inició el agendamiento y entregó datos parciales. |
| El lead quiere comprar, pero se encuentra fuera de la zona obligatoria de atención | No «interesado» | Existe una causal configurada de descalificación. |
