-- Catálogo de productos/servicios por negocio + base de conocimiento vectorial (RAG).
--
-- Por qué existe: hasta ahora el bot solo sabía lo que cupiera en
-- `compiled_prompt`. Un negocio con catálogo real (concesionaria, banco,
-- distribuidora) no tenía dónde poner sus productos, y meterlos en el prompt lo
-- vuelve caro y poco fiable. El paso "Productos y servicios" del onboarding
-- guarda fichas estructuradas y documentos; los documentos se parsean, trocean y
-- embeben aquí, y n8n los consulta en cada mensaje vía
-- `public.bre_search_catalog` (migración 20260813170000).
--
-- Reparto: el PROMPT lleva solo un índice corto (nombres/categorías, tope 800
-- tokens) para que el bot siempre sepa QUÉ vende; el detalle (precios, fichas,
-- condiciones) llega por RAG.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Fichas estructuradas que escribe el negocio a mano
-- ---------------------------------------------------------------------------
create table if not exists bre.catalog_items (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    display_order integer not null default 0,
    name text not null check (char_length(trim(name)) between 2 and 120),
    kind text not null check (kind in ('producto', 'servicio')),
    category text check (category is null or char_length(trim(category)) <= 80),
    description text check (description is null or char_length(description) <= 2000),
    price_amount numeric(14, 2),
    price_amount_max numeric(14, 2),
    price_currency text check (price_currency is null or char_length(price_currency) between 3 and 3),
    price_note text check (price_note is null or char_length(price_note) <= 80),
    attributes jsonb not null default '{}'::jsonb,
    is_active boolean not null default true,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    -- Un rango sin extremo inferior no significa nada; "hasta X" se expresa con price_note.
    constraint catalog_items_price_range_needs_min
        check (price_amount_max is null or price_amount is not null),
    constraint catalog_items_price_range_ordered
        check (price_amount_max is null or price_amount_max >= price_amount)
);

create index if not exists catalog_items_project_idx on bre.catalog_items(project_id, display_order);

-- ---------------------------------------------------------------------------
-- Corridas de ingesta
-- ---------------------------------------------------------------------------
-- `trigger_source` es lo que decide EN SERVIDOR qué clave de OpenAI paga la
-- ingesta, sin confiar en nada que venga del cliente:
--   onboarding -> OPENAI_API_KEY global de Simplia (igual que el resto del onboarding)
--   settings   -> openai_api_key_app de la organización
-- La consulta en runtime es otra cosa: la paga el negocio con openai_api_key_bot.
create table if not exists bre.catalog_ingestion_runs (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    trigger_source text not null check (trigger_source in ('onboarding', 'settings')),
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'completed', 'partial', 'failed')),
    documents_total integer not null default 0,
    documents_completed integer not null default 0,
    chunks_indexed integer not null default 0,
    idempotency_key text,
    error_summary jsonb not null default '[]'::jsonb,
    started_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz not null default now(),
    unique (project_id, idempotency_key)
);

create index if not exists catalog_ingestion_runs_project_idx
    on bre.catalog_ingestion_runs(project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Documentos subidos por el negocio
-- ---------------------------------------------------------------------------
create table if not exists bre.catalog_documents (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    storage_bucket text not null default 'bre-catalog',
    storage_path text not null,
    file_name text not null,
    content_type text not null,
    size_bytes bigint not null check (size_bytes > 0),
    checksum text,
    status text not null default 'uploaded'
        check (status in ('uploaded', 'queued', 'processing', 'indexed', 'partial', 'failed', 'skipped')),
    page_count integer,
    chunk_count integer not null default 0,
    error_code text,
    error_message text,
    ingestion_run_id uuid references bre.catalog_ingestion_runs(id) on delete set null,
    uploaded_by uuid references auth.users(id) on delete set null,
    indexed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (project_id, storage_path)
);

-- Deduplica el mismo archivo subido dos veces (sha256 del contenido).
create unique index if not exists catalog_documents_checksum_idx
    on bre.catalog_documents(project_id, checksum)
    where checksum is not null;

create index if not exists catalog_documents_project_idx on bre.catalog_documents(project_id, created_at desc);
create index if not exists catalog_documents_pending_idx on bre.catalog_documents(status) where status in ('uploaded', 'queued', 'processing');

-- ---------------------------------------------------------------------------
-- Fragmentos embebidos
-- ---------------------------------------------------------------------------
create table if not exists bre.catalog_chunks (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    document_id uuid references bre.catalog_documents(id) on delete cascade,
    catalog_item_id uuid references bre.catalog_items(id) on delete cascade,
    source_kind text not null check (source_kind in ('document', 'catalog_item')),
    chunk_index integer not null default 0,
    heading text,
    content text not null check (char_length(trim(content)) > 0),
    content_hash text not null,
    char_count integer not null default 0,
    page_from integer,
    page_to integer,
    embedding extensions.vector(1536),
    embedding_model text not null default 'text-embedding-3-small',
    created_at timestamptz not null default now(),
    -- Un fragmento viene de un documento O de una ficha, nunca de ambos ni de ninguno.
    constraint catalog_chunks_single_source
        check ((document_id is not null) <> (catalog_item_id is not null)),
    -- Deduplica cabeceras/pies repetidos en documentos de cientos de páginas.
    unique (project_id, content_hash)
);

create index if not exists catalog_chunks_project_idx on bre.catalog_chunks(project_id);
create index if not exists catalog_chunks_document_idx on bre.catalog_chunks(document_id);
create index if not exists catalog_chunks_item_idx on bre.catalog_chunks(catalog_item_id);

-- ¿Por qué NO hay índice vectorial (ivfflat/hnsw)? A propósito, y conviene leerlo
-- antes de "optimizarlo".
--
-- Toda consulta lleva obligatoriamente `where project_id = $1`. Los índices ANN
-- de pgvector POST-filtran: el índice devuelve los `ef_search`/`probes` vecinos
-- más cercanos del conjunto GLOBAL y solo después se aplica el filtro por
-- proyecto. Un negocio cuyos fragmentos no entren en ese top-N global recibiría
-- CERO filas: un colapso de recall silencioso y dependiente del inquilino, que
-- además es casi imposible de detectar en pruebas (con un solo proyecto en la
-- base, el índice siempre acierta).
--
-- Con el tope de 6000 fragmentos por proyecto (billing_settings.bre_catalog_limits)
-- el KNN exacto recorre ~6000 x 1536 floats, unos 10-25 ms, despreciable frente a
-- los 2-4 s que el turno del bot ya gasta en OpenAI.
--
-- Si algún día un p95 medido lo justifica, la solución NO es un índice global:
-- es un HNSW parcial o particionado por inquilino.
comment on table bre.catalog_chunks is
    'Fragmentos embebidos del catálogo. Sin índice vectorial a propósito: los índices ANN post-filtran y romperían el aislamiento por proyecto (ver comentario en la migración 20260813120000).';

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
drop trigger if exists bre_catalog_items_updated_at on bre.catalog_items;
create trigger bre_catalog_items_updated_at before update on bre.catalog_items
for each row execute function bre.set_updated_at();

drop trigger if exists bre_catalog_documents_updated_at on bre.catalog_documents;
create trigger bre_catalog_documents_updated_at before update on bre.catalog_documents
for each row execute function bre.set_updated_at();

-- ---------------------------------------------------------------------------
-- Aislamiento: RLS activo y CERO políticas.
-- ---------------------------------------------------------------------------
-- El navegador no alcanza estas tablas en absoluto: `anon`/`authenticated` no
-- tienen grant ni política. Los únicos lectores son (a) las Edge Functions con
-- `service_role`, que siempre filtran por un `project_id` obtenido de
-- `assertProjectAccess()`, y (b) n8n, que solo puede llamar a
-- `public.bre_search_catalog` y nunca a las tablas.
alter table bre.catalog_items enable row level security;
alter table bre.catalog_documents enable row level security;
alter table bre.catalog_ingestion_runs enable row level security;
alter table bre.catalog_chunks enable row level security;

revoke all on bre.catalog_items from public, anon, authenticated;
revoke all on bre.catalog_documents from public, anon, authenticated;
revoke all on bre.catalog_ingestion_runs from public, anon, authenticated;
revoke all on bre.catalog_chunks from public, anon, authenticated;

grant all on bre.catalog_items to service_role;
grant all on bre.catalog_documents to service_role;
grant all on bre.catalog_ingestion_runs to service_role;
grant all on bre.catalog_chunks to service_role;

-- ---------------------------------------------------------------------------
-- Bucket privado de documentos
-- ---------------------------------------------------------------------------
-- Techo de 25 MB (el límite real por archivo son 20 MB y vive en
-- billing_settings.bre_catalog_limits, para poder subirlo sin migración; la Edge
-- Function es la autoridad). Sin políticas de Storage: el navegador solo recibe
-- una URL firmada de subida para UN objeto, emitida tras `assertProjectAccess`.
--
-- Deliberadamente NO se admite `application/octet-stream`: los navegadores
-- reportan `.md` con content-type vacío, así que el cliente manda el
-- `contentType` explícito y la Edge Function valida el par (extensión, mime).
-- Admitir octet-stream convertiría la lista en decorativa.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'bre-catalog',
    'bre-catalog',
    false,
    26214400,
    array[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv',
        'text/plain',
        'text/markdown'
    ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
