# El embudo y el flujo humano son un estándar fijo (y el incidente que lo destapó)

Registro de la decisión de convertir la configuración del embudo y del flujo humano en un **estándar
de producto no editable por el negocio**, y post-mortem del bug que dejó esa configuración **vacía
para todos los negocios en producción** sin que nadie lo notara.

| Campo | Valor |
| --- | --- |
| Estado | 🟢 Decidido, implementado y verificado |
| Fecha | 2026-08-04 |
| Impacto | Embudo, Seguimiento, Calidad y el guardado manual de citas/ventas |
| Código | `src/domain/dashboard/tagConfig.ts`, `tests/domain/humanFlowDefaults.test.mjs` |

---

## 1. La decisión: tres paneles dejan de ser del negocio

Tres paneles de configuración vivían dentro del dashboard del cliente y eran visibles para cualquier
admin del negocio (`isAdmin(role)`). Ahora están gateados **solo** a `isAdminViewingAs`, es decir:
únicamente Simplia los ve, y solo mientras usa **"Entrar como administrador"** sobre ese negocio
concreto desde `/admin`.

| Panel | Pestaña | Componente |
| --- | --- | --- |
| "Configurar embudo" | Estrategia | `TagConfigDialog` (`DashboardLayout.tsx`) |
| "Configurar flujo humano" | Seguimiento | `HumanFlowConfigPanel` (`LeadActionQueue.tsx`) |
| "Configuración" (score/umbrales) | Calidad | `ScoringConfigPanel` (`LeadScoringLayer.tsx`) |

**Por qué:** son decisiones de producto, no preferencias de cada cliente. Un negocio que reconfigura
su propio embudo rompe la comparabilidad entre cuentas, invalida los reportes y genera soporte. El
mapeo SQL/Citas/Ventas/No aplica es ahora un estándar que coincide 1:1 con las 10 etiquetas que
`ensureChatwootLabels` aprovisiona en cada activación.

### El estándar

```ts
// src/domain/dashboard/tagConfig.ts → DEFAULT_TAG_CONFIG
sqlTags:                    ["interesado"]
appointmentTags:            ["cita_agendada", "cita_agendada_humano"]
saleTags:                   ["venta_exitosa"]
unqualifiedTags:            ["desinteresado"]

humanFollowupQueueTags:     ["seguimiento_humano"]
humanSalesQueueTags:        ["cita_agendada", "cita_agendada_humano"]
humanAppointmentTargetLabel: "cita_agendada_humano"
humanSaleTargetLabel:        "venta_exitosa"

humanAppointmentFieldKeys:  ["fecha_visita", "hora_visita"]
humanSaleFieldKeys:         ["monto_operacion", "fecha_monto_operacion"]
```

Todas esas etiquetas y claves de atributo **existen siempre**: las aprovisiona
`supabase/functions/_shared/chatwoot-provisioning.ts` al conectar Chatwoot.

---

## 2. El incidente

### Síntoma reportado

Un lead con la etiqueta `seguimiento_humano` **no aparecía** en "Cola de Trabajo Diaria" (pestaña
Seguimiento), y la tabla mostraba el badge **"Sin estados configurados"**. Poco antes, marcar una cita
a mano fallaba con *"Configura primero los campos de cita agendada en la sección de flujo humano"* —
un panel que acababa de dejar de ser visible para el negocio.

### Lo que había en la base de datos

```sql
select account_id, settings->'sqlTags', settings->'humanFollowupQueueTags'
from cw.dashboard_tag_settings;
-- account_id 2      | []  | []
-- account_id 160227 | []  | []
```

**Todos** los arrays activos estaban en `[]`, y los dos destinos (`humanAppointmentTargetLabel`,
`humanSaleTargetLabel`) en `""`. Los valores útiles vivían únicamente en `autoTagGroups`, que es el
payload de **sugerencias** que escribe `cw.refresh_dashboard_discovery` — y que nada promueve a
configuración activa.

### Causa raíz

```ts
const normalizeTagArray = (value, fallback) => {
    if (!Array.isArray(value)) return [...fallback];   // ← [] SÍ es un array
    ...
};

const normalizeOptionalLabel = (value, fallback) => {
    if (value === undefined || value === null) return fallback;   // ← "" no es null
    return String(value).trim();
};
```

Un `[]` guardado contaba como "configurado a propósito" y un `""` como "sin etiqueta a propósito".
Resultado: **`DEFAULT_TAG_CONFIG` no se aplicaba nunca, a ningún negocio.**

### Impacto real (todo silencioso)

| Superficie | Qué pasaba |
| --- | --- |
| **Estrategia / Embudo** | Sin `sqlTags`/`appointmentTags`/`saleTags`/`unqualifiedTags`: no clasificaba ningún lead |
| **Seguimiento** | Ambas colas vacías con "Sin estados configurados", aunque hubiera leads con `seguimiento_humano` |
| **Calidad** | Sin `scoreAppointmentLabels` |
| **Cita/venta manual** | Sin campos configurados → el formulario ni siquiera abría |
| **Cita/venta manual (peor)** | Con destino `""` se guardaba `nextLabels: [""]`: **escribía los datos del lead pero no cambiaba el estado**, sin error. El diálogo lo delataba mostrando *"cambiar el estado a **.**"* sin nombre |

Ninguno de estos casos producía un error visible. Solo se veían pantallas vacías, que es
indistinguible de "este negocio todavía no tiene datos".

### Por qué se destapó ahora

El hueco existía desde antes, pero era **latente**: un admin del negocio podía abrir "Configurar flujo
humano" y rellenar los valores a mano. Al ocultar ese panel (decisión de la sección 1), el hueco pasó
de latente a **bloqueante** — ya no quedaba ningún camino para arreglarlo desde el producto.

---

## 3. La corrección

Se distingue entre **listas estructurales** del producto (vaciarlas no es una elección legítima) y
listas donde vaciar **sí** es una decisión válida del usuario:

```ts
// Estructurales: [] significa "nunca se configuró" → cae al default.
const normalizeStructuralTagArray = (value, fallback) => {
    const normalized = normalizeTagArray(value, fallback);
    return normalized.length > 0 ? normalized : [...fallback];
};

// Etiqueta destino: "" también significa "nunca se configuró".
const normalizeOptionalLabel = (value, fallback) => String(value ?? "").trim() || fallback;
```

Se aplica a: `sqlTags`, `appointmentTags`, `saleTags`, `unqualifiedTags`,
`humanFollowupQueueTags`, `humanSalesQueueTags`, `humanAppointmentFieldKeys`, `humanSaleFieldKeys`,
`scoreAppointmentLabels`, y los dos `*TargetLabel`.

**Se dejan con el comportamiento anterior a propósito:** `excelExportFields` y `reportColumnFields` —
ahí desmarcar todas las columnas es una elección real del usuario y debe respetarse.

`keepLabel` (la poda contra las etiquetas que existen de verdad en Chatwoot) también recibió un
`fallback`, para que el destino de cita/venta no se vacíe si esa etiqueta aún no está sincronizada.

**Una configuración explícita de Simplia (view-as) sigue mandando**: un valor no vacío nunca se pisa.

---

## 4. Bug de multi-tenencia corregido en el camino

`DashboardDataContext` llamaba a `dashboardSettingsRepository.loadTagSettings()` /
`.saveTagSettings()` **sin pasar nunca el account id**, y el repositorio tiene
`accountId = DEFAULT_ACCOUNT_ID = 0` por defecto.

`cw.dashboard_tag_settings` está keyed por `account_id`. Es decir: en cuanto alguien guardara desde el
diálogo del embudo, **todas las organizaciones habrían compartido (y sobrescrito) la misma fila
`account_id = 0`**. Es exactamente la clase de corrupción ya corregida para Meta Ads/CAPI — ver el
comentario de `requireChatwootAccountId()` en `src/lib/chatwootRuntimeConfig.ts`.

Confirmado por SQL que **no existía** ninguna fila con `account_id = 0` (nadie había llegado a
guardar). Corregido pasando `getChatwootAccountId()` / `requireChatwootAccountId()`, mismo patrón que
Meta Ads.

---

## 5. Lecciones

1. **"Vacío" casi nunca significa "configurado a propósito".** Al normalizar config persistida, hay
   que decidir explícitamente si `[]` y `""` son un valor o la ausencia de valor — y no es la misma
   respuesta para todos los campos.
2. **Ocultar una pantalla de configuración convierte cualquier default faltante en un bloqueo.** Antes
   de quitar una superficie de configuración, hay que verificar que existe un default válido en código
   para *todo* lo que esa pantalla permitía definir.
3. **Sugerencia ≠ configuración.** `autoTagGroups` parecía tener los datos correctos y eso enmascaró
   el problema al leer la fila por encima. Nada promovía esas sugerencias a config activa.
4. **Las pantallas vacías no se distinguen de "no hay datos".** Este bug sobrevivió porque su síntoma
   era exactamente igual al estado normal de una cuenta nueva. Un badge explícito como "Sin estados
   configurados" ayudó a detectarlo — vale la pena tenerlos.

---

## 6. Verificación

`tests/domain/humanFlowDefaults.test.mjs` reproduce la **forma literal** de la fila de producción
(todos los arrays en `[]`, los destinos en `""`, `autoTagGroups` con las sugerencias) y comprueba:

- El embudo, las dos colas, los campos de los formularios y el scoring resuelven al estándar.
- `autoTagGroups` **nunca** se promueve a config activa (incluye `bienvenida`, que no es un SQL).
- Una configuración explícita no vacía se respeta tal cual.
- El destino de cita/venta nunca queda vacío (entrada `{}`, `"   "`, `null`).
- Los defaults son etiquetas que `ensureChatwootLabels` aprovisiona de verdad.
- `excelExportFields: []` se sigue respetando como elección del usuario.
