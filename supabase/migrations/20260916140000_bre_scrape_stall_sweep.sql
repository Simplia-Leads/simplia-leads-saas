-- Red de seguridad para corridas de scraping BRE atascadas (2026-09-16).
--
-- Contexto: el 16-sep-2026 el onboarding de "Test 4 / Prodeseg" quedó 12+
-- minutos con bre.scrape_runs en 'processing' porque scrape_instagram()
-- (workers/onboarding-bre/app/social.py) usaba instaloader sin ningún
-- timeout propio: ante un 429 de Instagram, instaloader duerme
-- internamente (RateController.handle_429, instaloadercontext.py) sin
-- lanzar ninguna excepción mientras tanto, así que el job nunca reportaba
-- avance ni error. Ese caso puntual se corrigió en el worker
-- (sleep=False, max_connection_attempts=1, request_timeout=20 — ver ese
-- archivo), pero eso solo cubre ESA causa: un contenedor que muere por
-- OOM, pierde red, o al que Cloud Run mata por timeout deja exactamente la
-- misma fila colgada en 'processing' para siempre, porque nada vuelve a
-- tocarla — hasta este barrido, la única forma de destrabarla era una
-- intervención manual por SQL (como se hizo para Prodeseg, ver
-- bre.audit_logs action='scrape_manually_recovered'). Mismo patrón "dead
-- man's switch" que expire_stale_approval_requests/claim_due_followups:
-- nunca confiar en que el proceso que falló avise que falló.
--
-- Umbral de 30 minutos: coincide con el visibility_timeout con el que
-- start_scrape/retry_source encolan el mensaje (bre_enqueue_scrape_job,
-- onboarding-bre-api/index.ts), y da margen sobrado al peor caso legítimo
-- (crawl_website corre en un subproceso con timeout de 900s = 15 min sin
-- reportar avance intermedio hasta que termina).

create or replace function public.expire_stale_bre_scrape_runs()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    stale_run record;
    expired_count integer := 0;
    touched_source_ids uuid[];
    archived_msg record;
begin
    for stale_run in
        select id, project_id
        from bre.scrape_runs
        where status in ('queued', 'processing')
          and updated_at < now() - interval '30 minutes'
    loop
        -- Cierra las fuentes de esta corrida que se quedaron sin terminar,
        -- y recuerda cuáles para reflejar lo mismo en bre.sources.
        with updated as (
            update bre.scrape_source_runs
            set status = 'failed',
                error_code = 'worker_stalled',
                error_message = 'El worker no reportó avance en más de 30 minutos (posible caída/timeout del contenedor). Cerrado automáticamente, puedes reintentar.',
                finished_at = now()
            where run_id = stale_run.id
              and status in ('queued', 'processing')
            returning source_id
        )
        select array_agg(source_id) into touched_source_ids from updated;

        if touched_source_ids is not null then
            update bre.sources
            set status = 'failed',
                error_code = 'worker_stalled',
                error_message = 'El worker no reportó avance en más de 30 minutos (posible caída/timeout del contenedor). Cerrado automáticamente, puedes reintentar.',
                last_scraped_at = now()
            where id = any(touched_source_ids)
              and project_id = stale_run.project_id;
        end if;

        -- Cierra la corrida: 'partial' si algo sí se completó (p. ej. el
        -- sitio web), 'failed' si nada quedó en estado terminal exitoso.
        update bre.scrape_runs r
        set status = case
                when exists (
                    select 1 from bre.scrape_source_runs
                    where run_id = r.id and status in ('completed', 'partial')
                ) then 'partial'
                else 'failed'
            end,
            sources_completed = (
                select count(*) from bre.scrape_source_runs
                where run_id = r.id and status = 'completed'
            ),
            finished_at = now()
        where r.id = stale_run.id;

        -- Refleja el estado real en el proyecto para que "Reintentar" en
        -- Fuentes vuelva a estar disponible (start_scrape/retry_source
        -- bloquean mientras exista una corrida activa en queued/processing).
        update bre.projects
        set status = 'sources_ready',
            current_step = 'processing'
        where id = stale_run.project_id
          and status = 'scraping';

        insert into bre.audit_logs (project_id, actor_type, action, entity_type, entity_id, payload)
        values (
            stale_run.project_id,
            'system',
            'scrape_stalled_expired',
            'scrape_run',
            stale_run.id,
            jsonb_build_object('reason', 'No worker progress for 30+ minutes; auto-closed by expire_stale_bre_scrape_runs sweep.')
        );

        -- Libera el mensaje de la cola para que un worker que reviva tarde
        -- no reprocese (y potencialmente duplique) una corrida ya cerrada.
        for archived_msg in
            select msg_id from pgmq.q_bre_scrape_jobs
            where (message ->> 'runId') = stale_run.id::text
        loop
            perform pgmq.archive('bre_scrape_jobs', archived_msg.msg_id);
        end loop;

        expired_count := expired_count + 1;
    end loop;

    perform public.record_cron_heartbeat('bre-scrape-stall-sweep', 15, true, null, jsonb_build_object('expired_count', expired_count));
    return expired_count;
exception when others then
    perform public.record_cron_heartbeat('bre-scrape-stall-sweep', 15, false, sqlerrm, null);
    raise;
end;
$function$;

comment on function public.expire_stale_bre_scrape_runs() is
    'Cierra automáticamente corridas de bre.scrape_runs atascadas en queued/processing por más de 30 minutos sin avance (worker caído/matado sin avisar), dejando el proyecto en sources_ready para poder reintentar. Ver CLAUDE.md (bullet "onboarding BRE worker") y el incidente de Test 4/Prodeseg del 2026-09-16.';

revoke all on function public.expire_stale_bre_scrape_runs() from public, anon, authenticated;
grant execute on function public.expire_stale_bre_scrape_runs() to service_role;

select cron.schedule(
    'bre-scrape-stall-sweep',
    '*/15 * * * *',
    $$select public.expire_stale_bre_scrape_runs();$$
);
