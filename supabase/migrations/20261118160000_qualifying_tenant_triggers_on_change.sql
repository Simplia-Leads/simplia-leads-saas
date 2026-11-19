-- Volver a guardar un árbol de preguntas filtro podía fallar según el orden físico de las filas
-- (Prodeseg Test, 2026-11-18: «La opción opcion_2 apunta a una pregunta de otro proyecto.», 23514).
--
-- Guardar el árbol borra las preguntas del proyecto y las vuelve a crear. Las claves `next_question_id` y
-- `fallback_question_id` son ON DELETE SET NULL, así que el borrado ACTUALIZA filas que apuntaban a una
-- pregunta borrada. Esos UPDATE disparan los triggers BEFORE UPDATE de inquilino, que volvían a comprobar
-- TODAS las columnas: si la pregunta dueña de la opción (o la otra salida de la pregunta) ya se había borrado
-- en la misma sentencia, la búsqueda daba null y el trigger lo tomaba por «otro proyecto». Todo el borrado
-- se deshacía y el negocio no podía guardar. Que falle o no depende del orden físico: por eso solo apareció
-- en un negocio con un árbol de varias preguntas encadenadas.
--
-- Ahora cada columna se comprueba al insertar o cuando cambia de verdad. Un SET NULL solo cambia la columna
-- que pasa a null, y null no apunta a ningún proyecto. La protección entre inquilinos sigue igual: ninguna
-- fila nueva ni ningún cambio de destino puede apuntar a otro proyecto.

create or replace function bre.assert_qualifying_option_tenant()
returns trigger
language plpgsql
security definer
set search_path = bre, public
as $$
declare
    target_project uuid;
begin
    if new.question_id is not null
        and (tg_op = 'INSERT' or new.question_id is distinct from old.question_id
            or new.project_id is distinct from old.project_id) then
        select project_id into target_project from bre.qualifying_questions where id = new.question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % apunta a una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    if new.next_question_id is not null
        and (tg_op = 'INSERT' or new.next_question_id is distinct from old.next_question_id
            or new.project_id is distinct from old.project_id) then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % encadena con una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    return new;
end $$;

create or replace function bre.assert_qualifying_question_tenant()
returns trigger
language plpgsql
security definer
set search_path = bre, public
as $$
declare target_project uuid;
begin
    if new.next_question_id is not null
        and (tg_op = 'INSERT' or new.next_question_id is distinct from old.next_question_id
            or new.project_id is distinct from old.project_id) then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is distinct from new.project_id then
            raise exception 'La pregunta apunta a otro proyecto.' using errcode = '23514';
        end if;
    end if;
    if new.fallback_question_id is not null
        and (tg_op = 'INSERT' or new.fallback_question_id is distinct from old.fallback_question_id
            or new.project_id is distinct from old.project_id) then
        select project_id into target_project from bre.qualifying_questions where id = new.fallback_question_id;
        if target_project is distinct from new.project_id then
            raise exception 'La salida sin respuesta apunta a otro proyecto.' using errcode = '23514';
        end if;
    end if;
    return new;
end $$;
