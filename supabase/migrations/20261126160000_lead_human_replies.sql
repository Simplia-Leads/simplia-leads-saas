-- Quién respondió a un lead, y cuándo.
--
-- Por qué hace falta una tabla nueva: NO se puede deducir de los mensajes. Todas las respuestas
-- salen con el único token de Chatwoot del negocio (`chatwoot-proxy` resuelve
-- `get_organization_secret(org,'chatwoot_api_token')` y nunca reenvía la identidad de quien pulsó
-- enviar), así que en `cw.messages_v2` los salientes públicos traen `sender_type` NULL y un solo
-- `sender_id` distinto por negocio: el asistente, las campañas y cada asesor son indistinguibles.
-- Comprobado en producción el 2026-11-26 (Prodeseg: 60 salientes, un remitente).
--
-- Tampoco sirve descontar lo que dijo el asistente cruzando con `public.n8n_chat_histories`: de 27
-- salientes posteriores a una derivación en Prodeseg Test, ese cruce solo identifica 5. Los otros 22
-- son líneas de plantilla que n8n pega directamente («Ya le avisé a nuestro equipo…»), que nunca
-- entran al historial del modelo.
--
-- Sin este registro, «el primer saliente después de derivar» da una mediana de 1,5 min, que es el
-- asistente hablando, no una persona. Una métrica de tiempo humano sobre eso mentiría.
--
-- Límite conocido, documentado en la UI: solo registra lo enviado DESDE LA APP. Una respuesta escrita
-- directamente en Chatwoot no pasa por aquí, y no hay historial anterior a esta migración.
create table if not exists public.lead_human_replies (
    id bigint generated always as identity primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    -- text, no bigint: igual que `lead_assignments.conversation_id`, para poder cruzarlas sin casts
    -- en los dos sentidos. Contra `cw.*` se castea a bigint, como ya hace `leads_to_attend`.
    conversation_id text not null,
    user_id uuid references auth.users(id) on delete set null,
    replied_at timestamptz not null default now(),
    chatwoot_message_id bigint,
    created_at timestamptz not null default now()
);

-- El acceso típico es «la primera respuesta humana de esta conversación».
create index if not exists lead_human_replies_conversation_idx
    on public.lead_human_replies (organization_id, conversation_id, replied_at);
-- Y «todo lo que respondió esta persona en el período», para la vista por asesor.
create index if not exists lead_human_replies_user_idx
    on public.lead_human_replies (organization_id, user_id, replied_at);

alter table public.lead_human_replies enable row level security;

-- Mismo alcance que `lead_assignments`: un asesor ve lo suyo; dueño, company_admin y project_admin
-- ven todo el negocio, que es lo que necesita la vista por asesor.
drop policy if exists lead_human_replies_scoped_read on public.lead_human_replies;
create policy lead_human_replies_scoped_read
on public.lead_human_replies
for select to authenticated
using (
    user_id = auth.uid()
    or public.has_organization_role(
        organization_id,
        array['company_owner', 'company_admin', 'project_admin']::public.app_role[]
    )
);

-- Solo lo escribe el servidor: es evidencia de desempeño de personas. Si un asesor pudiera insertar,
-- podría fabricarse tiempos de respuesta.
revoke all on public.lead_human_replies from anon, authenticated;
grant select on public.lead_human_replies to authenticated;
grant all on public.lead_human_replies to service_role;

comment on table public.lead_human_replies is
    'Respuestas humanas enviadas desde la app (chatwoot-proxy). Alimenta el tiempo de respuesta por asesor; los mensajes de Chatwoot no distinguen quién respondió.';
