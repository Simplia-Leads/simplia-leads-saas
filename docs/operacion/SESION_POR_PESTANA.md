# Sesión de login independiente por pestaña

**Versión:** 1.0
**Fecha:** 2026-09-30
**Estado:** Desplegado en producción y verificado en vivo con dos pestañas reales (Chrome
DevTools MCP, mismo contexto de navegador).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-30 | Primera versión: `sessionStorage` + `storageKey` por pestaña en `src/lib/supabase.ts`, y autocorrección de `projectId` ajeno/viejo en el onboarding. |

## 1. Por qué existe

El usuario reportó, probando el onboarding de dos negocios nuevos en paralelo (Seguros
Suarez y Bolsa De Valores Quito, cada uno con su propio correo):

1. Al terminar el onboarding de un negocio, cerrar sesión y entrar como `platform_admin`,
   a veces la app lo dejaba viendo el onboarding del negocio anterior en vez de `/admin`.
2. Al avanzar dos onboardings a la par en dos pestañas del mismo navegador, una pestaña
   "se cerraba" (perdía la sesión).
3. Una URL de onboarding vieja (de un negocio ya terminado) mostraba un callejón sin salida
   — *"No se pudo abrir el proyecto / No tienes acceso a este proyecto"* — en vez de llevarlo
   solo a SU propio proyecto.

## 2. Causa raíz — dos mecanismos distintos, no uno solo

`src/lib/supabase.ts` creaba el cliente de Supabase sin especificar `auth.storage`, así que
usaba el default del SDK en navegador: **`window.localStorage`**, que el navegador comparte
entre **todas las pestañas del mismo sitio**. Iniciar sesión en la Pestaña 2 sobreescribía el
mismo `localStorage` que ya usaba la Pestaña 1.

**Cambiar solo a `sessionStorage` no bastó** — verificado en vivo: tras el primer despliegue
(solo `storage: window.sessionStorage`), se abrieron dos pestañas reales del mismo contexto de
navegador, se inició sesión como `fotodgd@gmail.com` (Seguros Suarez) en la Pestaña 1 y como
`admin@simpliaconsulting.com` en la Pestaña 2 — y la Pestaña 1 **igual cambió** a mostrar la
sesión de admin, pese a que su propio `sessionStorage` seguía teniendo, comprobado por
`evaluate_script`, el token correcto de `fotodgd@gmail.com` sin tocar.

La razón: `@supabase/auth-js`'s `GoTrueClient` (`node_modules/@supabase/auth-js/src/GoTrueClient.ts:397-416`)
abre además un **`BroadcastChannel`**, nombrado con el `storageKey` de auth
(`sb-<project-ref>-auth-token` por defecto — **el mismo string en toda pestaña**,
independientemente de qué `storage` se configure), para sincronizar cambios de sesión entre
pestañas del mismo origen. Esto es intencional en el SDK (para que "cerrar sesión en una
pestaña cierre sesión en todas"), pero corre **siempre** que `persistSession` esté activo y
`BroadcastChannel` exista en el navegador — no hay una opción pública en `createClient` para
desactivarlo.

Como la ruta de onboarding (`ONBOARDING_PATH`) incluye `platform_admin` en su `allowedRoles`
(`ProtectedRoute.tsx`) y `assertProjectAccess` en el backend deja a cualquier `platform_admin`
ver cualquier proyecto, una pestaña con el onboarding abierto que "heredaba" la sesión de admin
por el canal simplemente seguía renderizando ese mismo onboarding, ahora con credenciales de
admin — de ahí el síntoma 1. Y por el mismo mecanismo, dos pestañas con dos NEGOCIOS distintos
no podían coexistir — de ahí el síntoma 2.

## 3. Fix — `sessionStorage` + `storageKey` único por pestaña

`src/lib/supabase.ts`:

```ts
const getTabId = (): string => {
  let id = window.sessionStorage.getItem('sl-tab-id');
  if (!id) {
    id = crypto.randomUUID();
    window.sessionStorage.setItem('sl-tab-id', id);
  }
  return id;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: window.sessionStorage,
    storageKey: `sb-${getTabId()}-auth-token`,
  },
  // ...
});
```

El id de pestaña se genera una vez y se cachea en el propio `sessionStorage` de esa pestaña
(estable mientras esa pestaña siga viva, incluida una recarga de página). Con un `storageKey`
distinto por pestaña, el `BroadcastChannel` interno también queda separado por pestaña — dos
pestañas ya no pueden escucharse entre sí, sin importar qué sesión tenga cada una.

**Costo aceptado, explícito y confirmado con el usuario antes de implementar**: una pestaña
totalmente **nueva** (Ctrl+T y escribir la URL a mano) ya no hereda sesión sola — `sessionStorage`
empieza vacío en una pestaña así, así que pedirá login aunque ya haya otra pestaña logueada. Una
pestaña abierta **desde un link** (clic derecho → abrir en pestaña nueva, o Ctrl+clic) sí hereda la
sesión, porque el navegador clona el `sessionStorage` completo del origen en ese caso — comportamiento
del propio navegador, no algo que este código deba replicar.

**Sin cambios de comportamiento entre dispositivos/navegadores genuinamente distintos** (no
pestañas del mismo navegador): no existe en este repo ningún mecanismo de "una sola sesión por
usuario" (sin resultados al buscar `single_session`/`maxSessions`/etc.), así que la misma cuenta
ya podía estar logueada en 2 dispositivos a la vez sin que uno tumbara al otro — comportamiento
por defecto de Supabase Auth, ya alineado con lo pedido, sin necesidad de cambio de código.

## 4. Fix — el onboarding con `projectId` ajeno/viejo se autocorrige

`OnboardingBreRoute.tsx` ya tenía el componente correcto para esto — **`SingleProjectRedirect`**,
usado hasta ahora solo cuando la URL NO traía `projectId`: llama `listProjects()` del negocio del
usuario actual y navega solo a su propio proyecto (`replace: true`), o si no tiene ninguno,
muestra el formulario de "Nombra tu proyecto". Para `platform_admin` sin `isAdminViewingAs`, el
equivalente es `<ProjectList />` (el picker de proyectos), no `SingleProjectRedirect` — un admin
no tiene "un proyecto propio".

Antes, cuando la URL SÍ traía un `projectId` y `get_project` fallaba (403 "no tienes acceso" —
proyecto de otro negocio), se mostraba un `Alert` sin salida: *"No se pudo abrir el proyecto"*.
Ahora, ese mismo punto (`ProjectWizard`, rama de `projectQuery.error || !project`) renderiza
`isPlatformAdmin ? <ProjectList /> : <SingleProjectRedirect />` en vez del `Alert` — la pestaña
se autocorrige sola hacia el proyecto real del usuario que quedó logueado ahí, sin importar cómo
llegó esa URL (pestaña vieja, link copiado, bookmark). Reutiliza 100% componentes ya existentes.

## 5. Verificación realizada

Ambos fixes verificados en vivo en producción con **dos pestañas reales dentro del mismo
contexto de navegador** (Chrome DevTools MCP, `isolatedContext` compartido entre ambas — no
perfiles separados):

1. Pestaña 1: sesión real de `fotodgd@gmail.com` (Seguros Suarez, vía magiclink de Auth Admin
   API). Confirmado con `evaluate_script`: `sessionStorage` de esa pestaña con la clave
   `sb-<uuid-A>-auth-token` y el token de `fotodgd@gmail.com`.
2. Se navegó esa MISMA pestaña a la URL de onboarding de **otro** negocio ya terminado
   (`/configuracion-inicial/7901acf1-...`, Bolsa De Valores Quito) — la URL se autocorrigió
   sola a `/configuracion-inicial/f3fcc253-...` (el proyecto real de Seguros Suarez), sin
   ningún error visible. Confirma el fix de §4.
3. Pestaña 2 (mismo contexto): sesión real de `admin@simpliaconsulting.com`, vía magiclink.
4. Se volvió a la Pestaña 1: seguía mostrando `fotodgd@gmail.com` / rol Administrador, sin
   ningún cambio — confirmado también por `evaluate_script`, que mostró que cada pestaña
   tenía una clave de `sessionStorage` distinta (`sb-<uuid-A>-...` vs `sb-<uuid-B>-...`).
   Confirma el fix de §3.

Antes del segundo ajuste (el `storageKey` por pestaña), el mismo procedimiento SÍ reproducía el
síntoma 1 — la Pestaña 1 cambiaba a mostrar la sesión de admin pese a tener su propio token
intacto en `sessionStorage` — lo que llevó a encontrar el `BroadcastChannel` como causa real.

## 6. Blindaje del regreso de OAuth (2026-10-20)

Un negocio reportó que al conectar Gmail desde el onboarding «se salió de la sesión»: volvió a la
pantalla de inicio de sesión, entró de nuevo y la integración ya estaba conectada.

**Lo que se descartó con evidencia, no por razonamiento:**

| Hipótesis | Cómo se descartó |
|---|---|
| El callback devuelve a otro origen | El `state` real de esa conexión (13:53:24 UTC) decodifica a `appOrigin: "https://leads.simpliaconsulting.com"`, y el callback con estado inválido redirige a ese mismo dominio. |
| La sesión fue revocada | En `auth_logs` no hay ningún `/logout` entre el callback y el nuevo inicio de sesión (27 s después). |
| Falló la rotación del refresh token | Todas las llamadas a `/token` de esa ventana devolvieron 200; los fallos sí se registran (hay 400 de otras horas). |
| El viaje del OAuth pierde `sessionStorage` | **Reproducido en navegador real**: app → `accounts.google.com` → callback → app, misma pestaña; `sl-tab-id` y el token sobreviven intactos. |

Lo único compatible con todo lo anterior es el costo ya documentado en §3: una pestaña que no
heredó la sesión pide login. Se decidió **no** tocar el aislamiento por pestaña (protege de que
entrar con otra cuenta en una pestaña cambie la cuenta en otra) y blindar el regreso:

1. **Token renovado antes de salir** — `refreshSessionBeforeLeavingApp()`
   (`src/infrastructure/supabase/EdgeFunctionClient.ts`) se llama antes de `window.location.assign`
   hacia Google/Microsoft, en el onboarding (`ConnectStep`) y en `/integraciones`
   (`EmailCalendarIntegrationsTab`). El consentimiento puede tardar minutos y la pestaña no
   refresca nada mientras tanto; así se vuelve con un token entero. Es best-effort: si la
   renovación falla, igual se sale hacia el proveedor.
2. **La pantalla de login explica qué pasó** — `ProtectedRoute` ya le pasa el paso de origen, que
   trae `?gcal=connected` / `?ms=connected`, así que `Login.tsx` muestra «Conectamos tu cuenta de
   Google/Microsoft 365. Vuelve a entrar y continúa donde estabas: la conexión ya quedó guardada».
   Además conserva el `search` al redirigir, para volver al mismo paso.

**Inventario revisado**: las únicas integraciones que salen de la app y vuelven son Google y
Microsoft. Meta Ads y Meta CAPI se configuran pegando tokens, sin navegar. El traspaso de canales
de Chatwoot abre pestaña nueva hacia Chatwoot y no regresa a nuestro origen.
