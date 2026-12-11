-- Los errores de n8n guardaban credenciales en claro (hallado el 2026-12-09).
--
-- Qué pasaba:
-- - «Technical Support Simplia Leads» guarda en public.n8n_error_logs.error_payload el payload completo del
--   Error Trigger. Cuando falla un nodo HTTP, n8n incluye ahí el pedido que hizo, con sus encabezados, y
--   execution.error.context.request.headers.api_access_token llevaba el token de Chatwoot del negocio en claro.
-- - Había 4 filas así (2026-08-26 a 2026-10-28). Una tenía un token todavía vigente.
-- - Solo las lee Simplia: la política n8n_error_logs_read exige check_is_platform_admin() mientras
--   organization_id sea NULL, y siempre lo es. No había fuga entre negocios, pero sí una credencial de un
--   negocio a la vista de cualquier persona de Simplia que abra la tabla, fuera de Vault.
--
-- Qué hace:
-- 1. public.is_sensitive_log_key(text): si una clave de JSON nombra un secreto.
-- 2. public.redact_sensitive_text(text): tapa secretos dentro de un texto (Bearer, ?token=, sk-…, JWT, …).
-- 3. public.redact_sensitive_jsonb(jsonb): recorre el JSON y tapa el valor de toda clave sensible (y todo lo
--    que cuelga de ella), el «value» de un par {name|key, value} cuyo nombre es sensible, y los secretos dentro
--    de cualquier texto. Un texto vacío se conserva: dice que la credencial faltaba.
-- 4. Disparador BEFORE INSERT OR UPDATE en public.n8n_error_logs y en su archivo cw.n8n_error_logs: todo
--    escritor pasa por aquí (n8n, una función o una consulta a mano). Nunca bloquea el insert: si la limpieza
--    falla, el payload se reemplaza por un marcador, nunca se guarda sin limpiar.
-- 5. Limpia las filas existentes. Es idempotente: limpiar dos veces da lo mismo que una.
--
-- No rota el token expuesto: eso lo hace el dueño en Chatwoot y lo guarda en /admin
-- (docs/operacion/INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md).

create or replace function public.is_sensitive_log_key(p_key text)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
    -- Encabezados reales de los flujos: api_access_token, Authorization, x-bot-runtime-secret
    -- (tests/features/n8nErrorLogRedaction.test.mjs los compara con los JSON versionados).
    select coalesce(
        p_key ~* '(authorization|cookie|token|secret|password|passwd|passphrase|signature|bearer|jwt|api[-_]?key|private[-_]?key|access[-_]?key|(^|[-_])(key|auth)$|^(pass|pwd|sig|hmac)$)',
        false
    );
$$;

create or replace function public.redact_sensitive_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
    -- Del más interno al más externo:
    -- 1. «Bearer <token>» / «Basic <base64>» (16+ caracteres, para no tapar «Bearer authentication»).
    -- 2. Una clave sensible seguida de su valor dentro de un texto: «api_access_token: abc», "authorization":"Bearer abc".
    -- 3. Parámetros de una URL: ?access_token=, &key=, ?integration= (el token de ruta del webhook del asistente).
    -- 4. Claves de OpenAI (sk-…, sk-proj-…).
    -- 5. JWT (encabezado.cuerpo.firma).
    -- 6. Llaves secretas nuevas de Supabase (sb_secret_…).
    -- 7. Token de un bot de Telegram dentro de una URL.
    select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
        p_text,
        '(bearer|basic)(\s+)[A-Za-z0-9._~+/=-]{16,}', '\1\2[REDACTED]', 'gi'),
        '((api_access_token|access_token|refresh_token|id_token|client_secret|authorization|x-[a-z0-9-]*(secret|token|signature|key)|apikey|api_key|password|passwd)["'']?\s*[:=]\s*["'']?)((bearer|basic|token)\s+)?[^"''\s,;}&]+', '\1[REDACTED]', 'gi'),
        '([?&;]([a-z0-9_.-]*(token|secret|signature|password|passwd|apikey|api_key)|key|sig|integration)=)[^&#\s"''<>]+', '\1[REDACTED]', 'gi'),
        '(^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{16,}', '\1sk-[REDACTED]', 'g'),
        'eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}', '[REDACTED_JWT]', 'g'),
        'sb_secret_[A-Za-z0-9_-]{8,}', 'sb_secret_[REDACTED]', 'g'),
        'bot[0-9]{6,}:[A-Za-z0-9_-]{30,}', 'bot[REDACTED]', 'g');
$$;

create or replace function public.redact_sensitive_jsonb(p_value jsonb, p_sensitive boolean default false)
returns jsonb
language plpgsql
immutable
parallel safe
set search_path = pg_catalog
as $$
declare
    v_result jsonb;
    v_pair_name text;
begin
    if p_value is null then
        return null;
    end if;

    case jsonb_typeof(p_value)
        when 'string' then
            if p_sensitive and (p_value #>> '{}') <> '' then
                return to_jsonb('[REDACTED]'::text);
            end if;
            return to_jsonb(public.redact_sensitive_text(p_value #>> '{}'));
        when 'array' then
            select coalesce(jsonb_agg(public.redact_sensitive_jsonb(e.value, p_sensitive) order by e.ordinality), '[]'::jsonb)
              into v_result
              from jsonb_array_elements(p_value) with ordinality as e(value, ordinality);
            return v_result;
        when 'object' then
            -- Un par {name|key: "<nombre>", value: "<valor>"}, como los encabezados y parámetros de n8n:
            -- el nombre decide si el valor es secreto, y el nombre se conserva.
            if p_value ? 'value' then
                v_pair_name := case
                    when jsonb_typeof(p_value -> 'name') = 'string' then p_value ->> 'name'
                    when jsonb_typeof(p_value -> 'key') = 'string' then p_value ->> 'key'
                end;
            end if;

            select coalesce(jsonb_object_agg(
                       e.key,
                       public.redact_sensitive_jsonb(
                           e.value,
                           p_sensitive
                           or (public.is_sensitive_log_key(e.key) and not (e.key = 'key' and v_pair_name is not null))
                           or (e.key = 'value' and public.is_sensitive_log_key(v_pair_name))
                       )), '{}'::jsonb)
              into v_result
              from jsonb_each(p_value) as e;
            return v_result;
        else
            -- Números, booleanos y null nunca son una credencial (prompt_tokens: 12).
            return p_value;
    end case;
end;
$$;

create or replace function public.redact_n8n_error_log_secrets()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
    begin
        new.error_payload := public.redact_sensitive_jsonb(new.error_payload);
    exception when others then
        -- Nunca se guarda un payload sin limpiar, y nunca se pierde la fila.
        new.error_payload := jsonb_build_object('redaction_failed', true);
    end;

    begin
        new.error_message := public.redact_sensitive_text(new.error_message);
    exception when others then
        new.error_message := '[mensaje omitido: no se pudo limpiar]';
    end;

    return new;
end;
$$;

revoke all on function public.is_sensitive_log_key(text) from public, anon, authenticated;
revoke all on function public.redact_sensitive_text(text) from public, anon, authenticated;
revoke all on function public.redact_sensitive_jsonb(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.redact_n8n_error_log_secrets() from public, anon, authenticated;
grant execute on function public.is_sensitive_log_key(text) to service_role;
grant execute on function public.redact_sensitive_text(text) to service_role;
grant execute on function public.redact_sensitive_jsonb(jsonb, boolean) to service_role;

drop trigger if exists redact_secrets on public.n8n_error_logs;
create trigger redact_secrets
    before insert or update of error_payload, error_message on public.n8n_error_logs
    for each row execute function public.redact_n8n_error_log_secrets();

drop trigger if exists redact_secrets on cw.n8n_error_logs;
create trigger redact_secrets
    before insert or update of error_payload, error_message on cw.n8n_error_logs
    for each row execute function public.redact_n8n_error_log_secrets();

-- Las filas ya guardadas. El disparador vuelve a limpiar lo mismo al actualizar: no cambia el resultado.
update public.n8n_error_logs
   set error_payload = public.redact_sensitive_jsonb(error_payload),
       error_message = public.redact_sensitive_text(error_message)
 where error_payload is distinct from public.redact_sensitive_jsonb(error_payload)
    or error_message is distinct from public.redact_sensitive_text(error_message);

update cw.n8n_error_logs
   set error_payload = public.redact_sensitive_jsonb(error_payload),
       error_message = public.redact_sensitive_text(error_message)
 where error_payload is distinct from public.redact_sensitive_jsonb(error_payload)
    or error_message is distinct from public.redact_sensitive_text(error_message);

comment on function public.redact_sensitive_jsonb(jsonb, boolean) is
    'Tapa credenciales en un JSON de log: claves sensibles (is_sensitive_log_key), pares {name, value} y secretos dentro de textos (redact_sensitive_text). Idempotente.';
comment on trigger redact_secrets on public.n8n_error_logs is
    'Ningún error de n8n se guarda con credenciales en claro (2026-12-09). Nunca bloquea el insert.';
