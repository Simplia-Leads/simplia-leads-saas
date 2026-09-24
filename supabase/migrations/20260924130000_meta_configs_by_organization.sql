-- Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
-- cw.meta_capi_configs / cw.meta_ads_configs eran únicas por chatwoot
-- account_id, pero un account_id NO identifica a un negocio — dos Chatwoot
-- self-hosted numeran sus cuentas desde 1. Con Test 3 y Test 4 en la cuenta 1,
-- Test 4 leía (y podía sobrescribir) la configuración de Meta de Test 3.
--
-- Pasan a ser únicas por organization_id. account_id se conserva como dato
-- informativo (lo siguen escribiendo meta-capi / meta-campaign-insights), pero
-- ningún lector vuelve a usarlo como clave.

alter table cw.meta_capi_configs
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table cw.meta_ads_configs
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table cw.meta_capi_events
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

-- 1) Cuenta que pertenece a UN solo negocio: el mapeo es inequívoco.
with unambiguous as (
    select chatwoot_account_id, (array_agg(organization_id))[1] as organization_id
    from public.organization_chatwoot_accounts
    group by chatwoot_account_id
    having count(*) = 1
)
update cw.meta_capi_configs c
set organization_id = u.organization_id
from unambiguous u
where c.organization_id is null and c.account_id = u.chatwoot_account_id;

with unambiguous as (
    select chatwoot_account_id, (array_agg(organization_id))[1] as organization_id
    from public.organization_chatwoot_accounts
    group by chatwoot_account_id
    having count(*) = 1
)
update cw.meta_ads_configs a
set organization_id = u.organization_id
from unambiguous u
where a.organization_id is null and a.account_id = u.chatwoot_account_id;

with unambiguous as (
    select chatwoot_account_id, (array_agg(organization_id))[1] as organization_id
    from public.organization_chatwoot_accounts
    group by chatwoot_account_id
    having count(*) = 1
)
update cw.meta_capi_events e
set organization_id = u.organization_id
from unambiguous u
where e.organization_id is null and e.account_id = u.chatwoot_account_id;

-- 2) Cuenta compartida: la única evidencia real de a quién pertenece la fila es
--    la configuración que el propio negocio dejó en el onboarding
--    (organization_pending_meta_configs), de donde la copia la activación.
--    Solo se asigna si exactamente UN negocio de esa cuenta tiene ese mismo
--    dataset / cuenta publicitaria; si no, no se adivina.
update cw.meta_capi_configs c
set organization_id = m.organization_id
from (
    select c2.id, (array_agg(p.organization_id))[1] as organization_id
    from cw.meta_capi_configs c2
    join public.organization_chatwoot_accounts oca on oca.chatwoot_account_id = c2.account_id
    join public.organization_pending_meta_configs p
        on p.organization_id = oca.organization_id and p.dataset_id = c2.dataset_id
    where c2.organization_id is null
    group by c2.id
    having count(distinct p.organization_id) = 1
) m
where c.id = m.id;

update cw.meta_ads_configs a
set organization_id = m.organization_id
from (
    select a2.id, (array_agg(p.organization_id))[1] as organization_id
    from cw.meta_ads_configs a2
    join public.organization_chatwoot_accounts oca on oca.chatwoot_account_id = a2.account_id
    join public.organization_pending_meta_configs p
        on p.organization_id = oca.organization_id and p.ad_account_id = a2.ad_account_id
    where a2.organization_id is null
    group by a2.id
    having count(distinct p.organization_id) = 1
) m
where a.id = m.id;

-- 3) Lo que quede sin dueño es una fila huérfana (su cuenta ya no pertenece a
--    ningún negocio — p. ej. la cuenta 4 de la conexión vieja de Test 3) o
--    ambigua sin evidencia. Sin dueño no puede quedar en una tabla keyed por
--    negocio. Los tokens viven en el Vault del negocio, no se pierde nada que
--    no se pueda volver a guardar desde /integraciones.
do $$
declare
    capi_orphans integer;
    ads_orphans integer;
begin
    delete from cw.meta_capi_configs where organization_id is null;
    get diagnostics capi_orphans = row_count;
    delete from cw.meta_ads_configs where organization_id is null;
    get diagnostics ads_orphans = row_count;
    raise notice 'meta configs sin dueño eliminadas: capi=%, ads=%', capi_orphans, ads_orphans;
end;
$$;

alter table cw.meta_capi_configs alter column organization_id set not null;
alter table cw.meta_ads_configs alter column organization_id set not null;

alter table cw.meta_capi_configs drop constraint if exists meta_capi_configs_account_id_key;
alter table cw.meta_ads_configs drop constraint if exists meta_ads_configs_account_id_key;
drop index if exists cw.meta_capi_configs_account_enabled_idx;
drop index if exists cw.meta_ads_configs_account_enabled_idx;

alter table cw.meta_capi_configs
    add constraint meta_capi_configs_organization_id_key unique (organization_id);
alter table cw.meta_ads_configs
    add constraint meta_ads_configs_organization_id_key unique (organization_id);

create index if not exists meta_capi_events_organization_created_idx
    on cw.meta_capi_events (organization_id, created_at desc);

comment on column cw.meta_capi_configs.organization_id is
    'Negocio dueño de la configuración (clave única). account_id es solo informativo: dos Chatwoot self-hosted pueden compartir la cuenta 1.';
comment on column cw.meta_ads_configs.organization_id is
    'Negocio dueño de la configuración (clave única). account_id es solo informativo: dos Chatwoot self-hosted pueden compartir la cuenta 1.';
