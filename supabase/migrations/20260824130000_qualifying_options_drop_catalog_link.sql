-- Quita bre.qualifying_options.catalog_item_id: existia desde la migracion
-- 20260813130000 con lectura/escritura completa en dominio y backend, pero
-- NINGUNA UI lo escribio nunca. El editor solo ofrece un campo de texto libre
-- con un <datalist> que sugiere nombres del catalogo como autocompletar, jamas
-- un vinculo real por id.
--
-- Verificado en produccion antes de escribir esta migracion: 0 de 11 filas lo
-- tienen, en los 6 negocios de prueba que existen. El CHECK que lo "necesita"
-- (capture_value is not null or catalog_item_id is not null) nunca ha tomado la
-- rama del id — capture_value es la unica via que la UI ofrece, asi que siempre
-- la satisface.
--
-- Es la misma clase de landmine que este repo ya documento pisar varias veces
-- (autoTagGroups vs arrays activos, columnas weekday_* legacy): un campo que
-- PARECE vivo porque tiene lectura/escritura completa, pero que nadie llena
-- nunca. El fallback de la normalizacion de producto ya es seguro sin el (cae
-- al literal capture_value, no corrompe ni tira error), asi que no habia
-- urgencia de terminarlo — mejor quitarlo que dejarlo a medias.
--
-- Orden dentro de esta migracion, y respecto a n8n:
--   1. (ya hecho, fuera de esta migracion) Resolve Business en los DOS
--      workflows dejo de hacer join a bre.catalog_items via catalog_item_id.
--      Verificado que el resultado de producto_valores es IDENTICO antes y
--      despues para los 6 negocios reales, porque catalog_item_id siempre es
--      null hoy: el join nunca aportaba nada.
--   2. Aqui: la funcion del trigger de tenant se actualiza ANTES que el CHECK
--      y la columna, porque referencia new.catalog_item_id — si se dropeara la
--      columna primero, cualquier insert/update sobre qualifying_options
--      fallaria con "record new has no field catalog_item_id" hasta que la
--      funcion se corrigiera.
--   3. El CHECK se relaja a solo capture_value: sigue siendo la unica via.
--   4. Se dropea la columna. bre.catalog_chunks.catalog_item_id (una columna
--      DISTINTA, en otra tabla, del pipeline de RAG) NO se toca: esa si esta
--      viva y es la columna que bre_search_catalog usa de verdad.

create or replace function bre.assert_qualifying_option_tenant()
returns trigger
language plpgsql
security definer
set search_path = bre, public
as $$
declare
    target_project uuid;
begin
    if new.question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % apunta a una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    if new.next_question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % encadena con una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    return new;
end $$;

alter table bre.qualifying_options
    drop constraint if exists qualifying_options_capture_needs_value;

alter table bre.qualifying_options
    add constraint qualifying_options_capture_needs_value
    check (capture_variable is null or capture_value is not null);

alter table bre.qualifying_options
    drop column if exists catalog_item_id;
