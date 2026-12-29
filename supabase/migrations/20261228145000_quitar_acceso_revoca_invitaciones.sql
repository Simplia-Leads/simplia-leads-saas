-- Quitar el acceso revoca las invitaciones pendientes de esa persona (2026-12-29, revisión de Codex del PR #169).
-- Doc: docs/operacion/INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md
--
-- Desde 20261228130000, al entrar se acepta la invitación pendiente de una persona sin acceso
-- (`claim_my_pending_invitation`, dentro de `get_my_access_state`). Pero quitar el acceso (`remove_member` en Equipo, o
-- «Actualizar contacto», que desactiva a la persona anterior) solo desactivaba la membresía: una invitación pendiente
-- de antes (hay duplicadas históricas, que Equipo ni siquiera muestra) seguía viva, y al volver a entrar la persona
-- recuperaba sola el acceso que un administrador le acababa de quitar.
--
-- Ahora, cuando una membresía pasa a `disabled`, se revocan en ese momento las invitaciones pendientes de esa persona
-- en ese negocio. Así, toda invitación pendiente de alguien sin acceso es posterior a que se lo quitaran: la creó un
-- administrador al volver a invitarla. Vale para todo camino que desactive, de hoy o futuro, porque vive en la tabla.
--
-- No se tocan las invitaciones de antes de esta migración. Comparar fechas no sirve: reinvitar tocaba la membresía un
-- instante después de crear la invitación (así está la única pendiente de producción, una reinvitación legítima).
-- Comprobado el 2026-12-29: en producción ninguna otra invitación pendiente es de alguien sin acceso, y en pruebas no
-- hay ninguna.

create or replace function public.revoke_invitations_on_member_disable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_email text;
    v_invitation record;
begin
    select lower(btrim(au.email)) into v_email from auth.users au where au.id = new.user_id;
    if coalesce(v_email, '') = '' then
        return null;
    end if;

    for v_invitation in
        select i.id, i.email
          from public.organization_invitations i
         where i.organization_id = new.organization_id
           and i.status = 'pending'
           and lower(btrim(i.email)) = v_email
         for update
    loop
        -- La tabla admite una fila por (negocio, correo, estado): si ya hay una revocada con ese correo, esa guarda la
        -- referencia y la pendiente se borra (igual que al aceptar, con la aceptada).
        if exists (
            select 1
              from public.organization_invitations r
             where r.organization_id = new.organization_id
               and r.status = 'revoked'
               and r.email = v_invitation.email
        ) then
            update public.organization_invitations
               set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
                       'revoked_on_member_disable_invitation_id', v_invitation.id,
                       'revoked_on_member_disable_at', now()
                   )
             where organization_id = new.organization_id
               and status = 'revoked'
               and email = v_invitation.email;
            delete from public.organization_invitations where id = v_invitation.id;
        else
            update public.organization_invitations
               set status = 'revoked',
                   metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
                       'revoked_reason', 'member_disabled',
                       'revoked_on_member_disable_at', now()
                   )
             where id = v_invitation.id;
        end if;
    end loop;

    return null;
end;
$$;

revoke execute on function public.revoke_invitations_on_member_disable() from public, anon, authenticated;

drop trigger if exists organization_members_revoke_invitations_on_disable on public.organization_members;
create trigger organization_members_revoke_invitations_on_disable
    after update of status on public.organization_members
    for each row
    when (new.status = 'disabled' and old.status is distinct from 'disabled')
    execute function public.revoke_invitations_on_member_disable();
