# Documentación — SimpliaLeads

Índice central de toda la documentación del proyecto. Los `.md` operativos del **repo raíz**
(`CLAUDE.md`, `PROJECT_STATUS.md`, `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT_GUIDE.md`,
`N8N_WORKFLOW.md`, `ONBOARDING_BRE_MIGRATION.md`) **no** viven aquí — son la fuente de verdad del
estado del código y se mantienen junto al código.

### Estado de cada documento
- 🟢 **Vivo** — se mantiene actualizado; es fuente válida hoy.
- 📄 **Referencia / histórico** — útil como contexto; no se actualiza activamente (puede describir decisiones o planes ya ejecutados).
- ⚠️ **Desactualizado** — NO usar como fuente; se conserva solo por trazabilidad.

> Regla de paridad: los docs **vivos/clave** se mantienen en `.md` (+ `.docx` cuando aplica). Los históricos se conservan en su formato original.

---

## `business/` — Estrategia y PMO (🟢 vivos)
Documentos de dirección/PMO. Códigos **SL-PMO**. Fuente canónica (antes vivían en una carpeta externa; ahora centralizados aquí).

| Documento | Código | Qué es | Estado |
|---|---|---|---|
| `Plan_Maestro_Integral_SimpliaLeads_MVP_v1.0.md` / `.docx` | SL-PMO-001 | Plan maestro integral del MVP SaaS | 🟢 |
| `SL-PMO-002_Estrategia_Pagos_Conciliacion_Facturacion_..._v1.0.md` / `.docx` | SL-PMO-002 | Estrategia de pagos, conciliación y facturación (incl. PayPhone) | 🟢 |
| `SL-PMO-003_Desbloqueo_PayPhone_GeoRestriccion_v1.0.md` / `.docx` | SL-PMO-003 | Geo-bloqueo de PayPhone: por qué el servidor puente (VPS Ecuador), cuál, cuánto cuesta, cómo verificarlo, y decisión de Dirección (v1.2) | 🟢 |
| `SL-PMO-004_Paso_a_Produccion_PayPhone_v1.0.md` / `.docx` | SL-PMO-004 | Runbook para pasar PayPhone de pruebas a producción | 🟢 |
| `SL-PMO-005_Guia_Operativa_Pagos_Facturacion_v1.0.md` / `.docx` | SL-PMO-005 | Guía operativa del equipo para cada pago y su facturación | 🟢 |
| `SL-PMO-006_Cobro_Recurrente_Tokenizado_PayPhone_v1.0.md` | SL-PMO-006 | Diseño + runbook del cobro recurrente automático con tarjeta (tokenización PayPhone); dormido hasta habilitación + proxy (SL-PMO-003) | 🟢 |

## `payments-qa/` — Pruebas de pagos y facturación (🟢 vivos)
| Documento | Qué es | Estado |
|---|---|---|
| `BILLING_PAYMENTS_TEST_PLAN.md` / `.docx` | Plan de pruebas (caja negra/blanca) + matriz de ejecución §8 con resultados | 🟢 |
| `QA_CHECKLIST_MANUAL_PAGOS.md` / `.docx` | Checklist manual (navegador) previo a producción | 🟢 |

## `architecture/` — Arquitectura y decisiones técnicas
| Documento | Qué es | Estado |
|---|---|---|
| `Arquitectura_Dashboard.md` | Arquitectura del dashboard | 📄 |
| `Arquitectura_Final_Dashboard_SimpliaLeads.docx` | Arquitectura final del dashboard | 📄 |
| `Manual_Arquitectura_Contrato.md` / `.pdf` | Contrato de arquitectura (reglas de capas) | 🟢 |
| `Decision_Estrategica_Arquitectura_SaaS_SimpliaLeads.md` / `.docx` | Decisión estratégica de arquitectura SaaS | 📄 (implementado — ver `PROJECT_STATUS.md`) |
| `Decision_Arquitectura_SaaS_Multiempresa_SimpliaLeads.md` | Decisión de multi-tenancy | 📄 (implementado) |
| `Plan_Implementacion_SaaS_Multiempresa_SimpliaLeads.md` / `.docx` | Plan de implementación multi-empresa | 📄 (implementado) |
| `Decision_Tecnica_Google_Cloud_Run_Onboarding_BRE.docx` | Decisión de desplegar el worker BRE en Cloud Run | 📄 (implementado) |
| `Informe_Comparativo_Chatwoot_Cloud_vs_Railway.docx` | Comparativo Chatwoot Cloud vs self-hosted | 📄 |
| `Historical_Trends_Developer_Report (1).docx` | Reporte de tendencias históricas (dev) | 📄 |

## `manuals/` — Manuales de usuario / admin / operación (🟢, revisar contra la app)
| Documento | Qué es | Estado |
|---|---|---|
| `Manual_Usuario_SimpliaLeads_ISO10013.docx` / `.pdf` | Manual de usuario (ISO 10013) | 🟢 |
| `Manual_Admin_SimpliaLeads_ISO10013.docx` / `.pdf` | Manual del administrador (ISO 10013) | 🟢 |
| `Manual_Operacion_Dashboard.md` / `.pdf` | Manual de operación del dashboard | 🟢 |

## `onboarding-chatbot/` — Onboarding, flujo conversacional y chatbot (📄 referencia)
| Documento | Qué es | Estado |
|---|---|---|
| `Onboarding_Tecnico_Simplia_Chatbot_ISO9001.docx` / `.pdf` | Onboarding técnico del chatbot (ISO 9001) | 📄 |
| `Onboarding_Funcional_Simplia_Chatbot_ISO9001_CORREGIDO.docx` | Onboarding funcional del chatbot (versión corregida) | 📄 |
| `Construccion_Adaptacion_Flujo_Conversacional_n8n_Chatwoot_ISO10013.docx` | Construcción/adaptación del flujo n8n + Chatwoot | 📄 |
| `Sistema_Flujo_Conversacional_Simplia_Chatbot_ISO10013.docx` / `.pdf` | Sistema de flujo conversacional (inicio a fin) | 📄 |
| `Plantillas_Uso_Chatbot_ISO10013.docx` | Plantillas de uso del chatbot | 📄 |
| `Feature Implementación- Registro Manual de Prospectos.docx` | Feature: registro manual de prospectos | 📄 |
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.docx` | Plan del centro de ayuda / soporte / videos | 📄 |

## `guides/` — Guías de operación comercial (📄 referencia)
`Guia_Simplia_Categorizacion_Leads.docx`, `Guia_Simplia_Datos_A_Recoger.docx`,
`Guia_Simplia_Followup_Plantillas.docx`, `Guia_Simplia_Plantillas_Conversacion.docx`,
`Lead_Qualification_SimpliaLeads (1).docx`, `Score Simplia leads.docx` / `.pdf` / `.xlsx`. — 📄

## `journey/` — Customer Journey y módulos de implementación (📄 histórico)
Docs de planificación del MVP (customer journey por módulo + guías de implementación). Contexto histórico; el estado real vive en `PROJECT_STATUS.md`. Incluye: `SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md`, `Manual_Operativo_SimpliaLeads_MVP_RACI.md`, `SimpliaLeads_Costos_Estimados_Tecnicos_Final.md`, y los `SimpliaLeads_Customer_Journey_*` / `SimpliaLeads_Implementacion_*_MVP.md`. — 📄

## `reference/` — Referencia y plantillas
| Documento | Qué es | Estado |
|---|---|---|
| `Norma-ISO-10013.pdf` | Norma ISO 10013 (referencia externa) | 📄 |
| `plantilla_iso_9001_proceso.docx` | Plantilla de proceso ISO 9001 | 📄 |
| `Implementacion_Supabase_SimpliaLeads_ISO10013_v1_2.md` | Plantilla de replicación Supabase | ⚠️ **DESACTUALIZADO** — no usar como fuente del esquema; causó un bug real (`onConflict`). Ver `PROJECT_STATUS.md §15`. |
| `supabase_replicacion_..._20260528.sql` | Snapshot SQL de replicación (histórico) | 📄 |
| `documentos.docx`, `edge funtions y .md` | Notas sueltas antiguas | 📄 |

## `assets/` — imágenes incrustadas en los `.docx` (no editar directamente).
## `superpowers/` — artefactos internos de tooling (no versionados en git).
