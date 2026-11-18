-- Otras formas de nombrar una opción del árbol de preguntas filtro.
--
-- PRODESEG, conversación 19 (2026-11-18): «estoy buscando un seguro para mi carro» no abría la
-- ruta «Seguro Vehicular», porque el motor solo reconoce una opción por su nombre completo y
-- «carro» no se parece a «vehicular». Una lista global de sinónimos no sirve: «carro», «auto» y
-- «moto» son palabras de todos los días y tests/conversation/matrix.test.mjs prohíbe que elijan
-- una opción en general. Cada negocio declara las suyas para sus propias opciones, y un alias
-- cuenta exactamente como el nombre completo de la opción.
--
-- Vacío por defecto: ningún negocio cambia hasta que llene el campo en el editor.
alter table bre.qualifying_options
    add column if not exists aliases text[] not null default '{}';

alter table bre.qualifying_options
    drop constraint if exists qualifying_options_aliases_check;
alter table bre.qualifying_options
    add constraint qualifying_options_aliases_check check (cardinality(aliases) <= 12);

comment on column bre.qualifying_options.aliases is
    'Otras formas en que el cliente nombra esta opción (p. ej. «carro», «auto» para «Seguro Vehicular»). '
    'Cada alias cuenta como el nombre completo de la opción. Lo escribe el negocio; vacío por defecto.';
