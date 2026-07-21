SIMPLIALEADS | Documento técnico de implementación

**SIMPLIA**

CONTROL COMERCIAL

**Documento Técnico de Implementación**

**Módulo Interno de Facturación - MVP**

SimpliaLeads

|<p>**Definición técnica vigente**</p><p>El MVP contempla un solo perfil inicial por empresa: Gerencia. El módulo de facturación debe permitir visualizar plan, fecha de pago, consumo de SQLs, cargos extra estimados, solicitudes de cambio de plan, historial básico y cancelación de suscripción.</p>|
| :- |

Versión 1.0 | 07 de julio de 2026
# **Control del documento**

|**Campo**|**Detalle**|
| :- | :- |
|Producto|SimpliaLeads|
|Documento|Implementación técnica del módulo interno de facturación|
|Versión|1\.0|
|Fecha|07/07/2026|
|Perfil de usuario MVP|Gerencia|
|Alcance|Dashboard de facturación, uso de SQLs, cambios de plan, cancelación y administración interna básica|
|Fuera de alcance|Pasarela de pago automática, cobro con tarjeta, prorrateo automático, conciliación bancaria automática, dunning avanzado|
# **1. Resumen ejecutivo**
Este documento define la implementación técnica del módulo interno de facturación para el MVP de SimpliaLeads. El módulo estará disponible dentro del dashboard para el perfil Gerencia, que será el único perfil inicial por empresa.

El objetivo es que el cliente pueda controlar su suscripción, entender su consumo mensual de SQLs, anticipar cargos adicionales, solicitar cambios de plan y solicitar cancelación de suscripción. En esta versión, los cambios críticos se gestionan mediante solicitudes revisadas manualmente por el equipo de Simplia.
# **2. Objetivo del módulo**
Permitir que Gerencia visualice y gestione la relación comercial de su empresa con SimpliaLeads desde un panel claro, trazable y operativo.

- Ver plan actual, precio mensual y estado de cuenta.
- Ver próxima fecha de pago y ciclo de facturación vigente.
- Ver SQLs incluidos, usados, restantes y excedentes del mes.
- Ver cargos adicionales estimados por SQLs extra.
- Solicitar upgrade o downgrade de plan.
- Solicitar cancelación de suscripción.
- Revisar historial básico de pagos y facturas.
- Contactar soporte administrativo en caso de dudas.
# **3. Alcance MVP**

|**Incluido en MVP**|**Descripción**|
| :- | :- |
|Vista de suscripción|Plan actual, precio mensual, estado, método de pago y próxima fecha de pago.|
|Uso de SQLs|SQLs incluidos, usados, restantes y extra por ciclo de facturación.|
|Estimación de cobro|Desglose de plan base, SQLs extra y total estimado del próximo cobro.|
|Cambio de plan|Solicitud de upgrade o downgrade con revisión manual por Simplia.|
|Cancelación|Solicitud de cancelación con motivo obligatorio y fecha efectiva a confirmar.|
|Historial de pagos|Listado básico de periodos, montos, estados y documentos asociados.|
|Vista interna Simplia|Gestión manual de pagos, estados, cambios de plan y cancelaciones.|
# **4. Supuestos funcionales**
- Cada empresa tendrá inicialmente un solo perfil de acceso: Gerencia.
- La facturación se calcula por ciclos mensuales definidos por empresa.
- Los SQLs incluidos se reinician al inicio de cada ciclo de facturación.
- Los SQLs extra se estiman en tiempo real, pero se confirman al cierre del ciclo.
- Los pagos del MVP pueden seguir operando de forma manual mediante transferencia y validación interna.
- Los cambios de plan no se aplican automáticamente en MVP; se registran como solicitudes internas.
- La cancelación no elimina datos automáticamente y debe respetar saldos pendientes y cierre de ciclo.
# **5. Arquitectura funcional del módulo**
El módulo debe presentarse como una sección dentro del dashboard principal bajo el nombre Facturación. La pantalla debe estar orientada a lectura ejecutiva y a acciones administrativas de bajo riesgo.

|**Sección**|**Propósito**|**Prioridad**|
| :- | :- | :- |
|Resumen de suscripción|Mostrar plan, estado, próxima fecha de pago y método de pago.|Alta|
|Uso mensual de SQLs|Mostrar consumo actual, SQLs restantes y SQLs extra.|Crítica|
|Cargos adicionales estimados|Estimar el próximo cobro total y explicar el origen del cargo.|Crítica|
|Planes y cambios|Permitir solicitar cambio a plan mayor o menor.|Alta|
|Historial de pagos|Dar trazabilidad básica de facturas, pagos y estados.|Alta|
|Cancelación|Permitir solicitar cancelación con motivo obligatorio.|Alta|
|Soporte administrativo|Dar un canal claro para dudas de facturación.|Media|
# **6. Vista cliente: estructura de pantalla**
## **6.1 Header del módulo**
Título: Facturación

Subtítulo sugerido: Administra tu plan, pagos, consumo de SQLs y suscripción.

Acciones visibles: Descargar historial, Contactar soporte, Actualizar datos.
## **6.2 Bloque 1: Resumen de suscripción**

|**Card**|**Campos mínimos**|**Comportamiento**|
| :- | :- | :- |
|Plan actual|Nombre del plan, precio mensual, SQLs incluidos, costo por SQL adicional.|Debe mostrar badge de plan actual.|
|Próxima fecha de pago|Fecha, días restantes, periodo actual y estado de pago.|Debe actualizarse según ciclo vigente.|
|Estado de cuenta|Activo, pendiente, vencido, en revisión, suspendido o cancelado.|Debe usar color semántico.|
|Método de pago|Transferencia bancaria / pago manual / botón de pago próximamente.|En MVP el pago automático aparece como próximamente si aplica.|
## **6.3 Bloque 2: Uso mensual de SQLs**
Este bloque es obligatorio y debe explicar con claridad el consumo del cliente dentro del ciclo actual.

|**Elemento**|**Descripción**|
| :- | :- |
|SQLs incluidos|Cantidad de SQLs incluidos en el plan contratado.|
|SQLs usados|Cantidad de SQLs generados durante el ciclo vigente.|
|SQLs restantes|SQLs disponibles antes de generar cargos adicionales.|
|SQLs extra|SQLs que superan el límite incluido del plan.|
|Barra de progreso|Representa used\_sqls / included\_sqls con estados visuales.|
|Fecha de corte|Fecha en la que se cierra el ciclo actual y se calcula el cobro final.|
## **6.4 Estados visuales de consumo**

|**Uso del límite**|**Estado**|**Mensaje sugerido**|
| :- | :- | :- |
|0% - 70%|Normal|Tu consumo se encuentra dentro del plan.|
|71% - 90%|Atención|Estás cerca de consumir tus SQLs incluidos.|
|91% - 100%|Crítico|Estás por consumir todos tus SQLs incluidos.|
|Más de 100%|Excedido|Ya se están generando SQLs adicionales este mes.|
## **6.5 Bloque 3: Próximo cobro estimado**
El módulo debe mostrar un desglose claro del próximo cobro estimado para evitar reclamos al cierre del ciclo.

|**Campo**|**Cálculo / origen**|
| :- | :- |
|Plan base|monthly\_price del plan actual.|
|SQLs adicionales|max(0, used\_sqls - included\_sqls).|
|Cargo adicional estimado|extra\_sqls \* extra\_sql\_price.|
|Total estimado|monthly\_price + extra\_charge\_estimated.|
|Fecha de cobro|next\_payment\_date de la suscripción.|

|<p>**Disclaimer obligatorio**</p><p>Este valor es una estimación basada en tu consumo actual. El monto final se calculará al cierre de tu ciclo de facturación.</p>|
| :- |
## **6.6 Bloque 4: Cambiar plan**
El cambio de plan debe operar como solicitud en el MVP. Esto evita problemas de prorrateo, cambios a mitad de ciclo y downgrade oportunista después de haber consumido SQLs extra.

|**Acción**|**Regla MVP**|
| :- | :- |
|Upgrade|Se registra una solicitud de cambio a plan mayor. Simplia revisa y confirma manualmente.|
|Downgrade|Se registra una solicitud de cambio a plan menor. Por defecto aplica desde el próximo ciclo, sujeto a revisión.|
|Plan actual|Debe aparecer marcado y sin botón activo de cambio.|
|Solicitud pendiente|Debe mostrarse estado visible al cliente: pendiente, aprobada, rechazada o programada.|


## **6.7 Bloque 5: Historial de pagos**
El historial debe reducir soporte administrativo y permitir que Gerencia entienda qué se cobró, por qué se cobró y en qué estado está cada periodo.

|**Campo**|**Descripción**|
| :- | :- |
|Periodo|Ciclo facturado.|
|Fecha de emisión|Fecha en la que se generó el registro de cobro o factura.|
|Fecha de vencimiento|Fecha límite de pago.|
|Plan base|Monto del plan contratado.|
|Extras|Monto por SQLs adicionales.|
|Total|Monto total del periodo.|
|Estado|Pendiente, pagado, vencido, en revisión, suspendido o cancelado.|
|Documento|Factura, recibo o comprobante asociado.|
## **6.8 Bloque 6: Cancelar suscripción**
La cancelación debe existir, pero no debe ejecutarse de forma instantánea en el MVP. Debe registrarse como solicitud interna con motivo obligatorio.

|**Paso**|**Experiencia**|
| :- | :- |
|1\. Clic en cancelar|Se abre modal de confirmación.|
|2\. Motivo obligatorio|Cliente selecciona precio, bajo uso, pocos SQLs, problema técnico, cambio de proveedor u otro.|
|3\. Confirmación|Cliente acepta que la baja puede aplicar al final del ciclo y que saldos pendientes deben regularizarse.|
|4\. Solicitud enviada|Simplia revisa y confirma fecha efectiva de cancelación.|
# **7. Vista interna Simplia**
El MVP requiere una vista administrativa básica para que el equipo de Simplia pueda operar manualmente los procesos que no serán automatizados todavía.

|**Función interna**|**Descripción**|
| :- | :- |
|Listado de empresas|Ver empresa, plan actual, estado de cuenta, próximo pago y consumo de SQLs.|
|Gestión de pagos|Marcar pago como pendiente, en revisión, pagado, vencido o suspendido.|
|Carga de documentos|Subir factura, recibo o comprobante asociado a un periodo.|
|Cambio de plan|Aprobar, rechazar o programar solicitudes de upgrade/downgrade.|
|Cancelación|Aprobar, rechazar o completar solicitudes de baja.|
|Ajustes manuales|Corregir SQLs, cargos extra, fecha de corte o estado cuando sea necesario.|
|Notas internas|Registrar comentarios de revisión administrativa o comercial.|
# **8. Reglas de negocio**
## **8.1 SQLs**
- Los SQLs se cuentan por ciclo de facturación.
- Los SQLs incluidos se reinician al inicio de cada ciclo.
- Los SQLs extra se calculan únicamente después de superar el límite del plan.
- El cargo adicional se estima en tiempo real, pero se confirma al cierre del ciclo.
- La definición de SQL debe estar visible para el cliente desde el módulo.
## **8.2 Planes**
- El upgrade puede solicitarse durante el ciclo, pero requiere revisión interna en MVP.
- El downgrade debe aplicar desde el próximo ciclo, salvo aprobación manual distinta.
- No se debe permitir que un downgrade elimine cargos extra ya generados.
- Toda solicitud debe quedar auditada con fecha, usuario, plan actual, plan solicitado y estado.
## **8.3 Cancelación**
- La cancelación aplica por defecto al final del ciclo pagado.
- La cancelación no elimina datos automáticamente.
- Si existen pagos pendientes, la cuenta debe regularizarlos antes del cierre definitivo.
- Si existen SQLs extra generados, deben cobrarse al cierre del ciclo.
- Toda cancelación debe tener motivo registrado.
## **8.4 Pagos**
- En MVP, los pagos pueden mantenerse como pagos manuales por transferencia bancaria.
- Solo usuarios internos autorizados pueden marcar un periodo como pagado.
- El estado vencido puede generar alerta visible en el módulo.
- La suspensión automática queda fuera del MVP, pero el estado suspendido debe existir para control manual.
# **9. Fórmulas y cálculos**

|remaining\_sqls = max(0, included\_sqls - used\_sqls)<br>extra\_sqls = max(0, used\_sqls - included\_sqls)<br>extra\_charge\_estimated = extra\_sqls \* extra\_sql\_price<br>total\_estimated\_charge = monthly\_price + extra\_charge\_estimated<br>usage\_percentage = used\_sqls / included\_sqls|
| :- |

El sistema debe manejar el caso included\_sqls = 0 si en el futuro existieran planes personalizados o ilimitados. Para el MVP, se recomienda que todos los planes tengan un límite explícito de SQLs incluidos.
# **10. Modelo de datos recomendado**
## **10.1 Tabla: plans**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del plan.|
|name|text|Nombre del plan.|
|monthly\_price|numeric|Precio mensual base.|
|included\_sqls|integer|SQLs incluidos por ciclo.|
|extra\_sql\_price|numeric|Precio por SQL adicional.|
|is\_active|boolean|Indica si el plan está disponible.|
|created\_at|timestamp|Fecha de creación.|
## **10.2 Tabla: subscriptions**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador de la suscripción.|
|company\_id|uuid|Empresa asociada.|
|plan\_id|uuid|Plan vigente.|
|status|text|active / pending / overdue / suspended / cancelled.|
|billing\_cycle\_start|date|Inicio del ciclo vigente.|
|billing\_cycle\_end|date|Fin del ciclo vigente.|
|next\_payment\_date|date|Próxima fecha de pago.|
|cancelled\_at|timestamp|Fecha de solicitud o ejecución de cancelación.|
|cancellation\_effective\_date|date|Fecha efectiva de baja.|
## **10.3 Tabla: billing\_usage**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del registro de uso.|
|company\_id|uuid|Empresa asociada.|
|subscription\_id|uuid|Suscripción relacionada.|
|period\_start|date|Inicio del periodo.|
|period\_end|date|Fin del periodo.|
|included\_sqls|integer|SQLs incluidos en el periodo.|
|used\_sqls|integer|SQLs usados.|
|remaining\_sqls|integer|SQLs restantes.|
|extra\_sqls|integer|SQLs extra.|
|extra\_charge\_estimated|numeric|Monto adicional estimado.|
|total\_estimated\_charge|numeric|Cobro total estimado.|
|last\_calculated\_at|timestamp|Última actualización del cálculo.|
## **10.4 Tabla: billing\_records**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del registro de cobro.|
|company\_id|uuid|Empresa asociada.|
|subscription\_id|uuid|Suscripción asociada.|
|period\_label|text|Etiqueta del periodo, por ejemplo Jul 2026.|
|base\_amount|numeric|Monto del plan.|
|extra\_amount|numeric|Monto por SQLs extra.|
|total\_amount|numeric|Monto total.|
|due\_date|date|Fecha de vencimiento.|
|status|text|pending / paid / overdue / under\_review / cancelled.|
|invoice\_file\_url|text|URL de factura o documento.|
|payment\_proof\_url|text|URL de comprobante, si aplica.|
|paid\_at|timestamp|Fecha de pago aprobado.|
## **10.5 Tabla: plan\_change\_requests**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador de la solicitud.|
|company\_id|uuid|Empresa solicitante.|
|current\_plan\_id|uuid|Plan actual.|
|requested\_plan\_id|uuid|Plan solicitado.|
|change\_type|text|upgrade / downgrade.|
|status|text|pending / approved / rejected / scheduled.|
|requested\_at|timestamp|Fecha de solicitud.|
|effective\_date|date|Fecha de aplicación.|
|reviewed\_by|uuid|Usuario interno que revisó.|
|review\_comment|text|Comentario de revisión.|


## **10.6 Tabla: cancellation\_requests**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador de cancelación.|
|company\_id|uuid|Empresa asociada.|
|subscription\_id|uuid|Suscripción asociada.|
|reason|text|Motivo de cancelación.|
|details|text|Comentario adicional.|
|status|text|pending / approved / rejected / completed.|
|requested\_at|timestamp|Fecha de solicitud.|
|effective\_date|date|Fecha efectiva de baja.|
|reviewed\_by|uuid|Usuario interno que revisó.|
# **11. Endpoints sugeridos**

|**Método**|**Ruta**|**Uso**|
| :- | :- | :- |
|GET|/api/billing/summary|Resumen de plan, ciclo, consumo y cobro estimado para Gerencia.|
|GET|/api/billing/plans|Listado de planes disponibles para comparación.|
|GET|/api/billing/history|Historial de pagos/facturas de la empresa.|
|POST|/api/billing/plan-change-request|Crear solicitud de upgrade o downgrade.|
|POST|/api/billing/cancellation-request|Crear solicitud de cancelación.|
|GET|/api/admin/billing/companies|Vista interna de empresas y estados de facturación.|
|PATCH|/api/admin/billing/records/:id|Actualizar estado de un registro de pago.|
|PATCH|/api/admin/billing/plan-change-requests/:id|Aprobar, rechazar o programar cambio de plan.|
|PATCH|/api/admin/billing/cancellation-requests/:id|Gestionar solicitud de cancelación.|
# **12. Estados técnicos**

|**Entidad**|**Estado**|**Descripción**|
| :- | :- | :- |
|subscription|active|Suscripción activa y al día.|
|subscription|pending|Suscripción creada, pendiente de primer pago o revisión.|
|subscription|overdue|Fecha de pago vencida.|
|subscription|suspended|Cuenta suspendida manualmente por Simplia.|
|subscription|cancelled|Suscripción cancelada.|
|billing\_record|pending|Pago o factura pendiente.|
|billing\_record|under\_review|Comprobante o pago en revisión.|
|billing\_record|paid|Pago aprobado.|
|billing\_record|overdue|Pago vencido.|
|plan\_change\_request|scheduled|Cambio aprobado para una fecha futura.|
|cancellation\_request|completed|Cancelación ejecutada.|
# **13. Eventos recomendados**

|**Evento**|**Descripción**|
| :- | :- |
|billing\_viewed|Gerencia abrió el módulo de facturación.|
|usage\_limit\_70\_reached|La empresa alcanzó 70% de SQLs incluidos.|
|usage\_limit\_90\_reached|La empresa alcanzó 90% de SQLs incluidos.|
|usage\_limit\_100\_reached|La empresa consumió todos sus SQLs incluidos.|
|extra\_sql\_generated|Se generó un SQL adicional cobrable.|
|plan\_change\_requested|Cliente solicitó cambio de plan.|
|upgrade\_requested|Cliente solicitó plan mayor.|
|downgrade\_requested|Cliente solicitó plan menor.|
|subscription\_cancel\_requested|Cliente solicitó cancelación.|
|invoice\_viewed|Cliente abrió detalle de factura o registro.|
|payment\_status\_viewed|Cliente revisó estado de pago.|
# **14. Notificaciones MVP**
Las notificaciones pueden ser internas y/o por email en MVP. La prioridad es asegurar que Simplia se entere de solicitudes críticas y que el cliente reciba confirmación de recepción.

|**Trigger**|**Destinatario**|**Mensaje / Acción**|
| :- | :- | :- |
|Solicitud de cambio de plan|Equipo Simplia (mail)|Nueva solicitud de upgrade/downgrade pendiente de revisión.|
|Solicitud de cancelación|Equipo Simplia (mail)|Nueva solicitud de cancelación con motivo registrado.|
|Plan aprobado o rechazado|Cliente (mail)|Estado actualizado de la solicitud de cambio de plan.|
|Cancelación aprobada|Cliente (Mail)|Fecha efectiva de baja confirmada.|
|Uso superior a 80%|Cliente Mail|Alerta de proximidad al límite de SQLs incluidos.|
|SQLs extra generados|NO|Aviso de que se están generando cargos adicionales estimados.|
# **15. Seguridad y permisos**
- Solo el perfil Gerencia puede ver el módulo de facturación en el MVP.
- Solo usuarios internos autorizados de Simplia pueden cambiar estados de pago, aprobar solicitudes o cancelar suscripciones.
- El cliente no puede editar directamente el consumo de SQLs, precio del plan, fechas de ciclo ni estados de pago.
- Toda acción administrativa debe registrar usuario, fecha, estado anterior y estado nuevo.
- Los documentos de facturación deben almacenarse en una ruta segura asociada a company\_id y billing\_record\_id.
# **16. Copy UX mínimo**

|**Contexto**|**Texto sugerido**|
| :- | :- |
|Definición SQL|JUSTIN TIENE YA|
|Consumo normal|Tu consumo se encuentra dentro de los SQLs incluidos en tu plan.|
|Cerca del límite|Estás cerca de consumir todos los SQLs incluidos en tu plan.|
|Límite alcanzado|Has consumido todos tus SQLs incluidos. Los próximos SQLs generarán cargos adicionales.|
|Cargo estimado|Este valor es una estimación basada en tu consumo actual. El monto final se calculará al cierre del ciclo.|
|Cambio de plan|Tu solicitud fue enviada. Nuestro equipo revisará el cambio y te confirmará la fecha de aplicación.|
|Cancelación|Tu solicitud de cancelación fue enviada. Nuestro equipo confirmará la fecha efectiva de baja.|
# **17. Criterios de aceptación MVP**
1. Gerencia puede abrir el módulo de facturación desde el dashboard.
1. Gerencia puede ver el plan actual, precio mensual y estado de cuenta.
1. Gerencia puede ver la próxima fecha de pago y el ciclo vigente.
1. Gerencia puede ver SQLs incluidos, usados, restantes y extra.
1. El sistema calcula cargos adicionales estimados por SQLs extra.
1. El sistema muestra el próximo cobro estimado con desglose.
1. Gerencia puede solicitar upgrade de plan.
1. Gerencia puede solicitar downgrade de plan.
1. El downgrade no se aplica inmediatamente sin revisión interna.
1. Gerencia puede solicitar cancelación con motivo obligatorio.
1. Gerencia puede ver historial básico de pagos o facturas.
1. Simplia puede aprobar, rechazar o programar solicitudes desde una vista interna.
1. Simplia puede marcar pagos como pendientes, en revisión, pagados, vencidos o suspendidos.
1. Todas las acciones críticas quedan auditadas.
1. El cliente entiende cuándo y por qué se le cobraría más.


# **18. Fuera de alcance del MVP**
- Cobro automático con tarjeta.
- Pasarela de pago integrada.
- Prorrateo automático por cambios de plan a mitad de ciclo.
- Conciliación bancaria automática.
- Múltiples métodos de pago activos.
- Impuestos automáticos por país.
- Dunning avanzado y suspensión automática completa.
- Cupones, descuentos dinámicos, créditos o wallet.
- Múltiples usuarios de facturación por empresa.
# **19. Plan de implementación sugerido**

|**Fase**|**Entregables**|**Prioridad**|
| :- | :- | :- |
|Fase 1: Datos base|Crear tablas plans, subscriptions, billing\_usage y billing\_records. Cargar planes iniciales.|Crítica|
|Fase 2: Vista cliente|Construir pantalla de Facturación con resumen, uso SQLs, cobro estimado e historial.|Crítica|
|Fase 3: Solicitudes|Implementar solicitudes de cambio de plan y cancelación.|Alta|
|Fase 4: Vista interna|Permitir gestión manual de pagos, cambios de plan y cancelaciones.|Alta|
|Fase 5: Auditoría y eventos|Registrar eventos, cambios de estado y acciones administrativas.|Media|
|Fase 6: QA|Validar cálculos, estados, permisos, rutas y escenarios límite.|Crítica|
# **20. Definition of Done**
- El módulo de Facturación está visible para el perfil Gerencia.
- Los datos de suscripción, ciclo y consumo se cargan correctamente por empresa.
- El cálculo de SQLs restantes, SQLs extra y cargo estimado es correcto.
- Las solicitudes de cambio de plan se crean y pueden ser gestionadas internamente.
- Las solicitudes de cancelación se crean con motivo obligatorio y pueden ser gestionadas internamente.
- El historial de pagos muestra registros consistentes y estados claros.
- Las acciones administrativas quedan auditadas.
- No existen rutas que permitan al cliente modificar precios, consumos o estados de pago directamente.
- El módulo comunica claramente qué es un SQL, qué se está usando y qué podría cobrarse extra.


# **21. Decisiones pendientes**

|**Decisión**|**Impacto**|
| :- | :- |
|||
|||
|Política de gracia por pago vencido|Define cuándo alertar, suspender o escalar manualmente. (CONVERSAR CON GERENCIA)|
|Fecha de aplicación de upgrades|Puede ser inmediata o al siguiente ciclo según estrategia comercial.|
|Formato de factura o recibo|Define si se sube PDF manual, link externo o documento generado.|

MVP Facturación Interna | Uso gerencial | Confidencial
