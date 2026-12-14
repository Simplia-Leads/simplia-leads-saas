-- Entorno de la base: producción o pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md).
--
-- `public.app_environment()` lee `billing_settings.environment`. Producción no
-- tiene esa fila, así que sigue siendo `production` sin hacer nada; el proyecto
-- de pruebas la escribe al prepararse (scripts/pruebas/preparar-proyecto.mjs)
-- con el valor `"staging"`. Una restricción impide guardar otro valor: un typo no
-- puede convertir producción en pruebas ni al revés.
--
-- Del lado de las funciones, el equivalente es `APP_ENV`
-- (supabase/functions/_shared/environment.ts).
--
-- Primer uso: `n8n_alert_targets()`. En producción, sin destinatarios
-- configurados, cae a los valores sembrados (correo y WhatsApp del dueño) para
-- que los avisos nunca queden mudos; eso no cambia. En pruebas ya no cae: sin
-- destinatarios devuelve vacío, así `cron-heartbeat-monitor` de pruebas
-- registra y no envía. El Soporte Técnico de n8n de pruebas sí avisa (decisión
-- del dueño, 2026-12-10): con la lista vacía, el nodo «Fan Out WhatsApp
-- Recipients» cae a su respaldo fijo, y el aviso se reconoce porque el nombre
-- del flujo que falló termina en « - Entorno Pruebas».

alter table public.billing_settings drop constraint if exists billing_settings_environment_valid;
alter table public.billing_settings add constraint billing_settings_environment_valid
    check (key <> 'environment' or value in ('"production"'::jsonb, '"staging"'::jsonb));

create or replace function public.app_environment()
returns text
language sql
stable
security definer
set search_path = public
as $function$
    select coalesce(
        (select s.value #>> '{}' from public.billing_settings s where s.key = 'environment'),
        'production'
    );
$function$;

revoke all on function public.app_environment() from public, anon, authenticated;
grant execute on function public.app_environment() to service_role;

comment on function public.app_environment() is
    'production o staging, según billing_settings.environment (sin fila = production). Ver docs/operacion/ENTORNO_DE_PRUEBAS.md.';

create or replace function public.n8n_alert_targets()
returns table (emails text, whatsapp_numbers text[], configured boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
    v_staging boolean := public.app_environment() = 'staging';
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'n8n_alert_targets is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    return query
    select
        coalesce(
            nullif(string_agg(r.destination, ',') filter (where r.channel = 'email'), ''),
            case when v_staging then '' else 'justin.gomezcoello@simpliaconsulting.com' end
        ) as emails,
        coalesce(
            array_agg(r.destination) filter (where r.channel = 'whatsapp'),
            case when v_staging then array[]::text[] else array['+593980267544']::text[] end
        ) as whatsapp_numbers,
        count(*) filter (where r.enabled) > 0 as configured
    from public.n8n_alert_recipients r
    where r.enabled;
end;
$function$;

revoke all on function public.n8n_alert_targets() from public, anon, authenticated;
grant execute on function public.n8n_alert_targets() to service_role;

comment on function public.n8n_alert_targets() is
    'Destinatarios internos de alertas n8n. Solo conexión Postgres directa o service_role. Sin destinatarios, producción cae a los valores sembrados; pruebas devuelve vacío.';
