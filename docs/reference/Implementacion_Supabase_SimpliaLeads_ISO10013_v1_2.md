> ⚠️ **DOCUMENTO DESACTUALIZADO — NO usar como fuente del esquema real.**
> Esta es una plantilla de replicación antigua. El esquema evolucionó y esta versión indujo un
> bug real (`onConflict` incorrecto en `upsertAttributeDefinitions` — la unique real es
> `chatwoot_attribute_id`, no `attribute_scope,attribute_key`). La fuente de verdad del esquema es
> el estado vivo de Supabase + las migraciones en `supabase/migrations/`. Ver `PROJECT_STATUS.md §15`.
> Se conserva solo por trazabilidad histórica.

|![ref1]|**Implementacion Supabase SimpliaLeads**|**IMP-SUPA-SIMPLIA-001<br>Version 1.2**|
| :- | :- | :- |

![ref2]

**Implementacion de Supabase para Replicar SimpliaLeads**

Documento operativo tipo ISO 10013 para copiar, pegar, validar y desplegar
# **1. Control Documental**

|**Campo**|**Valor**|
| :- | :- |
|Codigo|IMP-SUPA-SIMPLIA-001|
|Version|1\.2|
|Fecha|18/05/2026|
|Alcance|Nuevo proyecto Supabase con schema cw completo y, en public, solo public.dashboard\_tag\_settings y public.user\_profiles.|
|Exclusiones|No se crean otras tablas public. n8n, citas, logs, formularios u operaciones especiales se crean aparte segun reglas de negocio de cada compania.|
|Modelo documental|ISO 10013 / informacion documentada para implementacion y control operacional.|

# **2. Resumen Ejecutivo**
Este documento deja el camino completo para replicar el Supabase actual en otro proyecto y conectarlo a otro chatbot. La base de datos se crea desde SQL Editor; las Edge Functions se despliegan aparte con Supabase CLI o desde el panel Functions.

La configuracion actual usa cw.dashboard\_tag\_settings como fuente principal. public.dashboard\_tag\_settings queda creado como fallback por compatibilidad, pero con RLS activado para evitar que quede expuesto a anon.
# **3. Logica Adaptable por Negocio**
La estructura no debe depender de que todos los negocios tengan las mismas etiquetas o atributos. El schema cw tiene columnas comunes para reportes y tambien JSONB para guardar cualquier atributo que exista en Chatwoot.

|**Elemento**|**Como funciona**|**Que haces en un negocio nuevo**|
| :- | :- | :- |
|Etiquetas|Supabase no las crea en Chatwoot. Las recibe cuando Chatwoot manda conversaciones o webhooks.|Crear/validar etiquetas en Chatwoot y luego mapearlas en cw.dashboard\_tag\_settings.|
|Atributos|Los campos comunes pueden tener columna fija, pero todo atributo adicional queda guardado en JSONB.|Crear atributos en Chatwoot. Si el dashboard necesita KPI/filtro frecuente, luego se puede agregar columna fija.|
|Campos que no existen|Quedan NULL en columnas fijas y simplemente no aparecen en custom\_attributes.|No rompe el sync. El reporte debe leer lo disponible y mostrar faltantes como pendiente de captura.|
|Campos nuevos|Se guardan en custom\_attributes, conversation\_custom\_attributes, contact\_custom\_attributes y raw\_payload.|Actualizar dashboard\_tag\_settings o codigo solo si ese campo se vuelve regla de negocio.|

|**Tipo**|**Valores para este nuevo chatbot**|**Nota**|
| :- | :- | :- |
|Atributos Chatwoot|nombre\_completo, fecha\_visita, hora\_visita, celular, correo, canal, agente, score\_interes, monto\_operacion, fecha\_monto\_operacion, responsable, producto|Deben existir en Chatwoot si el bot los va a llenar.|
|Etiquetas automaticas/bot|bienvenida, solicita\_informacion, lead\_calificado, desinteresado, cita\_agendada|Usar exactamente el mismo nombre en Chatwoot y dashboard\_tag\_settings.|
|Etiquetas manuales|venta\_exitosa, seguimiento\_humano, cita\_agendada\_humano|Tambien se configuran en dashboard\_tag\_settings para KPIs y colas.|
|Otras tablas public|No se incluyen en este documento.|Si otra compania necesita n8n, citas, logs o tablas auxiliares, se disenan aparte segun su flujo y reglas de negocio.|

# **4. Objetos Incluidos**

|**Grupo**|**Incluido**|**Notas**|
| :- | :- | :- |
|Schema cw|Todas las tablas, vistas, funciones, triggers, indices, RLS, policies y grants.|Es el nucleo del dashboard y de Chatwoot.|
|Schema public|Solo dashboard\_tag\_settings y user\_profiles.|Cualquier otra tabla public queda fuera de este documento.|
|Edge Functions|chatwoot-sync, chatwoot-label-webhook, chatwoot-repair-conversations, generate-ai-report, send-scheduled-reports.|No se crean con SQL; se despliegan.|
|Cron/Vault|sync-chatwoot-diario y send-scheduled-reports.|Usan vault.secrets para URL y JWT.|

# **5. Orden de Implementacion**

|**Paso**|**Accion**|**Resultado**|
| :- | :- | :- |
|1|Crear proyecto Supabase nuevo.|Tener PROJECT\_REF, URL, anon key y service role key.|
|2|Abrir SQL Editor y ejecutar el archivo SQL por bloques.|Tablas, RLS, policies, vistas, cron y seeds base creados.|
|3|Crear usuarios en Authentication.|El trigger crea user\_profiles con rol operator.|
|4|Actualizar roles en user\_profiles.|El admin queda platform\_admin o company\_admin.|
|5|Configurar secretos de Edge Functions.|Chatwoot, OpenAI y Resend disponibles para funciones.|
|6|Desplegar Edge Functions.|Funciones activas con verify\_jwt.|
|7|Configurar Chatwoot.|Account ID, API token, etiquetas, atributos y webhook al nuevo Supabase.|
|8|Ejecutar sync inicial y validaciones.|Datos del nuevo chatbot visibles en cw y en el dashboard.|

# **6. Como Copiar y Pegar el SQL**
En Supabase abre SQL Editor > New query. Copia un bloque completo desde INICIO BLOQUE XX hasta FIN BLOQUE XX, pegalo y ejecutalo. Si un bloque falla, no avances al siguiente hasta corregirlo.

|**Bloque**|**Copiar desde / hasta**|**Que crea o configura**|**Cuando ejecutarlo**|
| :- | :- | :- | :- |
|01|INICIO BLOQUE 01 a FIN BLOQUE 01|Solo public.dashboard\_tag\_settings y public.user\_profiles, con RLS, policies, grants y triggers.|Primero.|
|02|INICIO BLOQUE 02 a FIN BLOQUE 02|Schema cw base completo.|Despues del bloque 01.|
|03|INICIO BLOQUE 03 a FIN BLOQUE 03|Funciones, triggers e indices cw de la migracion inicial.|Despues de crear cw.|
|04|INICIO BLOQUE 04 a FIN BLOQUE 04|Vault secrets para que pg\_cron invoque Edge Functions.|Despues de reemplazar PROJECT\_REF y JWT/service role.|
|05|INICIO BLOQUE 05 a FIN BLOQUE 05|Migraciones locales: vistas, cron, reportes, auditoria, importacion.|Despues del bloque 04.|
|06|INICIO BLOQUE 06 a FIN BLOQUE 06|Configuracion de etiquetas/atributos del nuevo chatbot.|Despues de decidir nombres exactos de Chatwoot.|
|07|INICIO BLOQUE 07 a FIN BLOQUE 07|Roles de usuarios.|Solo despues de crear usuarios en Authentication.|
|08|INICIO BLOQUE 08 a FIN BLOQUE 08|Consultas de validacion.|Al final.|

# **7. SQL Principal**
El SQL completo tambien queda en supabase\_replicacion\_simpliale\_solo\_public\_cw.sql. En este Word se incluye completo como anexo para que puedas copiarlo por bloques desde el documento.

**SQL completo para ejecutar por bloques**

-- Documento generado para replicar Supabase SimpliaLeads.

-- Ejecutar por bloques en Supabase SQL Editor.

-- Reemplazar <PROJECT\_REF>, <SUPABASE\_SERVICE\_ROLE\_KEY\_O\_JWT\_VALIDO> y correos/secretos.

-- Fecha: 2026-05-18.


-- ========================================================================

-- INICIO BLOQUE 01: public minimo autorizado + seguridad

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 01 hasta FIN BLOQUE 01, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE A - PUBLIC MINIMO PERMITIDO

-- Incluye:

-- - public.dashboard\_tag\_settings

-- - public.user\_profiles

-- No crea otras tablas public. Tablas de n8n, citas, logs,

-- formularios u operaciones especiales se crean aparte segun

-- las reglas de negocio de cada compania.

-- =============================================================

create extension if not exists pgcrypto with schema extensions;

do $$

begin

`    `create type public.app\_role as enum ('platform\_admin', 'company\_admin', 'operator');

exception

`    `when duplicate\_object then null;

end $$;

create table if not exists public.dashboard\_tag\_settings (

`    `id uuid primary key default gen\_random\_uuid(),

`    `account\_id bigint unique,

`    `settings jsonb not null default '{}'::jsonb,

`    `updated\_at timestamptz default now()

);

create table if not exists public.user\_profiles (

`    `id uuid primary key references auth.users(id) on delete cascade,

`    `email text not null,

`    `display\_name text,

`    `role public.app\_role not null default 'operator'::public.app\_role,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create or replace function public.update\_updated\_at()

returns trigger

language plpgsql

as $$

begin

`    `new.updated\_at = now();

`    `return new;

end;

$$;

create or replace function public.handle\_new\_user()

returns trigger

language plpgsql

security definer

set search\_path = public

as $$

begin

`    `insert into public.user\_profiles (id, email, role)

`    `values (new.id, new.email, 'operator'::public.app\_role)

`    `on conflict (id) do nothing;

`    `return new;

end;

$$;

create or replace function public.check\_is\_platform\_admin()

returns boolean

language plpgsql

security definer

set search\_path = public

as $$

begin

`    `return exists (

`        `select 1

`        `from public.user\_profiles

`        `where id = auth.uid()

`          `and role = 'platform\_admin'::public.app\_role

`    `);

end;

$$;

drop trigger if exists update\_user\_profiles\_updated\_at on public.user\_profiles;

create trigger update\_user\_profiles\_updated\_at

before update on public.user\_profiles

for each row

execute function public.update\_updated\_at();

drop trigger if exists on\_auth\_user\_created on auth.users;

create trigger on\_auth\_user\_created

after insert on auth.users

for each row

execute function public.handle\_new\_user();

alter table public.dashboard\_tag\_settings enable row level security;

alter table public.user\_profiles enable row level security;

drop policy if exists authenticated\_dashboard\_settings on public.dashboard\_tag\_settings;

create policy authenticated\_dashboard\_settings

on public.dashboard\_tag\_settings

for all

to authenticated

using (true)

with check (true);

drop policy if exists read\_self on public.user\_profiles;

create policy read\_self

on public.user\_profiles

for select

to authenticated

using (auth.uid() = id);

drop policy if exists admin\_all on public.user\_profiles;

create policy admin\_all

on public.user\_profiles

for all

to authenticated

using (public.check\_is\_platform\_admin());

revoke all on public.dashboard\_tag\_settings from anon;

revoke all on public.user\_profiles from anon;

grant select, insert, update, delete on public.dashboard\_tag\_settings to authenticated, service\_role;

grant select, insert, update, delete on public.user\_profiles to authenticated, service\_role;

grant execute on function public.handle\_new\_user() to service\_role;

grant execute on function public.check\_is\_platform\_admin() to authenticated, service\_role;

-- ========================================================================

-- FIN BLOQUE 01: public minimo autorizado + seguridad

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 02: schema cw base completo

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 02 hasta FIN BLOQUE 02, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BASE DESDE CERO - SCHEMA CW PARA SIMPLIALEADS

-- Ejecutar en Supabase SQL Editor antes de desplegar funciones.

-- Sustituir valores entre <...> por los datos del nuevo proyecto.

-- =============================================================

create extension if not exists pgcrypto with schema extensions;

create extension if not exists pg\_net with schema extensions;

create extension if not exists supabase\_vault with schema vault;

create extension if not exists pg\_cron with schema pg\_catalog;

create schema if not exists cw;

create table if not exists cw.account\_config (

`    `id uuid primary key default gen\_random\_uuid(),

`    `company\_name text not null,

`    `chatwoot\_base\_url text not null,

`    `chatwoot\_account\_id bigint not null unique,

`    `timezone text not null default 'America/Guayaquil',

`    `notes text,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.sync\_cursor (

`    `cursor\_name text primary key,

`    `last\_since\_ts timestamptz,

`    `last\_until\_ts timestamptz,

`    `cursor\_payload jsonb not null default '{}'::jsonb,

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.sync\_runs (

`    `id bigserial primary key,

`    `sync\_type text not null,

`    `started\_at timestamptz not null default now(),

`    `finished\_at timestamptz,

`    `status text not null default 'running'

`        `check (status in ('running', 'success', 'partial', 'error')),

`    `stats jsonb not null default '{}'::jsonb,

`    `error\_message text,

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.raw\_ingest (

`    `id bigserial primary key,

`    `source\_type text not null check (source\_type in ('api', 'webhook', 'manual', 'repair')),

`    `endpoint\_name text not null,

`    `event\_name text,

`    `entity\_type text,

`    `chatwoot\_entity\_id bigint,

`    `payload jsonb not null,

`    `fetched\_at timestamptz not null default now(),

`    `processed boolean not null default false,

`    `processing\_error text

);

create table if not exists cw.inboxes (

`    `chatwoot\_inbox\_id bigint primary key,

`    `name text,

`    `website\_url text,

`    `channel\_type text,

`    `avatar\_url text,

`    `widget\_color text,

`    `website\_token text,

`    `enable\_auto\_assignment boolean,

`    `web\_widget\_script text,

`    `welcome\_title text,

`    `welcome\_tagline text,

`    `greeting\_enabled boolean,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.teams (

`    `chatwoot\_team\_id bigint primary key,

`    `name text,

`    `description text,

`    `allow\_auto\_assign boolean,

`    `is\_member boolean,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.attribute\_definitions (

`    `id bigserial primary key,

`    `chatwoot\_attribute\_id bigint not null unique,

`    `attribute\_scope text not null check (attribute\_scope in ('contact', 'conversation', 'unknown')),

`    `attribute\_key text not null,

`    `attribute\_display\_name text,

`    `attribute\_display\_type text,

`    `attribute\_description text,

`    `regex\_pattern text,

`    `regex\_cue text,

`    `attribute\_values jsonb,

`    `attribute\_model text,

`    `default\_value jsonb,

`    `created\_at\_chatwoot timestamptz,

`    `updated\_at\_chatwoot timestamptz,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.contacts\_current (

`    `chatwoot\_contact\_id bigint primary key,

`    `lead\_identity\_key text,

`    `identifier text,

`    `name text,

`    `phone\_number text,

`    `email text,

`    `blocked boolean,

`    `thumbnail text,

`    `availability\_status text,

`    `additional\_attributes jsonb not null default '{}'::jsonb,

`    `custom\_attributes jsonb not null default '{}'::jsonb,

`    `created\_at\_chatwoot timestamptz,

`    `last\_activity\_at\_chatwoot timestamptz,

`    `first\_seen\_at timestamptz not null default now(),

`    `last\_seen\_at timestamptz not null default now(),

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.contact\_inboxes (

`    `id bigserial primary key,

`    `chatwoot\_contact\_id bigint not null references cw.contacts\_current(chatwoot\_contact\_id) on delete cascade,

`    `chatwoot\_inbox\_id bigint,

`    `source\_id text,

`    `inbox\_name text,

`    `channel\_type text,

`    `provider text,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.conversations\_current (

`    `chatwoot\_conversation\_id bigint primary key,

`    `chatwoot\_contact\_id bigint references cw.contacts\_current(chatwoot\_contact\_id) on delete set null,

`    `chatwoot\_account\_id bigint,

`    `chatwoot\_inbox\_id bigint,

`    `chatwoot\_team\_id bigint,

`    `assignee\_id bigint,

`    `uuid text,

`    `status text,

`    `priority text,

`    `can\_reply boolean,

`    `muted boolean,

`    `snoozed\_until timestamptz,

`    `unread\_count integer,

`    `labels text[] not null default '{}'::text[],

`    `business\_stage\_current text,

`    `additional\_attributes jsonb not null default '{}'::jsonb,

`    `custom\_attributes jsonb not null default '{}'::jsonb,

`    `conversation\_custom\_attributes jsonb not null default '{}'::jsonb,

`    `contact\_custom\_attributes jsonb not null default '{}'::jsonb,

`    `meta jsonb not null default '{}'::jsonb,

`    `applied\_sla jsonb not null default '{}'::jsonb,

`    `sla\_events jsonb not null default '[]'::jsonb,

`    `inbox\_name text,

`    `channel\_type text,

`    `provider text,

`    `conversation\_url text,

`    `timestamp\_text text,

`    `first\_reply\_created\_at\_chatwoot timestamptz,

`    `agent\_last\_seen\_at\_chatwoot timestamptz,

`    `assignee\_last\_seen\_at\_chatwoot timestamptz,

`    `contact\_last\_seen\_at\_chatwoot timestamptz,

`    `waiting\_since\_chatwoot timestamptz,

`    `last\_activity\_at\_chatwoot timestamptz,

`    `created\_at\_chatwoot timestamptz,

`    `updated\_at\_chatwoot timestamptz,

`    `last\_non\_activity\_message\_id bigint,

`    `last\_non\_activity\_message\_preview text,

`    `first\_message\_at timestamptz,

`    `last\_message\_at timestamptz,

`    `last\_incoming\_message\_at timestamptz,

`    `last\_outgoing\_message\_at timestamptz,

`    `total\_messages integer not null default 0,

`    `nombre\_completo text,

`    `fecha\_visita text,

`    `hora\_visita text,

`    `agencia text,

`    `celular text,

`    `correo text,

`    `campana text,

`    `ciudad text,

`    `edad text,

`    `canal text,

`    `agente boolean,

`    `score\_interes numeric,

`    `monto\_operacion text,

`    `fecha\_monto\_operacion timestamptz,

`    `perfil\_url text,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now(),

`    `updated\_at timestamptz not null default now()

);

create table if not exists cw.contact\_attribute\_history (

`    `id bigserial primary key,

`    `chatwoot\_contact\_id bigint not null references cw.contacts\_current(chatwoot\_contact\_id) on delete cascade,

`    `attribute\_key text not null,

`    `old\_value jsonb,

`    `new\_value jsonb,

`    `changed\_at timestamptz not null default now(),

`    `change\_source text not null default 'sync' check (change\_source in ('sync', 'webhook', 'repair', 'manual')),

`    `created\_at timestamptz not null default now(),

`    `event\_key text

);

create table if not exists cw.conversation\_attribute\_history (

`    `id bigserial primary key,

`    `chatwoot\_conversation\_id bigint not null references cw.conversations\_current(chatwoot\_conversation\_id) on 

delete cascade,

`    `attribute\_key text not null,

`    `old\_value jsonb,

`    `new\_value jsonb,

`    `changed\_at timestamptz not null default now(),

`    `change\_source text not null default 'sync' check (change\_source in ('sync', 'webhook', 'repair', 'manual')),

`    `created\_at timestamptz not null default now(),

`    `event\_key text

);

create table if not exists cw.conversation\_label\_history (

`    `id bigserial primary key,

`    `chatwoot\_conversation\_id bigint not null references cw.conversations\_current(chatwoot\_conversation\_id) on 

delete cascade,

`    `label text not null,

`    `action text not null check (action in ('added', 'removed')),

`    `changed\_at timestamptz not null default now(),

`    `change\_source text not null default 'sync' check (change\_source in ('sync', 'webhook', 'repair', 'manual')),

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.business\_stage\_history (

`    `id bigserial primary key,

`    `chatwoot\_conversation\_id bigint not null references cw.conversations\_current(chatwoot\_conversation\_id) on 

delete cascade,

`    `old\_stage text,

`    `new\_stage text,

`    `changed\_at timestamptz not null default now(),

`    `change\_reason text,

`    `change\_source text not null default 'sync'

`        `check (change\_source in ('sync', 'webhook', 'repair', 'manual', 'bot')),

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.messages (

`    `chatwoot\_message\_id bigint primary key,

`    `chatwoot\_conversation\_id bigint not null references cw.conversations\_current(chatwoot\_conversation\_id) on 

delete cascade,

`    `chatwoot\_contact\_id bigint,

`    `chatwoot\_account\_id bigint,

`    `chatwoot\_inbox\_id bigint,

`    `sender\_id bigint,

`    `sender\_type text,

`    `message\_type text,

`    `message\_direction text not null default 'unknown'

`        `check (message\_direction in ('incoming', 'outgoing', 'activity', 'note', 'unknown')),

`    `content text,

`    `content\_type text,

`    `content\_attributes jsonb not null default '{}'::jsonb,

`    `additional\_attributes jsonb not null default '{}'::jsonb,

`    `external\_source\_ids jsonb not null default '{}'::jsonb,

`    `attachments jsonb not null default '[]'::jsonb,

`    `sender jsonb not null default '{}'::jsonb,

`    `sentiment jsonb not null default '{}'::jsonb,

`    `processed\_message\_content text,

`    `source\_id text,

`    `status text,

`    `is\_private boolean not null default false,

`    `created\_at\_chatwoot timestamptz,

`    `updated\_at\_chatwoot timestamptz,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.reporting\_events (

`    `chatwoot\_reporting\_event\_id bigint primary key,

`    `name text,

`    `value numeric,

`    `value\_in\_business\_hours numeric,

`    `event\_start\_time timestamptz,

`    `event\_end\_time timestamptz,

`    `chatwoot\_account\_id bigint,

`    `chatwoot\_conversation\_id bigint,

`    `chatwoot\_inbox\_id bigint,

`    `chatwoot\_user\_id bigint,

`    `created\_at\_chatwoot timestamptz,

`    `updated\_at\_chatwoot timestamptz,

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.daily\_metrics (

`    `id bigserial primary key,

`    `metric\_date date not null,

`    `metric\_scope text not null

`        `check (metric\_scope in ('summary', 'activities', 'unique', 'stage', 'label', 'channel', 'inbox', 'team',

` `'sla', 'custom')),

`    `metric\_name text not null,

`    `metric\_value numeric not null,

`    `dimensions jsonb not null default '{}'::jsonb,

`    `calculated\_at timestamptz not null default now(),

`    `dim\_hash text generated always as (md5((dimensions)::text)) stored

);

create table if not exists cw.automated\_reports (

`    `id uuid primary key default gen\_random\_uuid(),

`    `name text not null,

`    `frequency text not null default 'weekly',

`    `schedule\_days text[] not null default '{}'::text[],

`    `schedule\_month\_day integer,

`    `schedule\_time time not null default '08:00:00',

`    `recipients text not null,

`    `is\_active boolean default true,

`    `last\_run\_at timestamptz,

`    `report\_scope text not null default 'tab' check (report\_scope in ('tab', 'critical\_profile')),

`    `tab\_ids text[] not null default '{}'::text[],

`    `critical\_profile\_key text,

`    `file\_formats text[] not null default array['excel']::text[],

`    `date\_range\_mode text not null default 'closed\_period' check (date\_range\_mode in ('closed\_period', 

'current\_filters')),

`    `filters jsonb not null default '{}'::jsonb,

`    `created\_by uuid references auth.users(id) on delete set null,

`    `created\_by\_email text,

`    `last\_status text,

`    `last\_error text,

`    `created\_at timestamptz default now(),

`    `updated\_at timestamptz default now()

);

create table if not exists cw.dashboard\_tag\_settings (

`    `id uuid primary key default gen\_random\_uuid(),

`    `account\_id bigint unique,

`    `settings jsonb not null default '{}'::jsonb,

`    `updated\_at timestamptz default now()

);

create table if not exists cw.conversation\_label\_events (

`    `id bigint generated by default as identity primary key,

`    `chatwoot\_conversation\_id bigint not null,

`    `previous\_labels text[] not null default '{}'::text[],

`    `next\_labels text[] not null default '{}'::text[],

`    `added\_labels text[] not null default '{}'::text[],

`    `removed\_labels text[] not null default '{}'::text[],

`    `event\_source text not null default 'sync\_diff'

`        `check (event\_source in ('dashboard', 'webhook', 'sync\_diff', 'repair')),

`    `occurred\_at timestamptz not null default now(),

`    `detected\_at timestamptz not null default now(),

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `event\_key text unique,

`    `created\_at timestamptz not null default now()

);

create table if not exists cw.automated\_report\_runs (

`    `id uuid primary key default gen\_random\_uuid(),

`    `automated\_report\_id uuid references cw.automated\_reports(id) on delete set null,

`    `status text not null default 'running' check (status in ('running', 'success', 'error', 'skipped')),

`    `recipients text,

`    `file\_formats text[] not null default '{}'::text[],

`    `report\_scope text,

`    `tab\_ids text[] not null default '{}'::text[],

`    `critical\_profile\_key text,

`    `scheduled\_for timestamptz,

`    `started\_at timestamptz not null default now(),

`    `finished\_at timestamptz,

`    `error\_message text,

`    `metadata jsonb not null default '{}'::jsonb

);

create index if not exists idx\_cw\_conversations\_created\_at on cw.conversations\_current (created\_at\_chatwoot 

desc);

create index if not exists idx\_cw\_conversations\_last\_activity on cw.conversations\_current 

(last\_activity\_at\_chatwoot desc);

create index if not exists idx\_cw\_conversations\_labels\_gin on cw.conversations\_current using gin (labels);

create index if not exists idx\_cw\_conversations\_attrs\_gin on cw.conversations\_current using gin 

(custom\_attributes);

create index if not exists idx\_cw\_messages\_created\_at on cw.messages (created\_at\_chatwoot desc);

create index if not exists idx\_cw\_messages\_conversation on cw.messages (chatwoot\_conversation\_id, 

created\_at\_chatwoot);

create unique index if not exists idx\_cw\_daily\_metrics\_unique on cw.daily\_metrics (metric\_date, metric\_scope, 

metric\_name, dim\_hash);

create index if not exists automated\_reports\_active\_schedule\_idx on cw.automated\_reports (is\_active, frequency, 

schedule\_time);

create index if not exists automated\_report\_runs\_report\_started\_idx on cw.automated\_report\_runs 

(automated\_report\_id, started\_at desc);

alter table cw.account\_config enable row level security;

alter table cw.sync\_cursor enable row level security;

alter table cw.sync\_runs enable row level security;

alter table cw.raw\_ingest enable row level security;

alter table cw.inboxes enable row level security;

alter table cw.teams enable row level security;

alter table cw.attribute\_definitions enable row level security;

alter table cw.contacts\_current enable row level security;

alter table cw.contact\_inboxes enable row level security;

alter table cw.conversations\_current enable row level security;

alter table cw.contact\_attribute\_history enable row level security;

alter table cw.conversation\_attribute\_history enable row level security;

alter table cw.conversation\_label\_history enable row level security;

alter table cw.business\_stage\_history enable row level security;

alter table cw.messages enable row level security;

alter table cw.reporting\_events enable row level security;

alter table cw.daily\_metrics enable row level security;

alter table cw.automated\_reports enable row level security;

alter table cw.dashboard\_tag\_settings enable row level security;

alter table cw.conversation\_label\_events enable row level security;

alter table cw.automated\_report\_runs enable row level security;

grant usage on schema cw to authenticated, service\_role;

grant select, insert, update, delete on all tables in schema cw to authenticated;

grant all on all tables in schema cw to service\_role;

grant usage, select on all sequences in schema cw to authenticated, service\_role;

-- Politicas base. Para datos sensibles, endurecer por tenant antes de multiempresa real.

do $$

declare

`    `t text;

begin

`    `foreach t in array array[

`        `'account\_config','sync\_cursor','sync\_runs','inboxes','teams','attribute\_definitions',

`        `'contacts\_current','contact\_inboxes','conversations\_current','messages','reporting\_events',

`        `'daily\_metrics','automated\_reports','dashboard\_tag\_settings','conversation\_label\_events'

`    `] loop

`        `if not exists (

`            `select 1 from pg\_policies

`            `where schemaname = 'cw' and tablename = t and policyname = 'authenticated\_all'

`        `) then

`            `execute format(

`                `'create policy authenticated\_all on cw.%I for all to authenticated using (true) with check 

(true)',

`                `t

`            `);

`        `end if;

`    `end loop;

end $$;

-- ========================================================================

-- FIN BLOQUE 02: schema cw base completo

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 03: funciones, indices y triggers cw iniciales

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 03 hasta FIN BLOQUE 03, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE B - FUNCIONES, INDICES Y TRIGGERS CW QUE VENIAN DE LA

-- MIGRACION INICIAL REMOTA

-- =============================================================

create or replace function cw.set\_updated\_at()

returns trigger

language plpgsql

as $$

begin

`    `new.updated\_at = now();

`    `return new;

end;

$$;

create or replace function cw.capture\_contact\_attribute\_history()

returns trigger

language plpgsql

as $$

declare

`    `k text;

`    `old\_j jsonb;

`    `new\_j jsonb;

begin

`    `new\_j := coalesce(new.custom\_attributes, '{}'::jsonb);

`    `if tg\_op = 'INSERT' then

`        `for k in select jsonb\_object\_keys(new\_j)

`        `loop

`            `insert into cw.contact\_attribute\_history (

`                `chatwoot\_contact\_id, attribute\_key, old\_value, new\_value, changed\_at, change\_source

`            `)

`            `values (

`                `new.chatwoot\_contact\_id,

`                `k,

`                `null,

`                `new\_j -> k,

`                `coalesce(new.last\_activity\_at\_chatwoot, new.created\_at\_chatwoot, now()),

`                `'sync'

`            `);

`        `end loop;

`        `return new;

`    `end if;

`    `old\_j := coalesce(old.custom\_attributes, '{}'::jsonb);

`    `if old\_j is distinct from new\_j then

`        `for k in

`            `select key

`            `from (

`                `select jsonb\_object\_keys(old\_j) as key

`                `union

`                `select jsonb\_object\_keys(new\_j) as key

`            `) s

`        `loop

`            `if (old\_j -> k) is distinct from (new\_j -> k) then

`                `insert into cw.contact\_attribute\_history (

`                    `chatwoot\_contact\_id, attribute\_key, old\_value, new\_value, changed\_at, change\_source

`                `)

`                `values (

`                    `new.chatwoot\_contact\_id,

`                    `k,

`                    `old\_j -> k,

`                    `new\_j -> k,

`                    `now(),

`                    `'sync'

`                `);

`            `end if;

`        `end loop;

`    `end if;

`    `return new;

end;

$$;

create or replace function cw.capture\_conversation\_history()

returns trigger

language plpgsql

as $$

declare

`    `k text;

`    `lbl text;

`    `old\_j jsonb;

`    `new\_j jsonb;

`    `old\_labels text[];

`    `new\_labels text[];

begin

`    `new\_j := coalesce(new.custom\_attributes, '{}'::jsonb);

`    `new\_labels := coalesce(new.labels, '{}'::text[]);

`    `if tg\_op = 'INSERT' then

`        `if new.business\_stage\_current is not null then

`            `insert into cw.business\_stage\_history (

`                `chatwoot\_conversation\_id, old\_stage, new\_stage, changed\_at, change\_reason, change\_source

`            `)

`            `values (

`                `new.chatwoot\_conversation\_id,

`                `null,

`                `new.business\_stage\_current,

`                `coalesce(new.updated\_at\_chatwoot, new.created\_at\_chatwoot, now()),

`                `'initial sync',

`                `'sync'

`            `);

`        `end if;

`        `foreach lbl in array new\_labels

`        `loop

`            `insert into cw.conversation\_label\_history (

`                `chatwoot\_conversation\_id, label, action, changed\_at, change\_source

`            `)

`            `values (

`                `new.chatwoot\_conversation\_id,

`                `lbl,

`                `'added',

`                `coalesce(new.updated\_at\_chatwoot, new.created\_at\_chatwoot, now()),

`                `'sync'

`            `);

`        `end loop;

`        `for k in select jsonb\_object\_keys(new\_j)

`        `loop

`            `insert into cw.conversation\_attribute\_history (

`                `chatwoot\_conversation\_id, attribute\_key, old\_value, new\_value, changed\_at, change\_source

`            `)

`            `values (

`                `new.chatwoot\_conversation\_id,

`                `k,

`                `null,

`                `new\_j -> k,

`                `coalesce(new.updated\_at\_chatwoot, new.created\_at\_chatwoot, now()),

`                `'sync'

`            `);

`        `end loop;

`        `return new;

`    `end if;

`    `if old.business\_stage\_current is distinct from new.business\_stage\_current then

`        `insert into cw.business\_stage\_history (

`            `chatwoot\_conversation\_id, old\_stage, new\_stage, changed\_at, change\_reason, change\_source

`        `)

`        `values (

`            `new.chatwoot\_conversation\_id,

`            `old.business\_stage\_current,

`            `new.business\_stage\_current,

`            `now(),

`            `'stage changed on sync',

`            `'sync'

`        `);

`    `end if;

`    `old\_labels := coalesce(old.labels, '{}'::text[]);

`    `for lbl in (

`        `select unnest(new\_labels)

`        `except

`        `select unnest(old\_labels)

`    `)

`    `loop

`        `insert into cw.conversation\_label\_history (

`            `chatwoot\_conversation\_id, label, action, changed\_at, change\_source

`        `)

`        `values (

`            `new.chatwoot\_conversation\_id,

`            `lbl,

`            `'added',

`            `now(),

`            `'sync'

`        `);

`    `end loop;

`    `for lbl in (

`        `select unnest(old\_labels)

`        `except

`        `select unnest(new\_labels)

`    `)

`    `loop

`        `insert into cw.conversation\_label\_history (

`            `chatwoot\_conversation\_id, label, action, changed\_at, change\_source

`        `)

`        `values (

`            `new.chatwoot\_conversation\_id,

`            `lbl,

`            `'removed',

`            `now(),

`            `'sync'

`        `);

`    `end loop;

`    `old\_j := coalesce(old.custom\_attributes, '{}'::jsonb);

`    `if old\_j is distinct from new\_j then

`        `for k in

`            `select key

`            `from (

`                `select jsonb\_object\_keys(old\_j) as key

`                `union

`                `select jsonb\_object\_keys(new\_j) as key

`            `) s

`        `loop

`            `if (old\_j -> k) is distinct from (new\_j -> k) then

`                `insert into cw.conversation\_attribute\_history (

`                    `chatwoot\_conversation\_id, attribute\_key, old\_value, new\_value, changed\_at, change\_source

`                `)

`                `values (

`                    `new.chatwoot\_conversation\_id,

`                    `k,

`                    `old\_j -> k,

`                    `new\_j -> k,

`                    `now(),

`                    `'sync'

`                `);

`            `end if;

`        `end loop;

`    `end if;

`    `return new;

end;

$$;

create unique index if not exists attribute\_definitions\_attribute\_scope\_attribute\_key\_key

`    `on cw.attribute\_definitions (attribute\_scope, attribute\_key);

create unique index if not exists contact\_inboxes\_chatwoot\_contact\_id\_chatwoot\_inbox\_id\_sourc\_key

`    `on cw.contact\_inboxes (chatwoot\_contact\_id, chatwoot\_inbox\_id, source\_id);

create index if not exists idx\_contacts\_current\_lead\_identity

`    `on cw.contacts\_current (lead\_identity\_key);

create index if not exists idx\_contacts\_current\_last\_seen

`    `on cw.contacts\_current (last\_seen\_at desc);

create index if not exists idx\_contacts\_current\_custom\_attrs\_gin

`    `on cw.contacts\_current using gin (custom\_attributes);

create index if not exists idx\_contacts\_current\_additional\_attrs\_gin

`    `on cw.contacts\_current using gin (additional\_attributes);

create index if not exists idx\_conversations\_current\_contact

`    `on cw.conversations\_current (chatwoot\_contact\_id);

create index if not exists idx\_conversations\_current\_status

`    `on cw.conversations\_current (status);

create index if not exists idx\_conversations\_current\_stage

`    `on cw.conversations\_current (business\_stage\_current);

create index if not exists idx\_conversations\_current\_last\_activity

`    `on cw.conversations\_current (last\_activity\_at\_chatwoot desc);

create index if not exists idx\_conversations\_current\_labels\_gin

`    `on cw.conversations\_current using gin (labels);

create index if not exists idx\_conversations\_current\_custom\_attrs\_gin

`    `on cw.conversations\_current using gin (custom\_attributes);

create index if not exists idx\_messages\_conversation\_date

`    `on cw.messages (chatwoot\_conversation\_id, created\_at\_chatwoot desc);

create index if not exists idx\_messages\_contact\_date

`    `on cw.messages (chatwoot\_contact\_id, created\_at\_chatwoot desc);

create index if not exists idx\_messages\_content\_attrs\_gin

`    `on cw.messages using gin (content\_attributes);

create index if not exists idx\_contact\_attribute\_history\_lookup

`    `on cw.contact\_attribute\_history (chatwoot\_contact\_id, attribute\_key, changed\_at desc);

create unique index if not exists contact\_attribute\_history\_event\_key\_idx

`    `on cw.contact\_attribute\_history (event\_key)

`    `where event\_key is not null;

create index if not exists idx\_conversation\_attribute\_history\_lookup

`    `on cw.conversation\_attribute\_history (chatwoot\_conversation\_id, attribute\_key, changed\_at desc);

create unique index if not exists conversation\_attribute\_history\_event\_key\_idx

`    `on cw.conversation\_attribute\_history (event\_key)

`    `where event\_key is not null;

create index if not exists idx\_conversation\_label\_history\_lookup

`    `on cw.conversation\_label\_history (chatwoot\_conversation\_id, label, changed\_at desc);

create index if not exists idx\_business\_stage\_history\_lookup

`    `on cw.business\_stage\_history (chatwoot\_conversation\_id, changed\_at desc);

create index if not exists idx\_raw\_ingest\_lookup

`    `on cw.raw\_ingest (entity\_type, chatwoot\_entity\_id, fetched\_at desc);

create index if not exists idx\_raw\_ingest\_payload\_gin

`    `on cw.raw\_ingest using gin (payload);

create index if not exists idx\_reporting\_events\_lookup

`    `on cw.reporting\_events (chatwoot\_conversation\_id, name, created\_at\_chatwoot desc);

create index if not exists idx\_reporting\_events\_date

`    `on cw.reporting\_events (event\_start\_time, event\_end\_time);

create index if not exists idx\_daily\_metrics\_lookup

`    `on cw.daily\_metrics (metric\_date desc, metric\_scope, metric\_name);

drop trigger if exists trg\_account\_config\_updated\_at on cw.account\_config;

create trigger trg\_account\_config\_updated\_at

before update on cw.account\_config

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_sync\_cursor\_updated\_at on cw.sync\_cursor;

create trigger trg\_sync\_cursor\_updated\_at

before update on cw.sync\_cursor

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_inboxes\_updated\_at on cw.inboxes;

create trigger trg\_inboxes\_updated\_at

before update on cw.inboxes

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_teams\_updated\_at on cw.teams;

create trigger trg\_teams\_updated\_at

before update on cw.teams

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_attribute\_definitions\_updated\_at on cw.attribute\_definitions;

create trigger trg\_attribute\_definitions\_updated\_at

before update on cw.attribute\_definitions

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_contacts\_current\_updated\_at on cw.contacts\_current;

create trigger trg\_contacts\_current\_updated\_at

before update on cw.contacts\_current

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_contact\_inboxes\_updated\_at on cw.contact\_inboxes;

create trigger trg\_contact\_inboxes\_updated\_at

before update on cw.contact\_inboxes

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_conversations\_current\_updated\_at on cw.conversations\_current;

create trigger trg\_conversations\_current\_updated\_at

before update on cw.conversations\_current

for each row execute function cw.set\_updated\_at();

drop trigger if exists trg\_capture\_contact\_attribute\_history on cw.contacts\_current;

create trigger trg\_capture\_contact\_attribute\_history

after insert or update of custom\_attributes on cw.contacts\_current

for each row execute function cw.capture\_contact\_attribute\_history();

drop trigger if exists trg\_capture\_conversation\_history on cw.conversations\_current;

create trigger trg\_capture\_conversation\_history

after insert or update of custom\_attributes, labels, business\_stage\_current on cw.conversations\_current

for each row execute function cw.capture\_conversation\_history();

-- ========================================================================

-- FIN BLOQUE 03: funciones, indices y triggers cw iniciales

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 04: vault para cron

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 04 hasta FIN BLOQUE 04, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE C - VAULT PARA PG\_CRON

-- Reemplaza los placeholders antes de ejecutar este bloque.

-- chatwoot\_sync\_jwt puede ser la service role key guardada en Vault,

-- porque se usa solo dentro de la base para invocar Edge Functions.

-- =============================================================

do $$

begin

`    `if not exists (select 1 from vault.secrets where name = 'chatwoot\_sync\_project\_url') then

`        `perform vault.create\_secret(

`            `'https://<PROJECT\_REF>.supabase.co',

`            `'chatwoot\_sync\_project\_url',

`            `'Supabase project URL used by pg\_cron to invoke Edge Functions'

`        `);

`    `end if;

`    `if not exists (select 1 from vault.secrets where name = 'chatwoot\_sync\_jwt') then

`        `perform vault.create\_secret(

`            `'<SUPABASE\_SERVICE\_ROLE\_KEY\_O\_JWT\_VALIDO>',

`            `'chatwoot\_sync\_jwt',

`            `'JWT used by pg\_cron to invoke Edge Functions'

`        `);

`    `end if;

end $$;

-- ========================================================================

-- FIN BLOQUE 04: vault para cron

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 05: migraciones locales cw

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 05 hasta FIN BLOQUE 05, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- MIGRACION LOCAL: 20260421134500\_create\_conversation\_label\_events.sql

-- =============================================================

create schema if not exists cw;

create table if not exists cw.conversation\_label\_events (

`    `id bigint generated by default as identity primary key,

`    `chatwoot\_conversation\_id bigint not null,

`    `previous\_labels text[] not null default '{}'::text[],

`    `next\_labels text[] not null default '{}'::text[],

`    `added\_labels text[] not null default '{}'::text[],

`    `removed\_labels text[] not null default '{}'::text[],

`    `event\_source text not null default 'sync\_diff',

`    `occurred\_at timestamp with time zone not null default now(),

`    `detected\_at timestamp with time zone not null default now(),

`    `raw\_payload jsonb not null default '{}'::jsonb,

`    `event\_key text unique,

`    `created\_at timestamp with time zone not null default now(),

`    `constraint conversation\_label\_events\_source\_check

`        `check (event\_source = any (array['dashboard', 'webhook', 'sync\_diff', 'repair']))

);

create index if not exists conversation\_label\_events\_conversation\_idx

`    `on cw.conversation\_label\_events (chatwoot\_conversation\_id);

create index if not exists conversation\_label\_events\_occurred\_idx

`    `on cw.conversation\_label\_events (occurred\_at);

create index if not exists conversation\_label\_events\_added\_gin\_idx

`    `on cw.conversation\_label\_events using gin (added\_labels);

create index if not exists conversation\_label\_events\_removed\_gin\_idx

`    `on cw.conversation\_label\_events using gin (removed\_labels);


-- =============================================================

-- MIGRACION LOCAL: 20260426190000\_harden\_chatwoot\_snapshots\_and\_sync.sql

-- =============================================================

-- Chatwoot current-state snapshots and reliable daily sync.

-- Additive only: keeps historical data and recalculates denormalized fields

-- from conversation attrs first, contact attrs second, legacy snapshot last.

alter table cw.conversations\_current

`    `add column if not exists conversation\_custom\_attributes jsonb not null default '{}'::jsonb,

`    `add column if not exists contact\_custom\_attributes jsonb not null default '{}'::jsonb;

with prepared as (

`    `select

`        `chatwoot\_conversation\_id,

`        `case

`            `when jsonb\_typeof(contact\_custom\_attributes) = 'object' and contact\_custom\_attributes <> '{}'::jsonb

` `then contact\_custom\_attributes

`            `when jsonb\_typeof(raw\_payload #> '{meta,sender,custom\_attributes}') = 'object' then raw\_payload #> 

'{meta,sender,custom\_attributes}'

`            `when jsonb\_typeof(meta #> '{sender,custom\_attributes}') = 'object' then meta #> 

'{sender,custom\_attributes}'

`            `else '{}'::jsonb

`        `end as next\_contact\_attrs,

`        `case

`            `when jsonb\_typeof(conversation\_custom\_attributes) = 'object' and conversation\_custom\_attributes <> 

'{}'::jsonb then conversation\_custom\_attributes

`            `when jsonb\_typeof(raw\_payload -> 'custom\_attributes') = 'object' then raw\_payload -> 

'custom\_attributes'

`            `else '{}'::jsonb

`        `end as next\_conversation\_attrs,

`        `case

`            `when jsonb\_typeof(custom\_attributes) = 'object' then custom\_attributes

`            `else '{}'::jsonb

`        `end as legacy\_snapshot

`    `from cw.conversations\_current

),

resolved as (

`    `select

`        `chatwoot\_conversation\_id,

`        `next\_contact\_attrs,

`        `next\_conversation\_attrs,

`        `legacy\_snapshot || next\_contact\_attrs || next\_conversation\_attrs as resolved\_attrs

`    `from prepared

)

update cw.conversations\_current c

set

`    `contact\_custom\_attributes = r.next\_contact\_attrs,

`    `conversation\_custom\_attributes = r.next\_conversation\_attrs,

`    `custom\_attributes = r.resolved\_attrs,

`    `nombre\_completo = nullif(r.resolved\_attrs ->> 'nombre\_completo', ''),

`    `fecha\_visita = nullif(r.resolved\_attrs ->> 'fecha\_visita', ''),

`    `hora\_visita = nullif(r.resolved\_attrs ->> 'hora\_visita', ''),

`    `agencia = nullif(r.resolved\_attrs ->> 'agencia', ''),

`    `celular = nullif(r.resolved\_attrs ->> 'celular', ''),

`    `correo = nullif(r.resolved\_attrs ->> 'correo', ''),

`    `campana = nullif(r.resolved\_attrs ->> 'campana', ''),

`    `ciudad = nullif(r.resolved\_attrs ->> 'ciudad', ''),

`    `edad = nullif(r.resolved\_attrs ->> 'edad', ''),

`    `canal = nullif(r.resolved\_attrs ->> 'canal', ''),

`    `agente = case

`        `when lower(coalesce(r.resolved\_attrs ->> 'agente', '')) in ('true', '1', 'yes', 'si', 'sí') then true

`        `when lower(coalesce(r.resolved\_attrs ->> 'agente', '')) in ('false', '0', 'no') then false

`        `else c.agente

`    `end,

`    `score\_interes = case

`        `when nullif(r.resolved\_attrs ->> 'score\_interes', '') ~ '^-?[0-9]+(\.[0-9]+)?$'

`            `then (r.resolved\_attrs ->> 'score\_interes')::numeric

`        `else c.score\_interes

`    `end,

`    `monto\_operacion = coalesce(nullif(r.resolved\_attrs ->> 'monto\_operacion', ''), c.monto\_operacion),

`    `fecha\_monto\_operacion = case

`        `when nullif(r.resolved\_attrs ->> 'fecha\_monto\_operacion', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'

`            `then (r.resolved\_attrs ->> 'fecha\_monto\_operacion')::timestamptz

`        `else c.fecha\_monto\_operacion

`    `end,

`    `updated\_at = now()

from resolved r

where c.chatwoot\_conversation\_id = r.chatwoot\_conversation\_id;

create index if not exists idx\_cw\_conversations\_current\_created\_at\_chatwoot

`    `on cw.conversations\_current (created\_at\_chatwoot desc);

create index if not exists idx\_cw\_conversations\_current\_last\_activity\_at\_chatwoot

`    `on cw.conversations\_current (last\_activity\_at\_chatwoot desc);

create index if not exists idx\_cw\_conversations\_current\_updated\_at\_chatwoot

`    `on cw.conversations\_current (updated\_at\_chatwoot desc);

create index if not exists idx\_cw\_conversations\_current\_fecha\_monto\_operacion

`    `on cw.conversations\_current (fecha\_monto\_operacion desc);

create index if not exists idx\_cw\_conversations\_current\_labels\_gin

`    `on cw.conversations\_current using gin (labels);

create index if not exists idx\_cw\_conversations\_current\_custom\_attrs\_gin

`    `on cw.conversations\_current using gin (custom\_attributes);

create index if not exists idx\_cw\_conversations\_current\_conversation\_attrs\_gin

`    `on cw.conversations\_current using gin (conversation\_custom\_attributes);

create index if not exists idx\_cw\_conversations\_current\_contact\_attrs\_gin

`    `on cw.conversations\_current using gin (contact\_custom\_attributes);

create index if not exists idx\_cw\_conversations\_current\_resolved\_monto

`    `on cw.conversations\_current ((custom\_attributes ->> 'monto\_operacion'));

create index if not exists idx\_cw\_messages\_created\_at\_chatwoot

`    `on cw.messages (created\_at\_chatwoot desc);

create or replace view cw.sync\_health as

with latest\_run as (

`    `select \*

`    `from cw.sync\_runs

`    `order by started\_at desc

`    `limit 1

),

latest\_net as (

`    `select

`        `id,

`        `status\_code,

`        `content,

`        `timed\_out,

`        `error\_msg,

`        `created

`    `from net.\_http\_response

`    `order by created desc

`    `limit 1

),

active\_job as (

`    `select

`        `jobid,

`        `schedule,

`        `active

`    `from cron.job

`    `where jobname = 'sync-chatwoot-diario'

`    `order by jobid desc

`    `limit 1

)

select

`    `lr.id as latest\_sync\_run\_id,

`    `lr.sync\_type,

`    `lr.status as latest\_sync\_status,

`    `lr.started\_at,

`    `lr.finished\_at,

`    `extract(epoch from (coalesce(lr.finished\_at, now()) - lr.started\_at))::integer as duration\_seconds,

`    `lr.stats,

`    `lr.error\_message,

`    `nullif(lr.stats ->> 'pages', '')::integer as pages\_count,

`    `nullif(lr.stats ->> 'conversations', '')::integer as conversations\_count,

`    `nullif(lr.stats ->> 'contacts', '')::integer as contacts\_count,

`    `nullif(lr.stats ->> 'messages', '')::integer as messages\_count,

`    `ln.id as latest\_pg\_net\_request\_id,

`    `ln.status\_code as latest\_pg\_net\_status\_code,

`    `left(ln.content, 700) as latest\_pg\_net\_content,

`    `ln.timed\_out as latest\_pg\_net\_timed\_out,

`    `ln.error\_msg as latest\_pg\_net\_error,

`    `ln.created as latest\_pg\_net\_created\_at,

`    `aj.jobid as cron\_job\_id,

`    `aj.schedule as cron\_schedule,

`    `aj.active as cron\_active

from (select 1) anchor

left join latest\_run lr on true

left join latest\_net ln on true

left join active\_job aj on true;

do $$

declare

`    `table\_name text;

`    `dashboard\_tables text[] := array[

`        `'account\_config',

`        `'sync\_cursor',

`        `'sync\_runs',

`        `'inboxes',

`        `'teams',

`        `'attribute\_definitions',

`        `'contacts\_current',

`        `'contact\_inboxes',

`        `'conversations\_current',

`        `'messages',

`        `'reporting\_events',

`        `'daily\_metrics',

`        `'automated\_reports',

`        `'dashboard\_tag\_settings',

`        `'conversation\_label\_events'

`    `];

`    `protected\_tables text[] := array[

`        `'raw\_ingest',

`        `'contact\_attribute\_history',

`        `'conversation\_attribute\_history',

`        `'conversation\_label\_history',

`        `'business\_stage\_history'

`    `];

begin

`    `foreach table\_name in array dashboard\_tables loop

`        `execute format('alter table cw.%I enable row level security', table\_name);

`        `if not exists (

`            `select 1

`            `from pg\_policies

`            `where schemaname = 'cw'

`              `and tablename = table\_name

`              `and policyname = 'authenticated\_all'

`        `) then

`            `execute format(

`                `'create policy authenticated\_all on cw.%I for all to authenticated using (true) with check 

(true)',

`                `table\_name

`            `);

`        `end if;

`    `end loop;

`    `foreach table\_name in array protected\_tables loop

`        `execute format('alter table cw.%I enable row level security', table\_name);

`    `end loop;

end $$;

revoke all on all tables in schema cw from anon;

grant usage on schema cw to authenticated;

grant select, insert, update, delete on all tables in schema cw to authenticated;

grant usage, select on all sequences in schema cw to authenticated;

grant select on cw.sync\_health to authenticated;

do $$

declare

`    `existing\_command text;

`    `existing\_bearer text;

begin

`    `select command

`    `into existing\_command

`    `from cron.job

`    `where jobname = 'sync-chatwoot-diario'

`    `order by jobid desc

`    `limit 1;

`    `existing\_bearer := substring(coalesce(existing\_command, '') from 'Bearer[[:space:]]+([A-Za-z0-9\_.-]+)');

`    `if not exists (select 1 from vault.secrets where name = 'chatwoot\_sync\_project\_url') then

`        `perform vault.create\_secret(

`            `'https://<PROJECT\_REF>.supabase.co',

`            `'chatwoot\_sync\_project\_url',

`            `'Supabase project URL used by pg\_cron to invoke chatwoot-sync'

`        `);

`    `end if;

`    `if existing\_bearer is not null

`       `and not exists (select 1 from vault.secrets where name = 'chatwoot\_sync\_jwt') then

`        `perform vault.create\_secret(

`            `existing\_bearer,

`            `'chatwoot\_sync\_jwt',

`            `'JWT used by pg\_cron to invoke chatwoot-sync'

`        `);

`    `end if;

end $$;

do $$

declare

`    `job record;

begin

`    `for job in

`        `select jobid

`        `from cron.job

`        `where jobname = 'sync-chatwoot-diario'

`    `loop

`        `perform cron.unschedule(job.jobid);

`    `end loop;

end $$;

select cron.schedule(

`    `'sync-chatwoot-diario',

`    `'1 5 \* \* \*',

`    `$$

`    `select

`        `net.http\_post(

`            `url := (select decrypted\_secret from vault.decrypted\_secrets where name = 

'chatwoot\_sync\_project\_url') || '/functions/v1/chatwoot-sync',

`            `headers := jsonb\_build\_object(

`                `'Content-Type', 'application/json',

`                `'Authorization', 'Bearer ' || (select decrypted\_secret from vault.decrypted\_secrets where name =

` `'chatwoot\_sync\_jwt')

`            `),

`            `body := '{"mode":"full","window\_hours":72,"sync\_messages":"recent"}'::jsonb,

`            `timeout\_milliseconds := 60000

`        `) as request\_id;

`    `$$

)

where not exists (

`    `select 1

`    `from cron.job

`    `where jobname = 'sync-chatwoot-diario'

);


-- =============================================================

-- MIGRACION LOCAL: 20260426202500\_grant\_cw\_to\_service\_role.sql

-- =============================================================

-- Edge Functions use the Supabase service role key. RLS bypass still requires

-- table privileges on non-public schemas, so grant cw access to service\_role

-- without reopening anon access.

grant usage on schema cw to service\_role;

grant select, insert, update, delete on all tables in schema cw to service\_role;

grant usage, select on all sequences in schema cw to service\_role;


-- =============================================================

-- MIGRACION LOCAL: 20260427165000\_reporting\_exports\_and\_scheduled\_runs.sql

-- =============================================================

alter table cw.automated\_reports

`    `add column if not exists report\_scope text not null default 'tab',

`    `add column if not exists tab\_ids text[] not null default '{}'::text[],

`    `add column if not exists critical\_profile\_key text,

`    `add column if not exists file\_formats text[] not null default array['excel']::text[],

`    `add column if not exists date\_range\_mode text not null default 'closed\_period',

`    `add column if not exists filters jsonb not null default '{}'::jsonb,

`    `add column if not exists created\_by uuid references auth.users(id) on delete set null,

`    `add column if not exists created\_by\_email text,

`    `add column if not exists last\_status text,

`    `add column if not exists last\_error text;

do $$

begin

`    `if not exists (

`        `select 1

`        `from pg\_constraint

`        `where conname = 'automated\_reports\_scope\_check'

`          `and conrelid = 'cw.automated\_reports'::regclass

`    `) then

`        `alter table cw.automated\_reports

`            `add constraint automated\_reports\_scope\_check

`            `check (report\_scope in ('tab', 'critical\_profile')) not valid;

`    `end if;

end $$;

alter table cw.automated\_reports

`    `validate constraint automated\_reports\_scope\_check;

do $$

begin

`    `if not exists (

`        `select 1

`        `from pg\_constraint

`        `where conname = 'automated\_reports\_date\_range\_mode\_check'

`          `and conrelid = 'cw.automated\_reports'::regclass

`    `) then

`        `alter table cw.automated\_reports

`            `add constraint automated\_reports\_date\_range\_mode\_check

`            `check (date\_range\_mode in ('closed\_period', 'current\_filters')) not valid;

`    `end if;

end $$;

alter table cw.automated\_reports

`    `validate constraint automated\_reports\_date\_range\_mode\_check;

create index if not exists automated\_reports\_active\_schedule\_idx

`    `on cw.automated\_reports (is\_active, frequency, schedule\_time);

create index if not exists automated\_reports\_scope\_idx

`    `on cw.automated\_reports (report\_scope, critical\_profile\_key);

create table if not exists cw.automated\_report\_runs (

`    `id uuid primary key default gen\_random\_uuid(),

`    `automated\_report\_id uuid references cw.automated\_reports(id) on delete set null,

`    `status text not null default 'running' check (status in ('running', 'success', 'error', 'skipped')),

`    `recipients text,

`    `file\_formats text[] not null default '{}'::text[],

`    `report\_scope text,

`    `tab\_ids text[] not null default '{}'::text[],

`    `critical\_profile\_key text,

`    `scheduled\_for timestamptz,

`    `started\_at timestamptz not null default now(),

`    `finished\_at timestamptz,

`    `error\_message text,

`    `metadata jsonb not null default '{}'::jsonb

);

create index if not exists automated\_report\_runs\_report\_started\_idx

`    `on cw.automated\_report\_runs (automated\_report\_id, started\_at desc);

create index if not exists automated\_report\_runs\_status\_started\_idx

`    `on cw.automated\_report\_runs (status, started\_at desc);

alter table cw.automated\_reports enable row level security;

alter table cw.automated\_report\_runs enable row level security;

drop policy if exists "authenticated manage automated reports" on cw.automated\_reports;

create policy "authenticated manage automated reports"

`    `on cw.automated\_reports

`    `for all

`    `to authenticated

`    `using (true)

`    `with check (true);

drop policy if exists "authenticated read automated report runs" on cw.automated\_report\_runs;

create policy "authenticated read automated report runs"

`    `on cw.automated\_report\_runs

`    `for select

`    `to authenticated

`    `using (true);

grant usage on schema cw to authenticated, service\_role;

grant select, insert, update, delete on cw.automated\_reports to authenticated, service\_role;

grant select on cw.automated\_report\_runs to authenticated;

grant all on cw.automated\_report\_runs to service\_role;

do $$

declare

`    `job record;

begin

`    `for job in

`        `select jobid

`        `from cron.job

`        `where jobname = 'send-scheduled-reports'

`    `loop

`        `perform cron.unschedule(job.jobid);

`    `end loop;

end $$;

select cron.schedule(

`    `'send-scheduled-reports',

`    `'\*/5 \* \* \* \*',

`    `$$

`    `select

`        `net.http\_post(

`            `url := (select decrypted\_secret from vault.decrypted\_secrets where name = 

'chatwoot\_sync\_project\_url') || '/functions/v1/send-scheduled-reports',

`            `headers := jsonb\_build\_object(

`                `'Content-Type', 'application/json',

`                `'Authorization', 'Bearer ' || (select decrypted\_secret from vault.decrypted\_secrets where name =

` `'chatwoot\_sync\_jwt')

`            `),

`            `body := jsonb\_build\_object('source', 'pg\_cron'),

`            `timeout\_milliseconds := 60000

`        `) as request\_id;

`    `$$

);


-- =============================================================

-- MIGRACION LOCAL: 20260427220500\_backfill\_chatwoot\_inbox\_channel.sql

-- =============================================================

-- Backfill denormalized channel labels from the authoritative Chatwoot inbox.

-- This keeps contact/conversation custom attribute snapshots intact and only fixes

-- the resolved snapshot used by dashboard KPIs, tables and automated reports.

with channel\_sources as (

`    `select

`        `c.chatwoot\_conversation\_id,

`        `c.custom\_attributes,

`        `lower(coalesce(c.raw\_payload ->> 'channel\_type', '')) as raw\_channel\_type,

`        `lower(coalesce(i.channel\_type, '')) as inbox\_channel\_type,

`        `lower(concat\_ws(

`            `' ',

`            `c.raw\_payload ->> 'channel\_type',

`            `c.raw\_payload ->> 'channel\_name',

`            `c.raw\_payload ->> 'source',

`            `c.raw\_payload ->> 'provider',

`            `c.raw\_payload #>> '{additional\_attributes,channel}',

`            `c.raw\_payload #>> '{additional\_attributes,social\_channel}',

`            `c.raw\_payload #>> '{meta,sender,additional\_attributes,channel}',

`            `c.raw\_payload #>> '{meta,sender,additional\_attributes,social\_channel}',

`            `c.raw\_payload #>> '{meta,sender,additional\_attributes,provider}',

`            `c.raw\_payload #>> '{meta,sender,additional\_attributes,platform}',

`            `c.raw\_payload #>> '{inbox,name}',

`            `c.raw\_payload #>> '{inbox,channel\_type}',

`            `c.raw\_payload #>> '{inbox,website\_url}',

`            `i.name,

`            `i.channel\_type,

`            `i.website\_url,

`            `c.conversation\_custom\_attributes ->> 'canal',

`            `c.contact\_custom\_attributes ->> 'canal',

`            `c.custom\_attributes ->> 'canal',

`            `c.canal

`        `)) as fallback\_hints

`    `from cw.conversations\_current c

`    `left join cw.inboxes i

`        `on i.chatwoot\_inbox\_id = c.chatwoot\_inbox\_id

),

resolved as (

`    `select

`        `chatwoot\_conversation\_id,

`        `custom\_attributes,

`        `case

`            `when raw\_channel\_type like '%whatsapp%' or inbox\_channel\_type like '%whatsapp%' then 'WhatsApp'

`            `when raw\_channel\_type like '%instagram%' or inbox\_channel\_type like '%instagram%' then 'Instagram'

`            `when raw\_channel\_type like '%facebook%' or raw\_channel\_type like '%messenger%'

`                `or inbox\_channel\_type like '%facebook%' or inbox\_channel\_type like '%messenger%' then 'Facebook'

`            `when raw\_channel\_type like '%telegram%' or inbox\_channel\_type like '%telegram%' then 'Telegram'

`            `when raw\_channel\_type like '%tiktok%' or inbox\_channel\_type like '%tiktok%' then 'TikTok'

`            `when raw\_channel\_type like '%webwidget%' or raw\_channel\_type like '%web\_widget%' or raw\_channel\_type

` `like '%website%'

`                `or inbox\_channel\_type like '%webwidget%' or inbox\_channel\_type like '%web\_widget%' or 

inbox\_channel\_type like '%website%' then 'Sitio web'

`            `when fallback\_hints like '%whatsapp%' or fallback\_hints like '%wa.me%' then 'WhatsApp'

`            `when fallback\_hints like '%instagram%' then 'Instagram'

`            `when fallback\_hints like '%facebook%' or fallback\_hints like '%messenger%' then 'Facebook'

`            `when fallback\_hints like '%telegram%' or fallback\_hints like '%t.me%' then 'Telegram'

`            `when fallback\_hints like '%tiktok%' or fallback\_hints like '%tik tok%' then 'TikTok'

`            `when fallback\_hints like '%webwidget%' or fallback\_hints like '%web\_widget%'

`                `or fallback\_hints like '%web widget%' or fallback\_hints like '%website%'

`                `or fallback\_hints like '%web site%' or fallback\_hints like '%sitio web%'

`                `or fallback\_hints like '%pagina web%' or fallback\_hints like '%livechat%'

`                `or fallback\_hints like '%live chat%' then 'Sitio web'

`            `else null

`        `end as resolved\_channel

`    `from channel\_sources

)

update cw.conversations\_current c

set

`    `canal = r.resolved\_channel,

`    `custom\_attributes = jsonb\_set(

`        `case

`            `when jsonb\_typeof(coalesce(c.custom\_attributes, '{}'::jsonb)) = 'object'

`                `then coalesce(c.custom\_attributes, '{}'::jsonb)

`            `else '{}'::jsonb

`        `end,

`        `'{canal}',

`        `to\_jsonb(r.resolved\_channel),

`        `true

`    `),

`    `updated\_at = now()

from resolved r

where c.chatwoot\_conversation\_id = r.chatwoot\_conversation\_id

`  `and r.resolved\_channel is not null

`  `and (

`      `c.canal is distinct from r.resolved\_channel

`      `or lower(coalesce(c.custom\_attributes ->> 'canal', '')) in ('', 'otro', 'other', 'unknown', 'sin canal', 

'n/a', 'na')

`  `);


-- =============================================================

-- MIGRACION LOCAL: 20260427225200\_enforce\_chatwoot\_inbox\_channel.sql

-- =============================================================

-- Keep the resolved dashboard channel coherent even if an older writer omits it.

-- Chatwoot inbox metadata is the authoritative source for the transport channel.

create or replace function cw.resolve\_chatwoot\_channel\_label(

`    `p\_raw\_payload jsonb,

`    `p\_custom\_attributes jsonb,

`    `p\_contact\_custom\_attributes jsonb,

`    `p\_conversation\_custom\_attributes jsonb,

`    `p\_current\_canal text,

`    `p\_inbox\_id bigint

)

returns text

language plpgsql

stable

as $$

declare

`    `v\_inbox record;

`    `v\_raw\_channel\_type text := lower(coalesce(p\_raw\_payload ->> 'channel\_type', ''));

`    `v\_inbox\_channel\_type text := '';

`    `v\_hints text;

`    `v\_clean\_current text := nullif(btrim(coalesce(p\_current\_canal, '')), '');

`    `v\_clean\_attr text := nullif(btrim(coalesce(

`        `p\_conversation\_custom\_attributes ->> 'canal',

`        `p\_contact\_custom\_attributes ->> 'canal',

`        `p\_custom\_attributes ->> 'canal',

`        `''

`    `)), '');

begin

`    `select i.name, i.channel\_type, i.website\_url, i.website\_token

`      `into v\_inbox

`      `from cw.inboxes i

`     `where i.chatwoot\_inbox\_id = p\_inbox\_id

`     `limit 1;

`    `v\_inbox\_channel\_type := lower(coalesce(v\_inbox.channel\_type, ''));

`    `v\_hints := lower(concat\_ws(

`        `' ',

`        `p\_raw\_payload ->> 'channel\_type',

`        `p\_raw\_payload ->> 'channel\_name',

`        `p\_raw\_payload ->> 'source',

`        `p\_raw\_payload ->> 'provider',

`        `p\_raw\_payload #>> '{additional\_attributes,channel}',

`        `p\_raw\_payload #>> '{additional\_attributes,social\_channel}',

`        `p\_raw\_payload #>> '{meta,sender,additional\_attributes,channel}',

`        `p\_raw\_payload #>> '{meta,sender,additional\_attributes,social\_channel}',

`        `p\_raw\_payload #>> '{meta,sender,additional\_attributes,provider}',

`        `p\_raw\_payload #>> '{meta,sender,additional\_attributes,platform}',

`        `p\_raw\_payload #>> '{inbox,name}',

`        `p\_raw\_payload #>> '{inbox,channel\_type}',

`        `p\_raw\_payload #>> '{inbox,website\_url}',

`        `v\_inbox.name,

`        `v\_inbox.channel\_type,

`        `v\_inbox.website\_url,

`        `v\_inbox.website\_token,

`        `v\_clean\_attr,

`        `v\_clean\_current

`    `));

`    `return case

`        `when v\_raw\_channel\_type like '%whatsapp%' or v\_inbox\_channel\_type like '%whatsapp%' then 'WhatsApp'

`        `when v\_raw\_channel\_type like '%instagram%' or v\_inbox\_channel\_type like '%instagram%' then 'Instagram'

`        `when v\_raw\_channel\_type like '%facebook%' or v\_raw\_channel\_type like '%messenger%'

`            `or v\_inbox\_channel\_type like '%facebook%' or v\_inbox\_channel\_type like '%messenger%' then 'Facebook'

`        `when v\_raw\_channel\_type like '%telegram%' or v\_inbox\_channel\_type like '%telegram%' then 'Telegram'

`        `when v\_raw\_channel\_type like '%tiktok%' or v\_inbox\_channel\_type like '%tiktok%' then 'TikTok'

`        `when v\_raw\_channel\_type like '%webwidget%' or v\_raw\_channel\_type like '%web\_widget%' or 

v\_raw\_channel\_type like '%website%'

`            `or v\_inbox\_channel\_type like '%webwidget%' or v\_inbox\_channel\_type like '%web\_widget%' or 

v\_inbox\_channel\_type like '%website%' then 'Sitio web'

`        `when v\_hints like '%whatsapp%' or v\_hints like '%wa.me%' then 'WhatsApp'

`        `when v\_hints like '%instagram%' then 'Instagram'

`        `when v\_hints like '%facebook%' or v\_hints like '%messenger%' then 'Facebook'

`        `when v\_hints like '%telegram%' or v\_hints like '%t.me%' then 'Telegram'

`        `when v\_hints like '%tiktok%' or v\_hints like '%tik tok%' then 'TikTok'

`        `when v\_hints like '%webwidget%' or v\_hints like '%web\_widget%'

`            `or v\_hints like '%web widget%' or v\_hints like '%website%'

`            `or v\_hints like '%web site%' or v\_hints like '%sitio web%'

`            `or v\_hints like '%pagina web%' or v\_hints like '%livechat%'

`            `or v\_hints like '%live chat%' then 'Sitio web'

`        `when lower(coalesce(v\_clean\_current, '')) not in ('', 'otro', 'other', 'unknown', 'sin canal', 'n/a', 

'na') then v\_clean\_current

`        `when lower(coalesce(v\_clean\_attr, '')) not in ('', 'otro', 'other', 'unknown', 'sin canal', 'n/a', 'na')

` `then v\_clean\_attr

`        `else null

`    `end;

end;

$$;

create or replace function cw.set\_resolved\_chatwoot\_channel()

returns trigger

language plpgsql

as $$

declare

`    `v\_resolved\_channel text;

begin

`    `v\_resolved\_channel := cw.resolve\_chatwoot\_channel\_label(

`        `coalesce(new.raw\_payload, '{}'::jsonb),

`        `coalesce(new.custom\_attributes, '{}'::jsonb),

`        `coalesce(new.contact\_custom\_attributes, '{}'::jsonb),

`        `coalesce(new.conversation\_custom\_attributes, '{}'::jsonb),

`        `new.canal,

`        `new.chatwoot\_inbox\_id

`    `);

`    `if v\_resolved\_channel is not null then

`        `new.canal := v\_resolved\_channel;

`        `new.custom\_attributes := jsonb\_set(

`            `case

`                `when jsonb\_typeof(coalesce(new.custom\_attributes, '{}'::jsonb)) = 'object'

`                    `then coalesce(new.custom\_attributes, '{}'::jsonb)

`                `else '{}'::jsonb

`            `end,

`            `'{canal}',

`            `to\_jsonb(v\_resolved\_channel),

`            `true

`        `);

`    `end if;

`    `return new;

end;

$$;

drop trigger if exists conversations\_current\_resolve\_channel\_biu on cw.conversations\_current;

create trigger conversations\_current\_resolve\_channel\_biu

before insert or update of

`    `chatwoot\_inbox\_id,

`    `raw\_payload,

`    `canal,

`    `custom\_attributes,

`    `contact\_custom\_attributes,

`    `conversation\_custom\_attributes

on cw.conversations\_current

for each row

execute function cw.set\_resolved\_chatwoot\_channel();


-- =============================================================

-- MIGRACION LOCAL: 20260429123000\_commercial\_current\_state\_audit.sql

-- =============================================================

-- Separate current commercial accounting from historical commercial audit.

alter table cw.conversation\_attribute\_history

`    `add column if not exists event\_key text;

alter table cw.contact\_attribute\_history

`    `add column if not exists event\_key text;

update cw.conversation\_attribute\_history

set event\_key = concat\_ws(':', 'conversation\_attr', id::text)

where event\_key is null;

update cw.contact\_attribute\_history

set event\_key = concat\_ws(':', 'contact\_attr', id::text)

where event\_key is null;

create unique index if not exists conversation\_attribute\_history\_event\_key\_idx

`    `on cw.conversation\_attribute\_history (event\_key)

`    `where event\_key is not null;

create unique index if not exists contact\_attribute\_history\_event\_key\_idx

`    `on cw.contact\_attribute\_history (event\_key)

`    `where event\_key is not null;

with resolved as (

`    `select

`        `chatwoot\_conversation\_id,

`        `coalesce(contact\_custom\_attributes, '{}'::jsonb)

`            `|| coalesce(conversation\_custom\_attributes, '{}'::jsonb) as attrs

`    `from cw.conversations\_current

)

update cw.conversations\_current c

set

`    `custom\_attributes = r.attrs,

`    `nombre\_completo = nullif(r.attrs ->> 'nombre\_completo', ''),

`    `fecha\_visita = nullif(r.attrs ->> 'fecha\_visita', ''),

`    `hora\_visita = nullif(r.attrs ->> 'hora\_visita', ''),

`    `agencia = nullif(r.attrs ->> 'agencia', ''),

`    `celular = nullif(r.attrs ->> 'celular', ''),

`    `correo = nullif(r.attrs ->> 'correo', ''),

`    `campana = nullif(r.attrs ->> 'campana', ''),

`    `ciudad = nullif(r.attrs ->> 'ciudad', ''),

`    `edad = nullif(r.attrs ->> 'edad', ''),

`    `canal = coalesce(nullif(r.attrs ->> 'canal', ''), c.canal),

`    `business\_stage\_current = nullif(r.attrs ->> 'business\_stage', ''),

`    `agente = case

`        `when lower(coalesce(r.attrs ->> 'agente', '')) in ('true', '1', 'yes', 'si', 'sí') then true

`        `when lower(coalesce(r.attrs ->> 'agente', '')) in ('false', '0', 'no') then false

`        `else null

`    `end,

`    `score\_interes = case

`        `when nullif(r.attrs ->> 'score\_interes', '') ~ '^-?[0-9]+(\.[0-9]+)?$'

`            `then (r.attrs ->> 'score\_interes')::numeric

`        `else null

`    `end,

`    `monto\_operacion = nullif(r.attrs ->> 'monto\_operacion', ''),

`    `fecha\_monto\_operacion = case

`        `when nullif(r.attrs ->> 'fecha\_monto\_operacion', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'

`            `then (r.attrs ->> 'fecha\_monto\_operacion')::timestamptz

`        `else null

`    `end,

`    `updated\_at = now()

from resolved r

where c.chatwoot\_conversation\_id = r.chatwoot\_conversation\_id;

create or replace view cw.commercial\_audit\_events as

with tracked\_attribute\_events as (

`    `select

`        `concat('conversation\_attr:', h.id::text) as event\_key,

`        `h.id,

`        `h.chatwoot\_conversation\_id,

`        `case

`            `when h.attribute\_key = 'monto\_operacion'

`                 `and h.old\_value is not null

`                 `and (h.new\_value is null or h.new\_value::text in ('null', '""'))

`                `then 'monto\_eliminado'

`            `when h.attribute\_key = 'monto\_operacion'

`                `then 'monto\_actualizado'

`            `else 'atributo\_comercial\_actualizado'

`        `end as event\_type,

`        `h.attribute\_key as field\_name,

`        `h.attribute\_key,

`        `h.old\_value as previous\_value,

`        `h.new\_value as current\_value,

`        `h.old\_value as historical\_value,

`        `h.changed\_at,

`        `h.created\_at as detected\_at,

`        `h.change\_source,

`        `case

`            `when h.attribute\_key = 'monto\_operacion'

`                 `and h.old\_value is not null

`                 `and (h.new\_value is null or h.new\_value::text in ('null', '""'))

`                `then 'monto\_eliminado'

`            `when h.attribute\_key = 'monto\_operacion'

`                `then 'monto\_actualizado'

`            `else 'dato\_comercial\_actualizado'

`        `end as business\_impact,

`        `jsonb\_build\_object('source\_table', 'conversation\_attribute\_history') as raw\_payload

`    `from cw.conversation\_attribute\_history h

`    `where h.attribute\_key in (

`        `'monto\_operacion',

`        `'fecha\_monto\_operacion',

`        `'score\_interes',

`        `'score',

`        `'lead\_score',

`        `'puntaje',

`        `'responsable',

`        `'campana',

`        `'utm\_campaign',

`        `'business\_stage'

`    `)

),

tracked\_contact\_attribute\_events as (

`    `select

`        `concat('contact\_attr:', h.id::text, ':', c.chatwoot\_conversation\_id::text) as event\_key,

`        `h.id,

`        `c.chatwoot\_conversation\_id,

`        `'atributo\_comercial\_contacto\_actualizado' as event\_type,

`        `h.attribute\_key as field\_name,

`        `h.attribute\_key,

`        `h.old\_value as previous\_value,

`        `h.new\_value as current\_value,

`        `h.old\_value as historical\_value,

`        `h.changed\_at,

`        `h.created\_at as detected\_at,

`        `h.change\_source,

`        `'dato\_comercial\_actualizado' as business\_impact,

`        `jsonb\_build\_object('source\_table', 'contact\_attribute\_history') as raw\_payload

`    `from cw.contact\_attribute\_history h

`    `join cw.conversations\_current c

`      `on c.chatwoot\_contact\_id = h.chatwoot\_contact\_id

`    `where h.attribute\_key in (

`        `'monto\_operacion',

`        `'fecha\_monto\_operacion',

`        `'score\_interes',

`        `'score',

`        `'lead\_score',

`        `'puntaje',

`        `'responsable',

`        `'campana',

`        `'utm\_campaign'

`    `)

),

tracked\_label\_events as (

`    `select

`        `concat('label\_event:', e.id::text) as event\_key,

`        `e.id,

`        `e.chatwoot\_conversation\_id,

`        `case

`            `when not (coalesce(c.labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[])

`                 `and (

`                    `coalesce(e.previous\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.next\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.added\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.removed\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                 `)

`                `then 'venta\_historica\_no\_vigente'

`            `else 'evento\_etiqueta\_venta'

`        `end as event\_type,

`        `'labels'::text as field\_name,

`        `'labels'::text as attribute\_key,

`        `to\_jsonb(e.previous\_labels) as previous\_value,

`        `to\_jsonb(e.next\_labels) as current\_value,

`        `to\_jsonb(e.previous\_labels) as historical\_value,

`        `e.occurred\_at as changed\_at,

`        `e.detected\_at,

`        `e.event\_source as change\_source,

`        `case

`            `when not (coalesce(c.labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[])

`                 `and (

`                    `coalesce(e.previous\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.next\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.added\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                    `or coalesce(e.removed\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`                 `)

`                `then 'venta\_historica\_no\_vigente'

`            `else 'evento\_etiqueta\_venta'

`        `end as business\_impact,

`        `coalesce(e.raw\_payload, '{}'::jsonb)

`            `|| jsonb\_build\_object('source\_table', 'conversation\_label\_events') as raw\_payload

`    `from cw.conversation\_label\_events e

`    `left join cw.conversations\_current c

`      `on c.chatwoot\_conversation\_id = e.chatwoot\_conversation\_id

`    `where

`        `coalesce(e.previous\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`        `or coalesce(e.next\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`        `or coalesce(e.added\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

`        `or coalesce(e.removed\_labels, '{}'::text[]) && array['venta\_exitosa', 'venta']::text[]

)

select \* from tracked\_attribute\_events

union all

select \* from tracked\_contact\_attribute\_events

union all

select \* from tracked\_label\_events;

grant select on cw.commercial\_audit\_events to authenticated;

grant select on cw.commercial\_audit\_events to service\_role;


-- =============================================================

-- MIGRACION LOCAL: 20260504190000\_flexible\_lead\_import.sql

-- =============================================================

create schema if not exists cw;

create table if not exists cw.import\_batches (

`    `id uuid primary key default gen\_random\_uuid(),

`    `file\_name text not null,

`    `file\_type text not null,

`    `source\_system text not null default 'excel',

`    `row\_count integer not null default 0,

`    `valid\_count integer not null default 0,

`    `skipped\_count integer not null default 0,

`    `create\_count integer not null default 0,

`    `update\_count integer not null default 0,

`    `status text not null default 'running'

`        `check (status = any (array['running', 'success', 'partial', 'error']::text[])),

`    `mapping jsonb not null default '{}'::jsonb,

`    `stats jsonb not null default '{}'::jsonb,

`    `error\_message text,

`    `imported\_by uuid references auth.users(id),

`    `imported\_by\_email text,

`    `started\_at timestamp with time zone not null default now(),

`    `finished\_at timestamp with time zone,

`    `created\_at timestamp with time zone not null default now()

);

create table if not exists cw.import\_batch\_errors (

`    `id bigint generated by default as identity primary key,

`    `import\_batch\_id uuid references cw.import\_batches(id) on delete cascade,

`    `row\_number integer not null,

`    `severity text not null default 'error'

`        `check (severity = any (array['error', 'warning']::text[])),

`    `field\_name text,

`    `reason text not null,

`    `raw\_row jsonb not null default '{}'::jsonb,

`    `created\_at timestamp with time zone not null default now()

);

alter table cw.conversations\_current

`    `add column if not exists source\_system text,

`    `add column if not exists external\_lead\_id text,

`    `add column if not exists import\_batch\_id uuid references cw.import\_batches(id),

`    `add column if not exists imported\_at timestamp with time zone,

`    `add column if not exists imported\_by uuid references auth.users(id);

create index if not exists idx\_cw\_import\_batches\_started\_at

`    `on cw.import\_batches (started\_at desc);

create index if not exists idx\_cw\_import\_batch\_errors\_batch

`    `on cw.import\_batch\_errors (import\_batch\_id);

create index if not exists idx\_cw\_conversations\_current\_import\_batch

`    `on cw.conversations\_current (import\_batch\_id);

create unique index if not exists idx\_cw\_conversations\_current\_import\_identity

`    `on cw.conversations\_current (source\_system, external\_lead\_id)

`    `where source\_system is not null and external\_lead\_id is not null;

alter table cw.conversation\_label\_events

`    `drop constraint if exists conversation\_label\_events\_source\_check;

alter table cw.conversation\_label\_events

`    `add constraint conversation\_label\_events\_source\_check

`    `check (event\_source = any (array['dashboard', 'webhook', 'sync\_diff', 'repair', 'manual\_import']::text[]));

alter table cw.import\_batches enable row level security;

alter table cw.import\_batch\_errors enable row level security;

drop policy if exists authenticated\_all on cw.import\_batches;

create policy authenticated\_all

`    `on cw.import\_batches

`    `for all

`    `to authenticated

`    `using (true)

`    `with check (true);

drop policy if exists authenticated\_all on cw.import\_batch\_errors;

create policy authenticated\_all

`    `on cw.import\_batch\_errors

`    `for all

`    `to authenticated

`    `using (true)

`    `with check (true);

grant all on cw.import\_batches to authenticated;

grant all on cw.import\_batch\_errors to authenticated;

grant usage, select on sequence cw.import\_batch\_errors\_id\_seq to authenticated;

-- ========================================================================

-- FIN BLOQUE 05: migraciones locales cw

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 06: configuracion inicial del dashboard

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 06 hasta FIN BLOQUE 06, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE D - CONFIGURACION INICIAL DEL DASHBOARD

-- Cambia companyContext y las etiquetas para el nuevo chatbot.

-- Importante: los nombres deben coincidir exactamente con las etiquetas

-- y atributos reales de Chatwoot. Si Chatwoot usa espacios o tildes,

-- cambia aqui el valor por el nombre exacto.

-- =============================================================

insert into cw.dashboard\_tag\_settings (account\_id, settings, updated\_at)

values (0, '{

`  `"sqlTags": [

`    `"bienvenida",

`    `"solicita\_informacion",

`    `"lead\_calificado"

`  `],

`  `"saleTags": [

`    `"venta\_exitosa"

`  `],

`  `"scoreLowTags": [],

`  `"scoreHighTags": [],

`  `"companyContext": "<CONTEXTO\_DE\_LA\_EMPRESA\_NUEVO\_CHATBOT>",

`  `"appointmentTags": [

`    `"cita\_agendada",

`    `"cita\_agendada\_humano"

`  `],

`  `"scoreMediumTags": [],

`  `"scoreThresholds": {

`    `"hotMin": 70,

`    `"warmMin": 45

`  `},

`  `"unqualifiedTags": [

`    `"desinteresado",

`    `"descartado"

`  `],

`  `"excelExportFields": [

`    `"ID",

`    `"Nombre",

`    `"Telefono",

`    `"Canal",

`    `"Estados",

`    `"Correo",

`    `"Monto",

`    `"Fecha Monto",

`    `"Agencia",

`    `"Check-in",

`    `"Check-out",

`    `"URL Red Social",

`    `"Enlace de conversación",

`    `"Fecha Ingreso",

`    `"Ultima Interaccion"

`  `],

`  `"scoreAttributeKey": "score\_interes",

`  `"humanSaleFieldKeys": [

`    `"monto\_operacion",

`    `"fecha\_monto\_operacion",

`    `"responsable",

`    `"producto"

`  `],

`  `"reportColumnFields": {

`    `"chats": [

`      `"ID",

`      `"Nombre",

`      `"Telefono",

`      `"Canal",

`      `"Ultimo Mensaje",

`      `"Estados",

`      `"Enlace de conversación",

`      `"Ultima Interaccion"

`    `],

`    `"funnel": [

`      `"ID",

`      `"Nombre",

`      `"Canal",

`      `"Estados",

`      `"Etapa",

`      `"Monto",

`      `"Fecha Monto",

`      `"Fecha Ingreso",

`      `"Ultima Interaccion"

`    `],

`    `"trends": [

`      `"ID",

`      `"Nombre",

`      `"Canal",

`      `"Campana",

`      `"Ciudad",

`      `"Estados",

`      `"Etapa",

`      `"Monto",

`      `"Fecha Ingreso"

`    `],

`    `"scoring": [

`      `"ID",

`      `"Nombre",

`      `"Canal",

`      `"Telefono",

`      `"Estados",

`      `"Ultimo Mensaje",

`      `"URL Red Social",

`      `"Nivel",

`      `"Puntaje",

`      `"Campana",

`      `"Fecha Ingreso",

`      `"Ultima Interaccion"

`    `],

`    `"followup": [

`      `"ID",

`      `"Nombre",

`      `"Telefono",

`      `"Canal",

`      `"Estados",

`      `"Etapa",

`      `"Agencia",

`      `"Fecha Monto",

`      `"Monto",

`      `"Ultimo Mensaje",

`      `"Enlace de conversación"

`    `],

`    `"overview": [

`      `"ID",

`      `"Nombre",

`      `"Telefono",

`      `"Canal",

`      `"Estados",

`      `"Etapa",

`      `"Correo",

`      `"Monto",

`      `"Fecha Monto",

`      `"Agencia",

`      `"Campana",

`      `"Responsable",

`      `"URL Red Social",

`      `"Enlace de conversación",

`      `"Fecha Ingreso",

`      `"Ultima Interaccion"

`    `],

`    `"operational": [

`      `"ID",

`      `"Nombre",

`      `"Canal",

`      `"Responsable",

`      `"Estado",

`      `"Ultimo Mensaje",

`      `"Fecha Ingreso",

`      `"Ultima Interaccion",

`      `"Origen Dato"

`    `],

`    `"performance": [

`      `"ID",

`      `"Nombre",

`      `"Canal",

`      `"Responsable",

`      `"Estados",

`      `"Etapa",

`      `"Monto",

`      `"Fecha Monto",

`      `"Ultima Interaccion"

`    `]

`  `},

`  `"humanSalesQueueTags": [

`    `"cita\_agendada",

`    `"cita\_agendada\_humano"

`  `],

`  `"humanSaleTargetLabel": "venta\_exitosa",

`  `"criticalReportProfiles": {

`    `"management": {

`      `"tabIds": [

`        `"overview",

`        `"funnel",

`        `"performance",

`        `"trends"

`      `],

`      `"isActive": true,

`      `"fileFormats": [

`        `"pdf"

`      `]

`    `},

`    `"daily\_operations": {

`      `"tabIds": [

`        `"operational",

`        `"followup",

`        `"scoring",

`        `"chats"

`      `],

`      `"isActive": true,

`      `"fileFormats": [

`        `"excel",

`        `"csv"

`      `]

`    `},

`    `"team\_performance": {

`      `"tabIds": [

`        `"operational",

`        `"performance",

`        `"followup",

`        `"funnel"

`      `],

`      `"isActive": true,

`      `"fileFormats": [

`        `"pdf",

`        `"excel"

`      `]

`    `},

`    `"marketing\_quality": {

`      `"tabIds": [

`        `"trends",

`        `"funnel",

`        `"scoring",

`        `"overview"

`      `],

`      `"isActive": true,

`      `"fileFormats": [

`        `"excel"

`      `]

`    `}

`  `},

`  `"humanFollowupQueueTags": [

`    `"seguimiento\_humano"

`  `],

`  `"scoreAppointmentLabels": [

`    `"cita\_agendada",

`    `"cita\_agendada\_humano"

`  `],

`  `"humanAppointmentFieldKeys": [

`    `"fecha\_visita",

`    `"hora\_visita",

`    `"responsable"

`  `],

`  `"humanAppointmentTargetLabel": "cita\_agendada\_humano"

}'::jsonb, now())

on conflict (account\_id)

do update set settings = excluded.settings, updated\_at = now();

insert into public.dashboard\_tag\_settings (account\_id, settings, updated\_at)

values (0, '{

`  `"sqlTags": [

`    `"bienvenida",

`    `"solicita\_informacion",

`    `"lead\_calificado"

`  `],

`  `"saleTags": [

`    `"venta\_exitosa"

`  `],

`  `"appointmentTags": [

`    `"cita\_agendada",

`    `"cita\_agendada\_humano"

`  `],

`  `"unqualifiedTags": [

`    `"desinteresado",

`    `"descartado"

`  `]

}'::jsonb, now())

on conflict (account\_id)

do update set settings = excluded.settings, updated\_at = now();

-- ========================================================================

-- FIN BLOQUE 06: configuracion inicial del dashboard

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 07: roles de usuarios

-- DONDE SE EJECUTA: Supabase > SQL Editor despues de crear usuarios en Authentication

-- INSTRUCCION: copiar desde INICIO BLOQUE 07 hasta FIN BLOQUE 07, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE E - ROLES DE USUARIO

-- Primero crea usuarios en Authentication > Users.

-- Luego ejecuta estos ejemplos cambiando los correos.

-- No copies UUIDs del proyecto anterior.

-- =============================================================

update public.user\_profiles

set role = 'platform\_admin'::public.app\_role

where email = '<EMAIL\_ADMIN\_PLATAFORMA>';

update public.user\_profiles

set role = 'company\_admin'::public.app\_role

where email = '<EMAIL\_ADMIN\_EMPRESA>';

update public.user\_profiles

set role = 'operator'::public.app\_role

where email = '<EMAIL\_OPERADOR>';

-- ========================================================================

-- FIN BLOQUE 07: roles de usuarios

-- ========================================================================


-- ========================================================================

-- INICIO BLOQUE 08: validaciones finales

-- DONDE SE EJECUTA: Supabase > SQL Editor

-- INSTRUCCION: copiar desde INICIO BLOQUE 08 hasta FIN BLOQUE 08, pegar en SQL Editor y ejecutar.

-- ========================================================================

-- =============================================================

-- BLOQUE F - VALIDACION POSTERIOR

-- =============================================================

select table\_schema, table\_name

from information\_schema.tables

where (table\_schema = 'cw')

`   `or (table\_schema = 'public' and table\_name in (

`       `'dashboard\_tag\_settings',

`       `'user\_profiles'

`   `))

order by table\_schema, table\_name;

select schemaname, tablename, rowsecurity

from pg\_tables

where (schemaname = 'cw')

`   `or (schemaname = 'public' and tablename in (

`       `'dashboard\_tag\_settings',

`       `'user\_profiles'

`   `))

order by schemaname, tablename;

select extname

from pg\_extension

where extname in ('pgcrypto', 'pg\_net', 'pg\_cron', 'supabase\_vault')

order by extname;

select jobid, jobname, schedule, active

from cron.job

where jobname in ('sync-chatwoot-diario', 'send-scheduled-reports')

order by jobname;

select name, created\_at, updated\_at

from vault.secrets

where name in ('chatwoot\_sync\_project\_url', 'chatwoot\_sync\_jwt')

order by name;

-- ========================================================================

-- FIN BLOQUE 08: validaciones finales

-- ========================================================================
# **8. Autenticacion y Usuarios**
Los usuarios no se copian desde el proyecto anterior porque cada usuario pertenece a auth.users del nuevo Supabase. Primero se crean en Authentication y luego se asigna el rol en public.user\_profiles.

|**Paso**|**Pantalla**|**Que hacer**|**Resultado**|
| :- | :- | :- | :- |
|1|Supabase > Authentication > Users|Clic en Add user o Create user.|Se abre el formulario de creacion.|
|2|Create user|Escribir el email real del usuario y una contrasena temporal segura.|Supabase crea el registro en auth.users.|
|3|Create user|Si aparece la opcion Auto Confirm User, activarla para que el usuario pueda entrar sin confirmar correo. Si no, enviar invitacion/confirmacion.|El usuario queda listo para login.|
|4|SQL Editor|Ejecutar el Bloque 07 cambiando <EMAIL\_ADMIN\_PLATAFORMA>, <EMAIL\_ADMIN\_EMPRESA> y <EMAIL\_OPERADOR> por los correos reales.|public.user\_profiles queda con roles platform\_admin, company\_admin u operator.|
|5|Dashboard|Probar inicio de sesion con email y password.|El usuario entra y el rol define permisos de reportes/administracion.|

El trigger on\_auth\_user\_created crea automaticamente el perfil en public.user\_profiles con rol operator. Si el usuario se creo antes del trigger, crea o actualiza su perfil manualmente con el Bloque 07.
# **9. Secretos de Edge Functions**
Estos secretos se configuran en Supabase > Edge Functions > Secrets o por terminal con Supabase CLI. No van en SQL Editor. SUPABASE\_URL y SUPABASE\_SERVICE\_ROLE\_KEY normalmente ya existen en Edge Functions; el resto debes ponerlo.

|**Secreto**|**Obligatorio**|**Lo usa**|**Que poner**|
| :- | :- | :- | :- |
|VITE\_CHATWOOT\_BASE\_URL|Si|chatwoot-sync|URL base de Chatwoot. Ejemplo: https://app.chatwoot.com|
|VITE\_CHATWOOT\_ACCOUNT\_ID|Si|chatwoot-sync|ID numerico de la cuenta Chatwoot.|
|VITE\_CHATWOOT\_API\_TOKEN|Si|chatwoot-sync|Token API de Chatwoot con permisos sobre conversaciones/contactos/mensajes.|
|CHATWOOT\_BASE\_URL|Si|chatwoot-repair-conversations|Misma URL base de Chatwoot. Se deja tambien sin VITE por compatibilidad.|
|CHATWOOT\_ACCOUNT\_ID|Si|chatwoot-repair-conversations|Mismo account ID.|
|CHATWOOT\_API\_TOKEN|Si|chatwoot-repair-conversations|Mismo token API.|
|CHATWOOT\_WEBHOOK\_SECRET|Recomendado|chatwoot-label-webhook|Clave inventada por ti y repetida en el webhook de Chatwoot.|
|OPENAI\_API\_KEY|Si para reportes IA|generate-ai-report, send-scheduled-reports|API key de OpenAI.|
|OPENAI\_REPORT\_MODEL|Recomendado|Reportes IA|Modelo por defecto. Ejemplo: gpt-5.4-mini.|
|OPENAI\_REPORT\_REASONING\_EFFORT|Recomendado|Reportes IA|low, medium o high segun costo/calidad.|
|RESEND\_API\_KEY|Si para correos|send-scheduled-reports|API key de Resend.|
|RESEND\_FROM\_EMAIL|Si para correos|send-scheduled-reports|Remitente verificado. Ejemplo: Reportes <reportes@dominio.com>.|

**Comandos de secretos**

\# Se ejecuta desde terminal local, no desde SQL Editor.

\# SUPABASE\_URL y SUPABASE\_SERVICE\_ROLE\_KEY existen por defecto en Edge Functions,

\# pero las variables de Chatwoot, OpenAI y Resend sí debes configurarlas.

npx supabase login

npx supabase link --project-ref <PROJECT\_REF>

npx supabase secrets set VITE\_CHATWOOT\_BASE\_URL=https://app.chatwoot.com --project-ref <PROJECT\_REF>

npx supabase secrets set VITE\_CHATWOOT\_ACCOUNT\_ID=<CHATWOOT\_ACCOUNT\_ID> --project-ref <PROJECT\_REF>

npx supabase secrets set VITE\_CHATWOOT\_API\_TOKEN=<CHATWOOT\_API\_TOKEN> --project-ref <PROJECT\_REF>

npx supabase secrets set CHATWOOT\_BASE\_URL=https://app.chatwoot.com --project-ref <PROJECT\_REF>

npx supabase secrets set CHATWOOT\_ACCOUNT\_ID=<CHATWOOT\_ACCOUNT\_ID> --project-ref <PROJECT\_REF>

npx supabase secrets set CHATWOOT\_API\_TOKEN=<CHATWOOT\_API\_TOKEN> --project-ref <PROJECT\_REF>

npx supabase secrets set CHATWOOT\_WEBHOOK\_SECRET=<WEBHOOK\_SECRET\_GENERADO> --project-ref <PROJECT\_REF>

npx supabase secrets set OPENAI\_API\_KEY=<OPENAI\_API\_KEY> --project-ref <PROJECT\_REF>

npx supabase secrets set OPENAI\_REPORT\_MODEL=gpt-5.4-mini --project-ref <PROJECT\_REF>

npx supabase secrets set OPENAI\_REPORT\_REASONING\_EFFORT=low --project-ref <PROJECT\_REF>

npx supabase secrets set RESEND\_API\_KEY=<RESEND\_API\_KEY> --project-ref <PROJECT\_REF>

npx supabase secrets set RESEND\_FROM\_EMAIL="Simplia Reportes <reportes@tu-dominio.com>" --project-ref 

<PROJECT\_REF>
# **10. Deploy de Edge Functions**
Las funciones actuales remotas estan activas y con verify\_jwt=true. Al desplegar desde CLI, no uses --no-verify-jwt.

|**Funcion**|**Para que sirve**|**Cuando probarla**|
| :- | :- | :- |
|chatwoot-sync|Trae contactos, conversaciones, mensajes, inboxes, etiquetas y atributos desde Chatwoot hacia cw.|Despues de configurar secretos de Chatwoot.|
|chatwoot-label-webhook|Recibe eventos/webhooks de Chatwoot y actualiza cambios de etiquetas/atributos.|Despues de configurar webhook en Chatwoot.|
|chatwoot-repair-conversations|Relee conversaciones puntuales para reparar datos o completar conversaciones antiguas.|Si faltan datos o despues de sync inicial.|
|generate-ai-report|Genera reportes IA bajo demanda.|Despues de configurar OPENAI\_API\_KEY.|
|send-scheduled-reports|Procesa reportes programados y envia correos con Resend.|Despues de configurar Resend y reportes.|

**Comandos de deploy**

npx supabase functions deploy chatwoot-sync --project-ref <PROJECT\_REF>

npx supabase functions deploy chatwoot-label-webhook --project-ref <PROJECT\_REF>

npx supabase functions deploy chatwoot-repair-conversations --project-ref <PROJECT\_REF>

npx supabase functions deploy generate-ai-report --project-ref <PROJECT\_REF>

npx supabase functions deploy send-scheduled-reports --project-ref <PROJECT\_REF>
# **11. Pruebas Iniciales**
**Comandos de prueba**

npx supabase functions invoke chatwoot-sync --project-ref <PROJECT\_REF> --body 

'{"mode":"full","window\_hours":72,"sync\_messages":"recent"}'

npx supabase functions invoke chatwoot-repair-conversations --project-ref <PROJECT\_REF> --body 

'{"limit":10,"batch\_size":2}'

npx supabase functions invoke send-scheduled-reports --project-ref <PROJECT\_REF> --body '{"force":true}'
# **12. Checklist de Cierre**

|**Item**|**Estado**|**Evidencia**|
| :- | :- | :- |
|SQL ejecutado sin errores.|||
|RLS habilitado en cw y public permitido.|||
|Vault secrets creados.|||
|Cron jobs activos.|||
|Edge Functions desplegadas.|||
|Secretos Chatwoot/OpenAI/Resend configurados.|||
|Usuarios y roles creados.|||
|Sync inicial success en cw.sync\_runs.|||
|Dashboard abre con datos del nuevo chatbot.|||
|Reporte manual y programado probado.|||

# **13. Observaciones de Seguridad**
En el Supabase actual, public.dashboard\_tag\_settings estaba con RLS desactivado. En esta implementacion queda con RLS activado y solo accesible para authenticated/service\_role.

Las tablas historicas sensibles de cw que no tienen policy para authenticated siguen protegidas por RLS; las Edge Functions escriben con service\_role.

No copies datos reales de user\_profiles del proyecto anterior: los UUID dependen de auth.users del nuevo Supabase.


# **Actualización v2.2 - Implementacion verificada al 04/06/2026**
## **23.1 Objetivo Del Addendum**
Este addendum documenta el estado real implementado en Supabase y el dashboard despues de la puesta en marcha con Chatwoot, importacion historica de n8n, limpieza de conversaciones legacy y sincronizacion diaria. Su proposito es que el mismo modelo pueda replicarse en otra compania cambiando solamente variables, credenciales y catalogos propios del negocio.

La base tecnica que debe permanecer estable entre negocios es: schema cw, tablas de snapshot e historico, Edge Functions, Vault, pg\_cron, webhooks de Chatwoot, discovery automatico de etiquetas y atributos, importacion historica opcional y pruebas de salud.

No se deben copiar claves reales entre negocios. Toda API key, token, remitente de correo, cuenta Chatwoot, proyecto Supabase, proveedor de WhatsApp/Zapaway/Zapi u otro proveedor externo debe configurarse como placeholder y reemplazarse por valores verificados del nuevo negocio.
## **23.2 Cambios Nuevos Integrados**

|Cambio|Objeto|Para que sirve al replicar|
| :- | :- | :- |
|Aislamiento por cuenta Chatwoot|chatwoot\_account\_id en conversaciones/mensajes y validacion del dashboard|Evita que un ID de conversacion antiguo se convierta en link de la cuenta actual. Si el registro no pertenece al Chatwoot del negocio, no se abre como conversacion viva.|
|Labels vivos desde Chatwoot|cw.label\_catalog + refresh\_dashboard\_discovery|El dashboard toma etiquetas reales del Chatwoot actual. Al borrar una etiqueta en Chatwoot, no debe seguir apareciendo como opcion operativa.|
|Pruning de etiquetas eliminadas|cw.prune\_dashboard\_settings\_labels y cw.prune\_deleted\_label\_references|Limpia settings, conversaciones y eventos para que no queden etiquetas fantasma.|
|Webhook de labels/atributos|chatwoot-label-webhook|Recibe cambios de Chatwoot, registra deltas de etiquetas, actualiza snapshot de conversacion y refresca discovery.|
|Sync diario verificado|chatwoot-sync + cron sync-chatwoot-diario|Ejecuta sincronizacion diaria a las 00:01 Ecuador usando pg\_cron y pg\_net.|
|Historico n8n ordenado|source\_system = n8n\_chat\_histories|Permite conservar data historica importada sin hacerla pasar por conversaciones vivas de Chatwoot.|
|Archivo de legacy Chatwoot|cw.archived\_legacy\_chatwoot\_\*|Antes de borrar conversaciones de una cuenta Chatwoot equivocada, se archivan filas y mensajes para auditoria.|
|Secrets por ambiente|Supabase Edge Function Secrets + Vault|Mantiene secretos server-side. El frontend solo conserva URL y anon key publicas cuando aplica.|

## **23.3 Variables Que Cambian Por Negocio**

|Variable|Donde se configura|Nota|
| :- | :- | :- |
|VITE\_SUPABASE\_URL|.env frontend y Edge Function Secret SUPABASE\_URL|URL del proyecto Supabase del negocio.|
|VITE\_SUPABASE\_ANON\_KEY|.env frontend|Clave publica anon/publishable. No usar service role en frontend.|
|SUPABASE\_SERVICE\_ROLE\_KEY|Edge Function Secret|Solo server-side para funciones que escriben en cw.|
|VITE\_CHATWOOT\_BASE\_URL / CHATWOOT\_BASE\_URL|.env y Edge Function Secrets|Normalmente https://app.chatwoot.com o instancia self-hosted.|
|VITE\_CHATWOOT\_ACCOUNT\_ID / CHATWOOT\_ACCOUNT\_ID|.env y Edge Function Secrets|Cuenta Chatwoot del negocio. Es la llave para evitar mezclar companias.|
|VITE\_CHATWOOT\_API\_TOKEN / CHATWOOT\_API\_TOKEN|.env si aplica y Edge Function Secrets|Token API de Chatwoot del usuario/bot de automatizacion.|
|CHATWOOT\_WEBHOOK\_SECRET|Edge Function Secret y URL/header del webhook|Se usa para autorizar chatwoot-label-webhook.|
|OPENAI\_API\_KEY|Edge Function Secret|Nunca en frontend. Usado por reportes IA.|
|OPENAI\_REPORT\_MODEL|Edge Function Secret opcional|Modelo de reportes. Mantener parametrizable por costo/calidad.|
|RESEND\_API\_KEY|Edge Function Secret|Necesaria para correos programados.|
|RESEND\_FROM\_EMAIL|Edge Function Secret|Debe ser remitente verificado, por ejemplo Nombre <correo@dominio-verificado.com>.|
|ZAPAWAY\_API\_KEY / proveedor WhatsApp|Secret del proveedor si el negocio lo usa|No forma parte del schema cw base, pero debe documentarse como integracion externa por compania.|
|DASHBOARD\_ACCOUNT\_ID|Body del cron o Edge Function Secret opcional|Por defecto 0. Usar otro valor si el negocio maneja multiples cuentas logicas dentro del mismo proyecto.|

## **23.4 Flujo Replicable De Implementacion**
1\. Crear proyecto Supabase del nuevo negocio y confirmar project\_ref, region y acceso CLI.

2\. Configurar .env del frontend con URL/anon key del nuevo proyecto y variables Chatwoot del nuevo negocio.

3\. Ejecutar SQL base por bloques 01-11.

4\. Ejecutar el addendum SQL 2026-06-04: funciones de pruning, validaciones de labels vivos y bloque opcional de archivo legacy.

5\. Guardar Edge Function Secrets. Mantener alias VITE\_CHATWOOT\_\* y CHATWOOT\_\* si las funciones actuales los consumen.

6\. Guardar Vault secrets para pg\_cron: project\_url y JWT/token server-side que pueda invocar Edge Functions.

7\. Desplegar Edge Functions: chatwoot-sync, chatwoot-label-webhook, chatwoot-repair-conversations, generate-ai-report, send-scheduled-reports y las funciones extra que aplique el negocio.

8\. Configurar webhook en Chatwoot apuntando a /functions/v1/chatwoot-label-webhook?secret=<CHATWOOT\_WEBHOOK\_SECRET>. Activar eventos de actualizacion de conversacion, labels y contacto cuando esten disponibles.

9\. Ejecutar un sync full manual con ventana inicial. Validar cw.sync\_runs en success y conteos en cw.conversations\_current, cw.messages, cw.label\_catalog y cw.attribute\_definitions.

10\. Si existe historico n8n, ejecutar bloque 10. El historico debe quedar con source\_system = n8n\_chat\_histories y no debe generar links Chatwoot vivos si no pertenece a la cuenta actual.

11\. Si el repositorio venia de otra compania, ejecutar el bloque opcional de archivo legacy con el CHATWOOT\_ACCOUNT\_ID actual. Confirmar que active\_legacy\_conversations = 0.

12\. Correr npm run check y una prueba funcional del dashboard: pestaña Conversaciones, filtros de etiquetas, exportes y boton Abrir conversacion.
## **23.5 Chatwoot Sync Y Cron**
La Edge Function chatwoot-sync sincroniza inboxes, labels, attribute\_definitions, contacts\_current, conversations\_current, messages, sync\_cursor y sync\_runs. En mensajes, si Chatwoot no envia account\_id dentro del mensaje, la funcion debe heredar conv.account\_id para mantener trazabilidad por cuenta.

El cron operativo se llama sync-chatwoot-diario y usa schedule 1 5 \* \* \*, equivalente a 00:01 America/Guayaquil porque pg\_cron opera en UTC. El body recomendado es {"source":"pg\_cron","mode":"full","window\_hours":72,"sync\_messages":"recent","dashboard\_account\_id":0}.

La evidencia de ejecucion se revisa en cron.job\_run\_details y cw.sync\_runs. Una corrida correcta debe terminar con status success y error\_message vacio.
## **23.6 Labels, Discovery Y Pruning**
El dashboard ya no debe depender de una lista fija de etiquetas. La fuente viva es cw.label\_catalog, alimentada por chatwoot-sync y chatwoot-label-webhook.

cw.refresh\_dashboard\_discovery actualiza availableLabels, discoveredLabels, availableAttributeKeys y autoTagGroups. cw.prune\_dashboard\_settings\_labels elimina de la configuracion cualquier etiqueta que ya no exista en Chatwoot. cw.prune\_deleted\_label\_references limpia labels en conversations\_current y conversation\_label\_events.

Cada vez que se borre o renombre una etiqueta en Chatwoot, ejecutar sync o recibir webhook debe dejar el dashboard sin etiquetas fantasma.
## **23.7 Limpieza De Conversaciones Legacy**
Caso detectado: existian conversaciones antiguas de otro Chatwoot con IDs 1-7. Al cambiar el account\_id en .env, el dashboard armaba links del nuevo Chatwoot usando IDs viejos. Esto se corrige en dos capas: base de datos y frontend.

Base de datos: archivar y borrar de tablas activas cualquier conversacion cuyo chatwoot\_account\_id o raw\_payload.account\_id no coincida con el CHATWOOT\_ACCOUNT\_ID actual. El archivo queda en cw.archived\_legacy\_chatwoot\_\* con RLS activo y sin grants a anon/authenticated.

Frontend: getChatwootUrl debe recibir el objeto de conversacion completo. Si chatwoot\_account\_id no coincide con config.chatwoot.accountId, retorna vacio y el boton se muestra deshabilitado como Sin conversacion en Chatwoot.
## **23.8 Validaciones Obligatorias Para Otro Negocio**

|Validacion|Resultado esperado|
| :- | :- |
|functions list|chatwoot-sync y chatwoot-label-webhook ACTIVE.|
|cron.job|sync-chatwoot-diario active = true, schedule = 1 5 \* \* \*, invoca /functions/v1/chatwoot-sync.|
|cw.sync\_runs|Ultima corrida status = success, error\_message vacio.|
|cw.sync\_cursor|daily\_full actualizado con ventana reciente.|
|cw.label\_catalog|Cantidad de labels igual al catalogo real del Chatwoot del negocio.|
|stale labels|0 etiquetas fuera de cw.label\_catalog en conversations\_current y conversation\_label\_events.|
|legacy Chatwoot|0 conversaciones activas con account\_id distinto al actual.|
|historico n8n|Registros preservados con source\_system = n8n\_chat\_histories.|
|dashboard|Abrir conversacion solo habilitado para registros que pertenecen al Chatwoot actual.|

## **23.9 Comandos Operativos Con Placeholders**
Login y link CLI: npx supabase login --token "<SUPABASE\_ACCESS\_TOKEN>"; npx supabase link --project-ref <PROJECT\_REF>

Deploy functions: npx supabase functions deploy chatwoot-sync chatwoot-repair-conversations generate-ai-report meta-campaign-insights send-scheduled-reports --project-ref <PROJECT\_REF> --use-api --jobs 2

Deploy webhook sin JWT: npx supabase functions deploy chatwoot-label-webhook --project-ref <PROJECT\_REF> --use-api --no-verify-jwt

Sync manual por HTTP: POST https://<PROJECT\_REF>.supabase.co/functions/v1/chatwoot-sync con Authorization Bearer <ANON\_OR\_SERVICE\_JWT> y body {"mode":"full","window\_hours":72,"sync\_messages":"recent","dashboard\_account\_id":0}.

Webhook Chatwoot: https://<PROJECT\_REF>.supabase.co/functions/v1/chatwoot-label-webhook?secret=<CHATWOOT\_WEBHOOK\_SECRET>.
## **23.10 Criterio De Cierre**
La replica se considera lista cuando: SQL aplicado sin errores, secrets configurados, Edge Functions ACTIVE, cron activo, sync\_runs success, labels vivos sin fantasma, historico importado preservado, legacy externo en cero, reportes IA/envio de correo probados y npm run check pasa en el frontend.


# **Actualización v2.3 - Meta Ads configurable por negocio al 04/06/2026**
## **24.1 Objetivo Del Addendum Meta Ads**
Este addendum documenta la integracion nueva para configurar Meta Ads desde el dashboard por cada negocio. El objetivo es que la pestana Tendencias pueda traer campanas e insights sin hardcodear el ID de cuenta publicitaria ni exponer el Bearer Token en el frontend.

El flujo replicable queda asi: Platform Admin o Company Admin abre Tendencias > Meta Ads > Configurar campanas, ingresa el Ad Account ID y el Bearer Token, Supabase guarda la configuracion server-side y la Edge Function meta-campaign-insights usa esos valores para consultar Graph API.

Operators no ven el boton de configuracion. Pueden seguir consumiendo las vistas autorizadas del dashboard segun los permisos definidos por rol.
## **24.2 Componentes Implementados**

|Componente|Archivo u objeto|Responsabilidad|
| :- | :- | :- |
|Tabla segura de configuracion|cw.meta\_ads\_configs|Guarda account\_id, ad\_account\_id, access\_token, token\_last\_four, graph\_api\_version, enabled y auditoria de configuracion.|
|RLS y permisos|cw.meta\_ads\_configs|RLS activo. Sin permisos para anon/authenticated. Solo service\_role/postgres puede leer o escribir el token completo.|
|Edge Function|meta-campaign-insights|Expone acciones get\_config, save\_config y fetch\_insights. Autentica usuario, valida rol y consulta Meta con token server-side.|
|Cliente frontend|MetaAdsInsightsClient|Invoca la funcion. El frontend solo recibe configuracion publica: configured, adAccountId, tokenLast4 y version.|
|Hook React|useMetaAdsCampaignConfig|Carga configuracion, guarda cambios e invalida cache de insights.|
|Dialog UI|MetaCampaignConfigDialog|Formulario para Ad Account ID, Bearer Token y Graph API version. El token no se persiste en localStorage.|
|Permiso por rol|canConfigureMetaAds|Permite configurar a platform\_admin y company\_admin. Rechaza operator.|

## **24.3 Seguridad Del Bearer Token**
Regla critica: el Bearer Token de Meta Ads nunca debe configurarse como variable VITE\_\* ni guardarse en localStorage. Tampoco debe devolverse completo al navegador.

La tabla cw.meta\_ads\_configs almacena access\_token server-side. La UI solo muestra token\_last\_four para confirmar rotacion o existencia del token.

La Edge Function usa SUPABASE\_SERVICE\_ROLE\_KEY para leer la configuracion. Antes de guardar o leer, valida el JWT del usuario y consulta public.user\_profiles.role. No usa user\_metadata como fuente de autorizacion.

Existe fallback legacy: si no hay fila en cw.meta\_ads\_configs, meta-campaign-insights puede usar META\_AD\_ACCOUNT\_ID, META\_SYSTEM\_USER\_TOKEN y META\_GRAPH\_API\_VERSION desde Supabase Secrets. Esto permite migrar proyectos antiguos sin romper la carga inicial.
## **24.4 Variables Que Cambian Por Negocio**

|Variable|Donde se configura|Observacion|
| :- | :- | :- |
|Meta Ad Account ID|Dashboard > Tendencias > Meta Ads > Configurar campanas|Puede pegarse con o sin prefijo act\_. La funcion lo normaliza a valor numerico.|
|Meta Bearer Token|Dashboard > Tendencias > Meta Ads > Configurar campanas|Debe tener permisos de lectura de campañas e insights para la cuenta publicitaria.|
|Graph API Version|Dashboard o fallback META\_GRAPH\_API\_VERSION|Por defecto v20.0. Mantener parametrizable por negocio.|
|META\_AD\_ACCOUNT\_ID|Supabase Secret opcional legacy|Solo fallback. La ruta recomendada es cw.meta\_ads\_configs.|
|META\_SYSTEM\_USER\_TOKEN|Supabase Secret opcional legacy|Solo fallback. Nunca frontend.|
|META\_CACHE\_TTL\_SECONDS|Supabase Secret opcional|Controla cache de insights. Valor usado: minimo 60 segundos; sugerido 900.|

## **24.5 Flujo De Operacion**
1\. Ejecutar el Bloque 16 del SQL de replicacion para crear cw.meta\_ads\_configs con RLS y permisos seguros.

2\. Desplegar la Edge Function actualizada: npx supabase functions deploy meta-campaign-insights --project-ref <PROJECT\_REF> --use-api.

3\. Iniciar sesion en el dashboard con un usuario platform\_admin o company\_admin.

4\. Ir a Tendencias > Meta Ads y abrir Configurar campanas.

5\. Guardar Ad Account ID y Bearer Token. Si ya existe token guardado, dejar el campo vacio conserva el token anterior.

6\. Pulsar Actualizar. La funcion usa el token server-side, consulta campaigns e insights y escribe cache en cw.meta\_campaigns\_current, cw.meta\_adset\_insights\_cache y cw.meta\_ads\_sync\_runs.

7\. Revisar que el badge de la tarjeta muestre la cuenta configurada y que cw.meta\_ads\_sync\_runs registre success o cache\_hit segun corresponda.
## **24.6 Validaciones Recomendadas**

|Validacion|Resultado esperado|
| :- | :- |
|RLS meta\_ads\_configs|relrowsecurity = true.|
|Grants meta\_ads\_configs|No existen grants para anon ni authenticated; service\_role tiene select/insert/update/delete.|
|Funcion desplegada|meta-campaign-insights aparece ACTIVE en Supabase Functions.|
|Permisos UI|platform\_admin y company\_admin ven Configurar campanas; operator no lo ve.|
|Config publica|get\_config devuelve configured, adAccountId, tokenLast4 y graphApiVersion; nunca access\_token.|
|Cache Meta Ads|Despues de Actualizar existen filas en cw.meta\_campaigns\_current y/o cw.meta\_adset\_insights\_cache segun entrega de Meta.|
|Sync runs|cw.meta\_ads\_sync\_runs registra status success/cache\_hit/error con fechas del rango solicitado.|

## **24.7 SQL Y Runbook Replicable**
El SQL de replicacion incluye ahora el Bloque 16: Meta Ads configurable por negocio. Este bloque es idempotente y se puede ejecutar despues del esquema base de cw.

No se deben insertar tokens reales en el SQL. La configuracion se realiza desde el dashboard o, en escenarios automatizados, invocando la Edge Function save\_config con un usuario administrador autenticado.

Para replicar en otra empresa, solo cambian credenciales y cuenta Meta. La estructura cw.meta\_ads\_configs, meta\_campaigns\_current, meta\_adset\_insights\_cache y meta\_ads\_sync\_runs se mantiene igual.


# **Actualización v2.4 - Meta CAPI para citas y ventas al 06/06/2026**
## **25.1 Objetivo Del Addendum Meta CAPI**
Este addendum documenta la integracion Meta Conversions API implementada para alimentar eventos de cita y venta desde el dashboard de seguimiento. El objetivo es reemplazar el nodo manual de n8n por una pieza replicable y segura dentro de Supabase, manteniendo el mismo payload operativo que ya funcionaba en produccion.

La configuracion se realiza desde Seguimiento > Configurar flujo humano > Configurar API CAPI y solo aparece para usuarios con rol platform\_admin. Company Admin y Operator no pueden ver ni editar esta configuracion.

El access\_token de Meta CAPI queda guardado server-side en Supabase. El frontend nunca recibe el token completo; solo muestra los ultimos caracteres guardados para confirmar que existe o que fue rotado.
## **25.2 Componentes Implementados**

|Componente|Archivo u objeto|Responsabilidad|
| :- | :- | :- |
|Tabla de configuracion|cw.meta\_capi\_configs|Guarda graph\_version, dataset\_id, access\_token, token\_last\_four, event\_source\_url, event\_name, source, system\_name, appointment\_status, action\_source, default\_channel, client\_user\_agent, test\_event\_code y enabled.|
|Tabla de auditoria|cw.meta\_capi\_events|Registra cada intento de envio con event\_kind, conversation\_id, meeting\_id, event\_id, status, test\_mode, request\_payload hasheado, response\_payload y error\_message.|
|Edge Function|meta-capi|Valida el JWT, consulta public.user\_profiles.role, construye payload CAPI, hashea datos de usuario y envia a Graph API.|
|Cliente frontend|MetaCapiClient|Invoca get\_config, save\_config, send\_event y test\_event sin exponer token.|
|Hook React|useMetaCapiConfig|Carga configuracion, guarda cambios y ejecuta prueba con datos dummy.|
|UI|MetaCapiConfigSection|Formulario embebido al final de Configurar flujo humano con campos de configuracion y bloque Probar test.|
|Permiso|canConfigureMetaCapi|Solo platform\_admin puede configurar o probar CAPI.|
|Disparos operativos|LeadActionQueue|Envia eventos despues de guardar Cita agendada o Venta exitosa.|

## **25.3 Variables Que Cambian Por Negocio**

|Variable|Donde se configura|Observacion|
| :- | :- | :- |
|graph\_version|Configurar API CAPI|Version de Graph API, por ejemplo v20.0. Mantener parametrizable por negocio.|
|dataset\_id|Configurar API CAPI|ID del dataset/pixel al que se enviaran los eventos /events.|
|access\_token|Configurar API CAPI|Token de Meta con permisos para enviar eventos CAPI. Nunca se coloca en .env frontend.|
|event\_source\_url|Configurar API CAPI|URL del sitio o fuente principal del negocio, por ejemplo https://montemidas.ec/.|
|system\_name|Configurar API CAPI|Nombre del sistema/proyecto usado dentro de custom\_data y event\_id, por ejemplo Monte Web.|
|test\_event\_code|Configurar API CAPI|Si tiene valor, los eventos se envian en modo test para Meta Events Manager.|
|event\_name|Configurar API CAPI|Por defecto Schedule. Se mantiene editable para otros negocios/eventos.|
|source|Configurar API CAPI|Por defecto chatwoot.|
|appointment\_status|Configurar API CAPI|Por defecto scheduled.|
|action\_source|Configurar API CAPI|Por defecto website.|
|default\_channel|Configurar API CAPI|Fallback si el lead no trae canal. Por defecto whatsapp.|
|client\_user\_agent|Configurar API CAPI|Por defecto Mozilla/5.0, sin hash.|

## **25.4 Payload Y Hashing**
La Edge Function meta-capi reemplaza el codigo SHA-256 manual del nodo n8n usando crypto.subtle.digest en Deno. El resultado conserva el mismo formato esperado por Meta: hashes SHA-256 en hexadecimal de 64 caracteres.

Datos hasheados cuando existen: email normalizado en user\_data.em, telefono normalizado en user\_data.ph, primer nombre en user\_data.fn, apellido en user\_data.ln y conversation\_id en user\_data.external\_id.

El payload enviado a Meta contiene data[0].event\_name, event\_time, action\_source, event\_source\_url, event\_id, user\_data y custom\_data. custom\_data incluye source, system, appointment\_status, channel, appointment\_date, appointment\_time, conversation\_id, meeting\_id y event\_kind.

Si test\_event\_code esta configurado, se agrega payload.test\_event\_code y la fila de auditoria queda con test\_mode = true.

Si no hay email, telefono ni nombre suficiente, el evento no se envia y queda registrado como skipped. Esto evita mandar payloads incompletos que Meta podria rechazar.
## **25.5 Flujos Que Disparan CAPI**

|Pantalla|Accion|Campos usados|Resultado|
| :- | :- | :- | :- |
|Seguimiento > Cola de Trabajo Diaria|Cita agendada|channel del lead, Fecha de visita como appointment\_date, Hora de visita como appointment\_time, conversation\_id y meeting\_id/fallback ID lead.|Despues de guardar el cambio en Chatwoot/Supabase, se invoca meta-capi con event\_kind = appointment.|
|Seguimiento > Citas Agendadas|Venta exitosa|channel del lead, Fecha en que se registro el monto como appointment\_date, hora actual America/Guayaquil como appointment\_time.|Despues de guardar la venta, se invoca meta-capi con event\_kind = sale.|
|Configurar API CAPI|Probar test|Datos dummy ingresados en el formulario y test\_event\_code configurado.|Se invoca meta-capi con event\_kind = test y test\_mode = true.|

## **25.6 Comportamiento Ante Errores**
CAPI es posterior al guardado del flujo humano. Si Chatwoot/Supabase guarda la cita o venta correctamente pero Meta CAPI falla, el lead no se revierte; el usuario ve un aviso indicando que el cambio quedo guardado pero CAPI no recibio el evento.

Si Meta CAPI no esta configurado o esta desactivado, el envio queda skipped y no bloquea la operacion comercial.

Todos los intentos quedan en cw.meta\_capi\_events para revision: success, error o skipped. El request\_payload almacenado contiene el payload ya hasheado, no los datos personales originales ni el access\_token.
## **25.7 Flujo Replicable Para Otro Negocio**
1\. Ejecutar el Bloque 17 del SQL de replicacion para crear cw.meta\_capi\_configs y cw.meta\_capi\_events con RLS y grants seguros.

2\. Desplegar la Edge Function: npx supabase functions deploy meta-capi --project-ref <PROJECT\_REF> --use-api.

3\. Confirmar que existe un usuario platform\_admin en public.user\_profiles.

4\. Iniciar sesion como platform\_admin y abrir Seguimiento > Configurar flujo humano > Configurar API CAPI.

5\. Guardar graph\_version, dataset\_id, access\_token, event\_source\_url, system\_name y, si se quiere probar, test\_event\_code.

6\. Ejecutar Probar test con datos dummy y revisar en Meta Events Manager que el evento aparezca en Test Events.

7\. Quitar test\_event\_code o dejarlo vacio para produccion. Confirmar que los siguientes eventos reales no salgan en modo test.

8\. Probar una Cita agendada y una Venta exitosa. Revisar cw.meta\_capi\_events y el panel de Meta.
## **25.8 Validaciones Recomendadas**

|Validacion|Resultado esperado|
| :- | :- |
|RLS meta\_capi\_configs|relrowsecurity = true y sin grants a anon/authenticated.|
|RLS meta\_capi\_events|relrowsecurity = true y sin grants a anon/authenticated.|
|Funcion desplegada|meta-capi aparece ACTIVE en Supabase Functions.|
|Permisos UI|solo platform\_admin ve Configurar API CAPI.|
|Config publica|get\_config devuelve tokenLast4, nunca access\_token completo.|
|Prueba test|cw.meta\_capi\_events registra event\_kind = test, status success y test\_mode true.|
|Cita agendada|cw.meta\_capi\_events registra event\_kind = appointment.|
|Venta exitosa|cw.meta\_capi\_events registra event\_kind = sale.|
|Errores|Si Meta rechaza el evento, status = error y error\_message conserva el detalle resumido.|

## **25.9 Criterio De Cierre CAPI**
CAPI se considera listo cuando: la migracion esta aplicada, meta-capi esta ACTIVE, el usuario platform\_admin puede guardar configuracion, Probar test envia un evento visible en Meta, los botones Cita agendada y Venta exitosa registran eventos en cw.meta\_capi\_events y npm run check pasa en el frontend.

|Archivo|Tipo|Responsabilidad|
| :- | :- | :- |
|src/features/manual-sale/domain/manualSaleTypes.ts|Nuevo|Define ManualSaleFormValues, ManualSaleSavePayload y ManualSaleSaveResult.|
|src/features/manual-sale/infrastructure/ManualSaleRepository.ts|Nuevo|Inserta prospecto manual en cw.contacts\_current, cw.conversations\_current, cw.conversation\_label\_events y cw.conversation\_attribute\_history.|
|src/features/manual-sale/components/ManualSaleDialog.tsx|Nuevo|Formulario con doble confirmación para registrar venta manual desde el dashboard.|
|src/application/dashboard/ports.ts|Modificado|Agrega fetchImportedConversations al contrato del repositorio híbrido.|
|src/infrastructure/conversation/HybridConversationRepository.ts|Modificado|Expone HybridDashboardService.fetchImportedConversations.|
|src/context/DashboardDataContext.tsx|Modificado|Carga historial, registros importados/manuales y live API en paralelo.|
|src/features/conversations/components/ConversationsLayer.tsx|Modificado|Agrega el botón Registrar Venta Manual en Conversaciones.|
|src/features/followup/components/LeadActionQueue.tsx|Modificado|Agrega el botón Registrar Venta Manual en Seguimiento.|
|Requisito|Dónde se obtiene|Uso|
|Supabase project ref|Supabase Dashboard|Construye URLs https://<PROJECT\_REF>.supabase.co y despliegue de funciones.|
|Supabase access token|Supabase Account > Access Tokens|Permite link, deploy y verificación CLI si el operador lo ejecuta.|
|Database password|Supabase Project Settings > Database|Permite ejecutar SQL por CLI/psql cuando aplique.|
|Chatwoot account ID|URL o settings de Chatwoot|Identifica la cuenta del negocio para sync.|
|Chatwoot API token|Perfil/Settings de Chatwoot|Permite leer conversaciones, inboxes, labels y contactos.|
|Chatwoot webhook secret|Modal de creación/edición del webhook en Chatwoot|Debe copiarse idéntico a CHATWOOT\_WEBHOOK\_SECRET.|
|OpenAI API key|OpenAI platform|Reportes IA.|
|Resend API key y remitente|Resend|Reportes programados por correo.|
|Access token de Zapier o automatizador|Zapier/automatizador del cliente si aplica|Se solicita si se necesita crear o probar automatizaciones externas con permisos. No reemplaza Chatwoot API Token ni CHATWOOT\_WEBHOOK\_SECRET.|
|Secret|Valor esperado|Detalle|
|VITE\_CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Compatibilidad con funciones/scripts que reutilizan nombres VITE. Debe coincidir con el .env del frontend.|
|VITE\_CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|ID de la cuenta Chatwoot del negocio. Ejemplo Quski Oro: 172141.|
|VITE\_CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token API de Chatwoot. Se obtiene en Chatwoot con permisos de cuenta/agente administrador.|
|CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Base URL server-side para Edge Functions chatwoot-sync, repair y webhook.|
|CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|Account ID usado por las Edge Functions para leer conversaciones, labels, inboxes y contactos.|
|CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token server-side para Chatwoot. No debe exponerse en capturas ni frontend público.|
|CHATWOOT\_WEBHOOK\_SECRET|<SECRET\_GENERADO\_EN\_CHATWOOT\_WEBHOOK>|Se copia desde el modal de creación/edición del webhook en Chatwoot y se pega igual en Edge Function Secrets.|
|OPENAI\_API\_KEY|<OPENAI\_API\_KEY>|Usado por generate-ai-report y cualquier flujo IA de reportes.|
|OPENAI\_REPORT\_MODEL|gpt-4.1|Modelo recomendado para reportes IA. Cambiar solo si el runbook del negocio lo autoriza.|
|OPENAI\_REPORT\_REASONING\_EFFORT|medium|Parámetro operativo de esfuerzo de razonamiento para reportes.|
|RESEND\_API\_KEY|<RESEND\_API\_KEY>|Usado por send-scheduled-reports para envío de correos.|
|RESEND\_FROM\_EMAIL|<Nombre Negocio> <reportes@simpliaconsulting.com>|Remitente validado en Resend. Ejemplo: Quski Oro <reportes@simpliaconsulting.com>.|
|Vault secret|Valor|Uso|
|chatwoot\_sync\_project\_url|https://<PROJECT\_REF>.supabase.co|Base URL para /functions/v1/chatwoot-sync y /send-scheduled-reports.|
|chatwoot\_sync\_jwt|<SUPABASE\_SERVICE\_ROLE\_KEY\_O\_JWT\_VALIDO>|Bearer usado por cron para funciones con JWT activo.|
|Archivo|Tipo|Responsabilidad|
|src/features/manual-sale/domain/manualSaleTypes.ts|Nuevo|Define ManualSaleFormValues, ManualSaleSavePayload y ManualSaleSaveResult.|
|src/features/manual-sale/infrastructure/ManualSaleRepository.ts|Nuevo|Inserta prospecto manual en cw.contacts\_current, cw.conversations\_current, cw.conversation\_label\_events y cw.conversation\_attribute\_history.|
|src/features/manual-sale/components/ManualSaleDialog.tsx|Nuevo|Formulario con doble confirmación para registrar venta manual desde el dashboard.|
|src/application/dashboard/ports.ts|Modificado|Agrega fetchImportedConversations al contrato del repositorio híbrido.|
|src/infrastructure/conversation/HybridConversationRepository.ts|Modificado|Expone HybridDashboardService.fetchImportedConversations.|
|src/context/DashboardDataContext.tsx|Modificado|Carga historial, registros importados/manuales y live API en paralelo.|
|src/features/conversations/components/ConversationsLayer.tsx|Modificado|Agrega el botón Registrar Venta Manual en Conversaciones.|
|src/features/followup/components/LeadActionQueue.tsx|Modificado|Agrega el botón Registrar Venta Manual en Seguimiento.|
|Requisito|Dónde se obtiene|Uso|
|Supabase project ref|Supabase Dashboard|Construye URLs https://<PROJECT\_REF>.supabase.co y despliegue de funciones.|
|Supabase access token|Supabase Account > Access Tokens|Permite link, deploy y verificación CLI si el operador lo ejecuta.|
|Database password|Supabase Project Settings > Database|Permite ejecutar SQL por CLI/psql cuando aplique.|
|Chatwoot account ID|URL o settings de Chatwoot|Identifica la cuenta del negocio para sync.|
|Chatwoot API token|Perfil/Settings de Chatwoot|Permite leer conversaciones, inboxes, labels y contactos.|
|Chatwoot webhook secret|Modal de creación/edición del webhook en Chatwoot|Debe copiarse idéntico a CHATWOOT\_WEBHOOK\_SECRET.|
|OpenAI API key|OpenAI platform|Reportes IA.|
|Resend API key y remitente|Resend|Reportes programados por correo.|
|Access token de Zapier o automatizador|Zapier/automatizador del cliente si aplica|Se solicita si se necesita crear o probar automatizaciones externas con permisos. No reemplaza Chatwoot API Token ni CHATWOOT\_WEBHOOK\_SECRET.|
|Secret|Valor esperado|Detalle|
|VITE\_CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Compatibilidad con funciones/scripts que reutilizan nombres VITE. Debe coincidir con el .env del frontend.|
|VITE\_CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|ID de la cuenta Chatwoot del negocio. Ejemplo Quski Oro: 172141.|
|VITE\_CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token API de Chatwoot. Se obtiene en Chatwoot con permisos de cuenta/agente administrador.|
|CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Base URL server-side para Edge Functions chatwoot-sync, repair y webhook.|
|CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|Account ID usado por las Edge Functions para leer conversaciones, labels, inboxes y contactos.|
|CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token server-side para Chatwoot. No debe exponerse en capturas ni frontend público.|
|CHATWOOT\_WEBHOOK\_SECRET|<SECRET\_GENERADO\_EN\_CHATWOOT\_WEBHOOK>|Se copia desde el modal de creación/edición del webhook en Chatwoot y se pega igual en Edge Function Secrets.|
|OPENAI\_API\_KEY|<OPENAI\_API\_KEY>|Usado por generate-ai-report y cualquier flujo IA de reportes.|
|OPENAI\_REPORT\_MODEL|gpt-4.1|Modelo recomendado para reportes IA. Cambiar solo si el runbook del negocio lo autoriza.|
|OPENAI\_REPORT\_REASONING\_EFFORT|medium|Parámetro operativo de esfuerzo de razonamiento para reportes.|
|RESEND\_API\_KEY|<RESEND\_API\_KEY>|Usado por send-scheduled-reports para envío de correos.|
|RESEND\_FROM\_EMAIL|<Nombre Negocio> <reportes@simpliaconsulting.com>|Remitente validado en Resend. Ejemplo: Quski Oro <reportes@simpliaconsulting.com>.|
|Vault secret|Valor|Uso|
|chatwoot\_sync\_project\_url|https://<PROJECT\_REF>.supabase.co|Base URL para /functions/v1/chatwoot-sync y /send-scheduled-reports.|
|chatwoot\_sync\_jwt|<SUPABASE\_SERVICE\_ROLE\_KEY\_O\_JWT\_VALIDO>|Bearer usado por cron para funciones con JWT activo.|
# **Actualización v2.5 - Registro Manual de Prospectos, Secrets y Permisos al 26/06/2026**
Este addendum formaliza la implementación replicable del registro manual de prospectos con venta exitosa, la configuración manual de secrets, la creación del webhook de Chatwoot, la exposición del schema cw en Data API y las políticas RLS necesarias para que el dashboard pueda guardar registros comerciales desde el cliente.
## **26.1 Objetivo Del Addendum**
- Permitir que cada negocio registre prospectos cerrados fuera de Chatwoot/WhatsApp como Venta Exitosa sin perder trazabilidad.
- Documentar el flujo exacto de sincronización entre frontend, Supabase cw, Edge Functions, Chatwoot webhook y cron.
- Dejar explícitos los 12 custom secrets que deben crearse manualmente por negocio.
- Registrar que el schema cw esperado contiene 39 objetos: 37 tablas base y 2 vistas.
- Agregar las queries de permisos/RLS que resuelven el bloqueo new row violates row-level security policy durante guardado manual.
## **26.2 Componentes De Código Del Registro Manual**

|Archivo|Tipo|Responsabilidad|
| :- | :- | :- |
|src/features/manual-sale/domain/manualSaleTypes.ts|Nuevo|Define ManualSaleFormValues, ManualSaleSavePayload y ManualSaleSaveResult.|
|src/features/manual-sale/infrastructure/ManualSaleRepository.ts|Nuevo|Inserta prospecto manual en cw.contacts\_current, cw.conversations\_current, cw.conversation\_label\_events y cw.conversation\_attribute\_history.|
|src/features/manual-sale/components/ManualSaleDialog.tsx|Nuevo|Formulario con doble confirmación para registrar venta manual desde el dashboard.|
|src/application/dashboard/ports.ts|Modificado|Agrega fetchImportedConversations al contrato del repositorio híbrido.|
|src/infrastructure/conversation/HybridConversationRepository.ts|Modificado|Expone HybridDashboardService.fetchImportedConversations.|
|src/context/DashboardDataContext.tsx|Modificado|Carga historial, registros importados/manuales y live API en paralelo.|
|src/features/conversations/components/ConversationsLayer.tsx|Modificado|Agrega el botón Registrar Venta Manual en Conversaciones.|
|src/features/followup/components/LeadActionQueue.tsx|Modificado|Agrega el botón Registrar Venta Manual en Seguimiento.|
## **26.3 Flujo Técnico De Guardado**
1. El usuario abre Conversaciones o Seguimiento y presiona Registrar Venta Manual.
1. El formulario solicita nombre completo, fecha de monto y monto de operación como campos obligatorios; cédula, celular, agencia y responsable son opcionales.
1. El modal presenta una doble confirmación contable antes de escribir en Supabase.
1. ManualSaleRepository genera IDs negativos deterministas con deterministicNegativeId para evitar colisiones con IDs reales de Chatwoot.
1. Se inserta/actualiza el contacto en cw.contacts\_current con manual\_entry = true.
1. Se inserta/actualiza la conversación en cw.conversations\_current con canal Ingreso Manual, label venta\_exitosa y source\_system dashboard\_manual.
1. Se registra auditoría de etiqueta en cw.conversation\_label\_events.
1. Se registra el histórico financiero en cw.conversation\_attribute\_history.
1. Al terminar, el dashboard ejecuta refetch y HybridConversationRepository mezcla históricos, importados/manuales y live Chatwoot.
## **26.4 Requisitos Previos Por Negocio**

|Requisito|Dónde se obtiene|Uso|
| :- | :- | :- |
|Supabase project ref|Supabase Dashboard|Construye URLs https://<PROJECT\_REF>.supabase.co y despliegue de funciones.|
|Supabase access token|Supabase Account > Access Tokens|Permite link, deploy y verificación CLI si el operador lo ejecuta.|
|Database password|Supabase Project Settings > Database|Permite ejecutar SQL por CLI/psql cuando aplique.|
|Chatwoot account ID|URL o settings de Chatwoot|Identifica la cuenta del negocio para sync.|
|Chatwoot API token|Perfil/Settings de Chatwoot|Permite leer conversaciones, inboxes, labels y contactos.|
|Chatwoot webhook secret|Modal de creación/edición del webhook en Chatwoot|Debe copiarse idéntico a CHATWOOT\_WEBHOOK\_SECRET.|
|OpenAI API key|OpenAI platform|Reportes IA.|
|Resend API key y remitente|Resend|Reportes programados por correo.|
|Access token de Zapier o automatizador|Zapier/automatizador del cliente si aplica|Se solicita si se necesita crear o probar automatizaciones externas con permisos. No reemplaza Chatwoot API Token ni CHATWOOT\_WEBHOOK\_SECRET.|
## **26.5 Custom Secrets De Edge Functions**
Crear manualmente estos 12 custom secrets en Supabase Dashboard > Edge Functions > Secrets. Los secrets automáticos de Supabase no se recrean manualmente.

|Secret|Valor esperado|Detalle|
| :- | :- | :- |
|VITE\_CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Compatibilidad con funciones/scripts que reutilizan nombres VITE. Debe coincidir con el .env del frontend.|
|VITE\_CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|ID de la cuenta Chatwoot del negocio. Ejemplo Quski Oro: 172141.|
|VITE\_CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token API de Chatwoot. Se obtiene en Chatwoot con permisos de cuenta/agente administrador.|
|CHATWOOT\_BASE\_URL|https://app.chatwoot.com|Base URL server-side para Edge Functions chatwoot-sync, repair y webhook.|
|CHATWOOT\_ACCOUNT\_ID|<CHATWOOT\_ACCOUNT\_ID>|Account ID usado por las Edge Functions para leer conversaciones, labels, inboxes y contactos.|
|CHATWOOT\_API\_TOKEN|<CHATWOOT\_API\_TOKEN>|Token server-side para Chatwoot. No debe exponerse en capturas ni frontend público.|
|CHATWOOT\_WEBHOOK\_SECRET|<SECRET\_GENERADO\_EN\_CHATWOOT\_WEBHOOK>|Se copia desde el modal de creación/edición del webhook en Chatwoot y se pega igual en Edge Function Secrets.|
|OPENAI\_API\_KEY|<OPENAI\_API\_KEY>|Usado por generate-ai-report y cualquier flujo IA de reportes.|
|OPENAI\_REPORT\_MODEL|gpt-4.1|Modelo recomendado para reportes IA. Cambiar solo si el runbook del negocio lo autoriza.|
|OPENAI\_REPORT\_REASONING\_EFFORT|medium|Parámetro operativo de esfuerzo de razonamiento para reportes.|
|RESEND\_API\_KEY|<RESEND\_API\_KEY>|Usado por send-scheduled-reports para envío de correos.|
|RESEND\_FROM\_EMAIL|<Nombre Negocio> <reportes@simpliaconsulting.com>|Remitente validado en Resend. Ejemplo: Quski Oro <reportes@simpliaconsulting.com>.|
## **26.6 Vault Secrets Para Cron**
Estos valores viven en Vault/Postgres y no en Edge Function Secrets. Los usa pg\_cron/pg\_net para invocar funciones con JWT.

|Vault secret|Valor|Uso|
| :- | :- | :- |
|chatwoot\_sync\_project\_url|https://<PROJECT\_REF>.supabase.co|Base URL para /functions/v1/chatwoot-sync y /send-scheduled-reports.|
|chatwoot\_sync\_jwt|<SUPABASE\_SERVICE\_ROLE\_KEY\_O\_JWT\_VALIDO>|Bearer usado por cron para funciones con JWT activo.|
## **26.7 Data API Y Schema cw**
El frontend usa supabase.schema("cw"). Por eso cw debe estar expuesto en Supabase Dashboard > Integrations/Data API > Exposed schemas, o configurado por SQL en el rol authenticator. Exponer cw no reemplaza RLS: solo permite que PostgREST reconozca el schema.

alter role authenticator set pgrst.db\_schemas = 'public,graphql\_public,cw';

grant usage on schema cw to anon, authenticated, service\_role;

notify pgrst, 'reload config';

notify pgrst, 'reload schema';

Validación esperada de estructura:

select table\_schema, table\_type, count(\*) as total

from information\_schema.tables

where table\_schema = 'cw'

group by table\_schema, table\_type

order by table\_type;

-- Esperado: BASE TABLE = 37, VIEW = 2, total objetos = 39.
## **26.8 Webhook Chatwoot Para Supabase Sync**
- Crear en Chatwoot > Ajustes > Integraciones > Webhook.
- Nombre sugerido: Supabase Sync.
- URL: https://<PROJECT\_REF>.supabase.co/functions/v1/chatwoot-label-webhook.
- Secret: valor generado por Chatwoot; copiarlo y pegarlo idéntico en Supabase como CHATWOOT\_WEBHOOK\_SECRET.
- Eventos recomendados: conversation\_created, conversation\_updated, conversation\_status\_changed, message\_created, message\_updated, contact\_created y contact\_updated.
- La Edge Function chatwoot-label-webhook debe desplegarse con JWT desactivado porque Chatwoot no envía JWT Supabase.
## **26.9 Queries RLS Para Registro Manual**
Durante pruebas iniciales puede aparecer new row violates row-level security policy. El bloqueo se resuelve habilitando RLS y creando políticas de INSERT/UPDATE/SELECT para las tablas que escribe el dashboard.

-- 1. Permitir al Trigger registrar cambios en contact\_attribute\_history.

ALTER TABLE cw.contact\_attribute\_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en contact\_attribute\_history" ON cw.contact\_attribute\_history;

CREATE POLICY "Permitir insercion en contact\_attribute\_history"

ON cw.contact\_attribute\_history

FOR INSERT

TO anon, authenticated

WITH CHECK (true);

-- 2. Permitir registrar el monto contable en conversation\_attribute\_history.

ALTER TABLE cw.conversation\_attribute\_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en conversation\_attribute\_history" ON cw.conversation\_attribute\_history;

CREATE POLICY "Permitir insercion en conversation\_attribute\_history"

ON cw.conversation\_attribute\_history

FOR INSERT

TO anon, authenticated

WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir actualizacion en conversation\_attribute\_history" ON cw.conversation\_attribute\_history;

CREATE POLICY "Permitir actualizacion en conversation\_attribute\_history"

ON cw.conversation\_attribute\_history

FOR UPDATE

TO anon, authenticated

USING (true);

-- 3. Permitir registrar el evento de etiqueta venta\_exitosa en conversation\_label\_events.

ALTER TABLE cw.conversation\_label\_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en conversation\_label\_events" ON cw.conversation\_label\_events;

CREATE POLICY "Permitir insercion en conversation\_label\_events"

ON cw.conversation\_label\_events

FOR INSERT

TO anon, authenticated

WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir actualizacion en conversation\_label\_events" ON cw.conversation\_label\_events;

CREATE POLICY "Permitir actualizacion en conversation\_label\_events"

ON cw.conversation\_label\_events

FOR UPDATE

TO anon, authenticated

USING (true);

Query universal de respaldo para ambientes internos replicados por negocio. En un SaaS multiempresa debe reemplazarse por políticas por tenant/usuario.

DO $$

DECLARE

`    `nombre\_tabla text;

BEGIN

`    `FOR nombre\_tabla IN

`        `SELECT table\_name

`        `FROM information\_schema.tables

`        `WHERE table\_schema = 'cw' AND table\_type = 'BASE TABLE'

`    `LOOP

`        `EXECUTE format('ALTER TABLE cw.%I ENABLE ROW LEVEL SECURITY;', nombre\_tabla);

`        `BEGIN

`            `EXECUTE format('CREATE POLICY %I ON cw.%I FOR INSERT TO anon, authenticated WITH CHECK (true);', 'univ\_insert\_' || nombre\_tabla, nombre\_tabla);

`        `EXCEPTION WHEN duplicate\_object THEN null; END;

`        `BEGIN

`            `EXECUTE format('CREATE POLICY %I ON cw.%I FOR UPDATE TO anon, authenticated USING (true);', 'univ\_update\_' || nombre\_tabla, nombre\_tabla);

`        `EXCEPTION WHEN duplicate\_object THEN null; END;

`        `BEGIN

`            `EXECUTE format('CREATE POLICY %I ON cw.%I FOR SELECT TO anon, authenticated USING (true);', 'univ\_select\_' || nombre\_tabla, nombre\_tabla);

`        `EXCEPTION WHEN duplicate\_object THEN null; END;

`    `END LOOP;

END $$;
## **26.10 Pruebas, Rollback Y Criterio De Cierre**
1. Ejecutar npm run typecheck o npm run check después de integrar el feature.
1. Crear un prospecto de prueba con nombre PROSPECTO TESTING IA, celular 0999999999 y monto 777.77.
1. Confirmar filas en cw.contacts\_current, cw.conversations\_current, cw.conversation\_label\_events y cw.conversation\_attribute\_history.
1. Confirmar que el dashboard refresca y suma la venta\_exitosa en ventas/cierre.
1. Eliminar el prospecto de prueba de las cuatro tablas si fue una prueba no contable.
1. Validar que PGRST106 no aparece; si aparece, cw no está expuesto en Data API.
1. Validar que errores 401/Unauthorized en webhook coinciden con secret incorrecto entre Chatwoot y Supabase.
1. Validar que errores de reportes IA/correo no muestren Missing OPENAI\_API\_KEY o Missing RESEND\_API\_KEY.
## **26.11 Referencias Oficiales Supabase**
- Custom schemas/Data API: https://supabase.com/docs/guides/api/using-custom-schemas
- Securing your API/RLS: https://supabase.com/docs/guides/api/securing-your-api
- Edge Function secrets: https://supabase.com/docs/guides/functions/secrets
IMP-SUPA-SIMPLIA-001 | Version 1.2 | Documento controlado

[ref1]: Aspose.Words.d49c2553-d287-496f-bf25-be7648d345b0.001.png
[ref2]: Aspose.Words.d49c2553-d287-496f-bf25-be7648d345b0.002.png
