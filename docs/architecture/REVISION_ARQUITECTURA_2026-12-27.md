# Revisión de arquitectura del 2026-12-27

**Pedido del dueño:** que las buenas prácticas, la arquitectura limpia y los patrones sean «una ley que sí o sí se debe de cumplir». **Decisión del dueño** (2026-12-27): ahora, una prueba que vigile las capas y los arreglos chicos; los pares entre módulos y las funciones gigantes, después de «a producción».

**Resultado:** la regla quedó escrita como código (`scripts/lib/architecture.mjs`) y la hace cumplir `tests/features/architectureBoundaries.test.mjs` en cada PR. Las dependencias que rompen una capa bajaron de **109 a 71**, y las de `domain/`, `application/` y `shared/` quedaron en cero. Las que faltan están en listas que solo se achican. El contrato completo está en [Manual_Arquitectura_Contrato.md](Manual_Arquitectura_Contrato.md).

## 1. Cómo se midió

- **Qué se leyó:** todos los `.ts`/`.tsx` de `src/`: sus imports estáticos, sus `export … from` y sus `import()`. Después de la revisión son 703 archivos con imports y 4 841 imports.
- **Con qué:** el mismo lector (`importGraph` de `scripts/lib/architecture.mjs`), aplicado a `staging` antes (`77160f12`) y a la rama de la revisión. El tamaño se midió en `src/`, `supabase/functions/` y `scripts/`.
- **Qué no se leyó como capas:** las Edge Functions. Son Deno y tienen su propia regla: `deno check` completo y las 26 pruebas `*Parity` de las copias TS ↔ Deno.

## 2. Antes y después

| Dependencia que rompe la regla | Antes | Después |
|---|---:|---:|
| `domain/` → una capa de arriba (`context/`, `features/`) | 5 | 0 |
| `application/` → `infrastructure/`, `shared/`, `services/` | 5 | 0 |
| `infrastructure/` → `features/` o `shared/` | 7 | 1 |
| `shared/` → `infrastructure/`, `features/`, `context/`, `services/` | 8 | 0 |
| Un módulo de `features/` → otro módulo | 64 (22 pares) | 60 (18 pares) |
| `features/` → `app/` | 9 | 1 |
| `lib/`, `hooks/`, `context/` → `features/` o `app/` | 11 | 9 |
| **Total** | **109** | **71** |
| Archivos fuera de la infraestructura que usan el cliente de Supabase | 12 | 9 |
| `domain/` o `application/` importando un paquete | 0 | 0 |

## 3. Qué se arregló

| Cambio | Por qué |
|---|---|
| `UserRole` pasó de `context/authContextValue.ts` a `domain/auth/userRole.ts` | Las reglas de permisos (`permissions.ts`, `roleLabels.ts`, soporte) dependían de un contexto de React |
| `reportCatalog.ts` (de `features/reporting/domain/`) y `reportFormatting.ts` (de `shared/report/`) a `domain/report/` | `domain/dashboard/tagConfig.ts` importaba el catálogo de reportes desde un módulo de pantallas |
| `timestamps.ts` de `shared/time/` a `domain/common/` | Lo usan `application/` e `infrastructure/`, que no pueden importar `shared/` |
| Tipos de `/admin`, del estado de proveedores, del perfil de facturación y del modelo de Meta Ads a `domain/admin/`, `domain/ops/`, `domain/billing/` y `domain/meta/` | La infraestructura los tomaba de módulos de pantallas |
| `BotCostEstimate` a `domain/bre/botCostEstimate.ts`; `MinifiedConversation` desde `domain/conversation` | Mismo motivo: un tipo que cruzan varias capas vive abajo |
| Se borraron `useAiReportActions`, `useDashboardReportActions` y `useScheduledReportActions` de `application/report/` | Eran hooks que solo reenviaban a un cliente de `infrastructure/`: una capa sin comportamiento, y en el lugar equivocado. `TabExportMenu` llama a los clientes directo |
| `OpenAiBotKeyCard` recibe `saveKey`, `BotCostEstimateCard` recibe `loadEstimate` y `ChannelSelector` recibe `inboxes` | Eran componentes de `shared/` que llamaban a la infraestructura o leían un contexto. Por props funcionan igual en el onboarding, en el Asistente de Ventas y en Seguimiento |
| `OrganizationPicker` y `StepUpDialog` a `features/admin/ui/`; `loadConversationHistory` a `infrastructure/conversation/` | Estaban en `shared/` pero eran de un solo módulo, o hablaban con la base |
| `app/routes.ts` → `shared/navigation/routes.ts`; `app/queryClient.ts` → `lib/queryClient.ts` | Eran constantes y un singleton, sin nada de composición: 8 pantallas y `AuthContext` importaban `app/` solo por ellos |
| La consulta de `HistoricalTrendLayer` pasó a `infrastructure/supabase/HistoricalTrendClient.ts` | Una pantalla leía `cw.conversations_current_v2` directo. La consulta es idéntica; ahora vive en un adaptador |
| Se borraron `components/SupabaseExample.tsx` y `hooks/useSupabase.ts` | Restos de una plantilla: nadie los importaba |

**Una regla nueva, que antes era solo una frase de CLAUDE.md:** solo los adaptadores usan el cliente de Supabase. La prueba lo vigila (`KNOWN_SUPABASE_CLIENT_USERS`).

## 4. Lo que estaba bien

- `domain/` y `application/` no importaban ningún paquete: ni React ni Supabase.
- Las copias TS ↔ Deno están vigiladas por 26 pruebas `*Parity`.
- Las 42 Edge Functions pasan `deno check` completo, sin pendientes (`PENDIENTES` vacío en `typecheck-functions.mjs`).
- Las lecturas grandes del dashboard paginan de a 1 000 filas (`SupabaseDashboardReadClient`).

## 5. Lo que queda, y cómo se resuelve

Todo está en las listas de la prueba, con su motivo. El plan está en `PROJECT_STATUS.md` §«Pendiente y planeado», después de «a producción».

| Grupo | Dependencias | Salida |
|---|---:|---|
| El cliente y los tipos de cobro, dentro de `payments-onboarding`, usados por `admin`, `billing` y `AuthContext` | 21 | `src/infrastructure/payments/` y `src/domain/billing/` |
| El cliente y los tipos de partners, usados por `admin` | 16 | `src/infrastructure/partners/` y `src/domain/partners/` |
| Modelo, tipos y cliente del onboarding, usados por el Asistente de Ventas, Integraciones y Seguimiento | 8 | `src/domain/bre/`, `src/infrastructure/` y `src/shared/` |
| Lectores de Excel de la importación, usados por la venta manual, Marketing y `lib/leadImport.ts` | 8 | `src/domain/import/` |
| Pantallas que montan piezas de otro módulo (Conversaciones, Seguimiento, Dashboard, Reportes, Calidad) | 11 | Componer en `components/` o `pages/`, o subir la pieza a `shared/` |
| Fachadas de `lib/reportExport.ts` | 4 | Que sus lectores importen el módulo directo |
| `hooks/useApprovals.ts` → `approvalsModel` | 1 | `approvalsModel` usa `lib/windowedList` y puertos de `application/`: hay que separar su parte pura |
| `AdminOrgDashboardView` → `app/lazyRoutes.ts` | 1 | `lazyRoutes` importa `components/`; la precarga debe llegar por props |
| `SupabaseDashboardReadClient` → `shared/conversation/messageTraffic.ts` | 1 | `messageTraffic` cuenta por día con `lib/guayaquilTime` (huso fijo de Ecuador). Baja a `domain/` cuando use el huso del negocio (`bre.agenda_configs.timezone`) |
| Cliente de Supabase fuera de la infraestructura: `MfaGate`, `SessionsPanel`, `StepUpDialog` (`supabase.auth.mfa`), 3 hooks de Seguimiento y Reportes, y 3 páginas (`ResetPassword`, `ConfirmEmailChangePage`, `UnsubscribePage`) | 9 | Un cliente de autenticación y los clientes de cada módulo |

**Tamaño:** 25 archivos escritos a mano pasan de 1 000 líneas, y cada uno tiene su tope en `OVERSIZED`. Los tres más grandes son Edge Functions: `onboarding-bre-api` (9 369), `organization-integrations-api` (5 624) y `payments-onboarding-api` (5 120). Partirlos va en un PR por función, con sus pruebas, después de «a producción».

## 6. Hallazgos negativos

- **En el plan dije «cero Supabase dentro de pantallas», y no era cierto.** La búsqueda de texto (`supabase.from(`) no vio `HistoricalTrendLayer`, donde la llamada está partida en varias líneas (`supabase` / `.schema('cw')` / `.from(...)`). Por eso la regla nueva no busca texto: lee los imports del cliente.
- **La primera versión de la prueba leía los imports con una expresión regular.** Codex lo marcó en el PR #163, y era cierto. Contaba como dependencia un `import("x")` escrito en un comentario, un JSDoc o un texto, y no veía `import ("x")` con espacio. Una línea de documentación habría hecho fallar la prueba sin razón, y un import real con espacio habría pasado sin que nadie lo viera.
  - Ahora los lee el parser de TypeScript, con el mismo lector que el plan de publicación (`scripts/lib/module-imports.mjs`), así que el código ya no tiene dos lectores distintos.
  - Sobre el código de hoy, el grafo salió idéntico: 4 841 importaciones, ninguna excepción cambió.
  - Cuesta ~1,3 s más.
  - La prueba del lector incluye los casos de Codex, comprobados contra la expresión regular vieja: encontraba 4 imports falsos y perdía el real.
- **Mover un archivo cambió el estilo de sus imports y rompió 4 pruebas.** El script de mudanza escribía `@/domain/...` donde el archivo usaba una ruta relativa. Las pruebas cargan esos módulos con `jiti`, que no conoce el alias `@/` (un `import type` sí pasa, porque desaparece al compilar). Se volvió al estilo original de cada archivo y quedó como regla en el manual (§8).
- **No se pudieron mover a `domain/`:**
  - `approvalsModel`: usa `lib/windowedList` y puertos de `application/`;
  - `lazyRoutes`: importa componentes;
  - `messageTraffic`: depende del huso fijo de Ecuador.

  Quedan listados con su salida.
- **Lecturas sin paginar.** La tendencia histórica, el historial de etiquetas (`LabelEventClient`) y el respaldo de etiquetas de `DashboardDataContext` pedían todas las filas en una sola consulta. PostgREST corta cada respuesta en 1 000 filas, así que un negocio que pase de 1 000 vería menos datos, sin ningún error. El historial de etiquetas está ordenado del más viejo al más nuevo: perdería lo más reciente.
  - **Hoy no afecta a nadie.** Producción, leído por PostgREST el 2026-12-27: el negocio más grande tiene 79 conversaciones y 228 eventos de etiqueta.
  - **Arreglado el 2026-12-28** con una regla para todo el código: `readAllPages`, orden con llave única en todo `.range` y la guarda `postgrestReads.test.mjs` ([PAGINACION_DE_LISTAS.md](PAGINACION_DE_LISTAS.md), «Lecturas del servidor»). La búsqueda encontró el mismo origen en 17 lugares más: el propio `SupabaseDashboardReadClient` ordenaba con empates. Encontró también que la tendencia leía una columna que no existe.

## 7. Cómo repetir la revisión

```sh
node --test tests/features/architectureBoundaries.test.mjs
```

Si pasa, la regla se cumple. Para ver las excepciones de hoy, lee `KNOWN_EXCEPTIONS`, `KNOWN_SUPABASE_CLIENT_USERS` y `OVERSIZED` en esa misma prueba.
