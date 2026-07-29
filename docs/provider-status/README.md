# Monitoreo de proveedores

Esta carpeta concentra la documentación funcional, técnica y operativa del módulo
**Operación → Estado de servicios** de SimpliaLeads.

## Documento principal

- [Manual integral de monitoreo de proveedores e incidentes](MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md):
  explica el propósito, los estados, la arquitectura, el modelo de datos, la
  seguridad, el correo, los avisos a clientes, el despliegue, la operación diaria,
  la recuperación, las pruebas y la extensión a nuevos proveedores.
- `MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.docx`: versión Word del manual
  principal para circulación, revisión y capacitación.
- `scripts/docs_generation/generate_provider_status_manual.py`: generador
  determinista de la versión Word desde el Markdown canónico.

## Fuentes de verdad

- El código y las migraciones son la fuente de verdad ejecutable.
- Este manual es la fuente de verdad explicativa y operativa del módulo.
- `PROJECT_STATUS.md` conserva la fotografía transversal del proyecto.
- `docs/business/SL-PMO-008_Arquitectura_Chatwoot_Cloud_vs_SelfHosted_v1.0.md`
  conserva la decisión arquitectónica sobre Chatwoot y referencia este control.
