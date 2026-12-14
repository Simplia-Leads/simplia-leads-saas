-- Borrar un negocio referido ya no se bloquea, y el pago al partner se conserva (2026-12-14).
--
-- EL FALLO, en producción. Al aprobar «Eliminar negocio» para Prodeseg Test, el borrado murió con:
--   update or delete on table "organizations" violates foreign key constraint
--   "partner_referrals_organization_id_fkey" on table "partner_referrals"
-- La llave era `on delete restrict` y `public.purge_organization_data` nunca toca esa tabla, así que **ningún**
-- negocio con un referido de partner se podía borrar. La transacción deshizo todo: no quedó nada a medias.
--
-- POR QUÉ NO SE BORRA LA FILA. `partner_referrals` es el registro del programa de referidos: datos del partner,
-- su cuenta bancaria, el monto de la recompensa, el comprobante y la decisión de pago. Las dos filas vivas están
-- en `paid` con comprobante: es evidencia de dinero que salió. Igual que `audit_events`, tiene que sobrevivir al
-- borrado del negocio (`docs/operacion/BORRADO_DE_NEGOCIO.md`).
--
-- QUÉ SE HACE. La llave pasa a `on delete set null`, como las otras diez tablas de ese tipo, y el nombre del
-- negocio se congela en la propia fila para que el pago siga diciendo a quién correspondía. Sin eso, un referido
-- pagado quedaría sin forma de saber qué cliente trajo ese partner: `/admin` → Partners lista el nombre con un
-- join a `organizations`, que con `organization_id = null` no devuelve nada.
--
-- LA TRAMPA DE FONDO. La guarda `organizationPurgeCoverage` solo miraba las llaves `on delete set null`. Una
-- llave `restrict` no deja huérfanos: impide el borrado entero, y nada la vigilaba. Esta migración viene con esa
-- categoría añadida a la guarda.

-- 1) El nombre del negocio, congelado en la fila.
alter table public.partner_referrals
    add column if not exists organization_name text;

comment on column public.partner_referrals.organization_name is
    'Nombre del negocio referido, congelado al vincular. Sobrevive al borrado del negocio, que pone '
    'organization_id en null: sin esto un referido pagado se quedaría sin decir a qué cliente correspondía.';

update public.partner_referrals pr
set organization_name = o.name
from public.organizations o
where o.id = pr.organization_id
  and pr.organization_name is null;

-- 2) Lo rellena solo, venga de donde venga la escritura (partners-api, un arreglo a mano, la copia a pruebas).
create or replace function public.partner_referrals_freeze_organization_name()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
    if new.organization_id is not null and coalesce(new.organization_name, '') = '' then
        select o.name into new.organization_name
        from public.organizations o
        where o.id = new.organization_id;
    end if;
    return new;
end;
$$;

revoke all on function public.partner_referrals_freeze_organization_name() from public, anon, authenticated;

drop trigger if exists partner_referrals_freeze_organization_name on public.partner_referrals;
create trigger partner_referrals_freeze_organization_name
    before insert or update of organization_id, organization_name on public.partner_referrals
    for each row
    execute function public.partner_referrals_freeze_organization_name();

-- 3) La llave deja de bloquear el borrado del negocio.
alter table public.partner_referrals
    alter column organization_id drop not null;

alter table public.partner_referrals
    drop constraint if exists partner_referrals_organization_id_fkey;

alter table public.partner_referrals
    add constraint partner_referrals_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete set null;
