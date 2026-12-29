-- Pruebas y producción tienen siempre el mismo texto legal (decisión del dueño, 2026-12-23; docs/legal/README.md,
-- «Pruebas y producción, siempre iguales»).
--
-- Publicar en /admin → Legal copia el texto al otro entorno por la función legal-terms-sync, que publica con esta
-- misma función. La única diferencia es `p_origin`: de qué entorno vino la copia, qué versión y quién la publicó allá.
-- Queda en metadata.synced_from; sin él (lo que publica el editor), la metadata es la de siempre.
--
-- La firma cambia (8 argumentos), así que se borra la de 7: dejar las dos haría ambigua una llamada sin p_origin.
-- La metadata que se arrastra de la versión anterior pierde su synced_from: cada versión dice solo de dónde vino ella.

drop function if exists public.admin_publish_terms_document(text, uuid, text, text, text, text, uuid);

create or replace function public.admin_publish_terms_document(
    p_code text,
    p_base_document_id uuid,
    p_version text,
    p_title text,
    p_content_md text,
    p_reason text,
    p_actor uuid,
    p_origin jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_current public.terms_documents%rowtype;
    v_new public.terms_documents%rowtype;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_code not in ('simplialeads-mvp', 'simplialeads-fundador100', 'simplialeads-sql-calificado', 'SL-LEGAL-TRIAL') then
        raise exception 'Ese documento no se edita desde aquí.' using errcode = '22023';
    end if;
    if coalesce(btrim(p_content_md), '') = '' or coalesce(btrim(p_title), '') = '' or coalesce(btrim(p_version), '') = '' then
        raise exception 'Faltan el título, la versión o el texto.' using errcode = '22023';
    end if;

    -- La vigente, bloqueada: dos publicaciones a la vez no pueden archivar la misma versión.
    select * into v_current
    from public.terms_documents
    where code = p_code and status = 'active'
    order by effective_at desc
    limit 1
    for update;
    if not found then
        raise exception 'Ese documento no tiene una versión vigente.' using errcode = 'P0002';
    end if;
    if v_current.id <> p_base_document_id then
        raise exception 'Otra persona publicó una versión mientras editabas. Recarga y vuelve a aplicar tus cambios.'
            using errcode = '40001';
    end if;
    if exists (select 1 from public.terms_documents where code = p_code and version = btrim(p_version)) then
        raise exception 'Ya existe la versión % de este documento.', btrim(p_version) using errcode = '23505';
    end if;

    update public.terms_documents
    set status = 'archived', updated_at = now()
    where code = p_code and status = 'active';

    insert into public.terms_documents (code, version, title, content_md, status, effective_at, created_by, metadata)
    values (
        p_code,
        btrim(p_version),
        btrim(p_title),
        p_content_md,
        'active',
        now(),
        p_actor,
        (coalesce(v_current.metadata, '{}'::jsonb) - 'source_file' - 'migration_file' - 'synced_from')
            || jsonb_build_object(
                'published_from', 'admin_editor',
                'previous_document_id', v_current.id,
                'previous_version', v_current.version,
                'reason', left(coalesce(btrim(p_reason), ''), 500),
                'published_by', p_actor
            )
            -- Copiada desde el otro entorno: de cuál, qué versión y quién la publicó allá.
            || case when p_origin is null then '{}'::jsonb else jsonb_build_object('synced_from', p_origin) end
    )
    returning * into v_new;

    return jsonb_build_object(
        'id', v_new.id,
        'code', v_new.code,
        'version', v_new.version,
        'effectiveAt', v_new.effective_at,
        'previousVersion', v_current.version
    );
end;
$$;

revoke all on function public.admin_publish_terms_document(text, uuid, text, text, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_publish_terms_document(text, uuid, text, text, text, text, uuid, jsonb) to service_role;
