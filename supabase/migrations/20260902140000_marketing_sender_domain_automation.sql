-- Automatiza la verificación de remitentes de Marketing contra la API real
-- de Resend, en vez de la casilla manual que existía desde
-- 20260828150000_marketing_schema_foundation.sql.
--
-- Por qué: `is_verified` era una bandera que cualquiera con manage_marketing
-- podía marcar en true sin que nada la comprobara contra Resend — bastaba
-- equivocarse una vez para que TODOS los envíos de esa campaña fallaran
-- (executeCampaignSend y send_test lo usan como puerta dura), o peor, para
-- creer erróneamente que un remitente sin DKIM/SPF reales estaba listo.
-- La UI ahora resuelve esto sola contra `GET /domains` de Resend
-- (dirección en dominio ya verificado ⇒ listo al instante) o, para un
-- dominio nuevo, lo registra por API y — si hay credencial de Cloudflare —
-- crea los 3 registros DNS ella misma. Ver
-- docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md §7.2 para el detalle.

alter table public.mkt_sender_domains
    add column if not exists domain text,
    add column if not exists resend_domain_id text,
    add column if not exists provider_status text not null default 'unchecked'
        check (provider_status in ('unchecked', 'pending_dns', 'verified', 'failed')),
    add column if not exists dns_records jsonb not null default '[]'::jsonb,
    add column if not exists last_checked_at timestamptz,
    add column if not exists updated_at timestamptz not null default now();

comment on column public.mkt_sender_domains.domain is
    'Dominio de from_address (parte tras la @), derivado una vez al crear — nunca se recalcula si from_address cambiara, porque hoy no hay ruta de update para ese campo.';
comment on column public.mkt_sender_domains.resend_domain_id is
    'id del dominio en Resend (`GET/POST /domains`), NULL si el dominio no lo registramos nosotros (p. ej. ya existía verified en Resend antes de este módulo).';
comment on column public.mkt_sender_domains.provider_status is
    'Estado real reportado por Resend la última vez que se consultó. is_verified sigue siendo la puerta de envío (compatibilidad con executeCampaignSend/send_test); provider_status = verified es lo que la deriva automáticamente.';
comment on column public.mkt_sender_domains.dns_records is
    'Snapshot de los registros DNS que Resend exige (type/name/value/record/status), tal como los devuelve la API — para pintarlos con botón de copiar cuando no se pudieron crear solos en Cloudflare.';

-- `is_verified` deja de ser editable a mano salvo para platform_owner (ver
-- MARKETING_ACTION_CAPABILITIES en marketing-api/index.ts): se mantiene como
-- anulación de emergencia si Resend estuviera caído, nunca como el camino
-- normal.

drop trigger if exists update_mkt_sender_domains_updated_at on public.mkt_sender_domains;
create trigger update_mkt_sender_domains_updated_at
    before update on public.mkt_sender_domains
    for each row execute function public.update_updated_at();

create index if not exists mkt_sender_domains_domain_idx on public.mkt_sender_domains (domain);
