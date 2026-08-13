-- Búsqueda vectorial del catálogo, el único camino de lectura que n8n tiene.
--
-- El bot llama a esta función una vez por mensaje entrante (nodo `RAG_SEARCH`,
-- ver N8N_WORKFLOW.md): el nodo `RAG_EMBED_QUERY` embebe el turno del usuario con
-- la clave del propio negocio y aquí se recuperan los fragmentos más cercanos.
--
-- Aislamiento entre inquilinos: n8n se conecta por Postgres directo y no tiene
-- ningún grant sobre el esquema `bre`. `security definer` es lo que le permite
-- leer los fragmentos, y el `where c.project_id = p_project_id` DENTRO del cuerpo
-- es la frontera: n8n solo puede preguntar por el project_id que le entregó
-- `Resolve Business`, nunca enumerar ni cruzar negocios.
--
-- El guard `auth.role() is null` es el mismo patrón que
-- public.service_hours_open_at (20260812120000): n8n no trae JWT de PostgREST,
-- así que su `auth.role()` es NULL. Un usuario autenticado del navegador sí
-- tiene rol y queda rechazado.
create or replace function public.bre_search_catalog(
    p_project_id uuid,
    p_embedding text,
    p_match_count integer default 6,
    p_min_similarity real default 0.25
)
returns table (
    chunk_id uuid,
    content text,
    heading text,
    source_label text,
    similarity real
)
language plpgsql
stable
security definer
set search_path = bre, public, extensions
as $function$
declare
    v_query extensions.vector(1536);
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'bre_search_catalog is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    if p_project_id is null then
        return;
    end if;

    -- El embedding entra como TEXTO y se castea aquí: el nodo Postgres de n8n
    -- pasa los `queryReplacement` como texto, y enlazar un parámetro `vector`
    -- a través de él es frágil. El cast explícito falla ruidosamente si la
    -- dimensión no es 1536.
    begin
        v_query := p_embedding::extensions.vector(1536);
    exception when others then
        return;
    end;

    return query
    select
        c.id,
        c.content,
        c.heading,
        coalesce(d.file_name, i.name, 'Catálogo')::text,
        (1 - (c.embedding operator(extensions.<=>) v_query))::real
    from bre.catalog_chunks c
    left join bre.catalog_documents d on d.id = c.document_id
    left join bre.catalog_items i on i.id = c.catalog_item_id
    where c.project_id = p_project_id
      and c.embedding is not null
      and (1 - (c.embedding operator(extensions.<=>) v_query)) >= p_min_similarity
    order by c.embedding operator(extensions.<=>) v_query
    limit least(greatest(coalesce(p_match_count, 6), 1), 12);
end $function$;

revoke all on function public.bre_search_catalog(uuid, text, integer, real) from public, anon, authenticated;
grant execute on function public.bre_search_catalog(uuid, text, integer, real) to service_role;
-- n8n se conecta como `postgres` (es el único rol con login que alcanza `bre`;
-- `service_role` es NOLOGIN). Es el dueño de la función, así que el EXECUTE ya
-- es implícito — se concede explícitamente para dejarlo escrito.
grant execute on function public.bre_search_catalog(uuid, text, integer, real) to postgres;

comment on function public.bre_search_catalog(uuid, text, integer, real) is
    'Búsqueda vectorial del catálogo de UN proyecto BRE. La llama n8n (Postgres directo, auth.role() NULL) en cada mensaje del bot. El filtro por project_id dentro del cuerpo definer es la frontera entre inquilinos.';
