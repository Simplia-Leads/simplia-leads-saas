-- «Ofrecer contacto con un asesor sin agendar» (Plan 6, parte D, 2026-11-18).
--
-- Pedido de Jorge (PRODESEG, punto 4): un cliente que solo quiere la cotización no debe quedar
-- atrapado en la reunión. Cada negocio decide, en citas o reuniones, si el asistente ofrece que un
-- asesor lo contacte sin agendar. Si el cliente acepta, se deriva como si hubiera pedido una persona
-- (`human_request`): el equipo recibe el aviso y cuenta como SQL (`handoffLabels`).
--
-- Mismo lugar que «Pedir los datos en dos mensajes» (20261118130000): bre.qualifying_config existe
-- para todos los proyectos y viaja en qualifying_tree_snapshot.config hasta cada solicitud.
-- `offer_contact_moment`: 'booking' = al pasar a los horarios; 'data' = al pedir los datos.

alter table bre.qualifying_config
    add column if not exists offer_contact_enabled boolean not null default false,
    add column if not exists offer_contact_text text,
    add column if not exists offer_contact_moment text not null default 'booking';

alter table bre.qualifying_config
    drop constraint if exists qualifying_config_offer_contact_text_check,
    add constraint qualifying_config_offer_contact_text_check
        check (offer_contact_text is null or char_length(offer_contact_text) between 1 and 200),
    drop constraint if exists qualifying_config_offer_contact_moment_check,
    add constraint qualifying_config_offer_contact_moment_check
        check (offer_contact_moment in ('booking', 'data'));

comment on column bre.qualifying_config.offer_contact_enabled is
    'Ofrece que un asesor contacte al cliente sin agendar; aceptar deriva como human_request.';
comment on column bre.qualifying_config.offer_contact_text is
    'Texto de la oferta. NULL = «Si prefiere que un asesor le contacte sin agendar, dígamelo.»';
comment on column bre.qualifying_config.offer_contact_moment is
    'Cuándo se ofrece, una vez por solicitud: booking (al mostrar los horarios) o data (al pedir los datos).';
