# `onboarding-cliente/` — Alta de un negocio nuevo después del pago

Qué se le pide al cliente **antes** de su configuración inicial, y cómo se conduce la sesión en la que
la llena. Cubre el tramo que va desde *pago aprobado* hasta *asistente generado y activación pedida*.

| Documento | Audiencia | Qué es | Estado |
|---|---|---|---|
| `KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` / `.docx` | **Cliente** | SL-ONB-001. Todo lo que el negocio debe tener listo antes de la sesión, bloque por bloque, con las ramas citas/reuniones separadas, la guía de cálculo de ticket/LTV/CAC y los checklists de credenciales | 🟢 |
| `GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md` / `.docx` | **Interna** | SL-ONB-002. Gate de entrada, agenda de los 120 minutos, guion de conducción con plan B por bloque, acta a llenar en vivo, métricas de mejora continua y los guiones de los 5 videos guía | 🟢 |
| `plantillas/Plantilla_Catalogo_SimpliaLeads_v1.0.xlsx` | **Cliente** | Catálogo, preguntas filtro, sedes, datos internos y checklist de accesos, en el formato exacto que consume el producto | 🟢 |

## Reglas de mantenimiento

1. **Los `.md` son la fuente canónica.** Los `.docx` se regeneran con
   `python scripts/docs_generation/generate_onboarding_cliente_docs.py` y el `.xlsx` con
   `python scripts/docs_generation/build_catalog_template_xlsx.py`. **Nunca editar el Word ni el Excel a mano**:
   el siguiente que regenere pisa el cambio.
2. **El kit y el guion se editan juntos.** Si cambia lo que se le pide al cliente, cambia lo que se
   conduce en la sesión.
3. **Los límites numéricos se verifican antes de reenviar el kit a un cliente nuevo.** Los del catálogo
   (60 fichas, 20 archivos, 20 MB por archivo, 50 MB en total) son configurables en caliente desde
   `billing_settings.bre_catalog_limits`; los valores por defecto viven en `src/domain/bre/catalog.ts`
   (`CATALOG_DEFAULT_LIMITS`). Los del árbol de preguntas filtro están en
   `src/domain/bre/qualifyingTree.ts` y los de datos internos en `src/domain/business/internalBusinessData.ts`.
4. **Los guiones de video de este anexo no están en el catálogo del Centro de Ayuda.** Si alguno se
   publica ahí, se registra regenerando `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`
   con su script, nunca copiando la ficha.

## Relación con otros documentos

- **Supersede operativamente** el §7 "Reunión de alta MVP" de
  `docs/journey/SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md` (📄 histórico): esa reunión era de
  45-60 minutos, se centraba en *enseñar el dashboard* y es anterior al wizard de configuración inicial.
  Para el alta de un negocio nuevo manda esta carpeta.
- `docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md` — el detalle técnico de por qué el índice del
  catálogo va en el prompt y el detalle por búsqueda, y el modelo del árbol condicional.
- `docs/help-center/` — los videos del producto y la operación de soporte posterior al alta.
- `docs/integraciones/CANALES_DE_CHATWOOT.md` §4 — el runbook de Simplia para conectar Facebook,
  Instagram y TikTok cuando el cliente los pide en la sesión.
- `docs/integraciones/META_ADS_Y_CAPI.md` — configuración de Meta después del alta.
- `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md` — por qué Meta es opcional y las
  integraciones obligatorias son 3.

## Hallazgos de producto abiertos que este proceso expone

Detectados al levantar el kit contra el wizard real. No se corrigen aquí; se registran para el backlog
y el acta los marca cuando reaparecen en una sesión:

1. **No hay un campo "correo para avisos de cita agendada".** Se piden 3 correos (dudas, errores,
   cancelaciones) y el aviso al negocio usa el `bot_events_email` legado, derivado como
   `error_email || doubts_email || cancellation_email`
   (`src/infrastructure/supabase/OrganizationSettingsClient.ts`).
2. **La zona horaria por sede se captura pero no se guarda**: `appointmentTimezone` viaja en el payload
   y el `insert` de `save_locations` no incluye la columna.
3. **No existe anticipación mínima ni espacio entre citas.** Lo único parametrizable en la agenda es
   intervalo, cupos, duración (solo reuniones) y notas.
4. El paso "Datos internos" tiene un botón que dice **"Guardar y continuar a objetivo"** cuando en
   realidad lleva a "Productos y servicios". Confunde en la sesión.
