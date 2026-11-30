# Perfiles de asesor en la app: ver por persona, con registro de quién hizo qué

| Campo | Valor |
|---|---|
| Documento | Selector de asesor y auditoría de acciones sobre leads |
| Versión | 1.0 |
| Fecha | 2026-11-27 |
| Estado | 🟢 Vigente |
| Decisión del dueño | 2026-11-27: todos pueden cambiar de asesor y atender el lead de otro; el control es el registro, no el impedimento. El dueño escribe el nombre al invitar. El asesor gana Conversaciones. Toda acción sobre un lead queda registrada |

## 1. Qué hace

Arriba de las listas de leads hay una fila de pastillas: **«Mis leads | Lukas | Paolo | Sin asignar |
Todas»**. Se arma con los asesores que de verdad existen en el equipo, no con una lista fija.

- Un **asesor** entra y cae en **sus** leads. Puede cambiar de pastilla y ver los de otro.
- Un **dueño/administrador** entra en «Todas» y filtra a mano.
- Con **0 asesores** las pastillas **no se pintan** y nada cambia (hoy es el caso de todos los
  negocios reales menos Test 3).

Está en **Seguimiento** (Cola de Trabajo Diaria, Citas Agendadas, Leads para atender y el panel de
ventas) y en **Conversaciones**.

## 2. Es un filtro, no un muro — y hay que decirlo

**Cambiar de asesor no esconde nada y no suplanta a nadie.** Lo que se haga sobre un lead ajeno se
registra a nombre de quien lo hizo. Si el dueño cree que los asesores están aislados entre sí, se
equivoca, y conviene que lo sepa.

Tampoco era un muro antes: `cw.conversations_current_v2` tiene **una sola política por organización**
(`can_access_organization_data` → `is_organization_member`, ciega al rol), así que cualquier miembro
activo ya podía leer todas las conversaciones del negocio por la API. Lo que había era un filtro de
pantalla (`restrictToUserId`) que aparentaba un permiso.

**Lo que sí cambió de verdad en la base:** la lectura de `public.lead_assignments` pasó de «solo las
mías» a «las de mi negocio» (migración `20261127100000`). Las **escrituras** siguen siendo exclusivas
de `service_role`: un asesor no puede asignarse un lead.

**Consecuencia que el dueño debe valorar:** lo que ahora es fácil es que un asesor mire las **ventas**
de un compañero (`monto_operacion`, `responsable`, el panel de ventas). Si eso debe ser privado, es
enmascarar columnas, otra función.

## 3. Quién hizo qué, y sobre el lead de quién

Todo pasa por **`chatwoot-proxy`**, que es el único punto que sabe las dos cosas: la identidad sale
del JWT ya verificado y la pertenencia del lead, de `lead_assignments`. Escribe en
`public.organization_action_log` con `actor_user_id`, y en `new_value` deja `lead_asignado_a` y
`atendio_lead_ajeno` — esa bandera es la fila que dice «Lukas hizo esto en un lead de Paolo».

Acciones que registra (`supabase/functions/chatwoot-proxy/leadActions.ts`):

| Acción | Ruta de Chatwoot |
|---|---|
| Respondió a un lead | `POST /conversations/{id}/messages` |
| Cambió la etapa | `POST /conversations/{id}/labels` |
| Cambió el seguimiento manual | `PUT /contacts/{id}` con `custom_attributes.agente` |
| Editó los datos del lead | `POST /conversations/{id}/custom_attributes` |
| Editó el contacto | `PUT /contacts/{id}` |

**Nunca se guarda el contenido**: de una respuesta solo su longitud, y de una edición solo los
NOMBRES de los campos. Es la regla de `organization_action_log` (nada crudo del cliente).

**Por qué en el servidor y no en el navegador.** Dos razones, y la segunda es la decisiva:

1. El cliente elegiría el valor del actor, así que sería autodeclarado.
2. **Es a prueba de omisión**: la fila se escribe pase lo que pase, no porque el front se acuerde de
   pedirlo.

### Hallazgo: `LabelEventClient` nunca ha escrito nada

Al diseñar esto apareció que `authenticated` solo tiene **SELECT** sobre
`cw.conversation_label_events_v2` (el `grant` del bucle de `20260820130000` es de lectura). Entonces
`LabelEventClient.recordConversationLabelChange()` falla con «permission denied» **en cada llamada**
desde el dashboard. Comprobado: de 665 filas, **cero** tienen `event_source = 'dashboard'` (519 del
webhook, 136 del sync, 10 del reparador). Nadie lo notó porque el error se traga con un
`console.error` (`useLeadWorkflowUpdate.ts:120-122`) y porque el webhook de Chatwoot escribe el mismo
evento un instante después. Es la trampa que avisa `CLAUDE.md`: una política RLS sin su `grant` es
letra muerta.

**No se arregló dándole INSERT al navegador** —sería abrir un camino falsificable— sino registrando en
el servidor. Lo que sí se añadió a esa tabla es `assigned_user_id_at_event`, que un trigger congela
desde `lead_assignments`: el webhook no sabe quién actuó, pero la base sí sabe de quién era el lead.

## 4. Los nombres

Hasta hoy **`user_profiles.display_name` solo se escribía en `handle_new_user()`** desde
`raw_user_meta_data->>'full_name'`, y a un invitado nunca se le pedía el nombre: los 14 miembros de
producción lo tenían vacío, así que las pastillas habrían mostrado `dxpitunhuv@ruutukf.com`.

Ahora el **dueño escribe el nombre al invitar** (Ajustes → Equipo), y la Edge Function lo guarda en
`organization_invitations.metadata.display_name` **y** lo pasa como `full_name` en la metadata del
invite de Auth — esa clave que faltaba era toda la causa. Se corrige después con la acción
`set_member_display_name`, que comprueba que la persona sea del propio equipo (sin esa comprobación,
un administrador podría renombrar a cualquier usuario de la plataforma, porque la función corre con
`service_role`).

## 4 bis. Disponible / Ausente, desde Seguimiento (2026-11-30)

Junto a las pastillas, quien recibe leads ve **«Disponible para recibir leads»**. Apagado («Ausente»), el
reparto no le da ningún lead nuevo —vacaciones, enfermedad— y los que ya tiene siguen siendo suyos. Es la
única parte de su configuración que el asesor cambia él mismo: peso, turno y productos los decide el dueño en
Ajustes → Equipo → «Reparto». Escribe por la RPC `set_my_lead_availability`, que solo toca `available` y solo la
fila de quien llama, y deja su fila en Actividad. Reglas completas del reparto:
[`REPARTO_DE_LEADS_POR_PRODUCTO.md`](./REPARTO_DE_LEADS_POR_PRODUCTO.md).

## 5. Lo que sigue bloqueado

- **Registrar una venta manual** pasó a exigir dueño/admin/`project_admin`. No tenía candado de rol y
  escribe `monto_operacion` y alimenta Meta CAPI; con el asesor entrando a Conversaciones eran dos
  puertas abiertas en vez de una.
- **Prueba gratuita:** responder sigue devolviendo 403 desde el servidor (`chatwoot-proxy`).
- Las tarjetas de tiempo de respuesta y «Dónde se quedan los leads» siguen siendo solo de
  administración: publican el desempeño de cada persona, y las pastillas son sobre *de quién es el
  lead*, no sobre *quién es más lento*.

## 6. Dónde vive

| Pieza | Qué hace |
|---|---|
| `src/domain/followup/advisorScope.ts` | El predicado puro: ¿entra este lead en la vista elegida? |
| `src/shared/ui/dashboard/AdvisorSwitcher.tsx` | Las pastillas |
| `src/hooks/useQueueAssignments.ts` | El mapa de asignaciones, los asesores y con quién arranca la vista |
| `public.lead_assignment_advisors(uuid)` (mig. `20261127130000`) | Los asesores del equipo, no solo quien ya tiene un lead |
| `supabase/functions/chatwoot-proxy/leadActions.ts` | Qué acción sobre un lead es cada petición |
| `tests/features/advisorScope.test.mjs` | Guarda: «Todas» nunca esconde un lead sin asignar, y el resumen no lleva datos del cliente |

El hook vive en `src/hooks/` y no en la feature porque Conversaciones también lo consume, y una
feature no puede importar de otra.

## 7. Pendiente

- ~~`cw.conversation_label_events_v2` es escribible por el cliente~~ — **comprobado el 2026-11-30: NO
  lo es, y aquí se afirmó por error.** Su política `tenant_isolation` es `ALL`, pero el único permiso
  concedido a `authenticated` es `SELECT`, y en Postgres hacen falta los dos. Es exactamente por eso
  que `LabelEventClient` falla con «permission denied» (§3). Nadie puede fabricar historial de embudo
  ni de ventas desde el navegador, así que **no hay nada que cerrar aquí**.
- ~~`/ajustes/actividad` no tiene candado de rol~~ — **hecho el 2026-11-30** (mig.
  `20261130100000`). Un asesor recibe las acciones sobre leads **y las suyas propias**; el dueño,
  `company_admin`, `project_admin` y `platform_admin` siguen viendo todo. Se acota en la RLS y no en
  la consulta del cliente, que sería una sugerencia. Probado contra la política viva: de las 23 filas
  de Test 3 la base le entrega 0 al asesor y 23 al dueño.
- ~~Mostrar el nombre del actor en esa pantalla~~ — **hecho el 2026-11-30.** Columna «Quién», con
  `public.organization_member_names` para resolver nombres (la RLS de `user_profiles` es «solo yo»).
  Sin nombre guardado muestra lo que va antes de la @, nunca el correo entero. `platform_admin` sale
  como «Simplia» y una fila sin actor, como «Sistema» (los procesos automáticos no tienen uno). Y
  cuando la acción cayó sobre un lead ajeno, debajo aparece «sobre un lead de Paolo».
- **Calidad no lleva pastillas todavía**: su «Responsable» sale de un texto libre
  (`resolvedAttrs.responsable`) que no se puede enlazar con `auth.users`. Mezclar las dos nociones en
  una misma fila de filtros daría un filtro en el que nadie confía.
