-- SL-LEGAL-002 v1.0 — Términos y Condiciones de SQL calificado.
--
-- Documento NUEVO, con su propio `code` ('simplialeads-sql-calificado'): no archiva ni
-- reemplaza a SL-LEGAL-001, lo desarrolla (su sección 13). Es la definición de SQL
-- calificado v3 que aprobó el dueño: lo que se cobra es la salida del árbol de «Qué
-- preguntar antes» hacia la cita, la reunión o el equipo humano, no la reserva.
--
-- NO tiene casilla propia (decisión del dueño, 2026-12-22): desarrolla la sección 13 de
-- SL-LEGAL-001 y se acepta con los términos generales, porque estar dentro de la app ya
-- cuenta como haberlos aceptado. La frontera de cobro v2 → v3 es UNA FECHA GLOBAL, igual
-- para todos: billing_settings.sql_rule.v3.effective_at, que lee
-- public.qualified_sql_v3_effective_at() y con la que run_qualified_leads_metering cobra
-- la regla v2 antes y la v3 desde entonces. La app solo lo muestra para leerlo.
--
-- ✅ APROBADO por el dueño el 2026-12-22 (metadata.requires_legal_approval = false,
-- approved_by = 'owner'): este documento lo redactó el equipo de producto a partir de
-- sus decisiones y él lo dio por bueno, sin revisión externa pendiente.
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con `node scripts/legal/build-terms-migration.mjs`.
-- Fuente: docs/legal/SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'simplialeads-sql-calificado'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    'simplialeads-sql-calificado',
    '1.0',
    'Términos y Condiciones de SQL calificado',
    $terms$
**Versión:**  1.0

**Última actualización:** 21 de diciembre de 2026

**Proveedor:** SIMPLIA SERVICIOS S.A.S.

**RUC:** 1793224254001

**Domicilio:** Av. 10 de Agosto N19-86 y Río de Janeiro (esquina), Quito, Ecuador

**Producto:**  SimpliaLeads

**Correo de contacto:** gerencia@simpliaconsulting.com

Este documento explica cuándo un lead cuenta como SQL calificado en SimpliaLeads, cuándo no cuenta y cómo puedes comprobarlo. Forma parte de los Términos y Condiciones de Uso y Contratación de SimpliaLeads (SL-LEGAL-001) y desarrolla su sección 13, «SQLs, leads calificados y eventos facturables». En lo no previsto aquí rige SL-LEGAL-001.

## 1. Qué es un SQL calificado

Un SQL calificado es un cliente que, en la conversación con tu asistente, respondió tus preguntas de «Qué preguntar antes» y llegó a una de estas dos salidas:

- Puede continuar hacia la cita o la reunión.
- Pasa a tu equipo humano.

Tú decides qué preguntas hace el asistente, qué respuestas existen y a dónde lleva cada una. Por eso es tu configuración la que define quién califica. Cada SQL calificado se descuenta de los incluidos en tu plan y, si los superas, se cobra como SQL adicional al precio unitario de tu plan.

## 2. Cuándo cuenta como SQL calificado

**Cuando el cliente elige una de tus opciones y esa opción lleva a la cita o a la reunión.** Cuenta desde que el cliente comparte el primer dato que le pide el asistente, por ejemplo su nombre. No hace falta que complete todos los datos ni que llegue a reservar.

**Cuando el cliente elige una de tus opciones y esa opción pasa a tu equipo humano, con «Pedir datos antes de pasar al equipo» activado.** Cuenta desde que el cliente comparte el primer dato que le pide el asistente.

**Cuando el cliente elige una de tus opciones y esa opción pasa a tu equipo humano, sin «Pedir datos antes de pasar al equipo».** Cuenta en el momento en que el cliente responde, aunque no haya compartido ningún dato.

**Cuando la pregunta es de respuesta libre y «Después de su respuesta» lleva a la cita, a la reunión o a tu equipo humano.** Cuenta con las mismas reglas de los tres párrafos anteriores.

Da igual cómo el cliente haya elegido la opción: con su número, con su nombre exacto o escribiéndola con sus palabras. También cuenta si la nombra antes de que el asistente llegue a esa pregunta —por ejemplo cuando pide directamente una de tus sedes— y el asistente deduce las respuestas intermedias porque solo existe un camino que lleve ahí.

## 3. Qué es el primer dato

Es cualquiera de los datos que configuraste en «Datos del lead», como el nombre, el correo, la ciudad o la identificación, siempre que lo haya compartido el cliente.

- Si el cliente ya lo había compartido en la conversación antes de llegar a la salida, ese dato es válido.
- El número desde el que escribe por WhatsApp no cuenta por sí solo como dato compartido: lo entrega el canal, no el cliente.
- Lo que anota una persona de tu equipo en la ficha del lead tampoco cuenta como dato compartido por el cliente.

## 4. Cuándo NO cuenta como SQL calificado

- La respuesta elegida lleva a otra pregunta. Todavía no terminó el recorrido.
- La respuesta elegida es «No aplica». El lead queda como desinteresado.
- El recorrido terminó por «Si no responde ninguna opción clara», sin importar a dónde lleve esa salida y aunque el cliente comparta después todos sus datos.
- El cliente pide hablar con una persona fuera de tus preguntas, por ejemplo al inicio de la conversación.
- El cliente solo pide información, precios u horarios, y no llega a ninguna de las salidas de la sección 2.
- El cliente cambia la hora o reagenda una cita o reunión que ya tenía.
- Una persona de tu equipo registra la cita o la venta, o importas el lead desde un archivo.
- La conversación es una prueba interna de Simplia sobre tu negocio.

Si «Si no responde ninguna opción clara» lleva a otra pregunta y en ella el cliente sí elige una opción válida, se aplica la sección 2: el cliente terminó eligiendo.

## 5. Durante tu prueba gratuita

Durante la prueba gratuita el SQL calificado se registra igual, con su evidencia, para que veas desde el primer día cuánto consumirías. **No se cobra**, ni en la prueba ni después: un SQL calificado durante la prueba nunca se traslada a una factura posterior.

## 6. Un mismo cliente puede calificar más de una vez

Un cliente cuenta de nuevo solo cuando su caso anterior ya se cerró y vuelve a pasar por tus preguntas hasta una salida de la sección 2. Un caso está cerrado cuando la cita o la reunión ya pasó, o cuando tu equipo lo marcó como resuelto y salió de «Leads por atender».

Mientras el caso siga abierto, el cliente no cuenta dos veces, aunque vuelva a responder, cambie de respuesta o reagende. Ante cualquier duda sobre si el caso anterior estaba cerrado, se considera abierto y no se cobra.

Cuando un cliente califica por segunda vez o más, la evidencia lo indica («2.º SQL de este lead»), de modo que las filas de la evidencia suman exactamente lo que se cobra.

## 7. Ejemplos

- Un cliente elige «Sede Norte», que lleva a la cita, y escribe su nombre. **Cuenta**, aunque después no elija una hora.
- Un cliente elige «Sede Norte» y no responde más. **No cuenta**, porque no compartió ningún dato.
- Un cliente elige «Quiero una cotización», que pasa al equipo sin pedir datos. **Cuenta** al responder.
- Un cliente escribe algo que no coincide con ninguna opción y pasa al equipo. **No cuenta**, aunque deje su nombre y su correo.
- Un cliente escribe «quiero hablar con una persona» antes de responder tus preguntas. **No cuenta**.
- Un cliente agenda para el 10 de diciembre y el 8 la mueve al 12. **Cuenta una sola vez**.
- Ese mismo cliente vuelve en enero, responde tus preguntas y agenda otra cita. **Cuenta otra vez**, porque su caso anterior ya se cerró.

## 8. Cómo lo compruebas

En Ajustes, dentro de Facturación, la sección «SQLs calificados» muestra una fila por cada SQL con el nombre del lead, el día y la hora en que calificó, cuál de las reglas de la sección 2 cumplió y un acceso a la conversación con los mensajes exactos que lo calificaron resaltados. Las filas de esa sección suman exactamente los SQLs que se cobran en el período.

## 9. Si no estás de acuerdo: objetar un SQL

Cada SQL que se te cobra aparece en Ajustes → Facturación → «SQLs calificados», con la conversación que lo originó. Si crees que alguno no debió cobrarse, ábrelo y usa **«Objetar este SQL»**, explicando por qué.

Puedes objetar, entre otros motivos, un SQL que sea spam o una broma, un contacto inexistente, datos manifiestamente falsos, o una cita que agendó una persona de tu equipo y no el asistente.

Que un lead no haya dejado datos no es motivo de objeción cuando tu propia configuración pasa al equipo humano sin pedirlos.

**Cómo se resuelve.** La objeción entra como un caso de soporte, con los mismos tiempos de respuesta que el resto de tus casos. Simplia revisa la conversación y responde una sola vez, en esa misma pantalla:

- **Si se acepta**, ese SQL sale de «SQLs calificados» de inmediato y deja de contar para tu facturación del período. Si el período ya se cerró, el ajuste se aplica en el siguiente.
- **Si no se acepta**, leerás ahí mismo por qué ese SQL sí cumple este documento.

Es una ida y una vuelta: cada SQL se objeta una sola vez y la respuesta de Simplia cierra el caso. Si no estás de acuerdo con la respuesta, puedes escribir por los canales de soporte.

## 10. Desde cuándo se aplica

Estas reglas rigen desde una única fecha de entrada en vigencia, la misma para todos los negocios, publicada en la aplicación junto a este documento. Antes de esa fecha rige la regla anterior: cada cita o reunión que el asistente dejó agendada.

Un mismo caso no se cobra con las dos reglas. Si en esa fecha el cliente ya tenía una cita o reunión cobrada y todavía no llegaba su fecha, volver a pasar por tus preguntas no genera un SQL nuevo.

Los períodos de facturación ya cerrados no se recalculan.

Si Simplia modifica estas reglas, publicará una versión nueva de este documento y te avisará antes de que entre en vigencia.

## 11. Aceptación

Este documento desarrolla la sección 13 de los Términos y Condiciones de SimpliaLeads (SL-LEGAL-001) y forma parte de ellos. Al mantener activa tu cuenta aceptas estas reglas, sin un acto de aceptación separado: no hay una casilla distinta que marcar.

Puedes leer este documento cuando quieras desde «Qué preguntar antes», dentro de la configuración de tu Asistente de Ventas. Simplia conserva la versión vigente, su número de versión y su fecha de entrada en vigencia.
$terms$,
    'active',
    now(),
    '{"document_code":"SL-LEGAL-002","requires_legal_approval":false,"approved_by":"owner","approved_at":"2026-12-22","accepted_in":"app","source_file":"docs/legal/SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md","change_reason":"Primera version: definicion de SQL calificado v3 (salida del arbol de preguntas), vigente para todos los negocios desde una fecha global y aceptada con los terminos generales"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
