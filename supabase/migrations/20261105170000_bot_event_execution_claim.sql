-- Un reintento de la cola durable no procesa dos veces el mismo mensaje.
--
-- La cola da 15 segundos a n8n para aceptar un evento. Bajo carga, n8n lo recibe y tarda más en contestar: la cola lo
-- da por fallido, lo reintenta y el mismo mensaje corre dos veces. El cliente recibe dos respuestas, y la segunda parece
-- la respuesta a lo que escribió después (QA por el chat del 2026-11-05, Test 100, conversación 26).
--
-- La cola no puede saber si n8n recibió el evento, así que quien lo decide es n8n al empezar: la primera ejecución de una
-- entrega la marca y las demás terminan sin responder.
alter table public.bot_event_deliveries
    add column if not exists execution_claimed_at timestamptz;

comment on column public.bot_event_deliveries.execution_claimed_at is
    'Cuándo empezó n8n a procesar esta entrega. Lo escribe claim_bot_event_execution: si ya tiene valor, un reintento no se procesa.';

-- Sin identificador de entrega (webhook directo) o con una entrega que no existe, no hay nada que proteger: el mensaje pasa.
create or replace function public.claim_bot_event_execution(p_delivery_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id uuid;
    v_claimed integer;
begin
    if p_delivery_id is null
        or p_delivery_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return true;
    end if;
    v_id := p_delivery_id::uuid;

    update public.bot_event_deliveries
    set execution_claimed_at = now()
    where id = v_id and execution_claimed_at is null;
    get diagnostics v_claimed = row_count;
    if v_claimed = 1 then
        return true;
    end if;

    return not exists (select 1 from public.bot_event_deliveries where id = v_id);
end;
$$;

revoke all on function public.claim_bot_event_execution(text) from public, anon, authenticated;
grant execute on function public.claim_bot_event_execution(text) to service_role;
