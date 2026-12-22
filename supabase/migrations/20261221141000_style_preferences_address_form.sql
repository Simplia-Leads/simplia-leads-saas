-- Trato de tú o de usted del Asistente de Ventas (2026-12-21).
--
-- Cada negocio elige en «Tono y emojis» si su asistente trata al cliente de tú o de usted. Hasta hoy
-- todo salía en «usted», así que ese es el valor por defecto y ningún negocio cambia de trato sin
-- elegirlo: la columna nace con `'usted'` y toda fila existente queda igual.
--
-- El trato viaja a runtime por dos canales, los dos de la versión publicada (un negocio publicado no
-- cambia de trato hasta que vuelve a publicar):
--   - el prompt compilado lleva la línea «TRATO AL CLIENTE: …», que lee n8n;
--   - la instantánea del árbol lleva `config.addressForm`, que lee el motor de calificación.
--
-- Se puede aplicar sobre una base vacía: solo añade una columna a una tabla que crea la migración base
-- del onboarding (bre.style_preferences).

alter table bre.style_preferences
    add column if not exists address_form text not null default 'usted';

alter table bre.style_preferences drop constraint if exists style_preferences_address_form_check;
alter table bre.style_preferences
    add constraint style_preferences_address_form_check check (address_form in ('usted', 'tu'));

comment on column bre.style_preferences.address_form is
    'Trato del asistente con el cliente: usted (por defecto, lo que ya tienen todos) o tu.';
