-- Credenciales del proyecto EXTERNO del programa de partners
-- (bojwhgsmqfybvrikrowp) para partners-api. La Supabase CLI no funciona en
-- este entorno de desarrollo (LegacyPlatformAuthRequiredError), así que no
-- hay forma de correr `supabase secrets set` para fijar variables de entorno
-- de la Edge Function — el camino habitual para "secretos globales" de este
-- repo. En su lugar, igual que los secretos de cron (`chatwoot_sync_jwt`/
-- `chatwoot_sync_project_url`), se guardan en Supabase Vault y se leen desde
-- la Edge Function vía RPC — la única diferencia con el patrón de cron es
-- que ahí se lee en SQL crudo (dentro de cron.schedule), y aquí hace falta
-- pasar por una función SECURITY DEFINER porque supabase-js solo habla con
-- PostgREST, que no expone el esquema `vault` directamente.
--
-- Los valores reales de los dos secretos (`partner_network_supabase_url`,
-- `partner_network_supabase_service_role_key`) se insertan aparte, vía
-- `execute_sql` directo — nunca en un archivo de migración committeado, para
-- que la clave de servicio del proyecto externo no quede en el historial de
-- git.
create or replace function public.get_partner_network_secret(p_key text)
returns text
language sql
stable
security definer
set search_path = 'public'
as $$
    select decrypted_secret from vault.decrypted_secrets where name = p_key;
$$;

revoke all on function public.get_partner_network_secret(text) from public, anon, authenticated;
grant execute on function public.get_partner_network_secret(text) to service_role;
