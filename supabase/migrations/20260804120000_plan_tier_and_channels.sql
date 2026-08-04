-- Free trial vs paid differentiation (docs/business/SL-PMO-011) + self-service
-- Chatwoot channels (Telegram / Sitio web).
--
-- 1. public.organization_plan_tier(organization_id) is the single source of
--    truth for "is this organization currently a free trial or a paying
--    customer". Every trial-vs-paid gate in the frontend, in
--    organization-integrations-api/onboarding-bre-api, and in both n8n
--    workflows (Resolve Business) reads this same function instead of
--    re-deriving the answer from organization_trials/organization_subscriptions
--    independently -- that duplication is exactly the class of drift already
--    documented for count_whatsapp_messages vs
--    count_whatsapp_messages_for_subscriptions in CLAUDE.md.
--
--    Default is 'paid': an organization with neither a trial row nor a
--    subscription row is never silently degraded. Guarded with the same
--    is_organization_member / check_is_platform_admin / service_role pattern
--    required for every SECURITY DEFINER function exposed over
--    /rest/v1/rpc/ (see 20260709170000, the count_whatsapp_messages authz
--    fix). The extra `auth.role() is null` branch is what lets n8n's direct
--    Postgres connection (Resolve Business node, no PostgREST session, so
--    auth.role() has nothing to read and returns NULL) call this too.
create or replace function public.organization_plan_tier(p_organization_id uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
    select case
        when p_organization_id is null then 'paid'
        when not (
            auth.role() is null
            or auth.role() = 'service_role'
            or public.is_organization_member(p_organization_id)
            or public.check_is_platform_admin()
        ) then null
        when exists (
            select 1 from public.organization_subscriptions s
            where s.organization_id = p_organization_id
              and s.status in ('active', 'past_due')
        ) then 'paid'
        when exists (
            select 1 from public.organization_trials t
            where t.organization_id = p_organization_id
              and t.converted_at is null
        ) then 'trial'
        else 'paid'
    end;
$function$;

comment on function public.organization_plan_tier(uuid) is
    'Single source of truth for trial vs paid gating. paid unless there is an unconverted organization_trials row and no active/past_due subscription. Returns null when the caller is not authorized to see this organization (frontend must fall back, never treat null as a tier).';

grant execute on function public.organization_plan_tier(uuid) to anon, authenticated, service_role;

-- 2. Provenance table for Chatwoot inboxes created by a business from
-- /integraciones (self-service Telegram / Sitio web). Deliberately stores
-- only the linkage, not name/url/token: Chatwoot is the source of truth and
-- gets listed live (list_channels action). This table answers exactly one
-- question -- "did SimpliaLeads create this inbox for this org" -- which is
-- what makes delete_channel safe (it can never target the WhatsApp inbox
-- Simplia provisions by hand) and what the trial channel quota counts
-- against.
create table public.organization_channels (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_inbox_id bigint not null,
    channel_type text not null check (channel_type in ('telegram', 'web_widget')),
    created_by uuid references auth.users(id),
    created_at timestamptz not null default now(),
    unique (chatwoot_account_id, chatwoot_inbox_id)
);

comment on table public.organization_channels is
    'Provenance of Chatwoot inboxes self-provisioned by a business from /integraciones. Not a channel config cache -- list_channels always reads live from Chatwoot and only cross-references this table.';

create index organization_channels_organization_idx on public.organization_channels(organization_id);

alter table public.organization_channels enable row level security;

-- Same access pattern as organization_pending_meta_configs (20260707140000):
-- no direct anon/authenticated access at all. Every read/write goes through
-- organization-integrations-api with service_role -- list_channels already
-- has to call the Chatwoot API with the org's vault token, so there is no
-- separate client-side read path that would need its own RLS policy.
revoke all on public.organization_channels from anon, authenticated;
grant all on public.organization_channels to service_role;
