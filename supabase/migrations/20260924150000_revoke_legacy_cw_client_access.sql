-- Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md),
-- Fase 3.3: retiro de las tablas cw.* legacy — SIN drop.
--
-- Las tablas legacy no tienen organization_id y su RLS usa
-- is_member_of_chatwoot_account(chatwoot_account_id): con dos Chatwoot
-- self-hosted en la cuenta 1, un usuario de un negocio podía leer y escribir
-- por API las filas del otro. Desde este mismo día:
--   - ningún lector del frontend las usa (verificado con el bundle desplegado:
--     todo va por CW_DATA_PLANE/_v2 o por tablas ya keyed por negocio),
--   - ninguna función SQL las lee (billing/auditoría pasaron a _v2 en
--     20260924140000),
--   - las Edge Functions dejaron de escribirlas (dualUpsertCw sin espejo legacy),
--   - n8n no las toca.
-- Se revoca el acceso de clientes (authenticated/anon). service_role lo
-- conserva: purge_organization_data_legacy_20260820 todavía las limpia y
-- `writeLegacy: true` existe como vía de escape explícita.
--
-- Efecto colateral buscado (punto 3.4 del plan): el alcance de "Entrar como
-- administrador" por cuenta (x-admin-view-account en
-- is_member_of_chatwoot_account) solo aplicaba a estas tablas; sin acceso de
-- clientes a ellas, el view-as queda gobernado únicamente por
-- can_access_organization_data (por negocio).
--
-- El DROP queda como paso posterior, tras un periodo sin que nadie las eche
-- de menos.

do $$
declare
    legacy_relation text;
begin
    foreach legacy_relation in array array[
        'account_config',
        'attribute_definitions',
        'attribute_key_catalog',
        'business_stage_history',
        'commercial_audit_events',
        'contact_attribute_history',
        'contact_inboxes',
        'contacts_current',
        'conversation_attribute_history',
        'conversation_label_events',
        'conversation_label_history',
        'conversations_current',
        'daily_metrics',
        'inboxes',
        'label_catalog',
        'messages',
        'raw_ingest',
        'reporting_events',
        'sync_cursor',
        'sync_health',
        'sync_runs',
        'teams'
    ]
    loop
        if to_regclass('cw.' || legacy_relation) is not null then
            execute format('revoke all on cw.%I from authenticated, anon', legacy_relation);
            execute format(
                'comment on %s cw.%I is %L',
                case when (select relkind from pg_class where oid = ('cw.' || legacy_relation)::regclass) = 'v'
                     then 'view' else 'table' end,
                legacy_relation,
                'LEGACY (congelada 2026-09-24): sin organization_id; no la lee ni la escribe ningún cliente. Usar la versión _v2 por negocio. Pendiente de DROP.'
            );
        end if;
    end loop;
end;
$$;
