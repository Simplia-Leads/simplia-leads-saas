-- n8n_chat_histories: columnas de inquilino desde session_id ("<bre_project_id>::<conversation_id>").
--
-- Esta migración se aplicó en producción el 2026-07-08 fuera del repositorio, y aquí quedó un archivo
-- vacío («placeholder»). El SQL es el que guarda producción en supabase_migrations.schema_migrations
-- (versión 20260708185417, «n8n_chat_histories_tenant_backfill»), recuperado el 2026-12-11 para que
-- el entorno de pruebas se pueda armar desde cero: sin la función, 20260709170000 aborta
-- (docs/operacion/ENTORNO_DE_PRUEBAS.md §12). Producción ya la corrió y no la vuelve a correr.
--
-- Único cambio frente a lo que corrió producción: el relleno de filas viejas solo corre si la tabla
-- ya tiene session_id. En producción la tabla la había creado n8n con esa columna; en una base vacía
-- todavía no existe en este punto (la tabla no tiene filas que rellenar).

create or replace function public.set_n8n_chat_history_tenant_columns()
returns trigger
language plpgsql
security definer
set search_path = public, bre
as $$
declare
  v_bre_project_id uuid;
  v_delimiter_pos int;
begin
  if new.session_id is not null then
    v_delimiter_pos := position('::' in new.session_id);

    if v_delimiter_pos > 0 then
      if new.bre_project_id is null then
        begin
          v_bre_project_id := substr(new.session_id, 1, v_delimiter_pos - 1)::uuid;
          new.bre_project_id := v_bre_project_id;
        exception when invalid_text_representation then
          v_bre_project_id := null;
        end;
      else
        v_bre_project_id := new.bre_project_id;
      end if;

      if new.conversation_id is null then
        new.conversation_id := substr(new.session_id, v_delimiter_pos + 2);
      end if;
    end if;
  end if;

  if new.organization_id is null and v_bre_project_id is not null then
    select organization_id into new.organization_id
    from bre.projects
    where id = v_bre_project_id;
  end if;

  return new;
end;
$$;

drop trigger if exists n8n_chat_histories_set_tenant_columns on public.n8n_chat_histories;
create trigger n8n_chat_histories_set_tenant_columns
before insert on public.n8n_chat_histories
for each row execute function public.set_n8n_chat_history_tenant_columns();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'n8n_chat_histories' and column_name = 'session_id'
  ) then
    execute $sql$
      update public.n8n_chat_histories t
      set bre_project_id = split_part(t.session_id, '::', 1)::uuid,
          conversation_id = split_part(t.session_id, '::', 2)
      where t.session_id like '%::%' and t.bre_project_id is null
    $sql$;

    update public.n8n_chat_histories t
    set organization_id = p.organization_id
    from bre.projects p
    where t.organization_id is null and t.bre_project_id = p.id;
  else
    raise notice 'n8n_chat_histories sin session_id (base nueva): no hay filas viejas que rellenar';
  end if;
end;
$$;
