-- «Qué preguntar antes»: una respuesta puede llevar varias líneas (2026-12-21).
--
-- La primera línea es el nombre de la respuesta (lo que el cliente elige y lo que el asistente compara) y las demás
-- son detalles que el cliente también lee (por ejemplo, la dirección de una sede). Antes el texto completo no podía
-- pasar de 120 caracteres; ahora el nombre sigue limitado a 120 y el conjunto a 600.
--
-- Solo se afloja un tope: toda fila que ya existe cumple la regla nueva.

do $$
declare
    old_check record;
begin
    for old_check in
        select conname
          from pg_constraint
         where conrelid = 'bre.qualifying_options'::regclass
           and contype = 'c'
           and pg_get_constraintdef(oid) like '%char_length(TRIM(BOTH FROM label))%'
    loop
        execute format('alter table bre.qualifying_options drop constraint %I', old_check.conname);
    end loop;
end $$;

alter table bre.qualifying_options drop constraint if exists qualifying_options_label_lines_check;
alter table bre.qualifying_options
    add constraint qualifying_options_label_lines_check check (
        char_length(trim(label)) between 1 and 600
        and char_length(trim(split_part(trim(label), E'\n', 1))) between 1 and 120
    );
