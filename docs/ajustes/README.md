# Ajustes y Asistente de Ventas

Paquete documental canónico de la configuración del cliente. Desde el 5 de agosto de 2026, **Ajustes** y **Asistente de Ventas** son módulos de navegación separados.

**Fecha de corte:** 5 de agosto de 2026

**Estado general:** implementado en código; validación/publicación de esta entrega pendiente

**Rutas cliente:** `/ajustes/*` y `/asistente-de-ventas`

## Navegación vigente

| Módulo | Ruta | Visibilidad |
|---|---|---|
| Cuenta | `/ajustes/cuenta` | Todos los roles operativos |
| Notificaciones | `/ajustes/notificaciones` | `company_owner` y `company_admin` |
| Elegir plan | `/ajustes/elegir-plan` | Administradores durante trial, pago pendiente o revisión |
| Facturación | `/ajustes/facturacion` | Administradores de negocios pagados; disponible durante suspensión/cancelación |
| Equipo | `/ajustes/equipo` | Administradores de negocios pagados |
| Asistente de Ventas | `/asistente-de-ventas` | Administradores; disponibilidad abierta en trial y configuración avanzada bloqueada |

`/ajustes` abre Cuenta por defecto, salvo `payment_due`/`payment_review` (Elegir plan) y suspensión/cancelación (Facturación). `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot` se conservan como redirects con query string y hash.

## Asistente de Ventas

La funcionalidad histórica “Ajustes → Bot” se movió a `src/features/sales-assistant/` sin cambiar contratos de `onboarding-bre-api`, Vault o n8n. En la UX se usa “Asistente de Ventas/asistente”; se mantienen términos técnicos cuando identifican una integración o credencial: BotFather, bot de Telegram, token del bot, nombres de APIs/esquemas y `Simplia Leads - Bot`.

El módulo conserva dos decisiones distintas:

- **Disponibilidad del asistente:** kill switch y horario, efecto inmediato, disponible también en trial.
- **Configuración del asistente:** comportamiento, FAQs, plantillas, filtros, datos, sedes, agenda, versiones, publicación y rollback; bloqueada en trial según SL-PMO-011.

## Fuente de verdad

1. Código, pruebas y configuración productiva.
2. [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md) — registro de implementación y pendientes.
3. [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md) — diseño técnico original; su navegación/nomenclatura queda supersedida por este README, pero sus contratos de publicación siguen vigentes.
4. [CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md](./CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md) — texto literal de todas las plantillas por defecto del bot (universales, citas y reuniones) y de dónde salen en el código.
5. [DEFINICION_OPERATIVA_SQL_v2.0.md](./DEFINICION_OPERATIVA_SQL_v2.0.md) — **definición oficial vigente** de SQL/interesado (reemplaza desde el 2026-08-25 a `PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`). El registro técnico de implementación (qué está hecho, con qué alcance reducido y por qué) queda en [PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](./PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md); el borrador inicial en [PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md](./PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md) (superado) y el criterio previo al 2026-08-24 en [BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md](./BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md).
6. [SL-PMO-015](../business/SL-PMO-015_Definicion_y_Clasificacion_de_SQL_Vision_de_Producto_v1.0.md) — visión de producto de más largo plazo sobre cómo debería configurarse, clasificarse y visualizarse un SQL (más allá de este ajuste puntual de plantillas).
7. Documentos históricos de Onboarding Break en [`docs/onboarding-break/`](../onboarding-break/README.md).
