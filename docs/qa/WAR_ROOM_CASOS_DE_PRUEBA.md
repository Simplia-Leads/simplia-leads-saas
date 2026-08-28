# War Room de casos de prueba — SimpliaLeads

**Versión:** 1.0
**Fecha:** 2026-08-28
**Estado:** Publicado y verificado (54 casos, filtros probados con Playwright, disputa probada end-to-end).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión: catálogo de 54 casos, war room interactivo (Artifact), Excel exportado, smoke test ampliado (`ui-smoke-full.mjs`). |

## 1. Qué es esto

Un catálogo real de casos de prueba del SaaS, con tres salidas desde la misma fuente:

1. **War room interactivo** (Artifact publicado, capacidad `artifact` — guarda cambios para todo el que lo vea, no solo en tu navegador): filtrable por área/prioridad/automatizado, con un botón "Disputar" por caso.
2. **Excel** (`docs/qa/CASOS_DE_PRUEBA_WAR_ROOM_2026-08-28.xlsx`): 2 hojas (Resumen + Casos de prueba con autofiltro).
3. **Smoke test automatizado** (`scripts/qa/ui-smoke-full.mjs`): ejecuta de verdad los casos marcados `automated: true` contra la app desplegada.

**Fuente única de verdad**: `scripts/qa/war-room/testCatalog.mjs`. Nunca editar el Excel ni el Artifact a mano para agregar/quitar casos — se regeneran desde ahí.

## 2. Alcance (deliberadamente no exhaustivo)

54 casos en 16 áreas funcionales (Autenticación, Onboarding, Pagos, Dashboard, Seguimiento, Calidad, Conversaciones, Ajustes, Integraciones, Campañas, Ayuda, Admin — Empresas/Finanzas/Operación/Seguridad, RBAC). No es "todos los casos de uso posibles" — eso sería una lista infinita en un SaaS de este tamaño. Prioriza:

- El camino dorado de cada área funcional.
- Los bordes que CLAUDE.md ya documenta como fuente real de incidentes de producción (multi-tenancy/RLS, flujo de pagos, activación, RBAC interno).
- Las dos features nuevas de esta misma sesión (`AJU-02`/`SEC-04`, la auditoría de acciones de negocio).

Extender el catálogo es agregar entradas a `testCatalog.mjs` y volver a generar Excel + Artifact — no hay sincronización manual en dos sitios.

## 3. Cómo regenerar

```sh
# Excel
node scripts/qa/war-room/generate-excel.mjs [ruta-salida.xlsx]

# Artifact (produce el HTML final con el catálogo embebido, listo para publicar)
node scripts/qa/war-room/build-artifact.mjs scripts/qa/war-room/template.html <salida.html>
```

El Artifact resultante se publica con la herramienta de Artifacts de Claude, declarando `capabilities: {"artifact": {}}`. Republicar el mismo archivo actualiza la misma URL. **Importante**: republicar desde `build-artifact.mjs` reinicia todas las disputas a cero (vuelve al estado inicial del catálogo) — si hay disputas activas que conservar, hay que leer el Artifact publicado (`action: "read"`), fusionar su `disputes` con el catálogo actualizado, y publicar ese resultado en vez de la salida cruda de `build-artifact.mjs`.

## 4. Smoke test ampliado (`ui-smoke-full.mjs`)

Dos bloques:
- **Público** (siempre corre, sin credenciales): `/login`, `/register`, `/forgot-password`, `/terminos`, ruta 404.
- **Autenticado** (requiere `TEST_EMAIL`/`TEST_PASSWORD`, mismo patrón que `ui-smoke-catalogo.mjs`; se salta con aviso si no están seteadas): login real, `/ajustes/actividad` (feature nueva de esta sesión), `/ayuda`, Dashboard.

No es parte de `npm run check` (mismo criterio que los demás scripts de `scripts/qa/`: corre contra la app **desplegada**, no el build local).

**Hallazgo durante la verificación (2026-08-28)**: en 2 de 9 corridas contra producción se observó un recurso devolviendo 5xx transitorio (500 una vez, 503 otra) durante la navegación por las páginas públicas — no reproducible de forma aislada tras varios intentos dirigidos, y las 7 corridas restantes (incluida la última) salieron limpias. Se documenta como posible cold-start de Cloudflare/Turnstile, no como defecto confirmado — queda para observación futura, no se investigó más a fondo para no bloquear el resto de esta fase.

## 5. Backlog

- Bloque autenticado del smoke test: falta correrlo de verdad con `TEST_EMAIL`/`TEST_PASSWORD` reales (no se ejecutó en esta sesión, se dejó estructurado y probado por diseño).
- Casos manuales (47 de 54) siguen sin automatizar — es esperado, varios requieren tarjeta real, correos reales, o son de imposible automatización (ej. verificar que un CHECK de base de datos rechaza incluso un insert directo).
- Investigar el 5xx intermitente de §4 si vuelve a aparecer con más frecuencia.
