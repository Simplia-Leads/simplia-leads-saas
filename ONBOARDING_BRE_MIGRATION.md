# Migración Onboarding BRE a Simplia Leads Project

## Decisión de arquitectura

Mantener schemas separados es la opción recomendada para el SaaS:

- `public`: identidad, tenancy, organizaciones, usuarios, integraciones y tablas runtime usadas por n8n.
- `bre`: onboarding operativo, AI Brain, scraping, prompt candidato, matcher determinístico y revisión técnica.
- `cw`: estado operativo de Chatwoot, reportes, métricas y sincronización.

No se recomienda poner todo en un solo schema. En SaaS, el aislamiento real debe venir de `organization_id` y `project_id`, mientras que los schemas separan dominios y reducen acoplamiento.

## Archivos migrados al repo

- `src/features/onboarding-bre/`
- `src/infrastructure/supabase/EdgeFunctionClient.ts`
- `supabase/functions/onboarding-bre-api/`
- `workers/onboarding-bre/`
- `tests/features/onboardingBreModel.test.mjs`
- Rutas `/onboarding-bre` y `/onboarding-bre/:projectId` en `src/app/AppRouter.tsx`

## Migraciones agregadas

- `20260420000000_base_public_cw.sql`
  - Crea base mínima de `public` y `cw` para un proyecto Supabase nuevo.
  - No inserta datos de usuarios ni correos de ejemplo.

- `20260612163904_onboarding_bre_base_context.sql`
  - Crea schema `bre`, bucket `bre-raw`, cola `bre_scrape_jobs` y tablas base.

- `20260616174635_onboarding_bre_operational_mvp.sql`
  - Crea objetivo operativo, sedes, agenda, campos del lead, prompt versions y matcher versions.

- `20260618113000_relax_agenda_checks_for_appointments.sql`
  - Ajusta reglas de agenda para citas.

- `20260624133034_add_lead_field_capture_timing.sql`
  - Agrega lógica de cuándo pedir campos del lead.

- `20260630115500_saas_app_roles.sql`
  - Agrega roles SaaS al enum `public.app_role`.

- `20260630120000_saas_tenancy_runtime.sql`
  - Crea `organizations`, `organization_members`, invitaciones y tablas runtime sin sufijo `_test`.
  - Agrega `organization_id` a `bre.projects`.
  - Agrega `appointment_timezone` a `bre.locations`.

- `20260630121000_cw_archived_legacy_tables.sql`
  - Crea las 6 tablas de archivo legacy de Chatwoot sin ejecutar limpiezas ni deletes.
  - Deja `cw` con 37 tablas + 2 vistas = 39 objetos.

## Tablas públicas canónicas

Las tablas antiguas con `_test` se reemplazan por:

- `public.n8n_error_logs`
- `public.n8n_chat_histories`
- `public.n8n_followups_sent`
- `public.scheduled_appointments`
- `public.integration_project_ids`
- `public.user_profiles`
- `public.organizations`
- `public.organization_members`
- `public.organization_invitations`

## Comandos Supabase

Configura el token de acceso en la terminal, sin escribirlo en archivos:

```powershell
$env:SUPABASE_ACCESS_TOKEN = "<supabase-access-token>"
npx supabase link --project-ref imfgvtcqisknzuyzhsur
```

Para aplicar migraciones remotas:

```powershell
npx supabase db push --linked --yes
```

Despliega la Edge Function BRE:

```powershell
npx supabase functions deploy onboarding-bre-api --no-verify-jwt --project-ref imfgvtcqisknzuyzhsur --use-api
```

Configura secrets globales del SaaS:

```powershell
npx supabase secrets set BRE_WORKER_SECRET="<secret>" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set OPENAI_API_KEY="<openai-api-key>" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set BRE_NORMALIZATION_MODEL="gpt-5.4" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set BRE_BRAIN_MODEL="gpt-5.4" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set BRE_VALIDATION_MODEL="gpt-5.4-mini" --project-ref imfgvtcqisknzuyzhsur
npx supabase secrets set BRE_GEO_ENRICHER_MODEL="gpt-5.4-mini" --project-ref imfgvtcqisknzuyzhsur
```

`BRE_NORMALIZATION_MODEL` debe configurarse también en el Cloud Run Job: allí se selecciona el modelo real del normalizador; en Supabase se usa para mantener correcta la auditoría. Los embeddings del worker y del catálogo usan `text-embedding-3-small`.

Las API keys por negocio no deben vivir como secrets globales si cambian por cliente. Deben guardarse desde onboarding o configuración del negocio, ligadas a `organization_id` y, si aplica, a `bre_project_id`.

## Nota Supabase 2026

En proyectos Supabase nuevos, las tablas nuevas en `public` ya no se exponen automáticamente en Data API. Revisa en el dashboard los schemas expuestos que necesite la app:

- `public`
- `cw`
- `bre`

`bre` no concede acceso directo a `anon` ni a `authenticated`; la operación pasa por `onboarding-bre-api` con `service_role`.

## Actualización 2026-07: archivo histórico del bot de n8n

Las tablas "vivas" que usa el bot conversacional de n8n (`public.n8n_error_logs`, `public.n8n_chat_histories`, `public.n8n_followups_sent`, `public.scheduled_appointments`, descritas en este documento como reemplazo de las viejas tablas `_test`) ahora tienen una copia histórica en `cw.*` con el mismo nombre, poblada una vez al día por negocio por el Edge Function `archive-onboarding-live-data` (cron `pg_cron`, cada hora en el minuto :59 — ver `supabase/migrations/20260704120000_cw_n8n_live_data_archive.sql` y `20260704120100_archive_onboarding_live_data_cron.sql`). Detalle completo del por qué y cómo en [PROJECT_STATUS.md, sección 11](PROJECT_STATUS.md#11-jobs-periódicos-cron-y-cómo-se-mantiene-viva-la-data). Para la lógica del propio workflow de n8n (no versionado en este repo), ver [N8N_WORKFLOW.md](N8N_WORKFLOW.md).

## Actualización 2026-07 (segunda tanda): suscripciones, `/admin` y remoción de la cuenta de soporte

- `bre.projects.organization_id` ahora también determina la suscripción/plan del negocio (`public.organization_subscriptions`, `public.subscription_plans` en el schema `public`, no en `bre`) — ver [PROJECT_STATUS.md, sección 13](PROJECT_STATUS.md#13-suscripciones-y-facturación-opción-b).
- El paso final del wizard (`ConnectStep`) dejó de pedir credenciales de Chatwoot al negocio: pide sus 3 integraciones obligatorias (Google Calendar + Gmail, su propia key de OpenAI para el bot y los 3 correos de aviso) y ofrece **como opcionales** Meta Ads/CAPI (guardados en staging, `public.organization_pending_meta_configs`, porque la cuenta de Chatwoot todavía no existe en ese momento). Meta pasó a opcional el 2026-08-13 — ver `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md`. Chatwoot lo conecta Simplia desde el portal `/admin` — ver [PROJECT_STATUS.md, sección 6.4](PROJECT_STATUS.md#64-paso-final-activa-tu-dashboard-3-integraciones-del-negocio-chatwoot-es-de-simplia).
- Se **eliminó** el mecanismo que auto-creaba una cuenta `company_admin` sintética por proyecto (`email = password = slug(nombre del negocio)@accounts.simpliaconsulting.com`, en `ensureSupportAccount` dentro de `onboarding-bre-api`) — era un riesgo de seguridad real (credenciales predecibles). El acceso de soporte de Simplia a un negocio ahora es exclusivamente vía `/admin` → "Ver dashboard" (platform_admin real, auditable) — ver [PROJECT_STATUS.md, sección 14](PROJECT_STATUS.md#14-admin--ver-dashboard-acceso-real-de-platform_admin-a-cualquier-negocio).

## Actualización 2026-07-09: bug real de generación del prompt — el bot repetía preguntas ya respondidas

**Síntoma reportado**: probando el bot de citas en vivo, el cliente daba fecha y hora explícitamente (dos veces, incluso) y el mensaje de "aún necesito" del bot las volvía a pedir igual; además aparecía el placeholder `[nombre]` literal sin resolver, y la confirmación final mostraba líneas vacías tipo `• Número celular: ` para datos opcionales que el cliente nunca entregó.

**Causa raíz** (confirmada leyendo el `compiled_prompt` real guardado en `bre.prompt_versions` y el historial real de `public.n8n_chat_histories` para la conversación de prueba, no una suposición): varias plantillas generadas por `supabase/functions/onboarding-bre-api/index.ts` (`PLANTILLA_DATOS_INCOMPLETOS`, `PLANTILLA_DATOS_REUNION_INCOMPLETOS`, `PLANTILLA_BIENVENIDA_FALTAN_DATOS`, y las líneas de teléfono en `PLANTILLA_CONFIRMACION`/`PLANTILLA_CONFIRMACION_REUNION`) embebían condicionales `{{ !$json.hora ? '...' : '' }}` pensados para que el nodo de n8n `RENDER_PROMPT_FROM_DB` los evaluara antes de mandar el prompt al modelo. El problema: en ese nodo, `$json` nunca es el lead — ver [N8N_WORKFLOW.md, sección 4.2](N8N_WORKFLOW.md#42-gotcha-permanente-render_prompt_from_db--json-dentro-de-un--del-compiled_prompt-nunca-es-el-lead). Esas condiciones se evaluaban siempre igual (siempre "falta", o siempre "no lo tengo"), sin importar la conversación real.

**Fix** (sin cambios en el canvas de n8n, todo en `onboarding-bre-api`):
1. Se quitaron todos los condicionales `{{ !$json.<campo> ? ... }}` de las plantillas de citas y reuniones — quedaron como texto plano (bullets fijos), y se eliminaron 3 funciones muertas que generaban variantes del mismo patrón (`buildChannelPhoneMissingSnippet`, `buildRequiredPhoneMissingSnippet`, `buildLeadFieldPendingRequestLine`).
2. Los únicos `{{ }}` que se conservaron son los que dependen del canal (`$('Webhook').first().json...`), porque esos sí resuelven contra datos reales disponibles en ese punto del flujo.
3. Se reforzó el bloque "MEMORIA Y CONTEXTO" (`buildMemoryAndStyleBlock`, compartido entre citas y reuniones) con reglas explícitas en lenguaje natural: las listas de "datos que faltan" son un catálogo de referencia que el modelo debe filtrar contra todo el historial de la conversación (no solo el último mensaje) antes de usarlas; `[nombre]` se omite por completo si no se conoce, en vez de escribirse literal; y en las plantillas de confirmación, cada línea `• Campo: [valor]` opcional solo se incluye si el modelo tiene un valor real para ese campo.
4. Desplegado a producción con `supabase functions deploy onboarding-bre-api`.

**Importante**: este fix solo corrige el generador. Los `compiled_prompt` ya generados antes de este cambio quedan igual (son snapshots versionados en `bre.prompt_versions`) — cualquier proyecto que quiera el comportamiento corregido necesita volver a correr el paso "Generar" del wizard para producir una versión nueva.
