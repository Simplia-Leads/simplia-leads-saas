# Outbound / Campañas — documentación del módulo (futuro)

Especificación funcional y operativa (🟢 viva) del módulo **Outbound y Campañas Activas de Seguimiento**:
campañas salientes por **Email y WhatsApp** (llamadas en fase futura) sobre leads existentes del dashboard
o audiencias cargadas por archivo. Antes vivía en la carpeta externa `extras` del drive de PMO; desde
2026-07-23 la copia canónica es esta.

> ⚠️ El `.md` fue convertido desde el `.docx` (MConverter) y **no incluye las imágenes**
> (`media/image*.png`). El **`.docx` es el master visual**.

| Documento | Qué es | Estado |
|---|---|---|
| `Documentacion_Modulo_Outbound_SimpliaLeads_v2.md` / `.docx` | Spec v0.2 auditada (jun-2026): tipos de campaña, flujo del wizard, canales Email y WhatsApp (Meta Graph API + plantillas), audiencias, variables, auditoría end-to-end, modelo de datos, campañas activas con scheduler/dedup, RF/RNF, backlog y roadmap | 🟢 Spec viva del módulo futuro |

## Estado actual en el producto (2026-11-09)

- **Campañas Activas de Seguimiento (Fase 2 del roadmap de abajo): CONSTRUIDA.** Vive en
  `/campanas` → módulo «Seguimiento automático». Manual:
  [`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`](../campaigns/CAMPANAS_DE_SEGUIMIENTO.md).
- **Campañas puntuales por WhatsApp (Fase 1, canal WhatsApp): EN PRODUCCIÓN desde el 2026-11-09, pendientes de QA en vivo.**
  - Módulo «WhatsApp y chats» (subpestañas «Ventana abierta (‑24 h)», «Fuera de ventana (+24 h)», «Plantillas de WhatsApp» y «Costos») e «Historial». El correo tiene su propio módulo, «Correo».
  - Incluyen audiencia desde conversaciones o desde Excel, plantillas de Meta con variables con nombre, envío por tandas e insights de respuesta.
  - Manual: [`docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](../campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md).
  - Diferencias con esta spec:
    - Las tablas se llaman `campaigns`, `campaign_recipients`, `whatsapp_templates`, etc., no `outbound_*`.
    - La auditoría de acciones usa `organization_action_log` (`auditedAction`), no una tabla `outbound_audit_events`.
    - El envío corre en una Edge Function (`campaign-dispatch-worker`), no en n8n.
- **Sigue pendiente de esta spec:**
  - El canal **Email** (Resend/SES) para campañas de negocio.
  - Los seis tipos de campaña como catálogo.
  - Las llamadas.
  - Las métricas de entrega y lectura (Fase 3).

## Roadmap del doc (§25) — referencia rápida

| Fase | Alcance |
|---|---|
| Fase 1 — MVP Outbound puntual | Email, WhatsApp Meta, audiencia archivo/leads, plantillas, variables, envío por jobs y auditoría |
| Fase 2 — Campañas Activas de Seguimiento | Modo activo, reglas de tiempo/etapa, scheduler, no duplicidad, activación/desactivación |
| Fase 3 — Métricas avanzadas | Webhooks de proveedor: entregas, lecturas, clicks, respuestas |
| Fase 4 — Optimización | Plantillas sugeridas, segmentos recomendados, A/B testing |
| Fase 5 — Llamadas | Canal llamadas omnicanal |

Antes de desarrollar, resolver las **decisiones pendientes del §24** del doc (programación de campañas
puntuales, aprobación interna, catálogo de campos reales del lead, exclusiones por defecto, ventana
horaria, política de opt-out).
