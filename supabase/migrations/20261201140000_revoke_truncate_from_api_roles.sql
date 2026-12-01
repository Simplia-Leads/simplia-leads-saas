-- Quita TRUNCATE a `anon` y `authenticated` en todas las tablas, y evita que las tablas nuevas lo vuelvan a heredar.
--
-- Por qué: los privilegios por defecto de `postgres` en `public` daban ALL (`arwdDxtm`) a `anon` y `authenticated`
-- sobre toda tabla nueva. ALL incluye TRUNCATE, y la RLS no frena un TRUNCATE. Estado comprobado el 2026-12-01,
-- antes de esta migración: 70 tablas de `public` daban TRUNCATE a `anon`, 78 a `authenticated`, y 2 de `cw` a
-- `authenticated`. Todas eran de `postgres`, con el privilegio otorgado por `postgres` y con RLS encendida.
--
-- No había exposición por la API (PostgREST no ofrece TRUNCATE, y `anon` no inicia sesión directo contra la
-- base), pero era la única barrera. Ninguna ruta del producto trunca como `anon` o `authenticated`: el único
-- `truncate` de las migraciones es sobre una tabla temporal dentro de una función, y n8n no trunca.
--
-- Lo que NO cambia: SELECT/INSERT/UPDATE/DELETE siguen como estaban (las gobierna la RLS de cada tabla), y el
-- privilegio por defecto de `supabase_admin` en `public` no se puede tocar desde `postgres` (solo afecta a tablas
-- que cree ese rol, que en este proyecto no hay). La regla de CLAUDE.md sigue: una tabla nueva empieza con
-- `revoke all … from anon, authenticated` y concede lo justo.
--
-- Revertir (no debería hacer falta):
--   grant truncate on all tables in schema public to anon, authenticated;
--   alter default privileges for role postgres in schema public grant truncate on tables to anon, authenticated;

revoke truncate on all tables in schema public from anon, authenticated;
revoke truncate on all tables in schema cw from anon, authenticated;

alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;
