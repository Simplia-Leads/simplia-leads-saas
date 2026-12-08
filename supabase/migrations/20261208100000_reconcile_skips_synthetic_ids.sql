-- La reconciliación de inventario ya no borra leads que nunca existieron en Chatwoot (2026-12-08).
--
-- La venta manual (cw.save_manual_sale_v2) y la importación de leads guardan sus filas en cw.* con ids NEGATIVOS,
-- porque no tienen conversación en Chatwoot. cw.reconcile_conversation_inventory() marcaba como «faltante» toda fila
-- de cw.conversations_current_v2 que el barrido completo no veía en Chatwoot, y a los dos barridos (~10 min) la
-- borraba con su tombstone. Un id negativo nunca aparece en Chatwoot: toda venta manual y todo lead importado
-- habría desaparecido del dashboard a los 10 minutos. En producción no había ninguno todavía (0 filas y 0 tombstones
-- negativos al 2026-12-08), por eso nadie lo vio; con el rediseño de bandejas esos leads pasan a ser de uso diario.
--
-- Cambio: los ids <= 0 no son candidatos a faltante, no se borran y no dejan tombstone. Los contactos sintéticos
-- tampoco se purgan por quedarse sin conversación. Nada más cambia respecto de 20260820130000.

create or replace function cw.reconcile_conversation_inventory(
    p_organization_id uuid,
    p_chatwoot_account_id bigint,
    p_seen_conversation_ids bigint[],
    p_scan_complete boolean,
    p_run_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    now_value timestamptz := now();
    missing_candidates integer := 0;
    tombstoned integer := 0;
begin
    if not p_scan_complete then
        return jsonb_build_object('scan_complete', false, 'missing_candidates', 0, 'tombstoned', 0);
    end if;

    insert into cw.conversation_inventory_state (
        organization_id, chatwoot_conversation_id, chatwoot_account_id,
        consecutive_missing_scans, last_seen_at, last_run_id, updated_at
    )
    select p_organization_id, seen_id, p_chatwoot_account_id, 0, now_value, p_run_id, now_value
    from unnest(coalesce(p_seen_conversation_ids, '{}'::bigint[])) as seen_id
    where seen_id > 0
    on conflict (organization_id, chatwoot_conversation_id) do update
    set consecutive_missing_scans = 0,
        last_seen_at = excluded.last_seen_at,
        last_run_id = excluded.last_run_id,
        updated_at = excluded.updated_at;

    -- Solo conversaciones que existen en Chatwoot (id > 0) pueden «faltar». Los leads de venta manual e
    -- importación (id < 0) viven solo aquí.
    insert into cw.conversation_inventory_state (
        organization_id, chatwoot_conversation_id, chatwoot_account_id,
        consecutive_missing_scans, last_missing_at, last_run_id, updated_at
    )
    select c.organization_id, c.chatwoot_conversation_id, p_chatwoot_account_id,
           1, now_value, p_run_id, now_value
    from cw.conversations_current_v2 c
    where c.organization_id = p_organization_id
      and c.chatwoot_conversation_id > 0
      and not (c.chatwoot_conversation_id = any(coalesce(p_seen_conversation_ids, '{}'::bigint[])))
    on conflict (organization_id, chatwoot_conversation_id) do update
    set consecutive_missing_scans = cw.conversation_inventory_state.consecutive_missing_scans + 1,
        last_missing_at = excluded.last_missing_at,
        last_run_id = excluded.last_run_id,
        updated_at = excluded.updated_at;

    get diagnostics missing_candidates = row_count;

    insert into cw.conversation_source_tombstones (
        organization_id, chatwoot_account_id, chatwoot_conversation_id,
        source_deleted_at, detected_at, detection_run_id
    )
    select s.organization_id, s.chatwoot_account_id, s.chatwoot_conversation_id,
           now_value, now_value, p_run_id
    from cw.conversation_inventory_state s
    where s.organization_id = p_organization_id
      and s.chatwoot_conversation_id > 0
      and s.consecutive_missing_scans >= 2
      and exists (
          select 1 from cw.conversations_current_v2 current_row
          where current_row.organization_id = s.organization_id
            and current_row.chatwoot_conversation_id = s.chatwoot_conversation_id
      )
    on conflict (organization_id, chatwoot_conversation_id) do update
    set source_deleted_at = excluded.source_deleted_at,
        detected_at = excluded.detected_at,
        detection_run_id = excluded.detection_run_id;

    get diagnostics tombstoned = row_count;

    delete from cw.conversations_current_v2 c
    using cw.conversation_inventory_state s
    where c.organization_id = s.organization_id
      and c.chatwoot_conversation_id = s.chatwoot_conversation_id
      and s.organization_id = p_organization_id
      and s.chatwoot_conversation_id > 0
      and s.consecutive_missing_scans >= 2;

    delete from cw.reporting_events_v2 event
    using cw.conversation_source_tombstones tombstone
    where event.organization_id = tombstone.organization_id
      and event.chatwoot_conversation_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.raw_ingest_v2 ingest
    using cw.conversation_source_tombstones tombstone
    where ingest.organization_id = tombstone.organization_id
      and ingest.chatwoot_entity_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.conversation_inventory_state state
    using cw.conversation_source_tombstones tombstone
    where state.organization_id = tombstone.organization_id
      and state.chatwoot_conversation_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.contacts_current_v2 contact
    where contact.organization_id = p_organization_id
      and contact.chatwoot_contact_id > 0
      and not exists (
          select 1 from cw.conversations_current_v2 conversation
          where conversation.organization_id = contact.organization_id
            and conversation.chatwoot_contact_id = contact.chatwoot_contact_id
      );

    return jsonb_build_object(
        'scan_complete', true,
        'seen', cardinality(coalesce(p_seen_conversation_ids, '{}'::bigint[])),
        'missing_candidates', missing_candidates,
        'tombstoned', tombstoned
    );
end;
$$;

revoke all on function cw.reconcile_conversation_inventory(uuid, bigint, bigint[], boolean, bigint) from public, anon, authenticated;
grant execute on function cw.reconcile_conversation_inventory(uuid, bigint, bigint[], boolean, bigint) to service_role;
