-- /admin → Legal: editar los textos legales con doble autenticación (decisión del dueño, 2026-12-23).
--
-- 1. Publicar una edición es una versión NUEVA: se archiva la vigente y se inserta otra, en una sola transacción.
--    Nunca se sobrescribe, porque legal_acceptances / terms_acceptances guardan terms_document_id y la versión que un
--    cliente aceptó es la evidencia de lo que leyó (docs/legal/README.md). La llama solo
--    organization-integrations-api (`admin_publish_terms_document`), después de comprobar la capacidad
--    `manage_legal_documents` y un step-up atado al texto exacto.
--
-- 2. Se cierra la escritura directa: desde 20260710120000, cualquier platform_admin podía insertar, cambiar o borrar
--    filas de terms_documents por PostgREST (política terms_documents_admin_all), incluso el texto de una versión ya
--    aceptada, sin doble autenticación. Nada del navegador escribía la tabla (comprobado: solo la leen el checkout,
--    /terminos, el registro y get_sql_terms). La lectura no cambia: la vigente para todos y todas para Simplia.

drop policy if exists terms_documents_admin_all on public.terms_documents;
revoke insert, update, delete, truncate on table public.terms_documents from anon, authenticated;

create or replace function public.admin_publish_terms_document(
    p_code text,
    p_base_document_id uuid,
    p_version text,
    p_title text,
    p_content_md text,
    p_reason text,
    p_actor uuid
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
        (coalesce(v_current.metadata, '{}'::jsonb) - 'source_file' - 'migration_file')
            || jsonb_build_object(
                'published_from', 'admin_editor',
                'previous_document_id', v_current.id,
                'previous_version', v_current.version,
                'reason', left(coalesce(btrim(p_reason), ''), 500),
                'published_by', p_actor
            )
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

revoke all on function public.admin_publish_terms_document(text, uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_publish_terms_document(text, uuid, text, text, text, text, uuid) to service_role;
