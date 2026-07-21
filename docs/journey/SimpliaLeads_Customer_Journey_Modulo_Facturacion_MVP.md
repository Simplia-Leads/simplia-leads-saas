SimpliaLeads | Customer Journey - Facturacion MVP

**SIMPLIA**

**CONTROL COMERCIAL**

**Customer Journey MVP\
Modulo de Facturacion**

**(Lo llamamos ajustes??) y adentro dice facturación??)**

Experiencia de Gerencia dentro del proceso de facturacion, consumo de SQLs, cambio de plan y cancelacion de suscripcion

|<p>**Version del documento**</p><p>Version 1.0 - MVP. Alcance: una empresa cuenta con un perfil inicial unico de Gerencia. Los pagos, cambios de plan y cancelaciones se gestionan con revision manual por parte de Simplia.</p>|
| :- |

|**Campo**|**Detalle**|
| :- | :- |
|Producto|SimpliaLeads|
|Modulo|Facturacion dentro del dashboard|
|Perfil inicial|Gerencia|
|Tipo de documento|Customer Journey tecnico-funcional|
|Objetivo|Definir la experiencia del cliente desde que revisa su facturacion hasta que entiende uso, cargos, cambios de plan, historial y cancelacion.|


# **1. Objetivo del Customer Journey**
Este documento define el customer journey MVP del modulo interno de Facturacion de SimpliaLeads. El flujo esta disenado para que el perfil de Gerencia pueda entender su suscripcion, revisar su consumo mensual de SQLs, anticipar cargos adicionales, solicitar cambios de plan y cancelar la suscripcion sin depender de explicaciones manuales constantes.

|<p>**Principio del MVP**</p><p>El modulo no automatiza cobros complejos ni cambios instantaneos. Su objetivo principal es dar transparencia al cliente y permitir que Simplia mantenga control manual sobre pagos, aprobaciones, cambios de plan y cancelaciones durante la primera version.</p>|
| :- |

# **2. Alcance funcional**

|**Incluido en MVP**|**Fuera de alcance para MVP**|
| :- | :- |
|Ver plan actual, precio, SQLs incluidos y costo por SQL extra.|Cobro automatico con tarjeta o pasarela integrada.|
|Ver proxima fecha de pago y ciclo actual de facturacion.|Prorrateo automatico de upgrades o downgrades.|
|Ver SQLs usados, restantes y extra generados en el ciclo.|Conciliacion bancaria automatica.|
|Ver cargo adicional estimado y proximo cobro estimado.|Suspension automatica avanzada por mora.|
|Solicitar upgrade, downgrade o cancelacion.|Cupones, creditos, descuentos dinamicos o multiples monedas.|
|Consultar historial basico de pagos/facturas.|Multiples perfiles de facturacion o aprobadores por empresa.|

# **3. Actores del proceso**

|**Actor**|**Rol dentro del journey**|**Permisos MVP**|
| :- | :- | :- |
|Gerencia del cliente|Usuario unico inicial por empresa. Consulta facturacion, uso, planes, cargos y solicita acciones.|Ver informacion, solicitar cambio de plan, solicitar cancelacion, contactar soporte.|
|Sistema SimpliaLeads|Calcula uso de SQLs, muestra estimaciones, estados y alertas.|No aprueba pagos ni cambios automaticamente en MVP.|
|Equipo interno Simplia|Valida pagos, gestiona solicitudes, actualiza estados y confirma cambios.|Aprobar/rechazar pagos, cambiar plan, marcar cancelacion, subir factura o comprobante.|

# **4. Journey general resumido**

|**Etapa**|**Objetivo del cliente**|**Resultado esperado**|
| :- | :- | :- |
|1\. Entrar a Facturacion|Ubicar informacion administrativa y de cobro.|Gerencia entiende donde revisar su plan y pagos.|
|2\. Revisar suscripcion|Confirmar plan actual, estado y proximo pago.|Cliente sabe cuanto paga y cuando paga.|
|3\. Revisar consumo de SQLs|Entender uso del mes y SQLs restantes.|Cliente sabe si esta dentro o fuera del plan.|
|4\. Revisar cargos estimados|Anticipar SQLs extra y proximo cobro.|Cliente evita sorpresas al cierre del ciclo.|
|5\. Cambiar plan|Solicitar upgrade o downgrade.|Simplia recibe solicitud y la gestiona manualmente.|
|6\. Revisar historial|Consultar facturas, pagos y estados.|Cliente tiene trazabilidad basica de cobros.|
|7\. Cancelar suscripcion|Solicitar baja con motivo y confirmacion.|Simplia revisa solicitud y confirma fecha efectiva.|

# **5. Customer Journey Map detallado**
La siguiente tabla resume la experiencia esperada del cliente de Gerencia dentro del modulo de Facturacion. Este mapa conecta la necesidad del cliente, la interfaz, la respuesta del sistema y el back office interno de Simplia.

|**Etapa**|**Necesidad**|**Accion cliente**|**Touchpoint**|**Sistema**|**Back office**|**Friccion / mitigacion**|
| :- | :- | :- | :- | :- | :- | :- |
|Descubrimiento del modulo|Quiere revisar su estado administrativo.|Abre dashboard y entra a Facturacion.|Header de Facturacion, cards de plan, proximo pago y estado.|Muestra datos actuales de suscripcion.|Sin accion interna.|Duda: no saber que revisar primero. Mitigacion: cards claras arriba.|
|Comprension de suscripcion|Quiere saber que plan tiene y cuanto paga.|Lee plan actual, precio mensual, SQLs incluidos y tarifa extra.|Card Plan actual.|Consulta tabla subscriptions y plans.|Mantener planes actualizados.|Riesgo: tarifa desactualizada. Mitigacion: fuente unica de planes.|
|Control de fecha de pago|Quiere saber cuando debe pagar.|Revisa proxima fecha de pago y ciclo actual.|Card Proximo pago y ciclo de facturacion.|Calcula dias restantes y estado.|Actualizar estados si hay pagos manuales.|Riesgo: confusion entre corte y pago. Mitigacion: mostrar ambas fechas.|
|Control de uso|Quiere saber cuantos SQLs le quedan.|Revisa usados, restantes y barra de progreso.|Bloque Uso mensual de SQLs.|Calcula used, remaining y extra SQLs.|Supervisar si hay inconsistencias.|Riesgo: discutir definicion de SQL. Mitigacion: mostrar definicion visible.|
|Anticipacion de extras|Quiere saber si pagara extra.|Revisa SQLs extra y cargo estimado.|Bloque Proximo cobro estimado.|Calcula extra\_sqls \* precio unitario.|Validar monto final al cierre.|Riesgo: cliente cree que estimado es factura final. Mitigacion: disclaimer visible.|
|Cambio de plan|Quiere subir o bajar plan.|Selecciona plan y envia solicitud.|Tabla comparativa y modal de confirmacion.|Crea plan\_change\_request.|Revisar y aprobar/rechazar solicitud.|Riesgo: downgrade abusivo. Mitigacion: downgrade aplica proximo ciclo.|
|Historial de pagos|Quiere confirmar pagos anteriores.|Consulta tabla de facturas/pagos.|Historial de pagos.|Lista billing\_records.|Subir facturas o marcar pagos.|Riesgo: falta de archivos. Mitigacion: permitir link/manual upload por Simplia.|
|Cancelacion|Quiere terminar servicio.|Solicita cancelacion y escribe motivo.|Modal de cancelacion.|Crea cancellation\_request.|Contactar cliente y confirmar baja.|Riesgo: cancelacion impulsiva. Mitigacion: solicitud manual y fecha efectiva.|


# **6. Etapas del journey en detalle**
## **6.1 Entrada al modulo de Facturacion & ADMINISTRACIOn**
Gerencia accede al dashboard y selecciona la seccion Facturacion para revisar su relacion comercial con SimpliaLeads.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- El modulo debe estar visible en la navegacion principal o dentro de Configuracion.<br>- El primer bloque debe mostrar plan, proximo pago, estado y metodo de pago.<br>- No debe requerir configuracion previa por parte del cliente.|
|Posibles fricciones|- Cliente no encuentra el modulo.<br>- Cliente confunde facturacion con reportes comerciales.|
|Mitigaciones MVP|- Usar titulo claro: Facturacion.<br>- Subtitulo: Administra tu plan, pagos, consumo de SQLs y suscripcion.|

## **6.2 Revision de suscripcion actual**
El cliente confirma que plan tiene contratado, cuanto paga y que incluye.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Mostrar nombre del plan, precio mensual, SQLs incluidos, costo por SQL adicional y estado.<br>- Mostrar estado como Activo, Pendiente, Vencido, Suspendido o Cancelado.<br>- El dato debe venir de subscriptions y plans.|
|Posibles fricciones|- Plan mostrado no coincide con lo vendido.<br>- Cliente no entiende que es un SQL incluido.|
|Mitigaciones MVP|- Definicion corta de SQL visible.<br>- Plan y pricing centralizados en una tabla unica.|

## **6.3 Revision de proxima fecha de pago**
Gerencia identifica cuando debe pagar y cual es el periodo que se esta midiendo.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Mostrar ciclo actual: inicio y fin.<br>- Mostrar proximo corte y proxima fecha de pago.<br>- Mostrar dias restantes para pago o corte.|
|Posibles fricciones|- Confusion entre fecha de corte y fecha de pago.<br>- Cliente cree que los SQLs se reinician el dia de pago, no el ciclo.|
|Mitigaciones MVP|- Separar visualmente ciclo, corte y pago.<br>- Agregar microcopy: Los SQLs se calculan por ciclo de facturacion.|

## **6.4 Revision de uso mensual de SQLs**
El cliente entiende cuantos SQLs ha consumido y cuantos le quedan antes de generar cargos adicionales.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Mostrar SQLs incluidos, usados, restantes y extra.<br>- Usar barra de progreso del consumo.<br>- Cambiar mensaje segun nivel de consumo: normal, atencion, critico, excedido.|
|Posibles fricciones|- Cliente cuestiona por que un lead cuenta como SQL.<br>- Datos de uso no actualizados en tiempo real.|
|Mitigaciones MVP|- Definicion de SQL y ultima actualizacion visible.<br>- Permitir contacto a soporte con contexto del periodo.|

## **6.5 Anticipacion de cargos adicionales**
El cliente ve si se le cobrara extra por exceder el numero de SQLs incluidos.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Mostrar SQLs extra generados.<br>- Mostrar precio por SQL adicional.<br>- Mostrar cargo adicional estimado.<br>- Mostrar proximo cobro estimado.|
|Posibles fricciones|- Cliente interpreta estimacion como factura final.<br>- Cliente reclama cargo extra al cierre.|
|Mitigaciones MVP|- Usar etiqueta Estimado hasta cierre de ciclo.<br>- Guardar historico de SQLs extra por periodo.|

## **6.6 Solicitud de cambio de plan**
El cliente solicita subir o bajar de plan segun su consumo o necesidad.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Mostrar tabla comparativa de planes.<br>- Permitir solicitar upgrade o downgrade.<br>- Confirmar consecuencias antes de enviar.<br>- Registrar solicitud pendiente.|
|Posibles fricciones|- Cliente espera cambio inmediato.<br>- Cliente intenta bajar de plan despues de exceder SQLs.|
|Mitigaciones MVP|- Mostrar que los cambios requieren revision.<br>- Downgrade aplica al siguiente ciclo.|

## **6.7 Revision de historial de pagos**
Gerencia revisa cobros anteriores, estados, facturas y comprobantes.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Tabla con periodo, vencimiento, monto base, extras, total, estado y accion.<br>- Permitir ver o descargar factura cuando exista.<br>- Mostrar pagos en revision si aplica.|
|Posibles fricciones|- Cliente no ve factura cargada.<br>- Estado de pago no se actualiza tras transferencia.|
|Mitigaciones MVP|- Back office debe tener proceso para subir factura y aprobar pago.<br>- Mostrar estado En revision cuando hay comprobante pendiente.|

## **6.8 Solicitud de cancelacion**
El cliente solicita terminar la suscripcion, dejando motivo y confirmacion.

|**Dimension**|**Detalle**|
| :- | :- |
|Requerimientos de experiencia|- Boton Solicitar cancelacion en seccion secundaria.<br>- Modal con motivo obligatorio.<br>- Checkbox de entendimiento.<br>- Crear cancellation\_request.|
|Posibles fricciones|- Cancelacion impulsiva o por duda basica.<br>- Cliente quiere baja inmediata con saldos pendientes.|
|Mitigaciones MVP|- Revision manual por Simplia.<br>- Mostrar fecha efectiva al final del ciclo pagado.|


# **7. Estados visibles para Gerencia**

|**Estado visible**|**Condicion tecnica**|**Mensaje recomendado**|**Accion disponible**|
| :- | :- | :- | :- |
|Activo|subscription.status = active y pagos al dia.|Tu cuenta esta activa y al dia.|Ver uso, cambiar plan, cancelar.|
|Por vencer|Pago proximo segun ventana definida por Simplia.|Tu proximo pago vence pronto.|Ver detalle o contactar facturacion.|
|Pendiente|Factura generada aun no pagada.|Tienes un pago pendiente.|Ver detalle o subir comprobante si aplica.|
|En revision|Comprobante recibido y pendiente de aprobacion.|Tu pago esta en revision por el equipo de Simplia.|Ver estado, contactar soporte.|
|Vencido|Fecha de pago superada sin pago aprobado.|Tu cuenta registra un pago vencido.|Regularizar pago o contactar soporte.|
|Suspendido|Cuenta limitada por mora o decision interna.|Tu cuenta se encuentra suspendida temporalmente.|Contactar facturacion.|
|Cancelacion solicitada|cancellation\_request.status = pending.|Tu solicitud de cancelacion esta en revision.|Ver solicitud o contactar soporte.|
|Cancelado|subscription.status = cancelled.|La suscripcion fue cancelada.|Contactar soporte si requiere reactivacion.|

# **8. Alertas y mensajes dentro del journey**

|**Momento**|**Trigger**|**Mensaje para cliente**|**Objetivo**|
| :- | :- | :- | :- |
|Consumo normal|0% a 70% de SQLs usados.|Tu uso esta dentro del plan contratado.|Tranquilidad.|
|Consumo alto|71% a 90% de SQLs usados.|Estas cerca de consumir tus SQLs incluidos del mes.|Prevenir sorpresa.|
|Consumo critico|91% a 100% de SQLs usados.|Estas por consumir todos tus SQLs incluidos.|Incentivar upgrade o control.|
|Consumo excedido|Mas del 100% de SQLs usados.|Los SQLs adicionales generaran cargos extra al cierre del ciclo.|Transparencia de cobro.|
|Cambio de plan pendiente|plan\_change\_request.status = pending.|Tu solicitud de cambio de plan esta en revision.|Alinear expectativa.|
|Downgrade programado|Solicitud aprobada con effective\_date futura.|El cambio a plan menor se aplicara desde el proximo ciclo.|Evitar confusion.|
|Cancelacion pendiente|cancellation\_request.status = pending.|Tu solicitud de cancelacion esta en revision.|Confirmar recepcion.|

# **9. Service Blueprint MVP**
El service blueprint muestra que parte del journey ve el cliente y que parte debe operar Simplia internamente para que la experiencia sea consistente.

|**Capa**|**Facturacion visible**|**Uso de SQLs**|**Cambio de plan**|**Cancelacion**|
| :- | :- | :- | :- | :- |
|Cliente|Revisa plan, pago y estado.|Consulta consumo y extras.|Solicita upgrade o downgrade.|Solicita cancelacion con motivo.|
|Frontstage sistema|Muestra cards, historial y estados.|Muestra barra, alertas y estimaciones.|Muestra planes y modal de confirmacion.|Muestra modal y estado pendiente.|
|Backstage sistema|Lee subscriptions, plans y billing\_records.|Calcula usage y extra\_charge\_estimated.|Crea plan\_change\_request.|Crea cancellation\_request.|
|Equipo Simplia|Registra pagos, sube facturas, ajusta estados.|Resuelve reclamos de uso si existen.|Aprueba/rechaza o programa cambio.|Contacta cliente y confirma baja.|
|Riesgo operativo|Estado desactualizado.|SQLs mal calculados.|Cambio aplicado incorrectamente.|Baja sin cobrar saldos.|


# **10. Datos que deben alimentar el journey**

|**Objeto de datos**|**Uso en el journey**|**Fuente recomendada**|
| :- | :- | :- |
|subscriptions|Plan actual, estado, ciclo, proxima fecha de pago y cancelacion.|Base de datos interna SimpliaLeads.|
|plans|Precio mensual, SQLs incluidos y costo por SQL extra.|Tabla central de planes.|
|billing\_usage|SQLs usados, restantes, extra y cargo estimado.|Calculo por ciclo de facturacion.|
|billing\_records|Historial de facturas, pagos, vencimientos y comprobantes.|Back office de facturacion.|
|plan\_change\_requests|Solicitudes de upgrade, downgrade y estado de revision.|Modulo de facturacion.|
|cancellation\_requests|Motivo, estado y fecha efectiva de cancelacion.|Modulo de facturacion.|


# **11. Reglas de experiencia por accion critica**

|**Accion**|**Regla MVP**|**Respuesta esperada del sistema**|
| :- | :- | :- |
|Ver proxima fecha de pago|Siempre visible en la primera fila del modulo.|Mostrar fecha, ciclo y dias restantes.|
|Ver SQLs restantes|Calculo por ciclo: incluidos - usados, minimo 0.|Mostrar restantes y barra de progreso.|
|Ver SQLs extra|max(0, usados - incluidos).|Mostrar numero de extra SQLs y monto estimado.|
|Solicitar upgrade|Crear solicitud pendiente de revision.|Mostrar confirmacion y estado pendiente.|
|Solicitar downgrade|Crear solicitud pendiente; aplicacion recomendada en siguiente ciclo.|Mostrar que no es inmediato.|
|Cancelar suscripcion|Crear solicitud con motivo obligatorio y revision manual.|Mostrar cancelacion solicitada y proximo contacto.|
|Ver historial|Mostrar registros del cliente por periodo.|Mostrar estado, total y documentos disponibles.|

# **12. FAQs del journey de Facturacion**

|**Pregunta del cliente**|**Respuesta recomendada**|
| :- | :- |
|Que significa SQL?|Un SQL es un lead que cumple los criterios comerciales configurados y es considerado apto para seguimiento o conversion.|
|Por que me quedan menos SQLs?|Porque los SQLs se descuentan durante el ciclo de facturacion actual a medida que se generan leads calificados.|
|Cuando se reinician mis SQLs?|Los SQLs se reinician al inicio de cada nuevo ciclo de facturacion.|
|Que pasa si supero mis SQLs incluidos?|Los SQLs adicionales generan un cargo extra segun la tarifa de tu plan.|
|El proximo cobro estimado es final?|No. Es una estimacion basada en el consumo actual. El monto final se confirma al cierre del ciclo.|
|Puedo cambiar de plan inmediatamente?|En MVP, los cambios de plan requieren revision manual por Simplia. Los downgrades normalmente aplican desde el proximo ciclo.|
|Que pasa si cancelo?|La solicitud queda en revision. La baja efectiva normalmente aplica al final del ciclo pagado, sujeto a saldos pendientes.|

# **13. Metricas de exito del journey**

|**Metrica**|**Objetivo MVP**|**Interpretacion**|
| :- | :- | :- |
|Clientes que abren Facturacion|80%+ de cuentas activas durante el primer mes.|Indica visibilidad y adopcion administrativa.|
|Tickets por duda de fecha de pago|Bajo y decreciente.|La fecha de pago y ciclo estan claros.|
|Tickets por cargos extra inesperados|Bajo y decreciente.|El bloque de uso y estimados esta funcionando.|
|Solicitudes de cambio de plan bien registradas|100%.|No se pierden upgrades/downgrades.|
|Cancelaciones con motivo registrado|100%.|Permite entender churn y recuperar clientes.|
|Historial de pagos consultable|100% de clientes activos con registros basicos.|Reduce soporte administrativo.|

# **14. Definition of Done del Customer Journey**
- Gerencia puede identificar su plan actual, estado de cuenta y proxima fecha de pago en menos de 30 segundos.
- Gerencia puede entender cuantos SQLs uso, cuantos le quedan y cuantos se cobraran extra dentro del mismo modulo.
- El sistema muestra un proximo cobro estimado con desglose entre plan base y SQLs adicionales.
- El modulo permite solicitar upgrade, downgrade y cancelacion sin aplicar cambios automaticos riesgosos en MVP.
- Simplia recibe solicitudes internas trazables y puede aprobar, rechazar o programar cambios manualmente.
- El historial basico de pagos y facturas es visible para el cliente.
- Los principales escenarios de friccion tienen mensajes claros, FAQs y estados visibles.
- El journey mantiene coherencia con la regla de producto: una empresa tiene un perfil inicial unico de Gerencia.
# **15. Resumen ejecutivo**

|<p>**Journey final**</p><p>Gerencia entra al modulo de Facturacion para entender su plan, fecha de pago, consumo de SQLs y cargos estimados. Si necesita cambiar de plan o cancelar, envia una solicitud que queda en revision manual por Simplia. El objetivo del MVP no es automatizar toda la facturacion, sino dar claridad al cliente y control operativo al equipo interno.</p>|
| :- |

Documento tecnico - Uso interno
