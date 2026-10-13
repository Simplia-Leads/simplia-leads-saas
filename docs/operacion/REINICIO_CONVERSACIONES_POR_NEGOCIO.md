# Reiniciar todas las conversaciones de un negocio

**Estado:** procedimiento operativo para pruebas. **Alcance:** una organización de SimpliaLeads y su cuenta de Chatwoot, sea Cloud o self-hosted.

## Qué significa «elimina todas las conversaciones»

Se eliminan las conversaciones y mensajes de la cuenta de Chatwoot del negocio, la memoria del asistente en `public` y `cw`, las copias sincronizadas de conversaciones/mensajes, las respuestas y el estado de calificación, los seguimientos conversacionales y los webhooks crudos de esa organización. **Los contactos se conservan** para que el mismo visitante pueda iniciar una conversación nueva; borrar contactos conectados puede fallar con HTTP 422. Se comprueba el resultado en ambos sistemas. **No existe un único SQL que borre Chatwoot y Supabase:** son bases separadas. El orden obligatorio es Chatwoot → comprobación → Supabase → comprobación.

No se eliminan ni modifican la organización, usuarios, agentes, inboxes, credenciales, tokens, webhooks configurados, prompts, catálogo, integraciones, suscripción, pagos, facturas, consumos SQL/WhatsApp ya asentados, citas o reuniones confirmadas. La auditoría que justifica un consumo facturable (`billing_qualified_leads`, `qualification_billing_events`, `lead_sql_classifications`) también permanece. Por eso un «reinicio de chats» **no pone en cero la facturación** ni cancela eventos de calendario. Si una conversación tenía una cita, esa cita se gestiona aparte.

**Límite:** los respaldos y registros de proveedores sujetos a retención no se purgan de inmediato con este procedimiento; siguen su política de retención. `cw.sync_runs_v2` también se conserva como evidencia técnica, sin usarlo como historial de chat.

## 1. Identificar y aislar el negocio

En el SQL Editor de Supabase, buscar el negocio y confirmar su ID, instancia y cuenta de Chatwoot:

```sql
select o.id as organization_id, o.name,
       a.chatwoot_base_url, a.chatwoot_account_id
from public.organizations o
join public.organization_chatwoot_accounts a on a.organization_id = o.id
where o.name ilike '%NOMBRE DEL NEGOCIO%';
```

No elegir una fila solo por `chatwoot_account_id`: distintas instancias self-hosted pueden tener el mismo número de cuenta. Comparar **organización + URL de instancia + account ID** con la conexión que se ve en `/admin`. Si hay varias coincidencias, detenerse hasta identificar una sola. Obtener el token de esa cuenta desde el gestor de secretos; nunca escribirlo en este documento, SQL, terminal compartido o commit.

Esperar a que terminen las ejecuciones de n8n/webhooks en curso y evitar enviar mensajes nuevos durante el reinicio. De lo contrario, pueden aparecer filas nuevas mientras se limpia.

## 2. Borrar la fuente en Chatwoot

Usar el token de **esa** cuenta para consultar `GET {chatwoot_base_url}/api/v1/accounts/{chatwoot_account_id}/conversations?status=all&page=N` hasta agotar las páginas. Eliminar cada conversación identificada mediante `DELETE {chatwoot_base_url}/api/v1/accounts/{chatwoot_account_id}/conversations/{conversation_id}`. Este endpoint elimina sus mensajes y conserva el contacto, los agentes, inboxes y la conexión de la cuenta. Se usa la eliminación directa porque los contactos conectados pueden rechazar el borrado con HTTP 422. [Controlador oficial de Chatwoot](https://github.com/chatwoot/chatwoot/blob/develop/app/controllers/api/v1/accounts/conversations_controller.rb).

Ejemplo PowerShell, con los valores confirmados en el paso 1 y el token cargado previamente en una variable de entorno segura (`CHATWOOT_RESET_TOKEN`):

```powershell
$base = 'https://INSTANCIA-CHATWOOT'  # sin / final; para Cloud: https://app.chatwoot.com
$accountId = 1                         # sustituir por el ID confirmado
$token = $env:CHATWOOT_RESET_TOKEN
if (-not $token) { throw 'Falta CHATWOOT_RESET_TOKEN' }
$headers = @{ api_access_token = $token }

$conversations = @()
$page = 1
do {
    $response = Invoke-RestMethod -Method Get -Headers $headers `
        -Uri "$base/api/v1/accounts/$accountId/conversations?status=all&page=$page"
    $batch = @($response.data.payload | Where-Object { $null -ne $_ })
    $conversations += $batch
    $page++
} while ($batch.Count -gt 0)

"Conversaciones encontradas: $($conversations.Count); IDs: $($conversations.id -join ', ')"
# Revisar el conteo y los IDs de la cuenta antes de quitar el comentario:
# foreach ($conversation in $conversations) {
#     Invoke-RestMethod -Method Delete -Headers $headers `
#         -Uri "$base/api/v1/accounts/$accountId/conversations/$($conversation.id)" | Out-Null
# }
```

Descomentar el bucle únicamente después de verificar que `$base` y `$accountId` son los del negocio correcto. Si Chatwoot devuelve error, **no ejecutar el SQL**. La eliminación de conversaciones/mensajes vinculados al contacto puede ser asíncrona: volver a consultar todas las páginas hasta obtener cero conversaciones y comprobar que sus IDs anteriores responden `404`. No usar el SQL como sustituto del borrado en Chatwoot: una sincronización podría restaurar las copias.

## 3. Limpiar las copias conversacionales en Supabase

En el SQL Editor, sustituir **una sola vez** el UUID y el account ID de la tabla temporal. Ejecutar el bloque completo después de confirmar cero conversaciones en Chatwoot. La comprobación inicial aborta la transacción si la asignación del negocio no coincide. Los `DELETE` usan siempre el UUID de la organización; nunca filtrar solo por `conversation_id`, porque ese número se repite entre instancias.

Si hay solicitudes con adjuntos, anotar antes de ejecutar las rutas de `lead_request_files` vinculadas a las solicitudes del negocio para poder comprobar luego su retiro físico. No copiar los archivos ni sus contenidos.

```sql
begin;

create temp table conversation_reset_target (
  organization_id uuid primary key,
  chatwoot_account_id bigint not null
) on commit drop;

insert into conversation_reset_target values
  ('REEMPLAZAR-UUID-DEL-NEGOCIO', 1);

do $$
begin
  if not exists (
    select 1
    from conversation_reset_target t
    join public.organization_chatwoot_accounts a
      on a.organization_id = t.organization_id
     and a.chatwoot_account_id = t.chatwoot_account_id
  ) then
    raise exception 'Organización y cuenta Chatwoot no coinciden; no se borró nada';
  end if;
end $$;

-- Estado del asistente. Sus turnos, valores, razones humanas y metadatos
-- de adjuntos se eliminan por ON DELETE CASCADE.
delete from public.qualification_requests
where organization_id in (select organization_id from conversation_reset_target);
delete from public.qualification_runtime_alerts
where organization_id in (select organization_id from conversation_reset_target);
delete from public.lead_qualifying_answers
where organization_id in (select organization_id from conversation_reset_target);
delete from public.lead_assignments
where organization_id in (select organization_id from conversation_reset_target);

-- Memoria y seguimientos en vivo y en el archivo diario.
delete from public.n8n_followups_sent
where organization_id in (select organization_id from conversation_reset_target);
delete from public.n8n_chat_histories
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.n8n_followups_sent
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.n8n_chat_histories
where organization_id in (select organization_id from conversation_reset_target);

-- Solo errores vinculados a una conversación; no borrar incidentes generales.
delete from public.n8n_error_logs
where organization_id in (select organization_id from conversation_reset_target)
  and conversation_id is not null;
delete from cw.n8n_error_logs
where organization_id in (select organization_id from conversation_reset_target)
  and conversation_id is not null;

-- Copia Chatwoot v2. Los mensajes y etiquetas de las conversaciones se
-- eliminan mediante las FK ON DELETE CASCADE; los contactos se conservan.
delete from cw.reporting_events_v2
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.conversations_current_v2
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.raw_ingest_v2
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.conversation_inventory_state
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.conversation_source_tombstones
where organization_id in (select organization_id from conversation_reset_target);
delete from cw.qa_conversation_fixtures
where organization_id in (select organization_id from conversation_reset_target);

commit;
```

**Archivos adjuntos:** actualmente la recepción está deshabilitada. Si alguna solicitud antigua tuviera archivos en `lead-request-private`, borrar `qualification_requests` encola sus rutas en `public.lead_file_deletion_queue`, pero **no borra inmediatamente los objetos de Storage**. Invocar `lead-file-maintenance-api` con credencial de servicio tantas veces como haga falta (procesa hasta 30 por llamada) y verificar que no quedan entradas `deleted_at is null` para las rutas anotadas antes de la limpieza. Nunca borrar todo el bucket, porque es compartido entre organizaciones.

## 4. Verificar

En Chatwoot: listar nuevamente **todas las páginas** de `status=all`, esperar cero conversaciones y comprobar que los IDs antiguos ya no abren. En Supabase, usar el UUID exacto:

```sql
with counts as (
  select 'public.n8n_chat_histories' as source, count(*) as rows_left
    from public.n8n_chat_histories where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'cw.n8n_chat_histories', count(*)
    from cw.n8n_chat_histories where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'public.qualification_requests', count(*)
    from public.qualification_requests where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'cw.conversations_current_v2', count(*)
    from cw.conversations_current_v2 where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'cw.messages_v2', count(*)
    from cw.messages_v2 where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'cw.contacts_current_v2', count(*)
    from cw.contacts_current_v2 where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'cw.raw_ingest_v2', count(*)
    from cw.raw_ingest_v2 where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
  union all select 'public.lead_assignments', count(*)
    from public.lead_assignments where organization_id = 'REEMPLAZAR-UUID-DEL-NEGOCIO'
)
select * from counts order by source;
```

Todos los conteos **conversacionales** deben ser cero. `cw.contacts_current_v2` puede conservar perfiles de visitantes, incluso de quienes participaron en las conversaciones eliminadas. Un mensaje nuevo después del reinicio creará una conversación nueva y volverá a generar filas: eso es normal. Si reaparecen **los IDs antiguos**, comprobar primero que realmente se borraron en la instancia correcta de Chatwoot y revisar las ejecuciones activas de n8n y `cw.sync_runs_v2`.

### Ejemplo: Prodeseg Test

En la revisión del 13 de octubre de 2026, su organización era `c4db1264-cb2a-4abe-ad25-df2381ba3dd4`, la instancia `https://chatwoot-test3.simpliaconsulting.com` y la cuenta Chatwoot `1`. **Volver a comprobar esos tres valores antes de cada ejecución:** una reconexión puede cambiarlos. Un reinicio anterior borró el contacto de prueba `1`. En el reinicio posterior de cuatro conversaciones, Chatwoot rechazó el borrado de un contacto conectado (HTTP 422); se usó entonces la eliminación directa de conversaciones y se conservaron los contactos. Chatwoot y las tablas conversacionales de Supabase quedaron en cero. Se conservaron los consumos SQL y su auditoría.

## Fuentes del repositorio

- `supabase/migrations/20260820130000_chatwoot_tenant_safe_v2.sql`: modelo `cw.*_v2`, cascadas y lápidas.
- `supabase/migrations/20261011130000_qualification_request_state.sql`: solicitudes y datos del lead.
- `supabase/migrations/20261011140000_lead_field_types_and_private_files.sql`: cola de eliminación de archivos.
- `supabase/functions/lead-file-maintenance-api/index.ts`: retiro físico de objetos privados.
- `docs/operations/ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md`: respaldos y reconciliación de Chatwoot.
