# SL-PMO-014 — Meta Ads Insights y Meta CAPI dejan de ser obligatorios

| Campo | Valor |
|-------|-------|
| Código | SL-PMO-014 |
| Versión | 1.0 |
| Estado | **Decidido e implementado** |
| Fecha | 13 de agosto de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `docs/integraciones/META_ADS_Y_CAPI.md`, `N8N_WORKFLOW.md §20`, `CLAUDE.md` |
| Relacionados | `SL-PMO-011` (prueba vs pago), `SL-PMO-013` (canales de Chatwoot), `SL-PMO-010` (modelo de costos de IA) |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-13 | Decisión inicial y su implementación. |

---

## 1. Contexto

La configuración inicial exigía **cinco** integraciones antes de que un negocio pudiera pedir su activación: Meta Ads Insights, Meta CAPI, Google Calendar + Gmail, su propia API key de OpenAI y los tres correos de aviso.

Dos de esas cinco son publicidad en Meta. **Un negocio que no anuncia en Meta —o que todavía no tiene lista su cuenta publicitaria— quedaba bloqueado sin poder entrar nunca al dashboard**, aunque su asistente funcionara perfectamente sin ellas.

Y había un segundo problema, menos visible: una vez activado, **el negocio no tenía dónde cambiar esa configuración**. El formulario de Meta Ads vivía en un diálogo dentro de la pestaña Tendencias, y el de Meta CAPI en un acordeón de «Configurar flujo humano» que solo aparece en modo *Entrar como administrador*, es decir, únicamente para Simplia. Rotar un token vencido obligaba a escribirnos.

## 2. Decisión

1. **Meta Ads Insights y Meta CAPI son opcionales.** Las obligatorias pasan de cinco a **tres**: Google Calendar + Gmail, la API key de OpenAI del bot y los correos de aviso. Las tarjetas de Meta siguen visibles en la configuración inicial, marcadas «Opcional», para el negocio que sí las tiene listas.
2. **`/integraciones` es el único lugar donde se configuran.** La página gana una segunda pestaña, «Meta Ads y CAPI», junto a la de «Canales». Se retiran el diálogo de Tendencias y el acordeón de Seguimiento; Tendencias conserva el **informe** (la tabla de campañas) y enlaza aquí para configurarlo.
3. **La prueba gratuita sigue igual que en SL-PMO-011**: la pestaña se ve con candado. Se añade además el **403 real** en el backend, que hasta ahora faltaba.
4. **El bot deja de intentar enviar eventos cuando no hay configuración**, mediante un nodo IF nuevo en los dos workflows de n8n.

## 3. El defecto que esto obligaba a arreglar

En ambos workflows, el nodo `CAPI meta` se disparaba **siempre** después de crear la cita, construyendo su URL con `meta_capi_dataset_id`. Para un negocio sin configuración Meta ese campo llega `null` — los `LEFT JOIN` de `Resolve Business` son intencionales — así que la URL salía:

```
https://graph.facebook.com/v20.0/null/events
```

Meta responde **400**, el nodo revienta y salta una alerta al workflow de soporte técnico. Con Meta obligatoria eso era un caso raro; **con Meta opcional pasaba a ser el caso normal: una alerta falsa por cada cita de cada negocio que no anuncia en Meta.**

La solución es el nodo `META_CAPI_GATE`, un IF que solo continúa si `meta_capi_dataset_id` y `meta_capi_access_token` tienen valor. Su rama `false` no conecta con nada, igual que `TRIAL_PERSIST_GATE`, de modo que el flujo termina limpio y sin error.

## 4. Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| **`onError: continueRegularOutput` en `CAPI meta`** | Es un cambio de una sola propiedad y habría bastado para silenciar el error. Pero enmascara también los fallos **reales** de Meta —token vencido, dataset mal escrito, permisos retirados—, que son exactamente lo que la alerta debe cazar. Se prefirió no enviar el evento a enviarlo y no enterarse de que falla. |
| **Quitar las tarjetas de Meta del onboarding** | Deja el onboarding más corto, pero obliga a todo negocio que sí anuncia en Meta a volver más tarde a `/integraciones`, y desaprovecha el momento en que ya está reuniendo credenciales. Se mantienen visibles y marcadas «Opcional». |
| **Filtrar dentro del nodo Code `payload Meta CAPI`** | Ese nodo ya calcula un `should_send_to_meta` que **nadie lee**. Ampliarlo escondía la decisión dentro de JavaScript; un nodo IF se ve en el lienzo y `npm run verify:n8n` puede comprobarlo. |
| **Gate de plan también en `send_event` de `meta-capi`** | Rompería a un negocio que pasa de prueba a pagado a mitad de una conversación. El corte en prueba ya es responsabilidad del `TRIAL_PERSIST_GATE` de n8n y del frontend. |
| **Tres pestañas (`Canales` \| `Meta Ads` \| `Meta CAPI`)** | Obliga al negocio a saber que son dos productos distintos antes de elegir pestaña. Se agrupan en una sola con dos tarjetas. |

## 5. Hallazgos al implementarlo

- **El candado de la prueba gratuita en Meta era solo de interfaz.** `PlanLockedOverlay` no tenía ningún 403 detrás: un negocio en prueba podía guardar configuración Meta desde las herramientas de desarrollador del navegador. Ahora `meta-capi` (`save_config`, `test_event`) y `meta-campaign-insights` (`save_config`) lo rechazan en el servidor. `get_config`, `revoke_token` y `send_event` quedan abiertos a propósito: el primero para que la interfaz bloqueada pueda pintar su estado, el segundo porque **retirar una credencial nunca debe impedirse**, y el tercero por lo dicho arriba.
- **Un fallo de Chatwoot escondía toda la página `/integraciones`.** Era un `return` temprano, así que si la API de Chatwoot no respondía no se podía llegar a la configuración de Meta, que no depende de ella en absoluto. La alerta pasó a vivir dentro de la pestaña «Canales». Es el mismo fallo ya corregido antes en `OperationsTab`.
- **Tres violaciones de capas salieron a la luz al mover el formulario**: `src/infrastructure/` y la feature `conversations` importaban de `src/features/followup/`. Los tipos puros pasaron a `src/domain/meta/` y los hooks compartidos a `src/hooks/`, siguiendo el precedente del panel de conversación.
- **`canConfigureMetaCapi` del dominio y el backend no coincidían**: el dominio solo admitía `company_owner` y el backend ya admitía además `company_admin`. Se alineó el dominio, que era la mitad equivocada.

## 6. Qué NO cambia

- El bot, el prompt generado y el onboarding son idénticos para prueba y pago (SL-PMO-011 sigue vigente).
- La tabla de staging `public.organization_pending_meta_configs` y su copia a `cw.meta_ads_configs` / `cw.meta_capi_configs` al activar Chatwoot siguen exactamente igual: es el camino del negocio que **sí** configura Meta durante el onboarding.
- No hizo falta ninguna migración de base de datos.
- «Meta» como **canal de conversación** (Facebook, Instagram — SL-PMO-013) es una cosa distinta de «Meta Ads y CAPI» (publicidad y conversiones). Viven en pestañas separadas justamente para no confundirlas.
