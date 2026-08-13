-- Cola propia para la ingesta del catálogo (RAG).
--
-- Cola NUEVA y no un discriminador sobre `bre_scrape_jobs` a propósito: un job
-- de ingesta no debe competir por visibilidad con un scrape ni heredar su
-- timeout. Un scrape tarda minutos rastreando webs; una ingesta puede tardar
-- mucho más troceando y embebiendo 50 MB de documentos, y si compartieran cola
-- un lote grande dejaría sin atender los scrapes del onboarding de otros
-- negocios (o al revés, el mensaje volvería a la cola a medio indexar).
--
-- Mismos envoltorios que 20260612163904 para `bre_scrape_jobs`: `pgmq` no está
-- expuesto por PostgREST, así que se accede por funciones de `public`.

do $$
begin
    if not exists (select 1 from pgmq.meta where queue_name = 'bre_catalog_jobs') then
        perform pgmq.create('bre_catalog_jobs');
    end if;
end;
$$;

-- El grant sobre "todas las tablas de pgmq" de 20260612163904 corrió ANTES de
-- que existiera esta cola, así que su tabla necesita el grant explícito — es
-- exactamente el fallo que 20260703160000 tuvo que arreglar para la otra cola.
grant select, insert, update, delete on pgmq.q_bre_catalog_jobs to service_role;
grant select, insert, update, delete on pgmq.a_bre_catalog_jobs to service_role;

create or replace function public.bre_enqueue_catalog_job(message jsonb)
returns bigint
language sql
set search_path = ''
as $$
    select pgmq.send('bre_catalog_jobs', message);
$$;

create or replace function public.bre_read_catalog_jobs(
    visibility_timeout integer default 1800,
    quantity integer default 1
)
returns table (
    msg_id bigint,
    read_ct integer,
    enqueued_at timestamptz,
    vt timestamptz,
    message jsonb,
    headers jsonb
)
language sql
set search_path = ''
as $$
    select * from pgmq.read('bre_catalog_jobs', visibility_timeout, quantity);
$$;

create or replace function public.bre_archive_catalog_job(message_id bigint)
returns boolean
language sql
set search_path = ''
as $$
    select pgmq.archive('bre_catalog_jobs', message_id);
$$;

revoke all on function public.bre_enqueue_catalog_job(jsonb) from public, anon, authenticated;
revoke all on function public.bre_read_catalog_jobs(integer, integer) from public, anon, authenticated;
revoke all on function public.bre_archive_catalog_job(bigint) from public, anon, authenticated;

grant execute on function public.bre_enqueue_catalog_job(jsonb) to service_role;
grant execute on function public.bre_read_catalog_jobs(integer, integer) to service_role;
grant execute on function public.bre_archive_catalog_job(bigint) to service_role;
