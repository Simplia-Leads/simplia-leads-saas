-- Acceso de miembros reinvitados (2026-12-28, incidente de Metrovalores).
-- Doc: docs/operacion/INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md
--
-- Qué pasó: a una persona se le quitó el acceso y se la invitó otra vez con el mismo correo. Su usuario ya existía,
-- así que Supabase reenvió el correo pero `handle_new_user()` (que solo corre al CREAR un usuario) no volvió a
-- correr: la membresía siguió `disabled` y la invitación `pending` para siempre. Al entrar, `get_my_access_state()`
-- lanzaba «No perteneces a esta organización» y la app, sin estado de acceso, mostraba «Pago inicial pendiente».
--
-- 1. `accept_member_invitation()` (interna) acepta la invitación pendiente de una cuenta que ya existe, con las mismas
--    reglas que el alta: el correo de la cuenta, su membresía desactivada o inexistente y el grupo libre («una persona
--    activa por grupo»). La llaman `invite-organization-member` al reinvitar (como servicio) y
--    `claim_my_pending_invitation()` (como la propia persona, solo para sí misma: lo comprueba dentro).
-- 2. `claim_my_pending_invitation()` acepta al entrar la invitación que quedó atascada: solo la del negocio actual de
--    la persona y con su correo ya confirmado. Nunca toca otro negocio.
-- 3. `get_my_access_state()` la llama primero y, si la persona no está activa, devuelve `status: 'no_access'` en vez
--    de lanzar un error. La pantalla dice entonces «Tu acceso está desactivado», nunca un pago.

create or replace function public.accept_member_invitation(
    p_organization_id uuid,
    p_user_id uuid,
    p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_email text;
    v_member public.organization_members%rowtype;
    v_invitation public.organization_invitations%rowtype;
    v_previous_accepted uuid;
    v_display_name text;
    v_group_id uuid;
    v_self boolean := p_actor_user_id is not distinct from p_user_id;
    v_actor_role text;
begin
    -- Quién puede llamarla (AGENTS.md, «Internal RPC boundary»): además del permiso de ejecución, que solo tiene
    -- `service_role`, se comprueba aquí dentro. Entra el servicio (`invite-organization-member`, al reinvitar desde
    -- Equipo) o la propia persona al entrar (`claim_my_pending_invitation`, dentro de `get_my_access_state`). La
    -- persona solo se acepta a sí misma y en su negocio actual: el destino, el actor y el negocio salen de su sesión,
    -- nunca de los parámetros.
    if coalesce(auth.role(), '') <> 'service_role' then
        if auth.uid() is null
           or p_user_id is distinct from auth.uid()
           or p_actor_user_id is distinct from auth.uid()
           or p_organization_id is distinct from (
               select up.current_organization_id from public.user_profiles up where up.id = auth.uid()
           ) then
            raise exception 'No autorizado para aceptar esta invitación.' using errcode = '42501';
        end if;
    end if;

    if p_organization_id is null or p_user_id is null then
        return jsonb_build_object('claimed', false, 'reason', 'not_applicable');
    end if;

    select au.email into v_email from auth.users au where au.id = p_user_id;
    if coalesce(btrim(v_email), '') = '' then
        return jsonb_build_object('claimed', false, 'reason', 'not_applicable');
    end if;

    select * into v_member
      from public.organization_members
     where organization_id = p_organization_id and user_id = p_user_id
     for update;

    if v_member.user_id is not null and v_member.status = 'active' then
        return jsonb_build_object('claimed', false, 'reason', 'already_active');
    end if;

    select * into v_invitation
      from public.organization_invitations
     where organization_id = p_organization_id
       and status = 'pending'
       and lower(btrim(email)) = lower(btrim(v_email))
       and (expires_at is null or expires_at > now())
     order by created_at desc
     limit 1
     for update;

    if v_invitation.id is null then
        return jsonb_build_object('claimed', false, 'reason', 'no_pending_invitation');
    end if;

    -- El grupo de la invitación; una invitación anterior a los grupos (sin grupo) conserva el que la persona tenía.
    v_group_id := coalesce(v_invitation.group_id, v_member.group_id);

    -- Una persona activa por grupo: si otra persona ya lo ocupa, no se activa; lo resuelve un administrador.
    if v_group_id is not null and exists (
        select 1
          from public.organization_members m
         where m.organization_id = p_organization_id
           and m.group_id = v_group_id
           and m.status = 'active'
           and m.user_id <> p_user_id
    ) then
        return jsonb_build_object('claimed', false, 'reason', 'group_taken');
    end if;

    if v_member.user_id is null then
        insert into public.organization_members (organization_id, user_id, role, status, invited_by, group_id)
        values (p_organization_id, p_user_id, v_invitation.role, 'active', v_invitation.invited_by, v_group_id);
    else
        update public.organization_members
           set status = 'active',
               role = v_invitation.role,
               group_id = v_group_id
         where organization_id = p_organization_id and user_id = p_user_id;
    end if;

    -- `user_profiles.role` lo lee la app y `organization_members.role` las funciones: van los dos, como en el alta.
    -- El nombre de la invitación (si trae) lo escribió quien invitó: si hay historial de identidad, queda a su nombre
    -- (`simplia.identity_*`, las mismas claves que usa el cambio de nombre desde Equipo), no como un cambio propio.
    v_display_name := nullif(btrim(coalesce(v_invitation.metadata ->> 'display_name', '')), '');
    perform set_config('simplia.identity_source', 'admin', true);
    perform set_config('simplia.identity_changed_by', coalesce(v_invitation.invited_by::text, ''), true);
    update public.user_profiles
       set role = v_invitation.role,
           display_name = coalesce(v_display_name, display_name),
           current_organization_id = coalesce(current_organization_id, p_organization_id)
     where id = p_user_id;
    perform set_config('simplia.identity_source', '', true);
    perform set_config('simplia.identity_changed_by', '', true);

    -- La tabla admite una sola fila por (negocio, correo, estado). Si ya hay una «accepted» de la primera vez, esa
    -- toma los datos de la invitación nueva y la pendiente se borra; el detalle queda en organization_action_log.
    select id into v_previous_accepted
      from public.organization_invitations
     where organization_id = p_organization_id
       and status = 'accepted'
       and lower(btrim(email)) = lower(btrim(v_email))
     limit 1;

    if v_previous_accepted is null then
        update public.organization_invitations
           set status = 'accepted', invited_user_id = p_user_id, accepted_at = now()
         where id = v_invitation.id;
    else
        update public.organization_invitations
           set role = v_invitation.role,
               group_id = v_group_id,
               invited_by = v_invitation.invited_by,
               invited_user_id = p_user_id,
               accepted_at = now(),
               metadata = metadata || v_invitation.metadata || jsonb_build_object('reaccepted_invitation_id', v_invitation.id)
         where id = v_previous_accepted;
        delete from public.organization_invitations where id = v_invitation.id;
    end if;

    v_actor_role := case
        when v_self then v_invitation.role::text
        else coalesce(
            (select m.role::text from public.organization_members m
              where m.organization_id = p_organization_id and m.user_id = p_actor_user_id),
            (select up.role::text from public.user_profiles up where up.id = p_actor_user_id)
        )
    end;

    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action,
        resource_type, resource_id, previous_value, new_value, result
    )
    values (
        p_organization_id,
        p_actor_user_id,
        v_actor_role,
        case when v_self then 'get_my_access_state' else 'invite-organization-member' end,
        case when v_self then 'accept_pending_invitation' else 'reinvite_member' end,
        'member',
        p_user_id::text,
        jsonb_build_object('status', coalesce(v_member.status, 'none')),
        jsonb_build_object(
            'status', 'active',
            'role', v_invitation.role,
            'group_id', v_group_id,
            'display_name', v_display_name,
            'invitation_id', v_invitation.id
        ),
        'success'
    );

    return jsonb_build_object(
        'claimed', true,
        'organizationId', p_organization_id,
        'invitationId', v_invitation.id,
        'role', v_invitation.role
    );
end;
$$;

revoke execute on function public.accept_member_invitation(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_member_invitation(uuid, uuid, uuid) to service_role;

create or replace function public.claim_my_pending_invitation()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_confirmed_at timestamptz;
    v_org_id uuid;
begin
    if v_user_id is null then
        return jsonb_build_object('claimed', false, 'reason', 'not_authenticated');
    end if;

    select au.email_confirmed_at, up.current_organization_id
      into v_confirmed_at, v_org_id
      from auth.users au
      join public.user_profiles up on up.id = au.id
     where au.id = v_user_id;

    if v_org_id is null or v_confirmed_at is null then
        return jsonb_build_object('claimed', false, 'reason', 'not_applicable');
    end if;

    return public.accept_member_invitation(v_org_id, v_user_id, v_user_id);
end;
$$;

revoke execute on function public.claim_my_pending_invitation() from public, anon, authenticated;
grant execute on function public.claim_my_pending_invitation() to service_role;

create or replace function public.get_my_access_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_user_id uuid := auth.uid();
    v_org_id uuid;
    v_email text;
    v_org_name text;
    v_sub public.organization_subscriptions%rowtype;
    v_trial public.organization_trials%rowtype;
    v_confirmed_at timestamptz;
    v_onboarding_hours integer := 168;
    v_payment_grace_hours integer := 25;
    v_payment_review boolean := false;
    v_resolved_status text;
    v_access_allowed boolean := false;
    v_cleanup_eligible boolean := false;
    v_now timestamptz := now();
    v_claim jsonb;
    v_claim_flag jsonb := '{}'::jsonb;
begin
    if v_user_id is null then
        raise exception 'No autenticado.';
    end if;

    -- 2026-12-28: una invitación pendiente de su negocio que nunca pudo aceptarse (porque su usuario ya existía)
    -- se acepta al entrar. Si fallara, el acceso se resuelve igual: aceptar es lo de menos. Cuando se acepta, la
    -- respuesta lo dice (`invitationAccepted`): la app leyó lo demás en paralelo, antes de que existiera la
    -- membresía, y debe volver a leerlo una vez.
    begin
        v_claim := public.claim_my_pending_invitation();
    exception when others then
        raise warning 'claim_my_pending_invitation falló: %', sqlerrm;
        v_claim := null;
    end;
    if coalesce((v_claim ->> 'claimed')::boolean, false) then
        v_claim_flag := jsonb_build_object('invitationAccepted', true, 'acceptedRole', v_claim ->> 'role');
    end if;

    select up.current_organization_id, au.email, au.email_confirmed_at
    into v_org_id, v_email, v_confirmed_at
    from public.user_profiles up
    join auth.users au on au.id = up.id
    where up.id = v_user_id;

    if v_org_id is null then
        return v_claim_flag || jsonb_build_object(
            'status', 'canceled',
            'accessAllowed', false,
            'organizationId', null,
            'adminEmail', coalesce(v_email, '')
        );
    end if;

    -- 2026-12-28: antes esto lanzaba un error, y la app, sin estado de acceso, le mostraba «Pago inicial pendiente»
    -- a una persona a la que solo le habían quitado el acceso. Ahora lo dice: 'no_access'.
    -- El nombre del negocio solo se dice a quien fue parte de él: `current_organization_id` lo puede escribir la
    -- propia persona (política update_self_profile), así que nunca se devuelve el de un negocio ajeno.
    if not public.is_organization_member(v_org_id) and not public.check_is_platform_admin() then
        return v_claim_flag || jsonb_build_object(
            'status', 'no_access',
            'accessAllowed', false,
            'organizationId', v_org_id,
            'businessName', (
                select o.name
                  from public.organizations o
                  join public.organization_members m on m.organization_id = o.id and m.user_id = v_user_id
                 where o.id = v_org_id
            ),
            'adminEmail', coalesce(v_email, ''),
            'reason', case
                when exists (
                    select 1
                      from public.organization_members m
                     where m.organization_id = v_org_id
                       and m.user_id = v_user_id
                       and m.status = 'disabled'
                ) then 'member_disabled'
                else 'not_member'
            end
        );
    end if;

    select name into v_org_name from public.organizations where id = v_org_id;

    select * into v_sub
    from public.organization_subscriptions
    where organization_id = v_org_id;

    if v_sub.id is not null then
        v_resolved_status := v_sub.status;
        v_access_allowed := v_sub.status in ('active', 'past_due');
        return v_claim_flag || jsonb_build_object(
            'status', v_resolved_status,
            'accessAllowed', v_access_allowed,
            'organizationId', v_org_id,
            'businessName', v_org_name,
            'adminEmail', coalesce(v_email, ''),
            'subscriptionStatus', v_sub.status,
            'onboardingDueAt', null,
            'trialStartedAt', null,
            'trialEndsAt', null,
            'paymentGraceEndsAt', null,
            'cleanupEligible', false
        );
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = v_org_id
    for update;

    if v_trial.organization_id is null then
        return v_claim_flag || jsonb_build_object(
            'status', 'canceled',
            'accessAllowed', false,
            'organizationId', v_org_id,
            'businessName', v_org_name,
            'adminEmail', coalesce(v_email, ''),
            'cleanupEligible', false
        );
    end if;

    select coalesce((value ->> 'onboarding_hours')::integer, 168),
           coalesce((value ->> 'payment_grace_hours')::integer, 25)
    into v_onboarding_hours, v_payment_grace_hours
    from public.billing_settings
    where key = 'free_trial';

    if v_trial.onboarding_started_at is null and v_confirmed_at is not null then
        update public.organization_trials
        set onboarding_started_at = v_confirmed_at,
            onboarding_due_at = v_confirmed_at + make_interval(hours => v_onboarding_hours)
        where organization_id = v_org_id
        returning * into v_trial;

        insert into public.trial_lifecycle_events (
            organization_id, identity_fingerprint, event_name, occurred_at, details
        )
        select
            v_org_id,
            v_trial.email_fingerprint,
            'onboarding_started',
            v_confirmed_at,
            jsonb_build_object('onboarding_due_at', v_trial.onboarding_due_at)
        where not exists (
            select 1 from public.trial_lifecycle_events
            where organization_id = v_org_id and event_name = 'onboarding_started'
        );
    end if;

    select exists (
        select 1
        from public.checkout_intents c
        join public.payment_intents p on p.checkout_intent_id = c.id
        where c.organization_id = v_org_id
          and c.checkout_kind = 'trial_conversion'
          and p.status = 'pending_review'
    ) into v_payment_review;

    if v_trial.trial_started_at is not null and v_trial.trial_ends_at > v_now then
        v_resolved_status := 'trial_active';
        v_access_allowed := true;
    elsif v_payment_review then
        v_resolved_status := 'payment_review';
        v_access_allowed := false;
    elsif v_trial.trial_started_at is not null then
        v_resolved_status := 'payment_due';
        v_access_allowed := false;
        v_cleanup_eligible := v_trial.payment_grace_ends_at is not null
            and v_trial.payment_grace_ends_at <= v_now;
    elsif v_trial.activation_requested_at is not null then
        v_resolved_status := 'activation_pending';
        v_access_allowed := true;
    elsif v_trial.onboarding_due_at is not null and v_trial.onboarding_due_at <= v_now then
        v_resolved_status := 'onboarding';
        v_access_allowed := false;
        v_cleanup_eligible := true;
    else
        v_resolved_status := 'onboarding';
        v_access_allowed := true;
    end if;

    update public.organization_trials
    set status = case
        when v_resolved_status = 'payment_review' then 'payment_review'
        when v_resolved_status = 'trial_active' then 'trial_active'
        when v_resolved_status = 'payment_due' and v_cleanup_eligible then 'expired'
        when v_resolved_status = 'payment_due' then 'payment_due'
        when v_resolved_status = 'activation_pending' then 'activation_pending'
        else 'onboarding'
    end
    where organization_id = v_org_id
      and status not in ('converted', 'cleanup_pending');

    return v_claim_flag || jsonb_build_object(
        'status', v_resolved_status,
        'accessAllowed', v_access_allowed,
        'organizationId', v_org_id,
        'businessName', v_org_name,
        'adminEmail', coalesce(v_email, ''),
        'subscriptionStatus', null,
        'onboardingStartedAt', v_trial.onboarding_started_at,
        'onboardingDueAt', v_trial.onboarding_due_at,
        'activationRequestedAt', v_trial.activation_requested_at,
        'trialStartedAt', v_trial.trial_started_at,
        'trialEndsAt', v_trial.trial_ends_at,
        'paymentGraceEndsAt', coalesce(
            v_trial.payment_grace_ends_at,
            case
                when v_trial.trial_started_at is not null
                    then v_trial.trial_ends_at + make_interval(hours => v_payment_grace_hours)
                else null
            end
        ),
        'paymentUnderReview', v_payment_review,
        'cleanupEligible', v_cleanup_eligible
    );
end;
$function$;

revoke execute on function public.get_my_access_state() from public, anon;
grant execute on function public.get_my_access_state() to authenticated, service_role;
