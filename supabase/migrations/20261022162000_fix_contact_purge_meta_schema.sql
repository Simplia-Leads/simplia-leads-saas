-- Corrige el esquema de los eventos Meta CAPI dentro de la función ya desplegada.
-- La migración base también queda corregida para instalaciones desde cero.
do $$
declare
    v_definition text;
begin
    select pg_get_functiondef('public.purge_contact_data(uuid,bigint,uuid)'::regprocedure)
      into v_definition;

    if position('public.meta_capi_events' in v_definition) = 0 then
        -- En una base nueva la migración base ya trae cw.meta_capi_events: no hay nada que corregir
        -- (docs/operacion/ENTORNO_DE_PRUEBAS.md §12). Sin ninguna de las dos, algo cambió: aborta.
        if position('cw.meta_capi_events' in v_definition) > 0 then
            raise notice 'purge_contact_data ya usa cw.meta_capi_events: nada que corregir';
            return;
        end if;
        raise exception 'No se encontró la referencia esperada a public.meta_capi_events';
    end if;

    execute replace(v_definition, 'public.meta_capi_events', 'cw.meta_capi_events');
end;
$$;
