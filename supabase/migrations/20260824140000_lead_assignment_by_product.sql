-- Reparto de leads por producto y asesor.
--
-- Problema: la "Cola de Trabajo Diaria" muestra TODOS los leads con
-- `seguimiento_humano` a cualquiera que vea la pestaña. Los negocios reales
-- tienen asesores especializados por producto y necesitan que cada uno vea solo
-- lo suyo, con reparto equitativo cuando dos cubren el mismo producto.
--
-- Dos tablas y tres funciones:
--   organization_member_products  qué productos cubre cada asesor
--   lead_assignments              quién atiende cada conversación (fuente de verdad)
--   assign_lead_to_advisor()      elige asesor por turno rotatorio
--   close_lead_assignment()       cierra al salir de la cola
--   transfer_lead_assignments()   traspaso al eliminar un asesor
--
-- Por qué tablas y no un jsonb en organization_members: las funciones de reparto
-- tienen que UNIR y CONTAR sobre estos datos en cada asignación. Un array jsonb
-- obligaría a desanidar en cada consulta, y `organization_members` no tiene
-- columna jsonb — pero sí tiene ya la RLS correcta, que es lo que se hereda.
--
-- Por qué NO va en `user_profiles`: su policy `update_self_profile` permite a
-- cualquier usuario escribir su propia fila sin comprobar qué columna toca. Un
-- operador podría auto-asignarse los productos del resto.

-- =============================================================================
-- 1. Qué productos cubre cada asesor
-- =============================================================================
-- `product_value` es TEXTO, no una FK. La lista de productos asignables se
-- DERIVA en cada lectura del catálogo y del árbol de preguntas filtro (ver
-- src/domain/products/assignableProducts.ts); no existe como tabla, a propósito,
-- para que añadir una ficha al catálogo no requiera sincronizar nada.
--
-- Consecuencia asumida: si el negocio RENOMBRA una ficha, la adscripción queda
-- apuntando al nombre viejo. Eso NO se pierde en silencio: la UI compara contra
-- la lista derivada y marca esas filas como huérfanas para que el admin las
-- corrija. Guardar un id no lo arreglaría — los valores que captura el árbol no
-- tienen ficha ni id detrás.
create table if not exists public.organization_member_products (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    product_value text not null check (char_length(trim(product_value)) between 1 and 200),
    created_at timestamptz not null default now(),
    created_by uuid references auth.users(id) on delete set null,
    primary key (organization_id, user_id, product_value)
);

-- La consulta caliente es "quién cubre este producto en este negocio", que corre
-- una vez por lead que entra a la cola.
create index if not exists organization_member_products_lookup_idx
    on public.organization_member_products(organization_id, product_value);

comment on table public.organization_member_products is
    'Qué productos atiende cada asesor. product_value es el valor canónico derivado del catálogo o del árbol de preguntas filtro, no una FK: la lista de productos asignables se deriva en cada lectura y no existe como tabla.';

-- =============================================================================
-- 2. Quién atiende cada conversación
-- =============================================================================
-- `unique (organization_id, conversation_id)` es la pieza central: garantiza UN
-- dueño por conversación y hace que asignar sea idempotente por construcción
-- (`on conflict do nothing`), sin locks. El webhook de etiquetas puede
-- dispararse varias veces para el mismo cambio y no reasigna.
--
-- `assigned_user_id` NULO es un estado legítimo y esperado, no un error: es el
-- lead cuyo producto no cubre nadie (o que no tiene producto). La fila se crea
-- igualmente para que el admin lo vea en su bandeja "Sin asignar" con el
-- producto detectado; si no se creara, el lead sería invisible para todos.
create table if not exists public.lead_assignments (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    -- Producto detectado al entrar en la cola. Se congela aquí: si el negocio
    -- borra la ficha después, el histórico sigue diciendo por qué se repartió así.
    product_value text,
    assigned_user_id uuid references auth.users(id) on delete set null,
    status text not null default 'open' check (status in ('open', 'closed')),
    assigned_at timestamptz not null default now(),
    closed_at timestamptz,
    -- 'auto' (reparto), 'admin' (reasignación manual), 'transfer' (traspaso).
    assigned_by text not null default 'auto' check (assigned_by in ('auto', 'admin', 'transfer')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (organization_id, conversation_id)
);

-- Filtrar la cola: "lo abierto de este asesor" y "lo abierto sin asesor".
create index if not exists lead_assignments_queue_idx
    on public.lead_assignments(organization_id, status, assigned_user_id);

comment on table public.lead_assignments is
    'Quién atiende cada conversación en seguimiento humano. Fuente de verdad del reparto; el atributo responsable de Chatwoot es solo un reflejo para visibilidad. assigned_user_id nulo = nadie cubre ese producto, va a la bandeja del admin.';

drop trigger if exists lead_assignments_updated_at on public.lead_assignments;
create trigger lead_assignments_updated_at before update on public.lead_assignments
for each row execute function public.update_updated_at();

-- =============================================================================
-- 3. Elegir asesor — turno rotatorio autoequilibrado
-- =============================================================================
-- El reparto NO lleva contador. Se elige al asesor elegible con MENOS
-- asignaciones abiertas, lo que se autoequilibra solo: con dos asesores a cero,
-- el primer lead va a uno al azar y el segundo va forzosamente al otro, porque
-- el primero ya tiene una. Un contador explícito habría que mantenerlo al día al
-- cerrar, traspasar y eliminar asesores; esto no puede desincronizarse.
--
-- `random()` solo desempata. Es lo que pediste ("que se sortee"), y solo entra en
-- juego cuando dos asesores están exactamente igual de cargados.
create or replace function public.assign_lead_to_advisor(
    p_organization_id uuid,
    p_conversation_id text,
    p_product_value text default null,
    p_bre_project_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_existing_user uuid;
    v_existing_status text;
    v_chosen uuid;
    v_product text := nullif(trim(coalesce(p_product_value, '')), '');
begin
    if p_organization_id is null or nullif(trim(coalesce(p_conversation_id, '')), '') is null then
        return null;
    end if;

    -- Idempotencia: si ya hay una asignación ABIERTA, se respeta. Reasignar un
    -- lead que un asesor ya está trabajando sería peor que no hacer nada.
    select assigned_user_id, status into v_existing_user, v_existing_status
      from public.lead_assignments
     where organization_id = p_organization_id
       and conversation_id = p_conversation_id;

    if found and v_existing_status = 'open' then
        return v_existing_user;
    end if;

    -- Elegible: miembro ACTIVO del negocio que declara cubrir este producto.
    -- El filtro por `status = 'active'` es lo que hace que un asesor eliminado
    -- deje de recibir leads sin tener que limpiar sus productos.
    if v_product is not null then
        select omp.user_id into v_chosen
          from public.organization_member_products omp
          join public.organization_members om
            on om.organization_id = omp.organization_id
           and om.user_id = omp.user_id
           and om.status = 'active'
         where omp.organization_id = p_organization_id
           and omp.product_value = v_product
         order by (
             select count(*)
               from public.lead_assignments la
              where la.organization_id = p_organization_id
                and la.assigned_user_id = omp.user_id
                and la.status = 'open'
         ) asc, random()
         limit 1;
    end if;

    -- Se inserta SIEMPRE, incluso sin asesor: la fila con assigned_user_id nulo
    -- es lo que hace visible el lead en la bandeja del admin. Sin ella, un
    -- producto que nadie cubre desaparecería de la vista de todo el mundo.
    insert into public.lead_assignments (
        organization_id, bre_project_id, conversation_id, product_value, assigned_user_id, assigned_by, status
    )
    values (
        p_organization_id, p_bre_project_id, p_conversation_id, v_product, v_chosen, 'auto', 'open'
    )
    on conflict (organization_id, conversation_id) do update
        set assigned_user_id = excluded.assigned_user_id,
            product_value    = excluded.product_value,
            bre_project_id   = coalesce(excluded.bre_project_id, public.lead_assignments.bre_project_id),
            status           = 'open',
            assigned_at      = now(),
            closed_at        = null,
            assigned_by      = 'auto';

    return v_chosen;
end;
$function$;

comment on function public.assign_lead_to_advisor(uuid, text, text, uuid) is
    'Asigna una conversación al asesor elegible con menos leads abiertos. Idempotente: una asignación abierta existente se respeta. Devuelve el asesor elegido, o NULL si nadie cubre ese producto (la fila se crea igual, para la bandeja del admin).';

revoke all on function public.assign_lead_to_advisor(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.assign_lead_to_advisor(uuid, text, text, uuid) to service_role;

-- =============================================================================
-- 4. Cerrar la asignación al salir de la cola
-- =============================================================================
-- Es lo que mantiene sano el contador del reparto: sin cerrar, un asesor que ya
-- resolvió 50 leads seguiría contando 50 abiertos y no recibiría ninguno más.
create or replace function public.close_lead_assignment(
    p_organization_id uuid,
    p_conversation_id text
)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_closed integer;
begin
    update public.lead_assignments
       set status = 'closed', closed_at = now()
     where organization_id = p_organization_id
       and conversation_id = p_conversation_id
       and status = 'open';
    get diagnostics v_closed = row_count;
    return v_closed;
end;
$function$;

comment on function public.close_lead_assignment(uuid, text) is
    'Cierra la asignación abierta de una conversación cuando deja el seguimiento humano. Sin esto el contador de carga del reparto crecería para siempre y el asesor dejaría de recibir leads.';

revoke all on function public.close_lead_assignment(uuid, text) from public, anon, authenticated;
grant execute on function public.close_lead_assignment(uuid, text) to service_role;

-- =============================================================================
-- 5. Traspaso al eliminar un asesor
-- =============================================================================
-- `p_to_user_id` NULO significa "devolver al reparto": cada lead vuelve a pasar
-- por `assign_lead_to_advisor`, que ya excluye al asesor eliminado porque su
-- fila de `organization_members` está en 'disabled'. Por eso el orden importa:
-- primero se desactiva al miembro, luego se traspasa.
create or replace function public.transfer_lead_assignments(
    p_organization_id uuid,
    p_from_user_id uuid,
    p_to_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_row record;
    v_moved integer := 0;
begin
    if p_organization_id is null or p_from_user_id is null then
        return 0;
    end if;

    if p_to_user_id is not null then
        update public.lead_assignments
           set assigned_user_id = p_to_user_id, assigned_by = 'transfer', assigned_at = now()
         where organization_id = p_organization_id
           and assigned_user_id = p_from_user_id
           and status = 'open';
        get diagnostics v_moved = row_count;
        return v_moved;
    end if;

    -- Devolver al reparto, lead por lead: cada uno puede acabar en un asesor
    -- distinto según quién cubra su producto y quién esté menos cargado.
    for v_row in
        select conversation_id, product_value, bre_project_id
          from public.lead_assignments
         where organization_id = p_organization_id
           and assigned_user_id = p_from_user_id
           and status = 'open'
    loop
        -- Se libera primero para que la fila no cuente como carga del asesor
        -- saliente ni bloquee la idempotencia de la reasignación.
        update public.lead_assignments
           set assigned_user_id = null, status = 'closed', closed_at = now()
         where organization_id = p_organization_id
           and conversation_id = v_row.conversation_id;

        perform public.assign_lead_to_advisor(
            p_organization_id, v_row.conversation_id, v_row.product_value, v_row.bre_project_id
        );

        update public.lead_assignments
           set assigned_by = 'transfer'
         where organization_id = p_organization_id
           and conversation_id = v_row.conversation_id;

        v_moved := v_moved + 1;
    end loop;

    return v_moved;
end;
$function$;

comment on function public.transfer_lead_assignments(uuid, uuid, uuid) is
    'Traspasa los leads abiertos de un asesor. Con destino NULL los devuelve al reparto automático (que ya excluye al asesor si su membresía está disabled). Devuelve cuántos movió.';

revoke all on function public.transfer_lead_assignments(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_lead_assignments(uuid, uuid, uuid) to service_role;

-- =============================================================================
-- 6. RLS
-- =============================================================================
alter table public.organization_member_products enable row level security;
alter table public.lead_assignments enable row level security;

-- Los productos que cubre cada uno los ve todo el equipo (el asesor necesita
-- saber los suyos), pero solo los administra owner/admin. Misma pareja de roles
-- que el resto de tablas de organización.
drop policy if exists organization_member_products_member_read on public.organization_member_products;
create policy organization_member_products_member_read
on public.organization_member_products
for select to authenticated
using (public.is_organization_member(organization_id));

drop policy if exists organization_member_products_admin_write on public.organization_member_products;
create policy organization_member_products_admin_write
on public.organization_member_products
for all to authenticated
using (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]))
with check (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]));

-- Un asesor ve SUS asignaciones; owner/admin/project_admin ven todas las del
-- negocio, que es lo que necesita la bandeja "Sin asignar".
drop policy if exists lead_assignments_scoped_read on public.lead_assignments;
create policy lead_assignments_scoped_read
on public.lead_assignments
for select to authenticated
using (
    assigned_user_id = auth.uid()
    or public.has_organization_role(
        organization_id,
        array['company_owner', 'company_admin', 'project_admin']::public.app_role[]
    )
);

-- Escribir es exclusivo del servidor: el reparto lo decide Postgres y las
-- reasignaciones manuales pasan por una Edge Function con service_role. Sin
-- esto, un operador podría asignarse los leads de otro.
revoke all on public.lead_assignments from anon, authenticated;
grant select on public.lead_assignments to authenticated;
grant all on public.lead_assignments to service_role;

revoke all on public.organization_member_products from anon;
grant select, insert, update, delete on public.organization_member_products to authenticated;
grant all on public.organization_member_products to service_role;
