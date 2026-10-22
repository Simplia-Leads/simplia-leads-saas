# SL-PMO-011: Diferenciación Free Trial vs Plan Pagado en SimpliaLeads

Registro de la decisión de producto sobre qué distingue a una organización en prueba gratuita de una de
pago, y del estado de su implementación.

| Campo | Valor |
| --- | --- |
| Código | SL-PMO-011 |
| Versión | 1.3 |
| Estado | **Decidido e implementado** |
| Fecha | 2026-08-04 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `CLAUDE.md` (secciones de free trial e Integraciones), `N8N_WORKFLOW.md §17` y `§18`, `docs/integraciones/CANALES_DE_CHATWOOT.md`, `docs/conversaciones/PANEL_DE_CONVERSACION.md` |

## Control documental

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-08-04 | Primera versión: matriz de diferenciación e implementación completa (fuente de verdad del tier, gating de dashboard/Ajustes, canales self-service, corte de persistencia en n8n). |
| 1.1 | 2026-08-04 | Se agrega la **5.ª superficie**: el panel de conversación (responder al lead, cambiar su estado y pausar el bot con `agente`) queda solo para planes pagados; en prueba el historial se ve completo pero en solo lectura. |
| 1.2 | 2026-08-13 | Corrección tras **SL-PMO-014**: el onboarding ya no exige 5 integraciones sino 3 (Meta Ads y Meta CAPI pasaron a opcionales). La superficie 2 se reformula: la configuración de Meta vive ahora en `/integraciones` → «Meta Ads y CAPI», y su candado por fin tiene un **403 real** detrás. |
| 1.3 | 2026-10-22 | El onboarding de trial oculta Meta y OpenAI, añade Telegram/sitio web opcionales y usa una key temporal del bot financiada por Simplia. Tras pagar, el negocio debe reemplazarla por su key propia. |

---

## 1. El problema

El free trial (`docs/guides/FREE_TRIAL_ROLLOUT.md`, activo en producción desde 2026-07-30) ofrecía **el mismo
producto exacto** que un plan pagado: mismo onboarding, mismo bot, mismo dashboard, misma configuración de
Ajustes. Al terminar las 120 horas de prueba no había ninguna diferencia funcional que motivara pagar — el
negocio ya tenía todo.

## 2. La decisión

El prompt generado sigue siendo el mismo, pero el onboarding de trial se simplifica: correo, Telegram opcional,
sitio web opcional y correos de notificación. Meta Ads/CAPI se ocultan del onboarding. La clave del bot la
carga Simplia temporalmente al activar; si el negocio paga, debe reemplazarla por su clave propia. La
diferenciación operativa adicional vive en **cinco
superficies de tiempo de ejecución**, deliberadamente elegidas por no requerir tocar el pipeline de
generación del bot (`onboarding-bre-api`), que es la pieza más compleja y frágil del sistema:

| # | Superficie | Trial | Pagado |
| --- | --- | --- | --- |
| 1 | Persistencia de citas/reuniones agendadas por el bot | El bot confirma por chat, crea el evento de Calendar y envía los correos (lead + negocio) — pero **no** inserta en `public.scheduled_appointments` ni dispara Meta CAPI | Todo lo anterior + persiste y dispara CAPI |
| 2 | Meta Ads Insights (tabla en Tendencias) y la pestaña «Meta Ads y CAPI» de `/integraciones` | Visible pero bloqueado con candado + CTA a `/ajustes/elegir-plan`, **y 403 del backend** en `save_config`/`test_event` desde SL-PMO-014 | Disponible |
| 3 | Canales en Integraciones (`/integraciones`) | Telegram y Sitio web, tope de 1 de cada uno | Telegram + Sitio web, sin tope |
| 4 | Asistente de Ventas → "Configuración del asistente" (editar comportamiento/FAQs/plantillas/filtros, publicar/revertir versión) | Bloqueado (candado en UI + 403 en backend) | Disponible |
| 5 | Panel de conversación (Conversaciones, Seguimiento y Calidad): responder al lead, cambiar su estado y pausar el bot con "Seguimiento manual" | **Solo lectura**: ve todo el historial, no escribe ni etiqueta | Disponible en las 3 pestañas |

**Lo que se mantiene igual a propósito, incluso en trial:**

- El trial exige correo y los 3 correos de notificación; Telegram y sitio web son opcionales. La key temporal
  del bot y la key de la app las carga Simplia en `/admin` junto con Chatwoot.
- Un alta pagada exige la key propia del bot. Una conversión desde trial queda bloqueada en `activate.openai`
  hasta reemplazar la key marcada `simplia_trial` por una marcada `customer`.
- El prompt que genera `onboarding-bre-api` es idéntico en trial y en pagado.
- Asistente de Ventas → "Disponibilidad del asistente" (kill switch + horario de atención) sigue disponible en trial —
  son controles operativos básicos (apagar el bot), no personalización.

## 3. Por qué estas cinco y no otras

- **Persistencia de agendamiento**: es la señal más clara de "estás usando el producto en serio" sin degradar
  la experiencia conversacional — el prospecto ve al bot funcionar de punta a punta (incluida la cita/reunión
  real en su Calendar y el correo), pero el negocio no puede operar el pipeline comercial completo (no hay
  registro en el dashboard, no hay atribución de conversión a Meta) hasta pagar.
- **Meta Ads/CAPI bloqueados con candado, no ocultos**: el prospecto ve exactamente lo que se está perdiendo,
  que es el punto de una prueba gratuita — un candado motiva más que una función que simplemente no existe.
  **Hallazgo de SL-PMO-014**: ese candado era solo de interfaz. Un negocio en prueba podía guardar
  configuración Meta desde las herramientas de desarrollador. El control real es el 403 del backend, como ya
  lo era para los canales; el candado nunca es el control.
- **Un solo canal de Telegram**: mínimo viable para probar el bot conversacional en un canal más allá del
  simulador de Chatwoot, sin que el trial se convierta en una instalación multicanal completa gratis.
- **Prompt no editable en trial**: evita que un prospecto invierta tiempo personalizando el bot para un
  negocio que después decide no pagar, y evita el trabajo de soporte de mantener candidatos de prompt para
  cuentas que nunca se activan.
- **Panel de conversación solo en pagado**: responder a un lead desde el dashboard es operación comercial
  real, no demostración — y además **consume cuota facturable** (`count_whatsapp_messages` cuenta todo
  mensaje saliente de WhatsApp, lo escriba el bot o una persona). Dejar el historial visible en solo lectura
  mantiene intacto el valor demostrativo de la prueba: el prospecto ve conversar al bot de punta a punta,
  pero atender a sus clientes desde SimpliaLeads es lo que se paga.

## 4. Fuente de verdad única del tier

`public.organization_plan_tier(organization_id) → 'trial' | 'paid'` (migración
`20260804120000_plan_tier_and_channels.sql`) es la **única** función que decide esto en todo el producto.
La usan:

- El frontend (`AuthContext.planTier`, resuelto por la organización efectiva — view-as aware).
- `organization-integrations-api` (403 en crear canal de Sitio web / cupo de Telegram).
- `onboarding-bre-api` (403 al intentar editar el prompt).
- `chatwoot-proxy` (403 en `POST /conversations/{id}/messages` — responder a un lead).
- Ambos workflows de n8n (`Resolve Business`, vía conexión Postgres directa).

> **Regla**: el candado de UI nunca es el control. `chatwoot-proxy` es un passthrough genérico sin
> allowlist de rutas, así que sin el chequeo server-side un usuario en prueba podía enviar el mensaje a
> mano desde las herramientas del navegador. Toda superficie nueva de pago necesita su 403 en el backend.

Default: `'paid'`. Una organización sin fila de prueba y sin suscripción activa/`past_due` nunca se degrada
por accidente — evita repetir la clase de bug que ya mordió a `count_whatsapp_messages` (ver CLAUDE.md).

## 5. Verificación de aceptación

Con las dos organizaciones de prueba reales (`Test 1` = trial, `Test 2` = pagada):

- [x] `select organization_plan_tier(id)` devuelve `trial`/`paid` correctamente para ambas.
- [x] `npm run check` (typecheck, lint de Edge Functions, tests unitarios, build) en verde.
- [x] Ambos workflows de n8n (`citas`, `reuniones`) tienen el nodo `TRIAL_PERSIST_GATE`, verificado por
      lectura independiente tras el cambio (nº de nodos, `active`, `settings.binaryMode`, cableado).
- [x] Panel de conversación: en `Test 2` (pagada) se envía un mensaje real desde Conversaciones y llega al
      cliente; en trial el composer muestra el bloqueo y el historial se sigue viendo completo.
- [ ] **Pendiente** (requiere conversación real end-to-end, no ejecutado en esta sesión): agendar desde
      `Test 1` y confirmar que `scheduled_appointments` no crece y no sale CAPI, mientras Calendar y correos
      sí funcionan. Conectar Telegram desde `/integraciones` con un bot real y confirmar que el mensaje llega
      al dashboard con canal "Telegram". Probar el `403` de `chatwoot-proxy` llamándolo a mano con el JWT de
      un usuario en prueba. Enviar un mensaje desde **Seguimiento** y **Calidad** (solo verificado en
      Conversaciones). Ver checklist completo en `docs/guides/FREE_TRIAL_ROLLOUT.md`.
