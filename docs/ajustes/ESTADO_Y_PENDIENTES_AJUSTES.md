# Estado y pendientes — Módulo Ajustes

**Fecha de corte:** 23 de julio de 2026
**Diseño canónico:** [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md)

## Estado general

| Fase | Alcance | Estado |
|---|---|---|
| A — Docs | Docs fuente movidos al repo (`docs/onboarding-break/`, `docs/outbound/`), diseño del módulo creado, índice y help-center actualizados, roadmap actualizado | ✅ Completado (2026-07-23) |
| B — Sidebar placeholders | «Campañas» + «Integraciones» "Próximamente", solo admins | ✅ Completado (2026-07-23) |
| C — Shell Ajustes | `/ajustes` + Cuenta + Notificaciones + habilitar ítem del sidebar | ✅ Código completo — migración `20260723150000` aplicada; Preferencias/Embudo retirada 2026-07-24 (ver abajo) |
| D — Bot settings | 8 módulos editables + regeneración controlada + publicación/rollback + backfill + query n8n | ✅ Código completo (2026-07-23) — ⚠️ falta: aplicar migración `20260723170000`, desplegar `onboarding-bre-api`, cambio manual de query en n8n y QA end-to-end |

## Checklist Fase C

- [x] Ruta `/ajustes` en `AppRouter.tsx` + `PAGE_TITLES` en `CustomerAppShell`
- [x] Feature `src/features/settings/` con `SettingsPage` (nav interna por secciones: Cuenta, Notificaciones, Bot)
- [x] Cuenta: correo/rol read-only, nombre del negocio editable (update directo a `public.organizations` bajo la RLS `organizations_admin_write` existente — no hizo falta acción nueva de Edge Function), cambio de contraseña con re-autenticación, enlaces a Facturación/Equipo
- [x] ~~Preferencias: configuración del embudo~~ — **retirada 2026-07-24**: se había construido reutilizando `TagConfigDialog`, pero se decidió que esa configuración no debe vivir en Ajustes; se eliminó el componente y la sección. Sigue existiendo solo en el toolbar del Dashboard.
- [x] Notificaciones: migración `supabase/migrations/20260723150000_organization_notification_settings.sql` + `OrganizationSettingsClient` + UI (correo de avisos del bot + toggles)
- [x] Sidebar: ítem Ajustes habilitado (link real, visible todos los roles); Campañas/Integraciones "Próximamente" al final (solo admins)
- [x] Gating por rol: operador solo ve Cuenta (`canManageOrganization` filtra Notificaciones/Bot)
- [x] `npm run check` (typecheck → tests → build) en verde
- [x] Actualizar docs de help-center que describen el sidebar (generador del plan de videos regenerado: guiones video 1 y 19, FAQ, tablas de sidebar)
- [ ] **Aplicar migración `20260723150000_organization_notification_settings.sql`** (⚠️ prod — requiere aprobación explícita)
- [ ] QA manual en navegador con los 3 roles (operador / admin / platform_admin)

## Checklist Fase D

- [x] Migración `bre` escrita: `supabase/migrations/20260723170000_bot_settings_publication.sql` — `published_at`/`published_by`/`source` en `prompt_versions` (+`matcher_versions`), `bre.template_overrides`, backfill de publicadas para negocios activados
- [x] Acciones `get_bot_settings` / `update_bot_settings_module` / `publish_prompt_version` / `rollback_prompt_version` en `onboarding-bre-api` (gated: admin del negocio + bot generado + Chatwoot activado; el objetivo NO es editable por ninguna vía)
- [x] Regeneración controlada: recompilado determinístico reutilizando `filter_rules`/`lopdp_config`/FAQs curadas del metadata de la última versión; `buildOperationalAssets` acepta `templateOverrides`; un solo candidate `source='settings'` pendiente (los sucesivos lo reemplazan)
- [x] Validación server-side anti-`{{ }}` en plantillas editadas (regla N8N_WORKFLOW §4.2)
- [x] UI sección Bot: 8 módulos + Objetivo read-only + barra de versión (publicar con diff de bloques, historial, restaurar)
- [x] `BotSettingsClient` + tipos en `src/features/settings/domain/botSettings.ts` (no hizo falta promover los tipos BRE — la feature settings tiene su propio contrato con el API)
- [x] Tests dominio (`tests/domain/botSettingsRules.test.mjs`) + `npm run check` en verde
- [x] **Migración `20260723170000` aplicada** (2026-07-23, vía MCP) — backfill verificado por SQL: los 2 negocios activados quedaron con exactamente 1 prompt + 1 matcher `published`, anteriores archivadas
- [x] **`onboarding-bre-api` desplegada** (2026-07-23, `--no-verify-jwt`) — smoke test OK (401 sin sesión)
- [ ] **Manual n8n**: query de "Bring BRE bot version" → preferir `status='published'` con fallback a última versión (ambos workflows, a mano en la UI de n8n; spec exacta en `N8N_WORKFLOW.md` §6.9) + actualizar ese doc en el mismo cambio. ⚠️ Hasta este cambio, un borrador sin publicar podría ser leído por n8n — hacer QA y este cambio juntos
- [ ] Verificación end-to-end (editar → diff → publicar → SQL n8n → rollback → auditoría en `bre.audit_logs`)

## Checklist ampliación: kill switch + horario de atención (2026-07-24)

- [x] Migración `20260724120000_bot_kill_switch_and_service_hours.sql`: `bre.projects.bot_enabled` + tabla `bre.service_hours`
- [x] Acciones `toggle_bot_enabled` / `update_service_hours` en `onboarding-bre-api` (runtime, sin ciclo de publicación)
- [x] UI: switch "Bot activo/apagado" con confirmación + pestaña "Horario de atención" en la sección Bot
- [x] Tests dominio (`serviceHoursWindowIsValid`, `serviceHoursHasAtLeastOneWindow`)
- [x] `N8N_WORKFLOW.md` §9: instrucciones exactas de copy-paste (verificadas por lectura real de ambos workflows vía API) — el gate `activation schedule → Does it meet the schedule?` ya existía, solo se hizo configurable
- [ ] **Aplicar migración `20260724120000`** y desplegar `onboarding-bre-api` con esta ampliación
- [ ] **Manual n8n (usuario)**: pegar los 3 cambios de `N8N_WORKFLOW.md` §9 en AMBOS workflows (citas `AxLLw9gXslVlv4Mn`, reuniones `wPpki2jnvFZNInw3`)
- [ ] Verificación: mensaje de prueba con bot apagado → cae en "No Operation, do nothing4"; mensaje dentro/fuera de un horario de prueba

## Riesgos abiertos

- El cambio de query en n8n es manual y debe coordinarse con el backfill (orden: migración+backfill → verificación SQL → query n8n). Hasta entonces n8n sigue leyendo la última versión por número.
- View-as de platform_admin no cubre la sección Bot (D8 del diseño) — si Simplia necesita operar los settings de un negocio, se hace por soporte/DB, no por UI, en v1.

## Siguiente hito

1. ~~Aplicar la migración `20260723150000`~~ ✅ aplicada (2026-07-23) — falta QA manual de `/ajustes` con los 3 roles.
2. Rollout Fase D en orden estricto: aplicar migración `20260723170000` + verificación SQL del backfill → desplegar `onboarding-bre-api` → QA end-to-end de settings → cambio manual de la query en n8n (ambos workflows).
