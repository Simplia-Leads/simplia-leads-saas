# Ajustes y Asistente de Ventas

Paquete documental canónico de la configuración del cliente. Desde el 5 de agosto de 2026, **Ajustes** y **Asistente de Ventas** son módulos de navegación separados.

**Fecha de corte:** 29 de diciembre de 2026

**Estado general:** en producción, salvo los módulos de cada sección (2026-12-28), que están en el entorno de pruebas hasta «a producción»

**Rutas cliente:** `/ajustes/*` y `/asistente-de-ventas`

## Navegación vigente

| Módulo | Ruta | Visibilidad |
|---|---|---|
| Cuenta | `/ajustes/cuenta` | Todos los roles operativos |
| Actividad | `/ajustes/actividad` | Todos los roles; cada uno ve lo que le entrega la RLS (§«Módulos de cada sección») |
| Notificaciones | `/ajustes/notificaciones` | `company_owner` y `company_admin` |
| Elegir plan | `/ajustes/elegir-plan` | Administradores durante trial, pago pendiente o revisión |
| Facturación | `/ajustes/facturacion` | Administradores de negocios pagados; disponible durante suspensión/cancelación |
| Equipo | `/ajustes/equipo` | Administradores de negocios pagados |
| Asistente de Ventas | `/asistente-de-ventas` | Administradores; disponibilidad abierta en trial y configuración avanzada bloqueada |

`/ajustes` abre Cuenta por defecto, salvo `payment_due`/`payment_review` (Elegir plan) y suspensión/cancelación (Facturación). `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot` se conservan como redirects con query string y hash.

## Módulos de cada sección (2026-12-28)

Pedido del dueño: cada sección muestra un tema a la vez, con pestañas arriba, igual que «Configuración del asistente».

- **Piezas:** `SectionModules` y `SectionModuleContent` (`src/shared/ui/navigation/SectionModules.tsx`).
- **El módulo abierto vive en la dirección**, `?modulo=<id>` (`useModuleParam`). Recargar o compartir el enlace abre el mismo, y un valor viejo o inventado abre el primero. La regla pura es `resolveModuleId` (`src/shared/navigation/moduleParam.ts`).
- **Las listas de módulos** están en `src/features/settings/model/settingsModules.ts`.

| Sección | Módulos (`?modulo=`) | Qué cambia |
|---|---|---|
| Cuenta | `perfil`, `negocio`, `contrasena`, `correo` | «Negocio» solo para quien administra el negocio. |
| Actividad | `todo`, `leads`, `equipo`, `asistente`, `canales`, `campanas`, `facturacion` | Un módulo por tema, 20 filas por página contra el servidor. Detalle en [AUDITORIA_ACCIONES_NEGOCIO.md](../admin/AUDITORIA_ACCIONES_NEGOCIO.md) §«Temas de Actividad». |
| Notificaciones | `avisos`, `recordatorio`, `aviso-asesor`, `reportes` | Cada tema se guarda por separado, como antes. |
| Facturación | `plan` («Plan y consumo»), `pagos`, `facturas`, `datos` («Datos de facturación») | Abre en «Pagos» cuando hay algo que pagar (ver abajo). |
| Equipo | `miembros`, `invitar`, `grupos` | «Invitar» muestra cuántas invitaciones siguen pendientes. |

**Reglas:**

- **Los módulos quedan montados y solo se ocultan** (`forceMount`), así que cambiar de pestaña no pierde lo escrito sin guardar. Por lo mismo, el regreso de PayPhone, que confirma el pago al cargar Facturación, corre aunque el módulo abierto sea otro.
- **Lo que tiene que verse siempre va arriba de los módulos:**
  - en Facturación, la confirmación de un pago con tarjeta y el resumen de lo pendiente;
  - en Equipo, el resultado de cada acción.
- **Facturación abre en «Pagos»** (`billingPreferredModule`) cuando:
  - hay saldo pendiente;
  - hay un cobro por pagar o en revisión;
  - la suscripción está `past_due` o `suspended`;
  - o se vuelve de PayPhone (`isPaymentReturnSearch`).

  Si no, abre en «Plan y consumo». Un `?modulo=` en la dirección siempre gana.
- **Botones que cambian de módulo:** la pestaña «Pagos» lleva el número de cosas por pagar. «Ir a pagar» del resumen cambia a «Pagos», porque un ancla `#pagos` no sirve con el módulo oculto. En Equipo, «crea su grupo en Grupos» cambia a «Grupos».
- **Los avisos de la app y los correos de cobro abren el módulo de lo que dicen:**

  | Módulo | Quién lleva ahí |
  |---|---|
  | `?modulo=pagos` | El aviso de pago pendiente, la pantalla de suspensión y los correos COB-01 a COB-13 y COB-15 |
  | `?modulo=plan` | El aviso de consumo y los correos CON-01 a CON-04 |
  | `?modulo=facturas` | El correo del comprobante disponible (COB-14) |

  Los enlaces de los correos están en `_shared/billing-emails.ts` y, para el catálogo, en `scripts/docs_generation/email_catalog_source.mjs`. `tests/features/settingsModules.test.mjs` comprueba que cada `?modulo=` existe.
- La pestaña del navegador dice «Ajustes · Actividad» en Actividad.

## Asistente de Ventas

La funcionalidad histórica “Ajustes → Bot” se movió a `src/features/sales-assistant/` sin cambiar contratos de `onboarding-bre-api`, Vault o n8n. En la UX se usa “Asistente de Ventas/asistente”; se mantienen términos técnicos cuando identifican una integración o credencial: BotFather, bot de Telegram, token del bot, nombres de APIs/esquemas y `Simplia Leads - Bot`.

El módulo conserva dos decisiones distintas:

- **Disponibilidad del asistente:** kill switch y horario, efecto inmediato, disponible también en trial.
- **Configuración del asistente:** comportamiento, FAQs, plantillas, datos, sedes, agenda, versiones, publicación y rollback; bloqueada en trial según SL-PMO-011. «Filtros» ya no es una pestaña (2026-12-28, ver [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md)).

## Fuente de verdad

1. Código, pruebas y configuración productiva.
2. [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md) — registro de implementación y pendientes.
3. [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](./PLAN_MODULO_AJUSTES_SETTINGS_BOT.md) — diseño técnico original; su navegación/nomenclatura queda supersedida por este README, pero sus contratos de publicación siguen vigentes.
4. [CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md](./CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md) — texto literal de todas las plantillas por defecto del bot (universales, citas y reuniones) y de dónde salen en el código.
5. [DEFINICION_OPERATIVA_SQL_v3.0.md](./DEFINICION_OPERATIVA_SQL_v3.0.md) — **definición oficial vigente** de SQL/interesado (reemplaza desde el 2026-08-25 a `PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`). El registro técnico de implementación (qué está hecho, con qué alcance reducido y por qué) queda en [PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](./PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md); el borrador inicial en [PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md](./PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md) (superado) y el criterio previo al 2026-08-24 en [BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md](./BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md).
6. [SL-PMO-015](../business/SL-PMO-015_Definicion_y_Clasificacion_de_SQL_Vision_de_Producto_v1.0.md) — visión de producto de más largo plazo sobre cómo debería configurarse, clasificarse y visualizarse un SQL (más allá de este ajuste puntual de plantillas).
7. Documentos históricos de Onboarding Break en [`docs/onboarding-break/`](../onboarding-break/README.md).
