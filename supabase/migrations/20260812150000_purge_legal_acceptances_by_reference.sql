-- Complemento de 20260812140000: `legal_acceptances` no se alcanza por
-- `organization_id`.
--
-- Se descubrió verificando el borrado de la organización de prueba "sdfsd":
-- el purge la eliminó entera, pero su fila de `legal_acceptances` sobrevivió.
-- Motivo: esa columna `organization_id` NO se rellena nunca. Las 5 filas de
-- producción están en null, incluidas las de dos negocios vivos — la aceptación
-- se captura ANTES de que exista la organización (en el checkout público o en
-- el alta de prueba), y nada la vincula después. El vínculo real es el par
-- (`source`, `source_reference`), texto libre sin FK:
--
--   source = 'checkout'     → source_reference = checkout_intents.id
--   source = 'trial_signup' → source_reference = trial_registration_requests.id
--
-- Por eso hay que resolverla por referencia además de por organización.
--
-- Límite conocido y deliberado: si la solicitud de prueba ya se borró
-- (`trial_registration_requests` se vacía tras consumirse), la aceptación de un
-- alta por trial queda inalcanzable desde la organización — no hay ninguna
-- columna que las una. Cerrar eso del todo exige rellenar `organization_id` al
-- convertir el alta, que es un cambio del flujo de registro y no de este
-- borrado. Queda anotado en docs/operacion/BORRADO_DE_NEGOCIO.md.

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
    trial_request_ids uuid[] := '{}'::uuid[];
    acceptance_refs text[] := '{}'::text[];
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

    select coalesce(array_agg(id), '{}'::uuid[]) into trial_request_ids
    from public.trial_registration_requests
    where consumed_organization_id = p_organization_id;

    -- `legal_acceptances.source_reference` es texto libre sin FK; apunta al
    -- checkout o a la solicitud de prueba que originó la aceptación.
    select coalesce(array_agg(ref), '{}'::text[]) into acceptance_refs
    from (
        select unnest(checkout_ids)::text as ref
        union
        select unnest(trial_request_ids)::text
    ) refs;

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

    -- Por referencia además de por organización: ver cabecera de la migración.
    delete from public.legal_acceptances
    where organization_id = p_organization_id
       or (source_reference is not null and source_reference = any(acceptance_refs));

    -- Arrastra checkout_access_tokens por CASCADE.
    delete from public.checkout_intents
    where id = any(checkout_ids);

    -- Lleva `admin_email` y `business_name` en claro: es PII de un negocio que
    -- deja de existir, no memoria antiabuso (esa vive en el registry).
    delete from public.trial_registration_requests
    where id = any(trial_request_ids);

    delete from public.trial_cleanup_events
    where organization_id = p_organization_id;

    -- La memoria antiabuso SOBREVIVE a propósito (SL-PMO-012): borrarla
    -- convertiría el borrado de negocio en un reset gratuito de la prueba, y
    -- `admin_reactivate_trial` ya sabe desbloquear por correo una fila cuya
    -- organización desapareció. Lo que se arregla es que deje de ser un
    -- huérfano mudo.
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
