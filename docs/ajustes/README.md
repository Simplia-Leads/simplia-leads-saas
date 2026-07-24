# Módulo Ajustes — Settings del negocio y del bot

Paquete documental canónico del módulo **Ajustes** del dashboard cliente (`/ajustes`): shell de
configuración con secciones **Cuenta, Notificaciones y Bot**. La sección Bot implementa
la **Fase 5 pendiente de Onboarding Break** ("Settings y regeneración controlada"): edición por módulos
de todo lo que afecta el prompt del bot, con regeneración controlada, versionado, publicación por el
negocio y rollback.

> La sección "Preferencias" (configuración del embudo comercial) se evaluó y se **descartó**
> (2026-07-24): esa configuración no vive en Ajustes, sigue existiendo solo en el toolbar del Dashboard.

**Fecha de corte:** 23 de julio de 2026
**Estado general:** diseño aprobado; implementación por fases (B: placeholders sidebar → C: shell → D: Bot)
**Ruta cliente:** `/ajustes` (sidebar "Ajustes", hoy aún "Próximamente" hasta la Fase C)

## Fuente de verdad

1. Código, migraciones y configuración productiva.
2. [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md) — estado real por fase.
3. [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md) — diseño canónico.
4. Docs fuente históricos: [`docs/onboarding-break/`](../onboarding-break/README.md) (§15 y Día 6).

## Documentos

| Documento | Propósito | Estado |
|---|---|---|
| `PLAN_MODULO_AJUSTES_SETTINGS_BOT.md` | Diseño completo: secciones, módulos del bot, ciclo de regeneración controlada, versionado/publicación/rollback, modelo de datos, API, integración n8n, criterios de aceptación y riesgos | Vivo |
| `ESTADO_Y_PENDIENTES_AJUSTES.md` | Qué está terminado, qué falta, checklists por fase y siguiente hito | Vivo |

## Reglas clave (resumen)

- El **objetivo operativo** (citas ↔ reuniones) es **inmutable**: se muestra, no se edita.
- La sección Bot solo se habilita **tras la activación de Chatwoot** (bot operativo).
- Solo existe **una versión publicada** del prompt por proyecto; n8n consume únicamente esa.
- El negocio publica sus propios cambios (con preview y rollback); Simplia no aprueba cambio por
  cambio, pero todo queda auditado en `bre.audit_logs`.
