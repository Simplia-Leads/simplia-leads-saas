-- Permisos mínimos para las dos tablas del 2026-11-30.
--
-- Los privilegios por defecto de `public` en este proyecto dan ALL (incluido TRUNCATE, que la RLS no frena)
-- a `anon` y `authenticated` sobre toda tabla nueva. Las migraciones 20261130110000 y 20261130120000 solo
-- concedieron lo que hacía falta y no revocaron lo heredado, así que las dos tablas quedaron con ALL para
-- los dos roles. No hubo exposición —PostgREST no ofrece TRUNCATE, `organization_member_lead_settings`
-- solo tiene política de lectura y `lead_team_notices` ninguna— pero la única barrera era la RLS.
--
-- Mismo patrón que `lead_human_replies` (20261126160000): revocar todo y conceder lo justo.
revoke all on public.organization_member_lead_settings from anon, authenticated;
grant select on public.organization_member_lead_settings to authenticated;

revoke all on public.lead_team_notices from anon, authenticated;
