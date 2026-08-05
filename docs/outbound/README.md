# Outbound / Campañas — documentación del módulo (futuro)

Especificación funcional y operativa (🟢 viva) del módulo **Outbound y Campañas Activas de Seguimiento**:
campañas salientes por **Email y WhatsApp** (llamadas en fase futura) sobre leads existentes del dashboard
o audiencias cargadas por archivo. Antes vivía en la carpeta externa `extras` del drive de PMO; desde
2026-07-23 la copia canónica es esta.

> ⚠️ El `.md` fue convertido desde el `.docx` (MConverter) y **no incluye las imágenes**
> (`media/image*.png`). El **`.docx` es el master visual**.

| Documento | Qué es | Estado |
|---|---|---|
| `Documentacion_Modulo_Outbound_SimpliaLeads_v2.md` / `.docx` | Spec v0.2 auditada (jun-2026): tipos de campaña, flujo del wizard, canales Email (Resend) y WhatsApp (Meta Graph API + plantillas), audiencias, variables, auditoría end-to-end, modelo de datos, campañas activas con scheduler/dedup, RF/RNF, backlog y roadmap | 🟢 Spec viva del módulo futuro |

## Estado actual en el producto (2026-08-05)

- **Campañas Activas de Seguimiento (Fase 2 del roadmap de abajo): CONSTRUIDA.** Vive en
  `/campanas` → pestaña «Seguimiento automático». Se adelantó a la Fase 1 porque no necesita nada de
  ella: actúa sobre conversaciones que ya existen en Chatwoot, sin audiencias, sin carga de archivos
  y sin plantillas aprobadas de Meta. Manual completo en
  [`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`](../campaigns/CAMPANAS_DE_SEGUIMIENTO.md).
- **Campañas puntuales (Fase 1): pendientes.** Ya no aparecen como ítem deshabilitado del sidebar:
  el ítem «Campañas» es un enlace real y lo *Próximamente* se anuncia **dentro** de la página, en su
  propia pestaña, donde hay sitio para explicar qué será.
- El módulo hermano **«Integraciones»** ya está vivo (Telegram y Sitio web self-service, SL-PMO-011,
  ver `docs/integraciones/`). Lo que este módulo necesitará para las campañas puntuales —proveedor de
  email y plantillas aprobadas de WhatsApp— sigue sin construirse.

## Roadmap del doc (§25) — referencia rápida

| Fase | Alcance |
|---|---|
| Fase 1 — MVP Outbound puntual | Email Resend, WhatsApp Meta, audiencia archivo/leads, plantillas, variables, envío por jobs y auditoría |
| Fase 2 — Campañas Activas de Seguimiento | Modo activo, reglas de tiempo/etapa, scheduler, no duplicidad, activación/desactivación |
| Fase 3 — Métricas avanzadas | Webhooks de proveedor: entregas, lecturas, clicks, respuestas |
| Fase 4 — Optimización | Plantillas sugeridas, segmentos recomendados, A/B testing |
| Fase 5 — Llamadas | Canal llamadas omnicanal |

Antes de desarrollar, resolver las **decisiones pendientes del §24** del doc (programación de campañas
puntuales, aprobación interna, catálogo de campos reales del lead, exclusiones por defecto, ventana
horaria, política de opt-out).
