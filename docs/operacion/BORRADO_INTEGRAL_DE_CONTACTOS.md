# Borrado integral de contactos

**Versión:** 1.6

**Fecha:** 2026-12-25

**Superficie:** `Entrar como administrador > Herramientas de Simplia > Borrado de contactos`, y para un negocio
entero `scripts/ops/purge-all-contacts.mjs` (§10)

**Estado:** implementado en base de datos, Edge Function, aplicación y script de operación

| Versión | Fecha | Cambio |
|---|---|---|
| 1.2 | 2026-10-23 | Borrado directo después del MFA, sin segunda aprobación. |
| 1.3 | 2026-12-23 | Cubre las tablas nuevas, las ventas manuales y los webhooks crudos del contacto; una sola lista de borrado (`purge_lead_rows`); restos de conversaciones ya borradas (`purge_orphan_lead_data`); prueba de cobertura; borrar todos los contactos de un negocio. |
| 1.4 | 2026-12-24 | Las conversaciones de restos dejan marca contra la reinserción (fila centinela del contacto 0). |
| 1.5 | 2026-12-24 | Los recordatorios al asesor (`lead_attend_reminders`, en pruebas) caen en cascada con su asignación. |
| 1.6 | 2026-12-25 | También cae en cascada `lead_attend_reminder_checks`, la próxima revisión de cada asignación (en pruebas). |

## 1. Objetivo

Permitir que el equipo interno de Simplia elimine por completo un contacto de
Chatwoot y su estado operativo en SimpliaLeads. Si la persona vuelve a escribir,
Chatwoot y el asistente deben tratarla como un contacto nuevo, sin conversación,
memoria, cita ni calificación anterior.

No existe una modalidad de «borrar solo el historial». El producto expone una
única acción inequívoca: **borrado integral**.

## 2. Dónde vive y quién puede verlo

Es una tarea excepcional de soporte operativo y siempre necesita el contexto de
un negocio concreto. Por eso:

- el equipo entra primero al negocio desde `/admin > Empresas > Entrar como administrador`;
- dentro de esa app aparece el grupo lateral `Herramientas de Simplia`;
- no aparece en `/admin > Operación` ni en la navegación normal del cliente;
- requiere `manage_operations` o `manage_clients`;
- nunca se muestra a `company_admin`, `company_owner` u `operator`;
- el backend toma la organización del encabezado seguro de view-as y no acepta
  un `organizationId` elegido por el navegador para buscar, previsualizar o borrar.

## 3. Flujo de uso

1. Abrir el negocio correcto mediante `Entrar como administrador`.
2. La página carga automáticamente 20 contactos, ordenados de la actividad más
   reciente a la más antigua. El scroll solicita las páginas siguientes.
3. Opcionalmente filtrar dentro de todo el negocio por nombre, correo, teléfono,
   identificador, ID de contacto o ID de conversación de Chatwoot.
4. Seleccionar un contacto. La ficha muestra sus datos y los metadatos de su
   conversación más reciente, pero deliberadamente no carga mensajes.
5. Revisar la vista previa de conversaciones, mensajes, memoria, citas,
   calificación, archivos, datos operativos e intentos de pago alcanzados.
6. Escribir un motivo de al menos 10 caracteres y la confirmación exacta
   `BORRAR <ID_CONTACTO>`.
7. Completar un step-up MFA de un solo uso.
8. Inmediatamente después del MFA, el backend elimina primero el contacto remoto de Chatwoot y solo
   después ejecuta la purga transaccional local y elimina los archivos privados.

No se crea una solicitud maker/checker ni se necesita otra persona para aprobar.
Las solicitudes de borrado antiguas que seguían pendientes se cancelan al aplicar
la migración `20261023120000_contact_purge_direct_after_mfa.sql`.

**Ventas manuales.** Una venta registrada a mano (`save_manual_sale_v2`) crea un contacto y una conversación locales
con **ID negativo**, canal «Manual», que nunca existieron en Chatwoot. Desde la v1.3 también se borran: la función
acepta cualquier ID distinto de 0 (`normalizeContactId` en `organization-integrations-api`), no llama a Chatwoot
cuando el ID es negativo y no deja tombstone (§6). Hasta el 2026-12-23 la función exigía un ID positivo y la venta
manual no se podía borrar desde la app.

## 4. Alcance técnico

La lista de lo que se borra vive en **una sola función**, `public.purge_lead_rows(organización, conversaciones,
contactos)` (las de venta manual no se marcan, por la misma razón que su contacto:
la app reutiliza ese ID al registrar la misma venta) (migración `20261223180000`), que no se puede llamar desde fuera (ni siquiera con `service_role`). La
llaman `purge_contact_data` (un contacto) y `purge_orphan_lead_data` (restos, §10). Elimina o desvincula:

- contacto, conversaciones y mensajes sincronizados de Chatwoot (los mensajes, etiquetas, historial de atributos y
  `contact_inboxes_v2` caen en cascada);
- memoria del bot en `public.n8n_*` y su archivo histórico operativo en `cw`;
- citas, seguimientos, respuestas de calificación, clasificaciones, asignaciones (sus recordatorios al asesor,
  `lead_attend_reminders` y `lead_attend_reminder_checks`, caen en cascada; en pruebas, pendiente de «a producción») y eventos de estado;
- solicitudes de calificación, handoffs, alertas y archivos privados asociados;
- entregas al asistente (`bot_event_deliveries`), respuestas humanas (`lead_human_replies`), salidas de «Leads por
  atender» (`lead_attend_outcomes`), avisos al equipo (`lead_team_notices`), incidentes del asistente
  (`assistant_incidents`) y avisos de canal apagado (`channel_off_notices`);
- las tablas que existen solo en algunos entornos (`followup_enrollments`, `lead_history_entries`,
  `lead_approval_requests`, `website_whatsapp_invites`), protegidas con `to_regclass`, para que la misma migración
  corra en los dos;
- eventos de Meta CAPI asociados a las conversaciones;
- intentos de pago no finalizados y sus artefactos;
- ingestión cruda, incluidos los webhooks `contact_created`/`contact_updated`, que llegan sin ID de entidad y
  guardan el ID del contacto en `payload->>'id'`; reporting e inventario de conversaciones;
- snapshots con PII dentro de la bitácora de acciones.

**Se conserva a propósito** (y la prueba de cobertura exige el motivo):

- `billing_*` y `qualification_sql_events`: el conteo facturable monotónico de SQLs no se reescribe. Se conserva como
  libro contable agregado, pero se elimina su enlace al evento de calificación borrado;
- `qualified_sql_objections`: evidencia de una objeción de cobro;
- `campaign_recipients`: la audiencia de una campaña no es un lead (vive solo ahí);
- `cw.contact_purge_tombstones`: es lo que impide la resurrección;
- `cw.qa_conversation_fixtures`: fixtures sintéticos de QA.

La auditoría de la acción crítica también se conserva sin copiar nombre, correo,
teléfono ni contenido de conversación.

## 5. Protección financiera

La vista previa y la función transaccional bloquean la operación si existen:

- intentos de pago `paid`, `partially_paid` o `refunded`; o
- documentos de venta ya emitidos o numerados.

Esos casos necesitan un proceso legal/contable de anonimización y no se pueden
resolver mediante un reinicio operativo. La comprobación se repite al ejecutar,
antes de tocar Chatwoot, y otra vez dentro de la transacción local para reducir
la ventana de carrera entre la vista previa y el borrado. `purge_orphan_lead_data` aplica la misma regla.

## 6. Orden, idempotencia y concurrencia

- Chatwoot se elimina primero mediante
  `DELETE /api/v1/accounts/{account_id}/contacts/{contact_id}`. Un `404` se trata
  como éxito idempotente porque el objetivo remoto ya no existe. Con un ID negativo (venta manual) no se llama.
- La purga local toma un advisory lock por organización+contacto y corre en una
  sola transacción.
- `cw.contact_purge_tombstones` conserva solo IDs técnicos y evita que un sync
  que leyó datos antes del DELETE vuelva a insertar el contacto o sus
  conversaciones. **Solo para IDs positivos:** una venta manual no viene de ningún sync, y una tombstone bloquearía
  en silencio volver a registrar una venta con el mismo ID.
- Una segunda ejecución local devuelve `alreadyPurged=true`.
- Los archivos de Storage se eliminan después del commit y el resultado queda
  incluido en la respuesta auditada de ejecución.

## 7. Auditoría y privacidad

El evento principal es `contact.purged`, riesgo N3. Conserva el motivo, la
organización, el ID técnico del contacto y conteos del resultado, pero no nombre,
correo, teléfono ni mensajes. La tombstone sigue la misma regla. El desafío MFA
es de un solo uso y queda vinculado a la misma acción, recurso y payload. El borrado de restos deja
`contact.orphans_purged`.

## 8. Verificación

Pruebas locales y remotas:

```sh
node tests/features/adminContactPurge.test.mjs
node tests/features/contactPurgeCoverage.test.mjs
node scripts/qa/admin-contact-purge-smoke.mjs
npx deno check supabase/functions/organization-integrations-api/index.ts
npm run check
```

**`contactPurgeCoverage.test.mjs`** recorre todas las migraciones, arma la lista de tablas vivas de `public` y `cw`
con una columna de conversación o de contacto (`conversation_id`, `chatwoot_conversation_id`, `chatwoot_contact_id`,
`contact_id`, `previous_conversation_id`, `reply_conversation_id`, `original_chatwoot_conversation_id`) y exige que
cada una esté en una de tres listas: la borra `purge_lead_rows`, cae en cascada de una que sí borra
(`CASCADES_FROM`), o se conserva con su motivo (`DELIBERATELY_PRESERVED`). **Toda tabla nueva con una de esas
columnas se decide ahí**, o la prueba falla. También exige que la vista previa cuente las tablas nuevas y que las
tablas de un solo entorno vayan protegidas con `to_regclass`.

El smoke crea dos organizaciones y contactos 100% sintéticos, comprueba el
aislamiento cruzado, listado reciente, búsqueda, ficha sin mensajes y vista
previa, ejecuta la purga, verifica todas las tablas alcanzadas y demuestra
que una inserción atrasada no puede resucitar la identidad. El fixture se elimina
al finalizar incluso si una aserción falla. No llama al DELETE de un contacto real
en Chatwoot.

**Prueba con reversión sobre la base de pruebas (2026-12-23).** Se sembró un lead con una fila en cada tabla
alcanzable, una venta manual, restos de conversaciones ya borradas y un lead de control, y se ejecutó todo dentro de
una transacción que se revierte:

- con la función anterior (`20261022160000`) quedaron **14 filas en 10 tablas** del lead borrado: entregas al
  asistente, incidentes, respuestas humanas, salidas de «Leads por atender», avisos al equipo, avisos de canal
  apagado, inscripciones de seguimiento, historial de leads, solicitudes de aprobación e invitaciones de WhatsApp;
- con la nueva, 18 comprobaciones en verde: el contacto real y la venta manual quedan en cero, el control intacto,
  tombstone solo para el ID positivo, volver a registrar la misma venta manual funciona, el segundo borrado devuelve
  `alreadyPurged`, los restos dejan tombstone (salvo los negativos), un cobro pagado ligado solo por `contact_id`
  detiene el borrado de restos, `purge_orphan_lead_data` rechaza una conversación o un contacto que siguen vivos, y
  `service_role` no puede ejecutar `purge_lead_rows`.

## 9. Operación y diagnóstico

- Si la confirmación o el MFA fallan antes del DELETE remoto, no cambia nada local.
- Si Chatwoot responde un error distinto de `404`, la purga local no empieza.
- Si el DELETE remoto funciona y la transacción local falla, el contacto ya no
  existe en Chatwoot; el error se debe resolver antes de reintentar la purga
  local. El `404` remoto hace seguro ese reintento.
- Si un archivo de Storage no se puede eliminar, la ejecución devuelve una
  advertencia con el bucket y la ruta afectados; los registros relacionales y la
  memoria ya permanecen eliminados.
- Para investigar una aparente reaparición, revisar primero
  `cw.contact_purge_tombstones` y después `cw.sync_runs_v2`.

## 10. Borrar todos los contactos de un negocio

Cuando el dueño pide dejar un negocio en cero (el dashboard vacío, como recién creado), se usa
`scripts/ops/purge-all-contacts.mjs`. **Hace exactamente lo mismo que la pantalla, contacto por contacto**: la misma
vista previa con la protección financiera, el mismo DELETE en Chatwoot, la misma `purge_contact_data`, el mismo
borrado de archivos y un `contact.purged` por contacto en `audit_events`. Lo único que no pide es el MFA de cada uno:
la confirmación es la del comando.

```sh
# Ensayo (solo lee): lista lo que borraría y los restos.
node scripts/ops/purge-all-contacts.mjs --organizacion=<uuid>

# Borrar (desde main limpio e igual a origin/main).
node scripts/ops/purge-all-contacts.mjs --organizacion=<uuid> --env=produccion --confirmar-produccion --apply \
  --confirmar-negocio="<nombre exacto del negocio>" --motivo="<por qué, 10+ caracteres>"
```

**De dónde salen los contactos** (la unión de las cuatro fuentes, sin el 0):

1. la copia local `cw.contacts_current_v2`;
2. la lista de contactos de Chatwoot;
3. el remitente de cada conversación de Chatwoot;
4. los webhooks `contact_*` de `cw.raw_ingest_v2`.

Las cuatro hacen falta: la lista de Chatwoot no devuelve los contactos sin conversación ni identificadores (en el
primer uso hubo 6 que solo aparecían en los webhooks y seguían vivos en Chatwoot), y la copia local tiene las ventas
manuales, que Chatwoot no conoce.

**Protección financiera del negocio entero.** La vista previa solo ve los contactos de la copia local, y
`lead_payment_intents` guarda su propio `contact_id` sin llave hacia esa copia. Por eso, antes de tocar el primer
contacto, el script cuenta los cobros finalizados y los documentos emitidos de **cualquier** lead del negocio: si hay
alguno, no borra nada.

**Contactos que solo están en Chatwoot.** Justo después de su DELETE pasan por `purge_orphan_lead_data`, que les deja
tombstone y borra lo que quede de ellos. Va en seguida y no al final, para que una sincronización atrasada no alcance
a reinsertarlos.

**Restos.** Una conversación o un contacto borrados antes en Chatwoot dejan filas en la base que ningún contacto vivo
alcanza (solicitudes de calificación, entregas al asistente, memoria). El script los busca, **confirma cada uno con un
`GET` a Chatwoot que responda 404** y los borra con `public.purge_orphan_lead_data`. Esa función se niega si alguno
sigue en la copia local o tiene cobros finalizados (por conversación **o** por `contact_id`), y deja tombstone por cada
contacto positivo. Las conversaciones de restos de Chatwoot (ID positivo) van a una **fila centinela del contacto 0** (ningún contacto real
tiene ese ID), que `cw.block_purged_contact_reingest` ya lee por `chatwoot_conversation_ids`: un resto de solo
conversación no tiene contacto conocido, y sin esa marca un webhook o un sync atrasado lo reinsertaría (migración
`20261224120000`, en pruebas; sube con «a producción»).

**Paginación de Chatwoot.** Se recorren todas las páginas hasta una vacía (o hasta que Chatwoot repite la misma). No se
corta porque una página no traiga IDs nuevos: en conversaciones el ID que se junta es el del remitente, y una página
puede repetir remitentes con más páginas detrás.

**Al terminar** vuelve a pedir cada contacto a Chatwoot (debe dar 404), avisa de los contactos que llegaron durante el
borrado e imprime los totales que quedan. Lo único que debe quedar es evidencia: `billing_qualified_leads` y las
tablas de §4 «Se conserva a propósito».
