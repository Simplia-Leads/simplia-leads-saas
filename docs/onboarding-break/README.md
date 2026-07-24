# Onboarding Break — documentación fuente del módulo

Documentos fuente (📄 referencia/histórico) del módulo **Onboarding Break**, el apartado que convierte
la información pública + interna de un negocio en un **prompt maestro conversacional** segmentado,
versionado y auditable. Antes vivían en la carpeta externa `extras` del drive de PMO; desde 2026-07-23
la copia canónica es esta.

> ⚠️ Los `.md` fueron convertidos desde los `.docx` (MConverter) y **no incluyen las imágenes**
> (`media/image*.png` referenciadas en el texto). El **`.docx` es el master visual** de cada documento.

| Documento | Qué es | Estado |
|---|---|---|
| `Documento_Onboarding_Break_SimpliaLeads.md` / `.docx` | Especificación funcional, técnica y operativa v2.0 (jun-2026): flujo end-to-end, arquitectura, prompt segmentado, settings, auditoría, criterios de aceptación | 📄 Referencia (implementado con variaciones — ver mapa abajo) |
| `Roadmap_Onboarding_Break_SimpliaLeads.md` / `.docx` | Roadmap de implementación de una semana (7 días/fases) con modelo de datos Supabase y consumo por n8n | 📄 Referencia (ejecutado con variaciones) |

## Mapa doc → realidad implementada

El módulo se construyó como la feature **`onboarding-bre`** (`src/features/onboarding-bre/`,
Edge Function `onboarding-bre-api`, worker Python `workers/onboarding-bre/` en Cloud Run, schema `bre`).
La implementación real difiere del doc en varios puntos — **la fuente de verdad del estado actual es
`PROJECT_STATUS.md` y `ONBOARDING_BRE_MIGRATION.md`**, no estos documentos:

| Fase del roadmap (doc) | Estado real |
|---|---|
| Día 1-2 — Pestaña + fuentes + scraping Python | ✅ Implementado (wizard `/onboarding-bre`, worker en Cloud Run Jobs; Facebook/LinkedIn/TikTok/Instagram devuelven `platform_blocked`, no datos fabricados) |
| Día 3-4 — Normalización + agente de brechas + preguntas dinámicas | ✅ Implementado (`bre.context_fields`, `bre.section_answers`, preguntas dinámicas con Info Seal) |
| Día 5 — Generación del prompt maestro segmentado | ✅ Implementado — con una arquitectura MEJOR que la del doc: el AI Brain solo devuelve **decisiones estructuradas** y un **Prompt Compiler determinístico** arma los bloques (`bre.prompt_blocks`, 11 block keys) y el `compiled_prompt` (`bre.prompt_versions`) |
| Día 6 — **Settings y regeneración controlada** | 🔨 **En construcción como módulo "Ajustes" del dashboard** — diseño canónico en [`docs/ajustes/`](../ajustes/README.md) |
| Día 7 — Publicación + consumo n8n | ⚠️ Parcial: n8n ya consume el `compiled_prompt` por negocio ("Bring BRE bot version"), pero el ciclo `candidate → published → archived` nunca se activó (todas las versiones quedan `candidate`). El módulo Ajustes cierra este gap |

Diferencias de alcance relevantes respecto al doc:
- El nombre de producto final es **Onboarding** (interno "onboarding-bre"), no "Onboarding Break".
- El objetivo operativo se elige una sola vez (**citas** o **reuniones**) y es **inmutable** — el doc
  contemplaba editarlo desde settings; la decisión de producto final es que no se puede cambiar.
- Tabla real de versiones: `bre.prompt_versions` + `bre.prompt_blocks` + `bre.matcher_versions`
  (matcher determinístico de etiquetas, no contemplado en el doc).
- La edición manual del prompt en revisión técnica existe (`save_prompt_candidate`), reservada a la
  fase de revisión previa a la activación.
