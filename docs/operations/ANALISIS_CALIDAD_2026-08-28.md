# Análisis de calidad — seguridad, cobertura, smoke test y diseño

**Fecha:** 2026-08-28
**Estado:** Corte puntual, con datos reales (no simulados). Registro permanente de lo que ya está publicado como Artifact interactivo.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primer corte de los 4 análisis, con datos reales de Supabase Advisors, `c8`, `ui-smoke-full.mjs` y cálculo WCAG sobre Brand V2. |

## 1. Por qué existe

Cuatro cortes puntuales del estado de calidad del SaaS, corridos el mismo día que se instaló ECC y se instrumentó la auditoría de acciones de negocio (Fase 1). No reemplaza ninguna auditoría existente (`docs/operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md` sigue siendo la referencia de perímetro/WAF) — es un corte distinto y más amplio: seguridad de base de datos, cobertura de tests, smoke test end-to-end y accesibilidad de color.

**Nota sobre herramientas**: el plugin ECC instalado trae `/security-scan`, pero ese comando corre AgentShield — un escáner de la configuración de **agentes/hooks/MCP de Claude Code**, no de la aplicación. Para seguridad de la app se usó Supabase Advisors (real, en vivo). El skill de Taste instalado (`design-taste-frontend`) es explícitamente para landing pages/portfolios, no para dashboards — por eso el corte de "Diseño" usa cálculo WCAG directo en vez de forzar ese skill sobre un dashboard.

## 2. Seguridad — Supabase Advisors

Corrido en vivo (`mcp__Supabase__get_advisors`, tipo `security`) contra el proyecto de producción: **129 lints, 0 nivel ERROR, 28 WARN, 101 INFO**.

- **27 de los 28 WARN** son funciones `SECURITY DEFINER` ejecutables por `anon`/`authenticated` vía PostgREST (ej. `check_has_internal_role`, `get_my_internal_roles`, `count_whatsapp_messages`). La mayoría sigue el patrón ya documentado en CLAUDE.md de validar `auth.uid()`/pertenencia internamente — pero no se verificó una por una en este corte; queda como trabajo pendiente confirmar cada una.
- **1 WARN es `resolve_organization_id_from_bre_project()` con `search_path` mutable** (trigger de `lead_sql_classifications`, migración 2026-08-25). No es `SECURITY DEFINER` ni RPC-expuesta (riesgo bajo), pero es una corrección de una línea (`set search_path = public`) pendiente.
- La tabla nueva de esta sesión (`organization_action_log`) se verificó contra Advisors antes de publicarse y no generó ningún hallazgo.

## 3. Cobertura de código — `c8` (herramienta nueva, no existía en el proyecto)

`npm run coverage` (capas testeadas) y `npm run coverage:all` (todo `src/`, con `--all` para no ocultar los archivos nunca importados por un test) — ambos scripts nuevos en `package.json`.

| Medición | Statements | Qué significa |
|---|---|---|
| Capas testeadas (`domain/`, `application/`, modelos de `features/`) | **96.4%** | Coincide con lo que CLAUDE.md documenta como testeado |
| `src/` completo (con `--all`) | **17.3%** | Incluye ~700 archivos de React (`features/*/ui`, `pages/`) que el proyecto verifica con QA manual + Playwright, no con `c8` — es la arquitectura declarada, no un hallazgo nuevo |

**2 hallazgos reales**:
1. `src/domain/billing/termsAcceptance.ts` — 0% de cobertura, sin test de paridad pese a ser un archivo duplicado a mano para Deon (misma clase que `taxId.ts`, que sí tiene paridad testeada). Candidato concreto para un test nuevo.
2. `src/domain/dashboard/tagConfig.ts` — 56.6% de cobertura de ramas. Es el archivo que ya causó el bug real documentado en CLAUDE.md (arrays activos guardados como `[]`, `DEFAULT_TAG_CONFIG` nunca aplicado). Sigue siendo el de mayor riesgo real del proyecto por ramas sin ejercitar.

## 4. Smoke test — `scripts/qa/ui-smoke-full.mjs`

Ver `docs/qa/WAR_ROOM_CASOS_DE_PRUEBA.md §4` para el detalle completo. Resumen: 6/6 en la corrida final contra producción; 2 de 9 corridas totales del día mostraron un 5xx transitorio no reproducible de forma aislada — documentado como observación, no como defecto confirmado.

## 5. Diseño — contraste WCAG sobre Brand V2

Cálculo directo (fórmula de luminancia relativa WCAG 2.1) sobre los tokens reales de `docs/brand/BRAND_UI_V2.md`. 6 de 7 pares pasan AA para texto normal.

**1 hallazgo real**: `#8F64F4` (segundo violeta del gradiente de marca) da **3.96:1** sobre blanco — pasa el umbral de texto grande (3:1) pero no el de texto normal (4.5:1). Es seguro tal como se usa hoy (fondos/gradientes, nunca texto de cuerpo), pero vale la pena anotarlo en `docs/brand/BRAND_UI_V2.md` para que nadie lo use como color de texto normal sin saberlo.

## 6. Entregable interactivo

Dashboard con las 4 pestañas, publicado como Artifact: ver el enlace en la conversación que generó este documento (no se persiste la URL aquí porque las URLs de Artifact pueden cambiar de sesión a sesión — este `.md` es el registro durable de los hallazgos).

## 7. Backlog

**Cerrado 2026-08-31 (sin costo):**
- ~~Corregir el `search_path` mutable de `resolve_organization_id_from_bre_project()`~~ — migración `20260831130000_fix_search_path_resolve_org_from_bre_project.sql`, desplegada.
- ~~Agregar test de paridad de `termsAcceptance.ts`~~ — ya existía una comparación por regex en `termsDocumentParity.test.mjs`, pero no importaba el módulo (por eso `c8` lo veía en 0%). Se cambió a importar ambos archivos vía `jiti` — misma aserción, ahora sí instrumentada.
- ~~Anotar la limitación de `#8F64F4`~~ — nota de contraste agregada en `docs/brand/BRAND_UI_V2.md`.

**Cerrado 2026-08-31 (auditoría real, no repetición del lint)**: ~~confirmar una por una las 27 funciones `SECURITY DEFINER` expuestas a `anon`/`authenticated`~~. Se enumeraron por SQL (`has_function_privilege('anon'|'authenticated', oid, 'execute')`, que ya resuelve permisos heredados de `PUBLIC`) y se leyó el cuerpo completo de las **18 funciones reales** que el catálogo devuelve (la diferencia con "27" es que el conteo de Advisors mezcla otras categorías de WARN de seguridad en el mismo total, no son 27 funciones distintas). **Resultado: 0 vulnerabilidades reales — las 18 están correctamente acotadas**:
- 15 de las 18 se acotan con `auth.uid()` directo o con el patrón estándar `is_organization_member(...)`/`check_is_platform_admin()`/`auth.role() = 'service_role'` — el mismo patrón que CLAUDE.md ya documenta como estándar del proyecto. Incluye las 7 funciones más nuevas del RBAC interno (`get_my_internal_roles`, `check_has_internal_role`, `get_my_mfa_status`, `list_my_sessions`, `revoke_my_session`, `list_internal_staff_mfa_status`, `handle_platform_admin_metadata_update`) — las de sesión/MFA leen exclusivamente `where user_id = auth.uid()` contra `auth.sessions`/`auth.mfa_factors` (nunca el secreto TOTP), y `list_internal_staff_mfa_status` solo cruza otros usuarios si el llamador ya tiene `platform_owner`/`security_admin` o es el mismo usuario.
- 2 (`can_access_organization_data`, `is_member_of_chatwoot_account`) usan el patrón de acotación por cabecera `x-admin-view-organization`/`x-admin-view-account` durante "Entrar como administrador" — el mismo mecanismo que CLAUDE.md ya documenta como "verificado end-to-end con filas de prueba cross-tenant" para `is_member_of_chatwoot_account`. Se confirmó que `can_access_organization_data` gobierna 17 tablas reales (`conversations_current_v2`, `messages_v2`, `dashboard_tag_settings`, `automated_reports`, etc.) — diseño consistente con el mismo patrón, no una tabla huérfana.
- `handle_platform_admin_metadata_update` es un trigger sobre `auth.users` (no invocable como RPC directo pese a que Advisors lo liste como "ejecutable" — Postgres rechaza llamar una función de trigger fuera de un trigger), y no toma ningún parámetro controlado por el llamador.

**Cerrado 2026-08-31**: ~~subir la cobertura de ramas de `tagConfig.ts`~~ — de **56.6% a 82.97%** (`tests/domain/humanFlowDefaults.test.mjs`), agregando casos reales para ramas que solo se ejercitaban por su lado "vacío/sin configurar": `normalizeReportColumnFields`/`normalizeCriticalReportProfiles` con un valor guardado de verdad (incluyendo `isActive` explícito true/false), `scoreHighTags`/`scoreMediumTags`/`scoreLowTags` (listas no-estructurales), `autoDiscoveryEnabled` booleano real, `normalizeTagConfig(null)`/`(undefined)`, `pruneTagConfigToAvailableLabels(null, ...)`, el caso de `keepLabel` donde ni el valor pedido ni el fallback existen todavía en Chatwoot, y `autoTagGroups` con los 7 campos poblados (antes solo 2 de 7 tenían valor real en algún test). El ~17% restante son ramas casi idénticas de encadenamientos `||` de respaldo en campos estructuralmente repetidos (`scoreAttributeKey`, `companyContext`, etc.) — retorno decreciente frente al esfuerzo, no se persiguió más.
- ~~Revisar los 101 hallazgos INFO de Advisors~~ — cerrado 2026-09-01. Los 101 son la misma categoría, `rls_enabled_no_policy` (RLS activado sin políticas — por defecto de Postgres, deny-all para `anon`/`authenticated`, solo `service_role` puede tocarlas). Verificado con grep completo, no solo asumido: **0 tienen una lectura directa desde el frontend** (`src/`), así que ninguna es el patrón de bug silencioso ya documentado en otras partes de este proyecto (una tabla que "debería" leerse por RLS y nunca tuvo política). 88 de las 101 sí están en uso real, por Edge Functions con `service_role`, coincidiendo con el diseño ya documentado en `CLAUDE.md` (esquema `bre`, tablas `mkt_*`, `provider_status_*`, etc.). **13 no tienen ninguna referencia en `supabase/functions/`** (solo aparecen en `_shared/database.types.ts`, el archivo de tipos autogenerado) — 6 son las tablas "legacy" de Chatwoot de antes del sistema multi-tenant, inertes a propósito; las otras 7 (`business_stage_history`, `conversation_label_history`, `conversation_inventory_state`, `organization_billing_profile_audit`, `qa_conversation_fixtures`, `raw_ingest_v2`, `sync_cursor_v2`) tienen columnas con un propósito claro (ej. `conversation_label_history` guarda `old_stage`/`new_stage`/`change_source`) pero nada las llena hoy — infraestructura sin conectar, no un riesgo de seguridad; conectarlas es una decisión de producto aparte, no una limpieza de seguridad.
