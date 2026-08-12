-- Borrado de negocio realmente "de raíz".
--
-- Qué estaba mal: `purge_organization_data` sólo borraba lo que el grafo de FKs
-- lleva en CASCADE. Diez tablas cuelgan de `public.organizations` con
-- `on delete set null`, así que al borrar la organización sus filas NO se iban:
-- se quedaban con `organization_id = null`, sin dueño y sin forma de saber a
-- quién pertenecieron. Confirmado en producción el 2026-08-12 tras eliminar dos
-- negocios de prueba: quedaron huérfanas 2 filas de `trial_identity_registry`,
-- 10 de `trial_lifecycle_events` y 5 de `legal_acceptances`.
--
-- Y en Storage era peor: la función sólo devolvía las rutas de `bre-raw`, que es
-- lo único que la Edge Function borraba. Los comprobantes de pago
-- (`payment-proofs`), los PDF de factura (`tax-documents`) y los adjuntos de
-- soporte (`support-attachments`) quedaban en el bucket para siempre — datos
-- personales de un negocio que ya no existe.
--
-- Qué NO cambia, a propósito: la memoria antiabuso. `trial_identity_registry`
-- es lo que impide que un negocio queme su prueba gratuita, pida que le borren
-- la cuenta y vuelva a registrarse gratis (SL-PMO-012); y `admin_reactivate_trial`
-- ya sabe desbloquear por correo una fila cuya organización desapareció.
-- Borrarla aquí convertiría el purge en un reset gratuito del trial. Lo que sí
-- se arregla es que deje de ser un huérfano mudo: se marca con
-- `last_outcome = 'organization_purged'` y se deja evidencia en
-- `trial_lifecycle_events`, para que en /admin se vea por qué perdió su
-- organización.
--
-- Cambio de contrato: la función devolvía `text[]` (rutas de bre-raw) y ahora
-- devuelve `jsonb` con forma `{"<bucket>": ["<ruta>", ...]}`. La Edge Function
-- `organization-integrations-api` acepta ambas formas para que un desfase entre
-- migración y despliegue no rompa la acción de borrado.

drop function if exists public.purge_organization_data(uuid);

create or replace function public.purge_organization_data(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, bre
as $function$
declare
    acc bigint;
    r record;
    candidate_user_ids uuid[] := '{}'::uuid[];
    storage_targets jsonb := '{}'::jsonb;
    checkout_ids uuid[] := '{}'::uuid[];
    payment_ids uuid[] := '{}'::uuid[];
    period_ids uuid[] := '{}'::uuid[];
    ticket_ids uuid[] := '{}'::uuid[];
begin
    if not exists (select 1 from public.organizations where id = p_organization_id) then
        raise exception 'La organización % no existe.', p_organization_id;
    end if;

    select chatwoot_account_id into acc
    from public.organization_chatwoot_accounts
    where organization_id = p_organization_id;

    -- Se resuelven ANTES de borrar nada: son la única forma de alcanzar filas
    -- que apuntan al negocio de forma indirecta (una factura ligada al periodo
    -- de facturación, un comprobante ligado al checkout, etc.).
    select coalesce(array_agg(id), '{}'::uuid[]) into checkout_ids
    from public.checkout_intents
    where organization_id = p_organization_id
       or converted_organization_id = p_organization_id;

    select coalesce(array_agg(id), '{}'::uuid[]) into payment_ids
    from public.payment_intents
    where organization_id = p_organization_id
       or checkout_intent_id = any(checkout_ids);

    select coalesce(array_agg(id), '{}'::uuid[]) into period_ids
    from public.organization_billing_periods
    where organization_id = p_organization_id;

    select coalesce(array_agg(id), '{}'::uuid[]) into ticket_ids
    from public.support_tickets
    where organization_id = p_organization_id;

    -- Rutas de Storage de los cuatro buckets, agrupadas por bucket. SQL no
    -- puede borrar objetos de Storage; las devuelve para que la Edge Function
    -- las elimine con el cliente de storage.
    select coalesce(jsonb_object_agg(bucket, paths), '{}'::jsonb)
    into storage_targets
    from (
        select bucket, jsonb_agg(distinct path) as paths
        from (
            select 'bre-raw'::text as bucket, sd.storage_path as path
            from bre.source_documents sd
            join bre.projects p on p.id = sd.project_id
            where p.organization_id = p_organization_id
              and sd.storage_path is not null

            union all
            -- `payment_proofs` guarda su propio bucket por fila; se respeta en
            -- lugar de asumir 'payment-proofs'.
            select coalesce(nullif(pp.storage_bucket, ''), 'payment-proofs'), pp.storage_path
            from public.payment_proofs pp
            where pp.storage_path is not null
              and (pp.organization_id = p_organization_id
                   or pp.payment_intent_id = any(payment_ids)
                   or pp.checkout_intent_id = any(checkout_ids))

            union all
            select 'tax-documents', td.pdf_storage_path
            from public.tax_documents td
            where td.pdf_storage_path is not null
              and (td.organization_id = p_organization_id
                   or td.checkout_intent_id = any(checkout_ids)
                   or td.payment_intent_id = any(payment_ids)
                   or td.billing_period_id = any(period_ids))

            union all
            select 'tax-documents', td.xml_storage_path
            from public.tax_documents td
            where td.xml_storage_path is not null
              and (td.organization_id = p_organization_id
                   or td.checkout_intent_id = any(checkout_ids)
                   or td.payment_intent_id = any(payment_ids)
                   or td.billing_period_id = any(period_ids))

            union all
            select 'support-attachments', sta.storage_path
            from public.support_ticket_attachments sta
            where sta.ticket_id = any(ticket_ids)
              and sta.storage_path is not null
        ) sources
        group by bucket
    ) grouped;

    select coalesce(array_agg(distinct om.user_id), '{}'::uuid[])
    into candidate_user_ids
    from public.organization_members om
    where om.organization_id = p_organization_id
      and not exists (
          select 1
          from public.organization_members other_membership
          where other_membership.user_id = om.user_id
            and other_membership.organization_id <> p_organization_id
      )
      and not exists (
          select 1
          from public.user_profiles up
          where up.id = om.user_id
            and up.role = 'platform_admin'
      );

    delete from public.n8n_error_logs
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_chat_histories
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_followups_sent
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.scheduled_appointments
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);

    if acc is not null then
        for r in
            select distinct c.table_name, c.column_name
            from information_schema.columns c
            join information_schema.tables t
              on t.table_schema = c.table_schema
             and t.table_name = c.table_name
            where c.table_schema = 'cw'
              and t.table_type = 'BASE TABLE'
              and c.column_name in ('chatwoot_account_id', 'account_id')
        loop
            execute format('delete from cw.%I where %I = $1', r.table_name, r.column_name) using acc;
        end loop;
    end if;

    for r in
        select distinct c.table_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema
         and t.table_name = c.table_name
        where c.table_schema = 'cw'
          and t.table_type = 'BASE TABLE'
          and c.column_name = 'organization_id'
    loop
        execute format('delete from cw.%I where organization_id = $1', r.table_name) using p_organization_id;
    end loop;

    -- ── Lo que el grafo de FKs sólo pone a null ────────────────────────────
    -- El orden importa: `tax_documents` referencia periodo/pago/checkout con
    -- `set null`, así que hay que borrarla ANTES de que esos padres se vayan o
    -- se pierde el vínculo y la fila queda huérfana.
    delete from public.tax_documents
    where organization_id = p_organization_id
       or checkout_intent_id = any(checkout_ids)
       or payment_intent_id = any(payment_ids)
       or billing_period_id = any(period_ids);

    delete from public.payment_reviews
    where payment_intent_id = any(payment_ids)
       or checkout_intent_id = any(checkout_ids);

    delete from public.payment_proofs
    where organization_id = p_organization_id
       or payment_intent_id = any(payment_ids)
       or checkout_intent_id = any(checkout_ids);

    delete from public.payment_intents
    where organization_id = p_organization_id
       or checkout_intent_id = any(checkout_ids);

    delete from public.terms_acceptances
    where organization_id = p_organization_id
       or checkout_intent_id = any(checkout_ids);

    delete from public.legal_acceptances
    where organization_id = p_organization_id;

    -- Arrastra checkout_access_tokens por CASCADE.
    delete from public.checkout_intents
    where id = any(checkout_ids);

    -- Lleva `admin_email` y `business_name` en claro: es PII de un negocio que
    -- deja de existir, no memoria antiabuso (esa vive en el registry).
    delete from public.trial_registration_requests
    where consumed_organization_id = p_organization_id;

    delete from public.trial_cleanup_events
    where organization_id = p_organization_id;

    -- La memoria antiabuso SOBREVIVE (ver cabecera). Lo que se arregla es que
    -- deje de ser un huérfano mudo.
    insert into public.trial_lifecycle_events (organization_id, identity_fingerprint, event_name, details)
    select p_organization_id, tir.email_fingerprint, 'organization_purged',
           jsonb_build_object('pii_stored', false)
    from public.trial_identity_registry tir
    where tir.organization_id = p_organization_id;

    update public.trial_identity_registry
       set last_outcome = 'organization_purged',
           metadata = metadata || jsonb_build_object(
               'purged_organization_id', p_organization_id,
               'purged_at', now()
           )
     where organization_id = p_organization_id;

    delete from vault.secrets
    where name like 'org:' || p_organization_id::text || ':%';

    -- Cascades BRE/public tenant rows and removes memberships before auth.
    delete from public.organizations where id = p_organization_id;

    delete from auth.users target_user
    where target_user.id = any(candidate_user_ids)
      and not exists (
          select 1
          from public.organization_members remaining_membership
          where remaining_membership.user_id = target_user.id
      )
      and not exists (
          select 1
          from public.user_profiles up
          where up.id = target_user.id
            and up.role = 'platform_admin'
      );

    return storage_targets;
end;
$function$;

revoke execute on function public.purge_organization_data(uuid)
    from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid)
    to service_role;
