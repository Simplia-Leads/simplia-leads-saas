-- No reescribir la copia de Chatwoot cuando nada cambió (incidente 2026-12-01,
-- docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
--
-- Por qué: el cron `reconcile-chatwoot-inventory` (cada 5 min, `chatwoot-sync` en modo full) hace upsert de TODAS las
-- conversaciones y contactos de TODOS los negocios con `updated_at = now()`, aunque no haya pasado nada. Comprobado el
-- 2026-12-01 en Test 3: las 79 filas se reescribieron a las 03:03 y a las 03:12 con la fila idéntica salvo
-- `updated_at` (misma huella md5 de `to_jsonb(fila) - 'updated_at'`). Cada fila reescrita es:
--   * un evento de tiempo real para cada pestaña suscrita, que se refrescaba;
--   * escritura en el WAL que Realtime tiene que leer (esa lectura llegó a 13 s con la base saturada);
--   * una tupla muerta más (la tabla se hincha y el autovacuum trabaja de más).
--
-- Qué hace: un disparador BEFORE UPDATE, el último en correr (`zz_…`), devuelve NULL si la fila nueva es igual a la
-- vieja sin contar `updated_at`. Postgres entonces no escribe nada: ni WAL, ni evento, ni tupla muerta. Vale para
-- quien escriba (chatwoot-sync, chatwoot-label-webhook, chatwoot-repair-conversations) y también dentro de un
-- `insert … on conflict do update`. Un cambio real (etiqueta, atributo, último mensaje, estado) cambia otra columna y
-- se escribe como siempre, con su `updated_at` nuevo.
--
-- Nadie depende de que `updated_at` avance sin cambios: la reconciliación lleva su propio estado en
-- `cw.conversation_inventory_state`, y ninguna función de frescura lee `conversations_current_v2.updated_at`
-- (revisado en pg_proc el 2026-12-01).
--
-- Además: índice (organization_id, updated_at) para el refresco incremental del dashboard, que ahora pide solo «lo que
-- cambió desde el último `updated_at` visto» (src/context/DashboardDataContext.tsx).
--
-- Revertir: drop trigger zz_skip_noop_update on cw.conversations_current_v2;
--           drop trigger zz_skip_noop_update on cw.contacts_current_v2;

create or replace function cw.skip_noop_snapshot_update()
returns trigger
language plpgsql
set search_path = cw, public
as $$
begin
    if (to_jsonb(new) - 'updated_at') = (to_jsonb(old) - 'updated_at') then
        return null;
    end if;
    return new;
end;
$$;

comment on function cw.skip_noop_snapshot_update() is
    'Descarta un UPDATE que no cambia nada salvo updated_at: sin WAL, sin evento de tiempo real, sin tupla muerta. Incidente 2026-12-01.';

drop trigger if exists zz_skip_noop_update on cw.conversations_current_v2;
create trigger zz_skip_noop_update
    before update on cw.conversations_current_v2
    for each row execute function cw.skip_noop_snapshot_update();

drop trigger if exists zz_skip_noop_update on cw.contacts_current_v2;
create trigger zz_skip_noop_update
    before update on cw.contacts_current_v2
    for each row execute function cw.skip_noop_snapshot_update();

create index if not exists conversations_current_v2_updated_idx
    on cw.conversations_current_v2 (organization_id, updated_at desc);
