-- Módulo Ajustes (Fase D) — sección Bot: ciclo real de publicación del prompt + overrides de plantillas.
-- Diseño canónico: docs/ajustes/PLAN_MODULO_AJUSTES_SETTINGS_BOT.md (§6).
--
-- 1. `bre.prompt_versions` gana published_at/published_by/source. El CHECK de status ya
--    admitía 'published'/'archived' pero nada los usaba: n8n ("Bring BRE bot version")
--    toma la última versión por número. Tras esta migración + el cambio manual de la query
--    en n8n (N8N_WORKFLOW.md), el bot consume solo la versión publicada.
-- 2. `bre.template_overrides`: contenido editado por el negocio para plantillas puntuales,
--    aplicado por el Prompt Compiler con prioridad sobre lo generado.
-- 3. Backfill: para negocios ya activados (Chatwoot conectado), su última versión de
--    prompt/matcher pasa a 'published' y las anteriores a 'archived' — prerequisito para
--    que la nueva query de n8n siga resolviendo el bot vigente.

alter table bre.prompt_versions
    add column if not exists published_at timestamptz,
    add column if not exists published_by uuid references auth.users(id) on delete set null,
    add column if not exists source text not null default 'onboarding'
        check (source in ('onboarding', 'settings', 'rollback'));

alter table bre.matcher_versions
    add column if not exists published_at timestamptz,
    add column if not exists published_by uuid references auth.users(id) on delete set null;

create table if not exists bre.template_overrides (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    template_key text not null,
    content text not null,
    is_active boolean not null default true,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (project_id, template_key)
);

drop trigger if exists update_template_overrides_updated_at on bre.template_overrides;
create trigger update_template_overrides_updated_at
before update on bre.template_overrides
for each row execute function public.update_updated_at();

-- El schema bre no expone nada a authenticated/anon: RLS activada sin políticas
-- (solo service_role vía onboarding-bre-api), igual que el resto de tablas bre.
alter table bre.template_overrides enable row level security;

-- Backfill de publicación para negocios activados.
with activated_projects as (
    select p.id as project_id
    from bre.projects p
    join public.organization_chatwoot_accounts oca on oca.organization_id = p.organization_id
),
latest_prompts as (
    select distinct on (pv.project_id) pv.id, pv.project_id
    from bre.prompt_versions pv
    join activated_projects ap on ap.project_id = pv.project_id
    order by pv.project_id, pv.version_number desc
)
update bre.prompt_versions pv
set status = case when lp.id = pv.id then 'published' else 'archived' end,
    published_at = case when lp.id = pv.id then coalesce(pv.published_at, now()) else pv.published_at end
from latest_prompts lp
where pv.project_id = lp.project_id;

with activated_projects as (
    select p.id as project_id
    from bre.projects p
    join public.organization_chatwoot_accounts oca on oca.organization_id = p.organization_id
),
latest_matchers as (
    select distinct on (mv.project_id) mv.id, mv.project_id
    from bre.matcher_versions mv
    join activated_projects ap on ap.project_id = mv.project_id
    order by mv.project_id, mv.version_number desc
)
update bre.matcher_versions mv
set status = case when lm.id = mv.id then 'published' else 'archived' end,
    published_at = case when lm.id = mv.id then coalesce(mv.published_at, now()) else mv.published_at end
from latest_matchers lm
where mv.project_id = lm.project_id;
