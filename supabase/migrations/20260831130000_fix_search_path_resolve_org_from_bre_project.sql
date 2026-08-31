-- Corrige el WARN de Supabase Advisors (docs/operations/ANALISIS_CALIDAD_2026-08-28.md
-- §2/§7): resolve_organization_id_from_bre_project() (trigger de
-- lead_sql_classifications, migración 20260825120000) no tenía search_path
-- fijo. No es SECURITY DEFINER ni una RPC expuesta (riesgo bajo, ya
-- documentado), pero fijar el search_path es una corrección de una línea
-- sin efecto de comportamiento — todas las referencias ya están calificadas
-- por esquema (bre.projects), así que 'public' basta.

create or replace function public.resolve_organization_id_from_bre_project()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
    if new.organization_id is null then
        select organization_id into new.organization_id
        from bre.projects
        where id = new.bre_project_id;
    end if;
    if new.organization_id is null then
        raise exception 'No se pudo resolver organization_id para bre_project_id=%', new.bre_project_id;
    end if;
    return new;
end;
$function$;
