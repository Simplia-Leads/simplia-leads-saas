-- Iguala una base nueva (el entorno de pruebas) con producción, y arregla en producción el archivo `cw.*`.
--
-- La comparación de esquemas del 2026-12-11 (docs/operacion/ENTORNO_DE_PRUEBAS.md §12, «Comparación de esquemas»)
-- encontró que reproducir todas las migraciones NO da la base de producción. Producción tiene cosas que nunca
-- pasaron por un archivo de migración:
--   1. public.n8n_chat_histories con la forma que crea el nodo «Postgres Chat Memory» de n8n (id bigint identity,
--      session_id, message, pipeline_stage, datos del contacto), porque la tabla ya existía cuando corrió el
--      `create table if not exists` de 20260630120000. Una base nueva sacaba la forma uuid de ese archivo, donde n8n
--      no puede escribir (conversation_id/role/content NOT NULL) y el archivo a cw.* falla (id uuid contra bigint).
--   2. public.scheduled_appointments con 11 columnas que agregó n8n o el editor (agency, meeting_link, product,
--      recordatorios, meeting_id, identification, age, city) y sin la `location_name` de 20260630120000.
--   3. public.n8n_lead_payments_sent con RLS: en producción la encendió el disparador de eventos `ensure_rls`
--      (opción «auto-enable RLS» del panel de Supabase), que no existe en una base nueva.
-- Y un fallo de producción que esta comparación sacó a la luz:
--   4. El espejo cw.* del archivo diario (`archive-onboarding-live-data`) no recibió las columnas nuevas de public:
--      - cw.scheduled_appointments no tiene lead_payment_intent_id (20260910130000 solo la puso en public) y su
--        CHECK de estado no acepta 'pending_payment'. Desde entonces el archivo de citas falla en cada corrida
--        (PGRST204, 2922 corridas en 30 días) y su latido decía «éxito».
--      - cw.n8n_followups_sent no tiene status/skip_reason/error_message. Hoy no falla solo porque
--        public.n8n_followups_sent está vacía: la primera fila lo habría roto igual.
--
-- En producción los bloques 1-3 no cambian nada (cada uno se salta si ya está); solo el bloque 4 actúa.
-- Una base nueva sale igual que producción. Lo vigila tests/features/schemaConvergence.test.mjs.

-- 1. public.n8n_chat_histories con la forma de n8n. Solo en una base nueva: producción ya tiene session_id.
do $$
begin
    if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'n8n_chat_histories' and column_name = 'session_id'
    ) then
        return;
    end if;

    -- La política organization_member_access solo depende de organization_id: soltar id no la toca.
    alter table public.n8n_chat_histories drop column id;
    alter table public.n8n_chat_histories add column id bigint generated always as identity primary key;
    alter table public.n8n_chat_histories
        alter column conversation_id drop not null,
        alter column role drop not null,
        alter column content drop not null,
        add column session_id character varying(255),
        add column message jsonb,
        add column pipeline_stage text default 'UNKNOWN',
        add column full_name text,
        add column email text,
        add column phone text,
        add column channel text,
        add column profile_url text;
end
$$;

create index if not exists idx_n8n_chat_histories_session_created
    on public.n8n_chat_histories (session_id, created_at desc);
create index if not exists idx_n8n_chat_histories_stage_session_created
    on public.n8n_chat_histories (pipeline_stage, session_id, created_at desc);

-- 2. public.scheduled_appointments con las columnas de producción.
alter table public.scheduled_appointments
    add column if not exists agency text,
    add column if not exists meeting_link text,
    add column if not exists product text,
    add column if not exists reminder_5h_sent_at timestamptz,
    add column if not exists reminder_5h_status text default 'pending',
    add column if not exists pre_meeting_email_sent_at timestamptz,
    add column if not exists pre_meeting_email_status text default 'pending',
    add column if not exists meeting_id text,
    add column if not exists identification text,
    add column if not exists age integer,
    add column if not exists city text;

-- location_name solo existe en una base nueva (nadie la lee: ni funciones, ni n8n, ni la app).
alter table public.scheduled_appointments drop column if exists location_name;

-- 3. RLS en la tabla que en producción encendió ensure_rls. Sin políticas: solo la toca service_role.
alter table public.n8n_lead_payments_sent enable row level security;

-- 3 bis. El disparador `ensure_rls` de producción (opción del panel de Supabase): enciende la RLS de toda tabla nueva
-- de `public`. Se crea solo si falta, con la misma definición; en producción ya existe y no se toca.
do $$
begin
    if not exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'rls_auto_enable'
    ) then
        execute $fn$
create function public.rls_auto_enable()
 returns event_trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $body$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$body$
$fn$;
        revoke all on function public.rls_auto_enable() from public, anon, authenticated;
        grant execute on function public.rls_auto_enable() to service_role;
    end if;

    if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
        create event trigger ensure_rls on ddl_command_end
            when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
            execute function public.rls_auto_enable();
    end if;
end
$$;

-- 4. El espejo cw.* recibe toda columna de su tabla de public (archive-onboarding-live-data copia `select *`).
--    Sin llaves foráneas: el archivo sobrevive a lo que se borre en vivo.
alter table cw.scheduled_appointments add column if not exists lead_payment_intent_id uuid;

alter table cw.scheduled_appointments drop constraint if exists scheduled_appointments_status_check;
alter table cw.scheduled_appointments add constraint scheduled_appointments_status_check
    check (status = any (array['scheduled', 'cancelled', 'rescheduled', 'completed', 'no_show', 'pending_payment']));

alter table cw.n8n_followups_sent
    add column if not exists status text,
    add column if not exists skip_reason text,
    add column if not exists error_message text;
