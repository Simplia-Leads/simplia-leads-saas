-- «Qué preguntar antes»: sedes dentro de la respuesta (solo citas) y producto relacionado en las salidas que pasan
-- al equipo (2026-12-20, decisión del dueño sobre la nueva definición de SQL calificado).
--
-- Sede: una respuesta puede ser una sede o agencia con nombre, ubicación y horario semanal (la misma forma que
-- bre.agenda_configs.weekly_hours), y Google Maps y referencias opcionales. Con esto desaparece el paso «Tus sedes»
-- en citas: bre.locations pasa a llenarse sola desde las respuestas marcadas (onboarding-bre-api), así el compilador
-- del prompt y los demás lectores no cambian.
--
-- Producto: una salida que pasa al equipo humano puede relacionarse con un producto del catálogo. Se guarda por
-- NOMBRE, no por id: bre.catalog_items se borra y reinserta en cada guardado, así que su id no es estable.
--
-- Ninguna fila existente cambia: todo arranca vacío y apagado, y los CHECK solo miran las columnas nuevas.

-- Un horario semanal válido: al menos un día abierto y, en cada día abierto, HH:MM de inicio menor que el de fin.
-- Va en una función porque un CHECK no admite subconsultas.
create or replace function bre.qualifying_weekly_hours_valid(p_hours jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select case
        when p_hours is null or jsonb_typeof(p_hours) <> 'array' then false
        else
            jsonb_array_length(p_hours) between 1 and 7
            and exists (
                select 1 from jsonb_array_elements(p_hours) as day where day->>'enabled' = 'true'
            )
            and not exists (
                select 1 from jsonb_array_elements(p_hours) as day
                where day->>'enabled' = 'true'
                  and not (
                      coalesce(day->>'startTime', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                      and coalesce(day->>'endTime', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                      and (day->>'startTime') < (day->>'endTime')
                  )
            )
    end
$$;

revoke all on function bre.qualifying_weekly_hours_valid(jsonb) from public, anon, authenticated;
grant execute on function bre.qualifying_weekly_hours_valid(jsonb) to service_role;

comment on function bre.qualifying_weekly_hours_valid(jsonb) is
    'Horario semanal de una sede del árbol: al menos un día abierto y, en cada día abierto, inicio < fin en HH:MM.';

alter table bre.qualifying_options
    add column if not exists is_location boolean not null default false,
    add column if not exists location_name text,
    add column if not exists location_address text,
    add column if not exists location_weekly_hours jsonb,
    add column if not exists location_maps_url text,
    add column if not exists location_references text,
    add column if not exists related_product_name text;

alter table bre.qualifying_options drop constraint if exists qualifying_options_location_check;
alter table bre.qualifying_options
    add constraint qualifying_options_location_check check (
        (
            not is_location
            and location_name is null and location_address is null and location_weekly_hours is null
            and location_maps_url is null and location_references is null
        )
        or (
            is_location
            and nullif(btrim(location_name), '') is not null and char_length(location_name) <= 120
            and nullif(btrim(location_address), '') is not null and char_length(location_address) <= 300
            and coalesce(bre.qualifying_weekly_hours_valid(location_weekly_hours), false)
            and (location_maps_url is null or (location_maps_url ~* '^https?://[^[:space:]]+$' and char_length(location_maps_url) <= 500))
            and (location_references is null or char_length(location_references) <= 500)
        )
    );

alter table bre.qualifying_options drop constraint if exists qualifying_options_related_product_check;
alter table bre.qualifying_options
    add constraint qualifying_options_related_product_check check (
        related_product_name is null
        or (coalesce(outcome = 'handoff', false) and nullif(btrim(related_product_name), '') is not null and char_length(related_product_name) <= 200)
    );

alter table bre.qualifying_questions
    add column if not exists completion_related_product_name text,
    add column if not exists fallback_related_product_name text;

alter table bre.qualifying_questions drop constraint if exists qualifying_questions_completion_related_product_check;
alter table bre.qualifying_questions
    add constraint qualifying_questions_completion_related_product_check check (
        completion_related_product_name is null
        or (coalesce(completion_outcome = 'handoff', false) and nullif(btrim(completion_related_product_name), '') is not null
            and char_length(completion_related_product_name) <= 200)
    );

alter table bre.qualifying_questions drop constraint if exists qualifying_questions_fallback_related_product_check;
alter table bre.qualifying_questions
    add constraint qualifying_questions_fallback_related_product_check check (
        fallback_related_product_name is null
        or (coalesce(fallback_outcome = 'handoff', false) and nullif(btrim(fallback_related_product_name), '') is not null
            and char_length(fallback_related_product_name) <= 200)
    );

comment on column bre.qualifying_options.is_location is
    'Solo citas: esta respuesta es una sede o agencia. Con ella marcada, nombre, ubicación y horario son obligatorios.';
comment on column bre.qualifying_options.location_weekly_hours is
    'Horario semanal de la sede: [{day, enabled, startTime, endTime}], la misma forma que bre.agenda_configs.weekly_hours.';
comment on column bre.qualifying_options.related_product_name is
    'Producto del catálogo (por nombre) con el que se relaciona esta salida; solo con outcome = handoff.';
comment on column bre.qualifying_questions.completion_related_product_name is
    'Producto relacionado cuando «Después de su respuesta» (texto libre) pasa al equipo.';
comment on column bre.qualifying_questions.fallback_related_product_name is
    'Producto relacionado cuando «Si no responde ninguna opción clara» pasa al equipo.';
