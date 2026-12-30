-- Carga masiva de leads: entre quiénes se reparte (decisión del dueño, 2026-12-29;
-- docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Importar leads»).
--
-- Antes de subir el archivo, el administrador elige a quién van los leads: a un asesor, repartidos entre el equipo o por
-- producto. Para «el equipo» y «por producto» la pantalla pide aquí los candidatos y reparte con la regla del asistente
-- (src/domain/assignment/importDistribution.ts: menor (abiertos + 1) / peso; si empatan, al azar).
--
-- Los candidatos son los mismos que usa `assign_lead_to_advisor` (20261221150000): miembros ACTIVOS, DISPONIBLES (quien
-- está «No disponible» no recibe nada), con rol de asesor o con algún producto, con su peso y sus leads abiertos. Con
-- producto, solo quienes lo tienen (productos exclusivos), sin distinguir mayúsculas ni espacios al comparar, porque la
-- pantalla lo elige del catálogo. Sin el turno: una carga masiva es trabajo planeado, no un cliente esperando.
--
-- Solo lectura y solo `service_role`: la llama `lead-availability-api` (acción `import_pool`) para un administrador. Dos
-- barreras, como toda RPC interna (AGENTS.md, «Internal RPC boundary»; Codex, PR #187): el `grant` y la comprobación del
-- rol en el cuerpo, igual que `lead_import_merge_candidates` (sin rol, una conexión directa a Postgres, pasa).
-- Reproducible sobre una base vacía: solo crea una función.

create or replace function public.lead_import_distribution_pool(p_organization_id uuid, p_product text default null)
returns table (user_id uuid, weight numeric, open_leads integer, products text[])
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select m.user_id,
           coalesce(s.weight, 1)::numeric as weight,
           (select count(*)::integer
              from public.lead_assignments la
             where la.organization_id = p_organization_id
               and la.assigned_user_id = m.user_id
               and la.status = 'open') as open_leads,
           coalesce((select array_agg(omp.product_value order by omp.product_value)
                       from public.organization_member_products omp
                      where omp.organization_id = p_organization_id
                        and omp.user_id = m.user_id), array[]::text[]) as products
      from public.organization_members m
      left join public.organization_member_lead_settings s
        on s.organization_id = m.organization_id
       and s.user_id = m.user_id
     where m.organization_id = p_organization_id
       and m.status = 'active'
       and coalesce(s.available, true)
       and (m.role = 'operator'::public.app_role
            or exists (select 1 from public.organization_member_products omp
                        where omp.organization_id = p_organization_id
                          and omp.user_id = m.user_id))
       and (nullif(btrim(coalesce(p_product, '')), '') is null
            or exists (select 1 from public.organization_member_products omp
                        where omp.organization_id = p_organization_id
                          and omp.user_id = m.user_id
                          and lower(btrim(omp.product_value)) = lower(btrim(p_product))))
     order by m.user_id;
end;
$$;

revoke all on function public.lead_import_distribution_pool(uuid, text) from public, anon, authenticated;
grant execute on function public.lead_import_distribution_pool(uuid, text) to service_role;

comment on function public.lead_import_distribution_pool(uuid, text) is
    'Carga masiva de leads: los asesores que pueden recibir (los mismos candidatos que assign_lead_to_advisor, sin el turno), con su peso, sus leads abiertos y sus productos. Con producto, solo quienes lo tienen. Solo lectura; solo service_role (lead-availability-api, acción import_pool).';
