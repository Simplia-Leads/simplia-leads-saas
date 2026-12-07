-- Un mensaje de cliente que n8n aceptó y nunca ejecutó se vuelve a entregar (2026-12-07).
--
-- Origen: el sábado 2026-12-05 a las 12:32 UTC y el 2026-12-07 a las 00:02 UTC, n8n perdió por ~2 minutos la conexión
-- con su propia base de datos (la del servidor de Vultr, no la de Supabase). La cola interna de n8n (Bull) descartó el
-- trabajo antes de ejecutar un solo nodo: «timeout exceeded when trying to connect», sin nodo, en `Follow-up Campaigns
-- SaaS` y en el recordatorio del proyecto interno. Esos dos flujos corren cada 5 minutos y se recuperan solos.
--
-- El asistente no: el webhook de n8n responde «recibido» al recibir (`onReceived`), la cola durable marca el evento
-- `delivered`, y si la ejecución muere antes de empezar nadie lo vuelve a intentar. El cliente se queda sin respuesta y
-- sin la disculpa de ASSISTANT_FAILURE_NOTICE, porque ningún nodo corrió. En 30 días no pasó (101 de 101 entregas
-- tienen su marca), pero la causa ya ocurrió dos veces en dos días.
--
-- Qué se reentrega, y por qué es seguro:
--   · `execution_claimed_at` nulo: BOT_DELIVERY_CLAIM, a ~3 s de empezar, nunca corrió.
--   · Nadie respondió en esa conversación desde la entrega (`cw.messages_v2`, mensaje saliente). Hace falta además de lo
--     anterior porque BOT_DELIVERY_CLAIM sigue aunque falle (`continueRegularOutput`, `first_time !== false`): un
--     reclamo fallido deja la marca nula con el mensaje respondido. También cubre a un mensaje posterior que ya se
--     contestó, o a la disculpa de ASSISTANT_FAILURE_NOTICE.
--   · Más de 6 minutos desde la entrega: la espera del asistente (`response_wait_seconds`, hoy 90 s) más el proceso,
--     con margen para un n8n lento. Si igual llegara a correr dos veces, la marca deja pasar a una sola.
--   · Menos de 45 minutos desde que llegó, y 3 reentregas como máximo (`attempts < 4`): una respuesta tardía sirve, una
--     de horas después no, y un negocio con la suscripción bloqueada (corta antes de la marca) no se repite sin fin.
-- La reentrega deja rastro en `last_error`, que el worker conserva al entregar (`_shared/bot-event-delivery.ts`).

create index if not exists bot_event_deliveries_unstarted_idx
    on public.bot_event_deliveries (delivered_at)
    where status = 'delivered' and execution_claimed_at is null;

create or replace function public.claim_bot_event_deliveries(
    p_delivery_id uuid default null,
    p_limit integer default 10
)
returns setof public.bot_event_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    return query
    with due as (
        select d.id, d.status as previous_status
        from public.bot_event_deliveries d
        join public.organization_chatwoot_accounts oca
          on oca.organization_id = d.organization_id
         and oca.bot_delivery_mode = 'durable'
        where (p_delivery_id is null or d.id = p_delivery_id)
          and (
              (d.status = 'pending' and d.next_attempt_at <= now())
              or (d.status = 'processing' and d.lease_until < now())
              or (
                  d.status = 'delivered'
                  and d.execution_claimed_at is null
                  and d.delivered_at < now() - interval '6 minutes'
                  and d.created_at > now() - interval '45 minutes'
                  and d.attempts < 4
                  and d.chatwoot_conversation_id is not null
                  and not exists (
                      select 1
                      from cw.messages_v2 m
                      where m.organization_id = d.organization_id
                        and m.chatwoot_conversation_id = d.chatwoot_conversation_id
                        and m.message_direction = 'outgoing'
                        and m.created_at_chatwoot > d.delivered_at
                  )
              )
          )
        order by d.created_at
        limit greatest(1, least(p_limit, 25))
        for update of d skip locked
    )
    update public.bot_event_deliveries d
       set status = 'processing',
           attempts = d.attempts + 1,
           lease_until = now() + interval '2 minutes',
           last_error = case when due.previous_status = 'delivered'
               then 'Reentregado: n8n aceptó el evento y nunca empezó la ejecución.'
               else null end,
           updated_at = now()
      from due
     where d.id = due.id
    returning d.*;
end;
$$;

revoke all on function public.claim_bot_event_deliveries(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.claim_bot_event_deliveries(uuid, integer)
    to service_role;
