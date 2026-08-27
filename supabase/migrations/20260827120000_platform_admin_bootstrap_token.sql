-- Corrige de verdad la creación de nuevos platform_admin (la migración
-- anterior, 20260826140000, no bastaba — ver por qué abajo).
--
-- Diagnóstico en vivo, 2026-08-26/27: se instrumentó temporalmente
-- `auth.users` con un trigger BEFORE INSERT que hacía `raise warning` con el
-- valor real de `new.raw_app_meta_data`. Resultado, para una llamada
-- `POST /auth/v1/admin/users` con `app_metadata: {"platform_admin": true}`:
--
--     raw_app_meta_data = {"provider": "email", "providers": ["email"]}
--
-- Es decir, el `app_metadata` personalizado NUNCA llega al `INSERT` que ve el
-- trigger `on_auth_user_created` (`handle_new_user`, AFTER INSERT) — la
-- versión de GoTrue en este proyecto lo aplica en un paso posterior. Como la
-- rama de bootstrap de platform_admin no se cumple, `handle_new_user` cae
-- hasta el "Existing prepaid self-signup branch" y aborta la transacción
-- entera con `raise exception 'Debes iniciar una prueba gratuita...'` — lo
-- que además IMPIDE que cualquier paso posterior de GoTrue llegue a aplicar
-- el `app_metadata`. Por eso la migración `20260826140000` (un trigger
-- AFTER UPDATE OF raw_app_meta_data, pensado para atrapar ese paso
-- posterior) no soluciona el problema: la transacción ya abortó antes de que
-- ese UPDATE pudiera ejecutarse. Se conserva igualmente — sigue siendo útil
-- para el caso real de promover a alguien a platform_admin editando su
-- `app_metadata` a mano desde el Dashboard de Supabase, un UPDATE que si
-- ocurre de verdad.
--
-- Esto rompe en producción la única vía documentada para crear un
-- platform_admin nuevo (CLAUDE.md, `create_internal_staff` de la Fase A del
-- RBAC interno) — confirmado que afecta a cualquier llamada nueva; el único
-- platform_admin existente se creó el 2026-07-07, antes de este cambio de
-- comportamiento de GoTrue.
--
-- Por qué NO se cambia el flag a `raw_user_meta_data` (user_metadata): ese
-- campo SÍ es visible de forma fiable en el INSERT (la rama de invitados,
-- que lee `invited_organization_id` desde ahí, funciona a la primera) — pero
-- también es un campo que CUALQUIERA puede fijar desde el `signUp()` público
-- vía `options.data`. Leer `platform_admin` ahí reabriría una escalada de
-- privilegios: cualquier persona podría auto-declararse platform_admin al
-- registrarse. La solución es un TOKEN de un solo uso, aleatorio e
-- impredecible, que solo `service_role` puede generar y guardar — mismo
-- nivel de confianza que `app_metadata`, pero visible en el momento correcto.
create table public.platform_admin_bootstrap_tokens (
    token uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '5 minutes'),
    used_at timestamptz,
    created_by uuid references auth.users(id)
);

comment on table public.platform_admin_bootstrap_tokens is
    'Token de un solo uso, de corta vida, para el bootstrap de una cuenta platform_admin nueva. Ver internal-admin-api/index.ts (create_internal_staff) y el comentario de esta migración.';

alter table public.platform_admin_bootstrap_tokens enable row level security;
-- Sin políticas para authenticated/anon a propósito: RLS habilitado sin
-- ninguna política permisiva deniega todo acceso salvo a service_role (que
-- además bypassa RLS) y a la función SECURITY DEFINER de abajo (propiedad de
-- postgres). Nadie autenticado debe poder leer ni escribir esta tabla jamás.
grant select, insert, update on public.platform_admin_bootstrap_tokens to service_role;

-- Cuerpo idéntico al vigente en producción (verificado con
-- pg_get_functiondef antes de escribir esta migración), con la ÚNICA
-- diferencia de que la rama de platform_admin ahora también acepta el token
-- de bootstrap cuando `app_metadata.platform_admin` no llegó a tiempo. Todo
-- lo demás — invitados, prueba gratuita, checkout prepagado — se deja
-- carácter por carácter igual: son flujos de alto riesgo ya probados en
-- producción y no forman parte de este arreglo.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    org_id uuid;
    org_name text;
    org_slug text;
    invited_org_id uuid;
    invited_role public.app_role;
    plan_id_var uuid;
    checkout_token text;
    checkout_id uuid;
    checkout_row public.checkout_intents%rowtype;
    renewal_interval interval;
    trial_token text;
    trial_hash text;
    trial_request public.trial_registration_requests%rowtype;
    bootstrap_token uuid;
    is_platform_admin_bootstrap boolean := false;
begin
    -- Platform-admin bootstrap (Auth Admin API only).
    --
    -- `app_metadata.platform_admin` sigue siendo el camino preferido (y el
    -- único que deja evidencia legible en auth.users), pero no siempre es
    -- visible en este INSERT (ver comentario de la migración
    -- 20260827120000) — por eso se acepta también un token de un solo uso.
    if coalesce(new.raw_app_meta_data ->> 'platform_admin', '') = 'true' then
        is_platform_admin_bootstrap := true;
    else
        bootstrap_token := nullif(new.raw_user_meta_data ->> 'platform_admin_bootstrap_token', '')::uuid;
        if bootstrap_token is not null then
            update public.platform_admin_bootstrap_tokens
            set used_at = now()
            where token = bootstrap_token
              and used_at is null
              and expires_at > now();
            if found then
                is_platform_admin_bootstrap := true;
            end if;
        end if;
    end if;

    if is_platform_admin_bootstrap then
        insert into public.user_profiles (id, email, display_name, role)
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            'platform_admin'::public.app_role
        )
        on conflict (id) do update set
            email = excluded.email,
            role = 'platform_admin'::public.app_role,
            updated_at = now();
        return new;
    end if;

    -- Team/invite flow remains available and does not require payment/trial.
    invited_org_id := nullif(new.raw_user_meta_data ->> 'invited_organization_id', '')::uuid;
    if invited_org_id is not null and exists (select 1 from public.organizations where id = invited_org_id) then
        invited_role := coalesce(
            nullif(new.raw_user_meta_data ->> 'invited_role', '')::public.app_role,
            'operator'::public.app_role
        );

        insert into public.user_profiles (id, email, display_name, role, current_organization_id)
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            invited_role,
            invited_org_id
        )
        on conflict (id) do update set
            email = excluded.email,
            role = excluded.role,
            current_organization_id = excluded.current_organization_id,
            updated_at = now();

        insert into public.organization_members (organization_id, user_id, role, status, invited_by)
        values (
            invited_org_id,
            new.id,
            invited_role,
            'active',
            nullif(new.raw_user_meta_data ->> 'invited_by', '')::uuid
        )
        on conflict (organization_id, user_id) do update set
            role = excluded.role,
            status = 'active',
            updated_at = now();

        update public.organization_invitations
        set status = 'accepted', invited_user_id = new.id, accepted_at = now()
        where organization_id = invited_org_id
          and lower(email) = lower(coalesce(new.email, ''))
          and status = 'pending';
        return new;
    end if;

    -- New free-trial acquisition branch.
    trial_token := trim(coalesce(new.raw_user_meta_data ->> 'trial_registration_token', ''));
    if trial_token <> '' then
        trial_hash := encode(extensions.digest(trial_token, 'sha256'), 'hex');
        select * into trial_request
        from public.trial_registration_requests
        where token_hash = trial_hash
        for update;

        if trial_request.id is null
           or trial_request.status <> 'pending'
           or trial_request.expires_at <= now() then
            raise exception 'La solicitud de prueba expiró o ya fue utilizada.';
        end if;
        if lower(coalesce(new.email, '')) <> lower(trial_request.admin_email) then
            raise exception 'El correo debe coincidir con la solicitud de prueba.';
        end if;

        org_name := trial_request.business_name;
        org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

        insert into public.organizations (name, slug, created_by, metadata)
        values (
            org_name,
            org_slug,
            new.id,
            jsonb_build_object(
                'acquisition', 'free_trial',
                'trial_registration_request_id', trial_request.id
            )
        )
        returning id into org_id;

        insert into public.user_profiles (
            id, email, display_name, role, current_organization_id, business_name
        )
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            'company_admin'::public.app_role,
            org_id,
            org_name
        );

        insert into public.organization_members (organization_id, user_id, role, status)
        values (org_id, new.id, 'company_owner'::public.app_role, 'active');

        insert into public.organization_trials (
            organization_id,
            registration_request_id,
            email_fingerprint,
            status
        )
        values (
            org_id,
            trial_request.id,
            trial_request.email_fingerprint,
            'onboarding'
        );

        update public.trial_registration_requests
        set status = 'consumed',
            consumed_auth_user_id = new.id,
            consumed_organization_id = org_id,
            consumed_at = now()
        where id = trial_request.id;

        update public.trial_identity_registry
        set state = 'reserved',
            organization_id = org_id,
            last_outcome = 'account_created'
        where email_fingerprint = trial_request.email_fingerprint;

        if trial_request.terms_document_id is not null then
            insert into public.legal_acceptances (
                terms_document_id,
                user_id,
                organization_id,
                source,
                source_reference,
                purpose,
                ip_address,
                user_agent,
                metadata
            )
            values (
                trial_request.terms_document_id,
                new.id,
                org_id,
                'trial_signup',
                trial_request.id::text,
                'free_trial_and_anti_abuse',
                trial_request.ip_address,
                trial_request.user_agent,
                '{"captured_before_auth_confirmation":true}'::jsonb
            );
        end if;

        update auth.users
        set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
            - 'trial_registration_token'
        where id = new.id;

        insert into public.trial_lifecycle_events (
            organization_id, identity_fingerprint, event_name, details
        )
        values (
            org_id,
            trial_request.email_fingerprint,
            'trial_account_created',
            jsonb_build_object('registration_request_id', trial_request.id)
        );
        return new;
    end if;

    -- Existing prepaid self-signup branch.
    checkout_token := trim(coalesce(new.raw_user_meta_data ->> 'checkout_token', ''));
    if checkout_token = '' then
        raise exception 'Debes iniciar una prueba gratuita o completar un pago aprobado antes de registrar tu cuenta.';
    end if;

    checkout_id := public.checkout_id_from_public_token(checkout_token);
    select * into checkout_row
    from public.checkout_intents
    where id = checkout_id
    for update;

    if checkout_row.id is null then
        raise exception 'El enlace de registro no existe o no es válido.';
    end if;
    if checkout_row.status <> 'approved' then
        raise exception 'El pago inicial todavía no está aprobado.';
    end if;
    if checkout_row.expires_at <= now() then
        update public.checkout_intents set status = 'expired' where id = checkout_row.id;
        raise exception 'El enlace de registro expiró. Contacta a Simplia.';
    end if;
    if lower(coalesce(new.email, '')) <> lower(checkout_row.admin_email) then
        raise exception 'El correo de registro debe coincidir con el correo administrativo del checkout aprobado.';
    end if;

    plan_id_var := checkout_row.plan_id;
    if plan_id_var is null then
        raise exception 'El checkout aprobado no tiene plan asociado.';
    end if;

    org_name := checkout_row.business_name;
    org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

    insert into public.organizations (name, slug, created_by, metadata)
    values (
        org_name,
        org_slug,
        new.id,
        jsonb_build_object('source_checkout_intent_id', checkout_row.id)
    )
    returning id into org_id;

    insert into public.user_profiles (
        id, email, display_name, role, current_organization_id, business_name
    )
    values (
        new.id,
        coalesce(new.email, ''),
        nullif(new.raw_user_meta_data ->> 'full_name', ''),
        'company_admin'::public.app_role,
        org_id,
        org_name
    )
    on conflict (id) do update set
        email = excluded.email,
        current_organization_id = coalesce(public.user_profiles.current_organization_id, excluded.current_organization_id),
        business_name = coalesce(public.user_profiles.business_name, excluded.business_name),
        updated_at = now();

    insert into public.organization_members (organization_id, user_id, role, status)
    values (org_id, new.id, 'company_owner'::public.app_role, 'active')
    on conflict (organization_id, user_id) do nothing;

    renewal_interval := case when checkout_row.billing_cycle = 'annual' then interval '1 year' else interval '1 month' end;

    insert into public.organization_subscriptions (
        organization_id,
        plan_id,
        status,
        subscribed_at,
        current_period_start,
        next_renewal_at,
        billing_cycle,
        source_checkout_intent_id,
        initial_payment_approved_at,
        discount_snapshot,
        metadata
    )
    values (
        org_id,
        plan_id_var,
        'active',
        now(),
        now(),
        now() + renewal_interval,
        checkout_row.billing_cycle,
        checkout_row.id,
        now(),
        checkout_row.discount_snapshot,
        jsonb_strip_nulls(jsonb_build_object(
            'onboarding_fee_option', checkout_row.onboarding_fee_option_code,
            'checkout_total_amount_usd', checkout_row.total_amount_usd,
            'checkout_currency', checkout_row.currency
        ))
    )
    on conflict (organization_id) do nothing;

    insert into public.organization_billing_profiles (
        organization_id, tax_id, tax_id_country, razon_social, direccion, telefono, billing_email
    )
    values (
        org_id,
        checkout_row.tax_id,
        checkout_row.tax_id_country,
        checkout_row.razon_social,
        nullif(trim(coalesce(checkout_row.direccion, '')), ''),
        nullif(trim(coalesce(checkout_row.telefono, '')), ''),
        coalesce(nullif(trim(coalesce(checkout_row.billing_email, '')), ''), new.email)
    )
    on conflict (organization_id) do nothing;

    update public.checkout_intents
    set status = 'converted',
        converted_auth_user_id = new.id,
        converted_organization_id = org_id,
        converted_at = now()
    where id = checkout_row.id;

    update public.payment_intents set organization_id = org_id where checkout_intent_id = checkout_row.id;
    update public.payment_proofs set organization_id = org_id where checkout_intent_id = checkout_row.id;
    update public.terms_acceptances
    set user_id = new.id, organization_id = org_id
    where checkout_intent_id = checkout_row.id;
    update public.tax_documents
    set organization_id = org_id
    where checkout_intent_id = checkout_row.id and organization_id is null;
    update public.checkout_access_tokens
    set used_at = coalesce(used_at, now()),
        metadata = metadata || jsonb_build_object('converted_auth_user_id', new.id)
    where checkout_intent_id = checkout_row.id and used_at is null;
    return new;
end;
$function$;
