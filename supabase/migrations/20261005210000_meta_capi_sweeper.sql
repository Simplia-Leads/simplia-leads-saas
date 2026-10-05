-- Enviador automatico de Meta CAPI, multi-tenant.
--
-- Mismo problema medido en los otros tres despliegues: el evento solo se enviaba si un humano
-- hacia clic en el dashboard, asi que las etiquetas que pone el bot, n8n, los agentes en
-- Chatwoot o la sincronizacion nocturna nunca llegaban a Meta. Aqui el estado vive en el plano
-- de datos por negocio (`_v2`), cuya clave es compuesta (organization_id + conversacion).

alter table cw.conversations_current_v2
    add column if not exists meta_capi_sale_status text,
    add column if not exists meta_capi_sale_sent_at timestamptz,
    add column if not exists meta_capi_sale_event_id text,
    add column if not exists meta_capi_appt_status text,
    add column if not exists meta_capi_appt_sent_at timestamptz,
    add column if not exists meta_capi_appt_event_id text,
    add column if not exists meta_capi_lead_status text,
    add column if not exists meta_capi_lead_sent_at timestamptz,
    add column if not exists meta_capi_lead_event_id text,
    add column if not exists meta_capi_attempts integer not null default 0,
    add column if not exists meta_capi_last_error text;

-- `not valid` para no reescanear la tabla: las filas existentes tienen estado nulo.
alter table cw.conversations_current_v2
    drop constraint if exists conversations_current_v2_meta_capi_sale_status_check;
alter table cw.conversations_current_v2
    add constraint conversations_current_v2_meta_capi_sale_status_check
    check (
        meta_capi_sale_status is null
        or meta_capi_sale_status in (
            'sent', 'sent_browser', 'error_meta', 'error_internal',
            'skipped_too_old', 'skipped_no_match', 'skipped_no_value', 'skipped_legacy'
        )
    ) not valid;

alter table cw.conversations_current_v2
    drop constraint if exists conversations_current_v2_meta_capi_appt_status_check;
alter table cw.conversations_current_v2
    add constraint conversations_current_v2_meta_capi_appt_status_check
    check (
        meta_capi_appt_status is null
        or meta_capi_appt_status in (
            'sent', 'sent_browser', 'error_meta', 'error_internal',
            'skipped_too_old', 'skipped_no_match', 'skipped_no_value', 'skipped_legacy'
        )
    ) not valid;

alter table cw.conversations_current_v2
    drop constraint if exists conversations_current_v2_meta_capi_lead_status_check;
alter table cw.conversations_current_v2
    add constraint conversations_current_v2_meta_capi_lead_status_check
    check (
        meta_capi_lead_status is null
        or meta_capi_lead_status in (
            'sent', 'sent_browser', 'error_meta', 'error_internal',
            'skipped_too_old', 'skipped_no_match', 'skipped_no_value', 'skipped_legacy'
        )
    ) not valid;

alter table cw.meta_capi_configs
    add column if not exists sweeper_enabled boolean not null default false,
    add column if not exists sweeper_lead_enabled boolean not null default false,
    add column if not exists whatsapp_business_account_id text,
    add column if not exists page_id text,
    add column if not exists messaging_dataset_id text;

comment on column cw.meta_capi_configs.sweeper_enabled is
    'Habilita, para ese negocio, el cron que envia a Meta las conversiones pendientes de la base.';
comment on column cw.meta_capi_configs.sweeper_lead_enabled is
    'Habilita ademas el evento Lead para leads calificados. Apagado por defecto para no inundar Meta.';
comment on column cw.meta_capi_configs.messaging_dataset_id is
    'Dataset vinculado a la cuenta de WhatsApp Business (POST /{waba-id}/dataset). Si esta vacio, los eventos de WhatsApp se envian como chat al dataset normal, sin atribucion al anuncio.';

create index if not exists idx_cw_conversations_v2_capi_sale_pending
    on cw.conversations_current_v2 (organization_id, fecha_monto_operacion)
    where meta_capi_sale_status is null;

create index if not exists idx_cw_conversations_v2_capi_appt_pending
    on cw.conversations_current_v2 (organization_id, last_activity_at_chatwoot)
    where meta_capi_appt_status is null;

create index if not exists idx_cw_conversations_v2_capi_lead_pending
    on cw.conversations_current_v2 (organization_id, last_activity_at_chatwoot)
    where meta_capi_lead_status is null;

-- Guard de historico por negocio: Meta rechaza eventos de mas de 7 dias (subcodigo 2804003).
-- Cada negocio tiene sus propios nombres de etiqueta, asi que se leen de su configuracion.
with cfg as (
    select
        settings.organization_id,
        coalesce(
            (select array_agg(tag) from jsonb_array_elements_text(settings.settings -> 'saleTags') as t(tag)),
            array['venta_exitosa']
        ) as sale_tags,
        coalesce(
            (select array_agg(tag) from jsonb_array_elements_text(settings.settings -> 'appointmentTags') as t(tag)),
            array['cita_agendada_humano']
        ) as appointment_tags,
        coalesce(
            (select array_agg(tag) from jsonb_array_elements_text(settings.settings -> 'sqlTags') as t(tag)),
            array[]::text[]
        ) as lead_tags
    from cw.dashboard_tag_settings settings
    where settings.organization_id is not null
)
update cw.conversations_current_v2 conv
   set meta_capi_sale_status = case
           when conv.meta_capi_sale_status is null and conv.labels && cfg.sale_tags then 'skipped_legacy'
           else conv.meta_capi_sale_status
       end,
       meta_capi_appt_status = case
           when conv.meta_capi_appt_status is null and conv.labels && cfg.appointment_tags then 'skipped_legacy'
           else conv.meta_capi_appt_status
       end,
       meta_capi_lead_status = case
           when conv.meta_capi_lead_status is null and conv.labels && cfg.lead_tags then 'skipped_legacy'
           else conv.meta_capi_lead_status
       end
  from cfg
 where cfg.organization_id = conv.organization_id
   and coalesce(
           conv.fecha_monto_operacion,
           conv.last_activity_at_chatwoot,
           conv.created_at_chatwoot
       ) < now() - interval '7 days'
   and (
       (conv.meta_capi_sale_status is null and conv.labels && cfg.sale_tags)
       or (conv.meta_capi_appt_status is null and conv.labels && cfg.appointment_tags)
       or (conv.meta_capi_lead_status is null and conv.labels && cfg.lead_tags)
   );

-- Puente con lo ya enviado desde el navegador, para no duplicar.
update cw.conversations_current_v2 conv
   set meta_capi_sale_status = 'sent_browser'
 where conv.meta_capi_sale_status is null
   and exists (
       select 1
       from cw.meta_capi_events ev
       where ev.status = 'success'
         and ev.event_kind = 'sale'
         and ev.organization_id = conv.organization_id
         and ev.conversation_id = conv.chatwoot_conversation_id::text
   );

update cw.conversations_current_v2 conv
   set meta_capi_appt_status = 'sent_browser'
 where conv.meta_capi_appt_status is null
   and exists (
       select 1
       from cw.meta_capi_events ev
       where ev.status = 'success'
         and ev.event_kind = 'appointment'
         and ev.organization_id = conv.organization_id
         and ev.conversation_id = conv.chatwoot_conversation_id::text
   );

-- Cron cada 15 minutos, desplazado para no coincidir con los demas jobs del proyecto.
-- Inerte mientras ningun negocio tenga sweeper_enabled.
do $$
declare
    job record;
begin
    for job in
        select jobid
        from cron.job
        where jobname = 'meta-capi-sweeper'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'meta-capi-sweeper',
    '13,28,43,58 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/meta-capi-sweeper',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := '{"batchLimit":50}'::jsonb,
            timeout_milliseconds := 60000
        ) as request_id;
    $$
);
