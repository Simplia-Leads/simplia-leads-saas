# Manual de arquitectura y contrato técnico de SimpliaLeads

| Versión | Fecha | Cambio |
|---|---|---|
| 2.0 | — | Contrato del dashboard híbrido Chatwoot-Supabase (tablas `cw.*` sin `_v2`, KPIs por etiquetas sueltas) |
| 3.0 | 2026-12-27 | Reescrito sobre el sistema vivo. Capas reales de `src/` y una prueba que las hace cumplir (`architectureBoundaries`), tope de tamaño por archivo, patrones con ejemplos del código y por qué se eligió cada cosa. El PDF de la 2.0 se borró: describía tablas que ya no existen |

**Para quién:** cualquier persona o agente que escriba código en este repositorio. Esto es un contrato, no una sugerencia: lo hace cumplir `tests/features/architectureBoundaries.test.mjs`, que corre en `npm run check` y en la «Verificación» de cada PR. La regla está escrita como datos en `scripts/lib/architecture.mjs` (`LAYER_RULES`); si este documento y ese archivo dicen cosas distintas, manda el archivo, y hay que corregir el documento.

Revisión que dejó la regla así, con números de antes y después: [REVISION_ARQUITECTURA_2026-12-27.md](REVISION_ARQUITECTURA_2026-12-27.md).

---

## 1. Qué protege

SimpliaLeads no es un tablero estático: decide etapas de leads, reparte leads entre asesores, cobra SQLs, califica conversaciones y publica asistentes de ventas. Esas reglas valen dinero, así que deben poder probarse sin un navegador, sin Supabase y sin Chatwoot, y no deben romperse cuando cambia una pantalla o un proveedor.

La arquitectura existe para eso: **las reglas del negocio viven abajo y no saben nada de lo que hay arriba**. Una pantalla puede cambiar entera sin tocar una regla, y una regla se prueba con `node` en milisegundos.

## 2. Las capas de `src/`

Una dependencia solo baja. La capa de un archivo es su primera carpeta bajo `src/`, con dos excepciones: `src/components/ui/` es el **kit base** (componentes de shadcn) y `src/config.ts` es la **configuración** (lee `import.meta.env`).

| Capa | Qué vive ahí | Puede importar | Por qué |
|---|---|---|---|
| `domain/` | Tipos y reglas puras del negocio: `resolveLeadStage`, `normalizeLabels`, la escalera de reparto, el motor de calificación, los roles (`domain/auth/userRole.ts`) | solo `domain/`, **ningún paquete** | Las reglas no dependen de pantallas, de la base ni de React. Se prueban con `node` y varias tienen copia exacta en Deno |
| `application/` | Puertos (interfaces) y casos de uso puros: `application/dashboard/ports.ts`, las métricas del dashboard | `domain/`, `application/`, **ningún paquete** | Describe qué necesita la app sin decir de dónde sale. Quien elige el adaptador es quien compone |
| `infrastructure/` | Adaptadores: traducen Supabase, Chatwoot, IndexedDB y las Edge Functions a tipos del dominio | `domain/`, `application/`, `infrastructure/`, `lib/`, `services/`, `config` | Nunca conoce una pantalla: el mismo cliente sirve a cualquier módulo |
| `shared/` | Lo que usan varios módulos: componentes (`shared/ui/`), modelos de presentación, rutas (`shared/navigation/routes.ts`) | `domain/`, `shared/`, kit base, `lib/`, `config` | **Recibe el dato o el cliente por props.** No llama a la infraestructura ni lee un contexto, así funciona igual en el onboarding, en Ajustes o en `/admin` |
| kit base (`components/ui/`) | Botones, diálogos, tablas | el kit, `lib/utils.ts`, `hooks/use-toast.ts`, `hooks/use-mobile.tsx` | No sabe nada del producto |
| `features/<módulo>/` | Un módulo del producto: pantallas, hooks y modelos propios | todo lo de abajo; **nunca otro módulo**, ni `app/` ni `pages/` | Un módulo se puede cambiar o borrar sin romper otro. Lo común sube a `shared/` o a `domain/` |
| `lib/`, `hooks/`, `context/`, `services/` | Capas de transición: el cliente de Supabase, hooks compartidos, `AuthContext`, `DashboardDataContext` | hacia abajo; **nunca** `features/`, `pages/` ni `app/` | Son la plomería común: si importaran una pantalla, todo dependería de todo |
| `app/`, `pages/`, `components/` (fuera del kit) | Composición: proveedores, router, páginas, el shell (`DashboardLayout`) | todo | Aquí se juntan los módulos. Es el único lugar donde un módulo «ve» a otro |

Dos detalles de la regla:

- **Un `import type` también cuenta.** Un tipo también es una dependencia: si `domain/` importara un tipo de un contexto de React, renombrar ese contexto rompería el dominio. Por eso `UserRole` vive en `domain/auth/userRole.ts` y el contexto lo importa de ahí, no al revés.
- **Solo los adaptadores usan el cliente de Supabase** (`lib/supabase.ts`): la capa `infrastructure/` (o la carpeta `infrastructure/` de un módulo), `lib/`, `services/` y `context/`, que lleva la sesión. Una pantalla o un hook llama a un cliente, nunca a la base. Ejemplo: la tendencia histórica del dashboard (`HistoricalTrendLayer`) llama a `fetchHistoricalTrendConversations` (`infrastructure/supabase/HistoricalTrendClient.ts`).

## 3. Cómo viaja un dato: las conversaciones del dashboard

1. `DashboardDataContext` (`context/`) necesita conversaciones. No sabe de dónde salen: pide un `ConversationRepository`, el puerto que define `application/dashboard/ports.ts`.
2. `hybridConversationRepository` (`infrastructure/conversation/HybridConversationRepository.ts`) implementa ese puerto con `HybridDashboardService`, que lee `cw.conversations_current_v2` de la base, **nunca Chatwoot en vivo** (ver §4). `indexedConversationRepository` guarda la foto en IndexedDB.
3. Las métricas salen de funciones puras de `application/dashboard/metrics/` (por ejemplo `buildLabelDistribution`), que usan reglas de `domain/` como `resolveLeadStage` (`domain/lead/stage.ts`) y `normalizeLabels` (`domain/lead/labels.ts`).
4. Las pantallas de `features/dashboard/` solo pintan lo que reciben.

Cambiar de dónde salen las conversaciones es escribir otro adaptador del puerto, sin tocar ni las métricas ni las pantallas. Probar una métrica es llamar una función con un arreglo.

## 4. Patrones, cada uno con un ejemplo del código

| Patrón | Dónde se ve | Por qué |
|---|---|---|
| **Puertos y adaptadores** | `ConversationRepository` (puerto) → `hybridConversationRepository` e `indexedConversationRepository` (adaptadores) | El origen de los datos se cambia sin tocar las reglas |
| **Dominio con vocabulario del negocio** | `resolveLeadStage`, `normalizeLabels`, la escalera de `assign_lead_to_advisor` copiada en `domain/assignment/leadRouting.ts` | El código se lee como lo dice el negocio, y la prueba de una regla es la regla misma |
| **Inyección por props en `shared/`** | `OpenAiBotKeyCard` recibe `saveKey`, `BotCostEstimateCard` recibe `loadEstimate`, `ChannelSelector` recibe `inboxes` | La misma tarjeta sirve en el onboarding (`ConnectStep`) y en el Asistente de Ventas, y se prueba sin red |
| **Copias exactas TS ↔ Deno, vigiladas** | `domain/channels/channelCatalog.ts` ↔ `_shared/channel-catalog.ts` (`channelCatalogParity`); 26 pruebas `*Parity` | La misma regla corre en el navegador y en las Edge Functions. Si una copia cambia sola, la prueba falla antes de que el cobro o el permiso diverjan |
| **Estado del servidor con TanStack Query** | los hooks de `hooks/` y `features/*/hooks/` | Caché, revalidación y estados de carga en un solo lugar, no en cada pantalla |
| **Foto en la base, no en Chatwoot** | `DashboardDataContext` lee `cw.conversations_current_v2` y refresca por `updated_at` | Cada pestaña que consultaba Chatwoot por su cuenta tumbó la base el 2026-12-01 (`docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md`) |
| **Frontera de confianza en las funciones** | `_shared/db-typing.ts`: `toJson`, `asInsert<T>`; `database.types.ts` versionado; `deno check` sin pendientes | Un dato que entra sin tipo se valida en un solo punto y a la vista, no con `any` repartido |
| **Postgres decide, un worker envía** | `claim_due_followups`, `claim_campaign_recipients`, `bot_event_deliveries` | Que algo se envíe como máximo una vez lo garantiza la base (`ON CONFLICT DO NOTHING`), no la memoria de un proceso |
| **Listas que solo se achican** | `PENDIENTES` de `typecheck-functions.mjs`, `KNOWN_EXCEPTIONS` y `OVERSIZED` de `architectureBoundaries`, la lista vieja de `scriptsEnvironment` | Una deuda conocida queda a la vista y nunca crece. Arreglarla obliga a borrarla, así nadie la reintroduce |

## 5. Tamaño de los archivos

**Ningún archivo nuevo pasa de 1 000 líneas** (`MAX_FILE_LINES`), en `src/`, `supabase/functions/` y `scripts/`. Los generados no cuentan (`database.types.ts`, `mediaManifest.ts`): su tamaño lo decide su generador.

Hoy 25 archivos escritos a mano pasan de ese tope. Cada uno tiene en `OVERSIZED` un tope igual a su tamaño de hoy, y **solo puede achicarse**: si crece, la prueba falla; si se achica, hay que bajar su tope, y al quedar por debajo de 1 000 sale de la lista. Lo que se le agregue a uno de ellos va en un módulo aparte.

Los tres más grandes son Edge Functions: `onboarding-bre-api` (9 369 líneas), `organization-integrations-api` (5 637) y `payments-onboarding-api` (5 140). Un archivo así no se puede revisar entero en un PR, mezcla acciones que no tienen nada que ver entre sí y cualquier cambio choca con otro. Partirlos está en `PROJECT_STATUS.md` §«Pendiente y planeado», después de «a producción».

## 6. El resto del sistema, en una línea cada uno

- **Supabase:** esquemas `public` (identidad, negocios, facturación, motor de calificación), `bre` (onboarding, solo por `onboarding-bre-api`) y `cw` (estado de Chatwoot). Los esquemas separan dominios; **el aislamiento entre negocios es `organization_id`/`project_id`** con RLS en todas las tablas.
- **Edge Functions (42):** Deno, una por área, con despacho por `body.action`. `_shared/` se empaqueta dentro de cada función: cambiarlo exige redesplegar las que lo importan, y `scripts/publicar.mjs` las calcula solo.
- **n8n:** el asistente conversacional. Los flujos se versionan en `n8n/workflows/` y se cambian solo con `scripts/n8n_guarded_deploy.mjs`.
- **Entornos:** producción (`main`) y pruebas (`staging`), cada uno con su Supabase. Ciclo y comandos: `docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md` y `docs/operacion/ENTORNO_DE_PRUEBAS.md`.

## 7. Cómo se hace cumplir

`tests/features/architectureBoundaries.test.mjs` lee todos los imports de `src/` (estáticos, `export … from` e `import()`; los `@/` y los relativos) y comprueba:

1. **Ninguna dependencia nueva rompe una capa.** El mensaje dice cuál y qué hacer.
2. **Una excepción arreglada sale de la lista.** Si una de `KNOWN_EXCEPTIONS` ya no existe, la prueba falla hasta que se borra: así nadie puede volver a meterla sin que se note.
3. **Solo los adaptadores usan el cliente de Supabase.** Los 9 que hoy no lo cumplen están en `KNOWN_SUPABASE_CLIENT_USERS`, con la misma regla: la lista solo se achica.
4. **`domain/` y `application/` no importan paquetes.**
5. **El lector ve todo `src/`:** si un cambio de carpetas lo dejara ciego (menos de 3 000 imports, o una capa sin imports), falla en vez de aprobar en silencio.
6. **Las reglas atrapan lo que dicen:** casos sintéticos de cada regla, y del lector de imports contra comentarios y textos.
7. **El tope de tamaño** (§5).

Si falla por una dependencia nueva, **no la agregues a `KNOWN_EXCEPTIONS`** (ni a `KNOWN_SUPABASE_CLIENT_USERS`): esas listas solo se achican. Las salidas son:

- mover lo compartido a `domain/` (si es una regla o un tipo) o a `shared/` (si es presentación);
- pasar el dato o el cliente por props;
- componer las dos piezas en `app/`, `pages/` o `components/`.

## 8. Por qué esto y no lo otro

| Decisión | Lo que se descartó | Por qué |
|---|---|---|
| Una prueba propia (`scripts/lib/architecture.mjs` + `node --test`) | `dependency-cruiser`, `eslint-plugin-boundaries` | Sin dependencias nuevas, corre con el resto de las pruebas y su lista de excepciones «solo se achica», cosa que esas herramientas no traen. Los imports los lee el parser de TypeScript (`scripts/lib/module-imports.mjs`, el mismo lector del plan de publicación): un `import("x")` escrito en un comentario, un JSDoc o un texto no cuenta, y `import ("x")` con espacio sí. Lo cubren la prueba del lector, la que comprueba que ve todo `src/`, y `npm run typecheck`, porque un import que no resuelve no compila |
| Los módulos que corren en Node usan imports relativos | `@/` en todo `src/` | Las pruebas cargan `domain/`, `application/` y parte de `infrastructure/` con `jiti`, que no conoce el alias `@/`. Un `import type` desaparece al compilar y no importa; un import con valor rompe la prueba (pasó en esta revisión al mover `timestamps.ts`). Si mueves un archivo, conserva el estilo de cada import |
| `import type` cuenta como dependencia | Ignorar los tipos | Un tipo de una capa de arriba acopla igual: el día que cambia, rompe la de abajo |
| `shared/` recibe por props | Que `shared/` lea contextos o llame clientes | La tarjeta de la clave de OpenAI se usa en el onboarding y en el Asistente de Ventas. Por props funciona en ambos y se prueba sin red |
| Excepciones listadas, arregladas por grupos | Arreglar las 109 de golpe | Decisión del dueño (2026-12-27): ahora la prueba y los arreglos chicos (109 → 71). Los 18 pares entre módulos y las funciones gigantes van después de «a producción», para no obligar a repetir la QA de una subida grande que ya está en pruebas |
| Tope de 1 000 líneas con lista de gigantes | Ningún tope, o partirlas ya | Sin tope, los archivos solo crecen; partir 20 000 líneas antes de la subida movería código ya probado en pruebas. El número no sale de un estudio: es un límite redondo que frena a los archivos nuevos, mientras los 25 que ya lo pasan solo pueden achicarse |
| Feature-Sliced Design con capas limpias | Carpetas por tipo (`components/`, `services/`…) para todo | Por módulo, un cambio del producto toca una carpeta; por tipo, toca diez. Las capas de abajo mantienen las reglas lejos de las pantallas |
