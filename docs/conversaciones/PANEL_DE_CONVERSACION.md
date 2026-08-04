# Panel de conversación: responder, etiquetar y pausar el bot desde el dashboard

Manual funcional y técnico del panel que permite a un negocio atender a sus leads **sin salir de
SimpliaLeads**. Antes de esto, el diálogo "Historial de: …" era de solo lectura y el único botón útil
era "Abrir conversación", que sacaba al usuario a Chatwoot — una herramienta que deliberadamente
nunca se le muestra al cliente.

| Campo | Valor |
| --- | --- |
| Estado | 🟢 Implementado y desplegado |
| Fecha | 2026-08-04 |
| Superficies | Dashboard → **Conversaciones**, **Seguimiento**, **Calidad** |
| Diferenciación de plan | Solo pagado (ver `docs/business/SL-PMO-011_...md`) |
| Detalle de n8n | `N8N_WORKFLOW.md §18` |

---

## 1. Qué hace

Dentro del diálogo de historial de cualquier lead, en las **tres** pestañas que lo muestran:

| Capacidad | Qué hace |
| --- | --- |
| **Responder** | Envía un mensaje al cliente por su canal real (WhatsApp, Telegram, sitio web). `Ctrl/Cmd + Enter` envía. |
| **Cambiar estado** | Reemplaza la etiqueta del lead (comportamiento de siempre: una sola etiqueta, no multi-etiqueta como Chatwoot). Disponible en Conversaciones y Seguimiento; **no** en Calidad, que no tiene flujo de cambio de estado. |
| **Seguimiento manual** | Checkbox que activa/desactiva el atributo `agente`: mientras esté marcado, **el bot deja de responderle a ese lead**. |

### Dónde aparece

| Pestaña | Cómo se abre | Componente |
| --- | --- | --- |
| Conversaciones | "Ver historial" en la tabla | `ConversationsLayer.tsx` |
| Seguimiento | "Ver historial" en Cola de Trabajo Diaria y Citas Agendadas | `LeadMessageHistoryDialog.tsx` |
| Calidad | "Ver historial" en la tabla de leads | `ScoringHistoryDialog.tsx` |

---

## 2. "Seguimiento manual": el atributo `agente`

**No se inventó ningún mecanismo nuevo.** `agente` es un *contact custom attribute* de Chatwoot
(`type: "checkbox"`, descrito literalmente como *"activar y desactivar bot"*) que ya existía, se
aprovisiona en cada activación (`SIMPLIA_CONTACT_ATTRIBUTES` en
`supabase/functions/_shared/chatwoot-provisioning.ts`) y que **los dos workflows de n8n ya evaluaban**.

El nodo IF **`Agent?`**, en ambos workflows, decide si el bot contesta:

```
Does it meet the schedule? --[out0]--> Agent? --[agente = FALSE]--> CHANNEL  (el bot responde)
                                             \--[agente = TRUE ]--> No Operation, do nothing16
```

Lo único nuevo es que el negocio ahora puede marcarlo y desmarcarlo desde el producto. **Cero cambios
en n8n.** Ver `N8N_WORKFLOW.md §18` para la condición exacta y por qué ese nodo no se debe borrar.

> ⚠️ `agente` es del **contacto**, no de la conversación: silencia al bot en todas las conversaciones
> de esa persona. Es lo correcto para un traspaso a un vendedor, y es como ya funcionaba.

---

## 3. Ventana de 24 horas de WhatsApp

Meta solo permite enviar **texto libre** dentro de las 24 h posteriores al **último mensaje entrante
del cliente**. Fuera de esa ventana solo se admiten plantillas HSM aprobadas.

- **Aplica solo a WhatsApp.** Telegram y el widget de sitio web no tienen esa regla: ahí el input
  nunca se bloquea (`applies: false`).
- **Ventana abierta**: se muestra un contador en vivo ("Quedan 3 h 20 m"), recalculado cada 60 s
  para que un panel abierto mucho rato no ofrezca escribir con la ventana ya vencida.
- **Ventana cerrada**: el input se deshabilita con la explicación. **Etiquetar y togglear `agente`
  siguen disponibles** — no dependen de la ventana.

La lógica es pura y está en `src/domain/conversation/messaging.ts`, con pruebas en
`tests/domain/conversationMessaging.test.mjs` (ventana abierta/cerrada/sin entrantes, borde exacto
de las 24 h, canal sin ventana, y la matriz completa de permisos).

---

## 4. Diferenciación por plan

| | Free trial | Pagado |
| --- | --- | --- |
| Ver el historial completo | ✅ | ✅ |
| Responder al lead | ❌ | ✅ |
| Cambiar estado | ❌ | ✅ |
| Seguimiento manual (`agente`) | ❌ | ✅ |

**El candado NO es solo de UI.** `chatwoot-proxy` es un passthrough genérico sin allowlist de rutas:
sin control server-side, un usuario en trial podía hacer el `POST` a mano desde devtools. El bloqueo
real vive en la Edge Function:

```ts
const SEND_MESSAGE_PATH = /^\/conversations\/\d+\/messages\/?$/;
// → resuelve public.organization_plan_tier(organizationId) y responde 403 si es 'trial'
```

**Alcance deliberadamente acotado**: solo se bloquea el envío de mensajes, que es la capacidad nueva.
Las escrituras que ya existían (`/labels`, `/custom_attributes`, `PUT /contacts/:id` — el flujo humano
de Seguimiento) **no se tocaron**, para no romper de rebote lo que un negocio en prueba ya podía hacer.

### Quién puede escribir

El permiso se deriva de la navegación, no de una lista paralela:
`getVisibleTabs(role).includes(<pestaña>)`. Así el permiso y la navegación no se pueden desincronizar.
Hoy eso significa `platform_admin`, `company_owner`, `company_admin` y `project_admin`;
`operator`, `marketing` y `viewer` no ven esas pestañas.

---

## 5. Facturación: responder consume cuota

`public.count_whatsapp_messages` cuenta **todo** mensaje saliente no privado en conversaciones de
WhatsApp. Un vendedor respondiendo desde este panel **consume cuota del plan igual que el bot**.

El composer lo avisa explícitamente ("cada respuesta consume un mensaje de WhatsApp de tu plan") para
que no sorprenda en Facturación. No es un efecto secundario: es la definición de la métrica.

---

## 6. Arquitectura

Las tres pantallas comparten implementación. Antes de esto, las burbujas de mensajes estaban escritas
**tres veces** con markup ligeramente distinto y la carga del historial también.

| Pieza | Ubicación | Qué es |
| --- | --- | --- |
| `ConversationComposer.tsx` | `src/shared/ui/conversation/` | Composer: textarea, contador de ventana, checkbox `agente`, chips de etiqueta. Presentacional; recibe callbacks. |
| `ConversationMessageList.tsx` | `src/shared/ui/conversation/` | Hilo de mensajes + auto-scroll al más reciente. Presentacional. |
| `composerModel.ts` | `src/shared/conversation/` | Normaliza las múltiples formas de un mensaje (API viva de Chatwoot en unix segundos vs. archivo histórico en ISO) y lee el atributo `agente`. |
| `messaging.ts` | `src/domain/conversation/` | Reglas puras: ventana de 24 h y permisos del composer. Sin React, sin Supabase, sin `src/lib`. |
| `useLeadConversationActions.ts` | `src/hooks/` | Enviar + togglear `agente`. Cross-feature (lo usan las 3 pestañas). |
| `sendMessage()` | `src/infrastructure/chatwoot/ChatwootClient.ts` | `POST /conversations/{id}/messages` con `message_type: "outgoing", private: false`. |

**Envío optimista**: la burbuja se pinta al instante y el hilo se recarga al confirmar. Si falla, se
retira la burbuja y **se devuelve el texto al textarea** para no perder lo escrito.

Cada hook de historial expone `loadMessages`/`setHistoryMessages` **por separado** de `openHistory`,
para poder refrescar el hilo tras enviar sin reabrir el diálogo ni volver a mostrar el spinner.

### Regla de layout de estos diálogos

`DialogContent` no tiene alto máximo propio. Un cuerpo de alto fijo (`h-[500px]`, `max-h-[60vh]`) más
cabecera + composer + pie **desborda el viewport y corta el botón de enviar**. La estructura correcta,
usada en los tres:

```
DialogContent  →  flex max-h-[92dvh] flex-col   (solo el diálogo acota al viewport)
  DialogHeader →  shrink-0
  ScrollArea   →  min-h-0 flex-1                (LO ÚNICO que scrollea)
  composer+pie →  shrink-0
```

`dvh` y no `vh`: en móvil la barra de direcciones cambia el alto real y con `vh` el composer queda
fuera de pantalla.

---

## 7. Qué se guarda y dónde

| Dato | Destino |
| --- | --- |
| Mensaje enviado | Chatwoot (`POST .../messages`) → llega al cliente por su canal real |
| Etiqueta | Chatwoot (`POST .../labels`) + evento en `labelEventClient` (auditoría del embudo) |
| `agente` y campos de cita/venta | **Contact custom attributes de Chatwoot** (`PUT /contacts/{id}`) |
| Reconciliación | `chatwoot-repair-conversations` refresca `cw.conversations_current` |

Todo pasa por `applyLeadWorkflowUpdate` (`src/features/followup/hooks/useLeadWorkflowUpdate.ts`), que
además refresca el snapshot local y dispara la reconciliación. El panel no inventa un camino de
guardado propio: reutiliza el que ya usaba el flujo humano de Seguimiento.

---

## 8. Verificación

**Automática**: `npm run check` (incluye `tests/domain/conversationMessaging.test.mjs`).

**Manual, extremo a extremo:**

1. **Pagado**: abrir una conversación de WhatsApp → aparece el contador de ventana. Enviar un mensaje
   → llega al cliente y se ve en Chatwoot. Confirmar que
   `select public.count_whatsapp_messages('<org>', <inicio_periodo>, now())` sube en 1.
2. **`agente`**: marcar "Seguimiento manual" → el contacto queda con `agente = true` en Chatwoot;
   escribirle al bot desde el canal real y comprobar que **no responde** (la ejecución de n8n muere en
   `Agent?` → `No Operation, do nothing16`). Desmarcarlo → el bot vuelve a responder.
3. **Canal sin ventana**: abrir una conversación de Telegram → el composer nunca se bloquea.
4. **Ventana cerrada**: con una conversación de WhatsApp cuyo último mensaje entrante tenga más de
   24 h, el input debe estar deshabilitado con la explicación, pero etiquetar debe seguir funcionando.
5. **Trial (prueba de seguridad)**: llamar a mano
   `POST chatwoot-proxy { method:"POST", path:"/conversations/<id>/messages", data:{...} }` con el JWT
   de un usuario en prueba → debe responder **403**. El candado de UI no basta como prueba.

### Pendiente de verificación en vivo

El envío real end-to-end desde **Seguimiento** y **Calidad** (sí verificado en Conversaciones) y el
corte del bot con `agente` marcado contra un canal productivo.
