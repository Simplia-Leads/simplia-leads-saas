-- Soporte Fase 2 (SL-PMO-009 C02/C03/C04/C10): el ticket deja de ser un
-- registro que solo ve /admin — el cliente podrá listar sus solicitudes, ver
-- el hilo público, responder y reabrir. Esta migración solo agrega columnas y
-- un flag apagado; ningún comportamiento cambia hasta que support-api (deploy
-- separado) las use.

-- 1. Reglas de pausa del SLA: el reloj se detiene mientras el ticket espera
--    al cliente (status = 'waiting_customer') y se retoma cuando responde.
alter table public.support_tickets
    add column if not exists paused_at timestamptz,
    add column if not exists paused_business_minutes integer not null default 0
        check (paused_business_minutes >= 0),
    add column if not exists customer_reminder_sent_at timestamptz,
    add column if not exists last_customer_reply_at timestamptz,
    add column if not exists auto_closed_at timestamptz,
    add column if not exists reopened_count integer not null default 0
        check (reopened_count >= 0),
    add column if not exists closure_reason text
        check (closure_reason is null or closure_reason in (
            'resolved', 'auto_closed_no_reply', 'customer_confirmed', 'duplicate', 'out_of_scope'
        ));

create index if not exists support_tickets_waiting_customer_idx
    on public.support_tickets (paused_at)
    where status = 'waiting_customer' and closed_at is null;

-- 2. Un adjunto solo es visible para el cliente cuando lo subió el cliente o
--    cuando el agente lo adjuntó explícitamente a una respuesta pública.
--    Evidencia interna (capturas que Simplia adjunta a una nota) nunca debe
--    quedar alcanzable por get_my_attachment_url.
alter table public.support_ticket_attachments
    add column if not exists visible_to_customer boolean not null default false;

-- 3. Nuevos tipos de actualización para el hilo público: la respuesta del
--    cliente, la respuesta del agente, el recordatorio automático y el cierre
--    administrativo por falta de respuesta.
do $$
declare
    constraint_name text;
begin
    select conname into constraint_name
    from pg_constraint
    where conrelid = 'public.support_ticket_updates'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%update_type%';

    if constraint_name is not null then
        execute format('alter table public.support_ticket_updates drop constraint %I', constraint_name);
    end if;
end $$;

alter table public.support_ticket_updates
    add constraint support_ticket_updates_update_type_check
    check (update_type in (
        'created', 'note', 'status_change', 'assignment', 'priority_change',
        'resolution', 'attachment', 'customer_reply', 'agent_reply', 'reminder', 'auto_close'
    ));

-- 4. Kill-switch del barrido automático de SLA (recordatorio a 2 días
--    hábiles sin respuesta, cierre administrativo a 5). Se despliega
--    apagado; se enciende manualmente tras una corrida en dry-run limpia.
insert into public.billing_settings (key, value, is_public)
values ('support_sla_automation', '{"enabled": false}'::jsonb, false)
on conflict (key) do nothing;
