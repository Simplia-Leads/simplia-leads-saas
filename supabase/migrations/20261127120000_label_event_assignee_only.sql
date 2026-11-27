-- Corrección de 20261127100000: el actor NO va en el evento de etiqueta.
--
-- Al probar el trigger apareció el motivo: **`authenticated` solo tiene SELECT** sobre
-- `cw.conversation_label_events_v2` (el `grant` del bucle de 20260820130000 es solo de lectura), así
-- que el navegador nunca ha podido insertar ahí. Comprobado en producción: de 665 filas, **cero**
-- tienen `event_source = 'dashboard'` — son 519 del webhook, 136 del sync y 10 del reparador, todas
-- escritas con `service_role`.
--
-- O sea que `LabelEventClient.recordConversationLabelChange()` falla con «permission denied» en cada
-- llamada desde el dashboard, y nadie lo notó porque el error se traga con un `console.error`
-- (`useLeadWorkflowUpdate.ts:120-122`) y porque el webhook de Chatwoot escribe el mismo evento un
-- instante después. Es exactamente la trampa que avisa CLAUDE.md: una política RLS sin su `grant` es
-- letra muerta.
--
-- Por eso `actor_user_id` aquí sería SIEMPRE nulo: quien escribe es un proceso automático que no sabe
-- quién hizo clic. Y no se arregla dándole INSERT al navegador —eso abriría un camino falsificable,
-- porque el cliente elegiría el valor— sino registrando la acción en el servidor, en `chatwoot-proxy`,
-- que es por donde pasan el cambio de etiqueta y el checkbox de seguimiento manual y que sí conoce al
-- usuario del JWT. Va a `public.organization_action_log`, que ya tiene `actor_user_id`, es de solo
-- inserción por grants y ya se muestra en Ajustes → Actividad.
--
-- Lo que SÍ se conserva de esa migración es `assigned_user_id_at_event`: el webhook no sabe quién
-- actuó, pero la base sí sabe de quién era el lead, y congelarlo en el evento responde la otra mitad
-- de la pregunta («era de Paolo»).
drop index if exists cw.conversation_label_events_v2_actor_idx;
alter table cw.conversation_label_events_v2 drop column if exists actor_user_id;

create or replace function cw.stamp_label_event_actor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- De quién era el lead en este instante. `lead_assignments` es única por
    -- (organization_id, conversation_id), así que es una sola lectura por índice.
    -- Se congela porque la asignación puede cambiar después y entonces el registro contaría otra
    -- historia.
    if new.assigned_user_id_at_event is null then
        select a.assigned_user_id into new.assigned_user_id_at_event
        from public.lead_assignments a
        where a.organization_id = new.organization_id
          and a.conversation_id = new.chatwoot_conversation_id::text;
    end if;

    return new;
end;
$$;

create index if not exists conversation_label_events_v2_assignee_idx
    on cw.conversation_label_events_v2 (organization_id, assigned_user_id_at_event, occurred_at desc);
