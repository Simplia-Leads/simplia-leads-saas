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

## Estado actual en el producto (2026-07-23)

- **No implementado.** En el dashboard del cliente aparece como ítem **«Campañas»** del sidebar,
  deshabilitado con badge **"Próximamente"**, visible solo para admins del negocio
  (`src/components/CustomerAppShell.tsx`).
- El módulo hermano **«Integraciones»** (conexión de canales: WhatsApp, Instagram, TikTok, Facebook,
  Telegram, página web) también aparece como "Próximamente" — la conexión de canales que este módulo
  necesita para enviar (WABA/token/Phone Number ID, proveedor de email) vivirá ahí cuando se construya.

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
