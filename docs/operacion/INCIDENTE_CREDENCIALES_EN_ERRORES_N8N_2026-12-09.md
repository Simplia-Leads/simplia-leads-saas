# Incidente: los errores de n8n guardaban tokens de Chatwoot en claro (2026-12-09)

**Estado:** en producción desde el 2026-12-14 (migración `20261209140000_n8n_error_logs_redact_secrets.sql`, §7). Quedan dos acciones del dueño (§6).

## 1. Qué pasó

Se halló mientras se construía la exención de los Chatwoot de prueba (rama `feat/entorno-de-pruebas`): leyendo los errores de n8n para ver qué URL traían, apareció el token de Chatwoot de un negocio en claro.

«Technical Support Simplia Leads» guarda en `public.n8n_error_logs.error_payload` el payload completo de su Error Trigger. Cuando falla un nodo HTTP, n8n mete ahí el pedido que hizo, encabezados incluidos. Los nodos de Chatwoot se autentican con el encabezado `api_access_token`, así que su valor quedaba guardado en `execution.error.context.request.headers.api_access_token`.

| Fecha | Instancia | Token |
|---|---|---|
| 2026-10-28 | `chatwoot-test1` (Test 3 Leads SaaS) | **Vigente**: es el mismo que guarda Vault hoy |
| 2026-10-13 | `app.chatwoot.com`, cuenta 165009 | Sin negocio conectado y sin sincronizaciones; no se sabe si sigue valiendo |
| 2026-09-24 | `chatwoot-test1` | Viejo, ya no vale |
| 2026-08-26 | Instancia vieja en Railway (cuenta 2), que ningún negocio usa | Viejo |

## 2. Quién podía verlos

- **Solo Simplia.** La política `n8n_error_logs_read` deja leer una fila al miembro de su negocio o a `check_is_platform_admin()`. Estas filas tienen `organization_id` en NULL a propósito, así que solo las leían `platform_admin` y `service_role`. **No hubo fuga entre negocios.**
- **El aviso no los llevaba.** El correo y el WhatsApp de soporte no incluyen el payload, y `ASSISTANT_FAILURE_NOTICE` manda solo 300 caracteres del detalle.
- **El archivo estaba vacío.** `cw.n8n_error_logs` copia solo filas con negocio, y estas no lo tienen.
- **No había más.** Se revisaron el 2026-12-09 todas las columnas `jsonb`/`json` de `public`, `cw` y `bre`, y las de texto con aspecto de log (`error`, `detail`, `payload`, `response`…). Solo `n8n_error_logs.error_payload` tenía credenciales.

Lo grave era el principio: la credencial de un negocio a la vista de cualquier persona de Simplia, fuera de Vault. Y el día que fallara un nodo contra Prodeseg o Metrovalores, habría sido un cliente real.

## 3. Corrección

Un disparador en la tabla, no un cambio en n8n: todo escritor pasa por ahí (el flujo, una función o una consulta a mano), y no hay que tocar `n8n-padre`.

| Pieza | Qué hace |
|---|---|
| `public.is_sensitive_log_key(text)` | ¿La clave nombra un secreto? `authorization`, `cookie`, `token`, `secret`, `password`, `signature`, `api_key`, `-key`/`_key`, `-auth`/`_auth`, `pass`… |
| `public.redact_sensitive_text(text)` | Tapa secretos dentro de un texto: `Bearer`/`Basic` de 16+ caracteres, `clave: valor`, parámetros de URL (`?access_token=`, `&key=`, `?integration=`), `sk-…`, JWT, `sb_secret_…` y tokens de bots de Telegram |
| `public.redact_sensitive_jsonb(jsonb)` | Recorre el JSON y pone `[REDACTED]` en: todo texto bajo una clave sensible (y lo que cuelga de ella), el `value` de un par `{name, value}` cuyo nombre es sensible (encabezados de n8n), y los secretos dentro de cualquier texto |
| Disparador `redact_secrets` | `BEFORE INSERT OR UPDATE OF error_payload, error_message` en `public.n8n_error_logs` y en `cw.n8n_error_logs`. `SECURITY DEFINER`, así funciona con cualquier rol que inserte |
| Limpieza | La misma migración limpia las filas guardadas. Es idempotente: una segunda pasada no cambia nada |

Reglas que no se ven a simple vista:

- **Nunca bloquea el insert.** Si limpiar falla, el payload pasa a `{"redaction_failed": true}` y el mensaje a un texto fijo. Nunca se guarda sin limpiar y nunca se pierde la fila.
- **Un texto vacío se conserva.** `"api_access_token": ""` dice que la credencial faltaba, y eso ayuda a diagnosticar un 401.
- **Números, booleanos y null no se tocan** (`prompt_tokens: 12`, `sendCredentialsOnCrossOriginRedirect: false`).
- **Los nombres se conservan:** `name` de un par, credenciales (`credentials.httpHeaderAuth.name`), URL, cuerpo y mensaje del error.
- **Las expresiones de n8n bajo un encabezado sensible también se tapan** (`={{ $('Variables')… }}`). No son secretos, pero la definición del nodo ya está versionada en `n8n/workflows/*.json`.

**En producción la limpieza toca:** las 4 filas del token, en esa única ruta, y unas 10 filas por expresiones de encabezados (`headerParameters`/`queryParameters`). Se midió en solo lectura con las mismas reglas: ningún otro texto de las 90 filas coincide.

## 4. Pruebas

- **Comportamiento**, en Postgres 17 (Docker, el mismo mayor que producción):
  - las filas viejas: se limpia la del token y no se toca la que no tiene secretos, ni siquiera `archive_changed_at`;
  - 20 casos de texto y 24 de JSON, cada uno comprobado además como idempotente;
  - inserción, actualización, inserción como `authenticated` y el archivo `cw`;
  - un mensaje NULL se sigue rechazando;
  - permisos y el camino de falla: con la limpieza rota, la fila queda con el marcador y sin el secreto, y volver a aplicar la migración lo arregla.
  - **Sin la migración, la misma prueba falla** en «row A token not redacted».
- **Guarda en `npm run check`:** `tests/features/n8nErrorLogRedaction.test.mjs`.
  - El disparador cubre las dos tablas, nunca bloquea y no se puede llamar desde la API.
  - **Cada encabezado que mandan los flujos versionados lo reconoce la regla.** Un flujo que empiece a mandar un encabezado nuevo con credencial hace fallar la prueba hasta que se agregue a `is_sensitive_log_key`, o a la lista de inofensivos si de verdad no lleva una.

## 5. Hallazgos negativos

- **No se arregló en el nodo `Build Error Report` de n8n.** Habría cubierto solo ese escritor y obligaba a desplegar en `n8n-padre`. El disparador cubre todos.
- **Las ejecuciones guardadas en el propio n8n siguen teniendo los encabezados**, mientras n8n conserve su historial. Están en el servidor de n8n, y quien entra ahí ya ve las credenciales en los flujos y en Postgres: no es una exposición nueva.
- **Limpiar la tabla no borra el valor de las copias** que ya existan de la base. Por eso el token vigente se rota (§6).

## 6. Lo que queda (dueño)

1. **Rotar el token de Chatwoot de Test 3 Leads SaaS** (`chatwoot-test1`, cuenta 1). Se genera otro en el perfil del usuario administrador de ese Chatwoot y se guarda en `/admin` → Empresas → Suscripciones → Test 3 → Chatwoot (`docs/admin/CONEXION_CHATWOOT_NEGOCIO_ACTIVO.md`). Prioridad baja: es un negocio de prueba y solo lo veía Simplia.
2. **Revisar la cuenta 165009 de `app.chatwoot.com`.** Si existe y es de Simplia, se rota el token del usuario o se cierra la cuenta si ya no se usa.

## 7. En producción (2026-12-14)

Subió con el «a producción» del dueño del 2026-12-13, en el `db push` del 2026-12-14 (00:39 UTC), junto con el resto de la Fase 1 del entorno de pruebas (`ENTORNO_DE_PRUEBAS.md`, punto 12). Comprobado en solo lectura minutos después:
- el disparador `redact_secrets` existe en `public.n8n_error_logs` y en `cw.n8n_error_logs`, al insertar y al actualizar;
- `select count(*) from public.n8n_error_logs where error_payload::text ~ 'api_access_token":"[^\[]'` da 0, y lo mismo en `cw.n8n_error_logs`.

No hubo funciones ni flujos que redesplegar. `database.types.ts` se regeneró el mismo día.

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.1 | 2026-12-14 | En producción: §7 con la comprobación en vivo |
| 1.0 | 2026-12-09 | Hallazgo, corrección, pruebas y pendientes del dueño |
