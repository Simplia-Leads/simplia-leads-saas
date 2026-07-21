**SIMPLIALEADS**

Control Comercial

\


**Documento Técnico de Implementación**

Módulo Interno de Administración de Plataforma - Fase 2 MVP

\


|**Producto**|SimpliaLeads|
| :- | :- |
|**Tipo de documento**|Documento técnico formal de implementación|
|**Audiencia**|Dirección, producto, desarrollo, operaciones, soporte y finanzas|
|**Versión**|v1.0 - Fase 2 MVP|
|**Fecha**|Julio 2026|


# **1. Resumen ejecutivo**
Este documento define la implementación del módulo interno de administración de SimpliaLeads para la Fase 2 MVP. El módulo funcionará como backoffice operativo, financiero y administrativo de la plataforma. No será visible para clientes; su uso será exclusivo del equipo interno de Simplia.

|<p>**Principio de diseño**</p><p>El módulo interno debe permitir tomar decisiones sobre clientes, soporte, facturación, rentabilidad y salud SaaS desde una única consola operativa.</p>|
| :- |

- Centralizar administración de empresas, proyectos, planes, estados y responsables internos.
- Controlar la operación y el soporte con tickets, prioridades, SLA y métricas de cumplimiento.
- Medir rentabilidad por cliente, plan y SQL generado.
- Visualizar KPIs SaaS críticos: MRR, ARR, ARPA, churn, expansion MRR, NRR, gross margin, CAC, LTV y payback.
- Identificar clientes en riesgo, clientes no rentables y oportunidades de upgrade.
# **2. Alcance de implementación**

|**Incluido en Fase 2 MVP**|**Fuera de alcance para Fase 2**|
| :- | :- |
|Dashboard general interno con salud operativa y financiera.|Conciliación bancaria automática.|
|Administración de empresas, planes, proyectos y estados.|Revenue recognition contable avanzado.|
|Tabla de tickets con SLA y responsables.|Forecasting financiero avanzado y cohort analysis completo.|
|Vista financiera de MRR, pagos, extras y margen estimado.|Integración automática con plataformas de ads para CAC.|
|Rentabilidad por cliente con costos estimados.|Sistema BI externo o data warehouse completo.|
|Alertas operativas y financieras básicas.|Múltiples monedas, impuestos automáticos y facturación fiscal compleja.|

# **3. Arquitectura funcional del módulo interno**
La navegación interna se dividirá en cinco áreas principales:

|**Área**|**Objetivo operativo**|**Usuarios internos principales**|
| :- | :- | :- |
|Dashboard General|Mostrar salud completa de la plataforma en una vista ejecutiva.|Dirección, operaciones, finanzas|
|Administración|Gestionar empresas, proyectos, planes, estados, usuarios internos y configuración base.|Admin, operaciones, comercial|
|Operación y Soporte|Controlar tickets, SLA, fricción por cliente, escalamiento y resolución.|Soporte, operaciones, técnico|
|Finanzas y Rentabilidad|Medir revenue, pagos, costos, margen y rentabilidad por cuenta.|Finanzas, dirección|
|SaaS Metrics|Monitorear métricas SaaS críticas de crecimiento, retención y unit economics.|Dirección, finanzas, producto|

# **4. Dashboard General Interno**
La primera pantalla debe entregar una visión de control integral. Debe funcionar como centro de mando para saber qué está pasando con SimpliaLeads en tiempo real operativo y financiero.

|**KPI / Card**|**Definición**|**Uso esperado**|
| :- | :- | :- |
|Clientes activos|Empresas con suscripción activa y cuenta habilitada.|Medir base operativa real.|
|MRR total|Ingresos recurrentes mensuales activos.|Control de revenue base.|
|MRR neto estimado|MRR menos costos variables directos estimados.|Aproximación de margen operativo.|
|Clientes en onboarding|Empresas pagadas aún en configuración o alta.|Control de implementación.|
|Clientes en riesgo|Clientes con bajo uso, pagos vencidos, muchos tickets o cancelación solicitada.|Prevención de churn.|
|Tickets abiertos|Casos de soporte no resueltos.|Carga operativa.|
|SLA incumplidos|Tickets fuera de tiempo objetivo.|Calidad de soporte.|
|Pagos pendientes/vencidos|Montos pendientes o vencidos.|Control de caja.|
|SQLs generados|Volumen total de SQLs del mes.|Medir valor entregado y posible expansión.|
|Rentabilidad promedio por cliente|Margen estimado promedio por empresa.|Validar economía del producto.|

# **5. Administración**
La sección de Administración permitirá controlar el ciclo de vida de cada empresa y su configuración base. Debe ser la fuente interna de verdad sobre estado del cliente, plan, proyecto, responsables y permisos.
## **5.1 Lista de empresas**

|**Campo**|**Descripción**|
| :- | :- |
|Empresa|Nombre comercial de la cuenta.|
|Plan|Plan actualmente contratado.|
|Estado|Estado operativo/comercial de la empresa.|
|Proyecto activo|Proyecto principal asociado a la empresa.|
|Pago|Estado financiero: al día, pendiente, vencido, en revisión.|
|SQLs usados|Consumo del ciclo actual.|
|Tickets abiertos|Fricción de soporte pendiente.|
|Responsable interno|Persona de Simplia asignada a la cuenta.|
|Acción|Abrir perfil, editar estado, revisar facturación o tickets.|

## **5.2 Estados de empresa**

|**Estado técnico**|**Descripción funcional**|
| :- | :- |
|lead|Empresa interesada, todavía no cliente.|
|pending\_payment|Cuenta creada con pago inicial pendiente.|
|payment\_review|Comprobante subido y pendiente de revisión.|
|onboarding|Cliente pagado en proceso de configuración o alta.|
|active|Cliente operativo con acceso habilitado.|
|at\_risk|Cliente con riesgo por uso bajo, soporte excesivo, pago vencido o señal comercial negativa.|
|suspended|Cuenta limitada por incumplimiento o decisión interna.|
|cancelled|Suscripción cancelada.|
|churned|Cliente perdido y fuera de la base activa.|

## **5.3 Perfil interno de empresa**

|**Bloque**|**Información mínima**|
| :- | :- |
|General|Nombre, identificación/RUC, país, sector, contacto principal, teléfono, correo, fecha de alta y responsable interno.|
|Operativo|Proyecto activo, canal conectado, último login, última actividad, SQLs generados, reportes descargados y tickets abiertos.|
|Financiero|MRR, próxima fecha de pago, estado de pago, SQLs extra, cargo adicional estimado, margen bruto y rentabilidad estimada.|
|Riesgo|Alertas activas, tickets vencidos, bajo uso, pago vencido, cancelación solicitada o consumo alto de soporte.|

## **5.4 Roles y permisos internos**

|**Rol**|**Permisos principales**|
| :- | :- |
|Super Admin|Acceso total al módulo interno, configuración, usuarios, finanzas y datos críticos.|
|Admin Operativo|Empresas, proyectos, tickets, estados, configuración y seguimiento de implementación.|
|Soporte|Tickets, notas, estados, escalamiento, FAQs y seguimiento de resolución.|
|Finanzas|Facturación, pagos, planes, costos, rentabilidad y métricas financieras.|
|Comercial / Account Manager|Planes, upgrades, downgrades, cancelaciones, riesgo y relación con cliente.|
|Técnico|Bugs, logs, tickets escalados, estado técnico y resolución de incidentes.|

## **5.5 Administración de planes**

|**Campo**|**Descripción**|
| :- | :- |
|Nombre del plan|Ejemplo: Starter, Growth, Scale.|
|Precio mensual|Valor recurrente mensual del plan.|
|SQLs incluidos|Cantidad mensual incluida en el plan.|
|Precio por SQL extra|Valor unitario por SQL adicional.|
|Nivel de soporte|Soporte incluido según plan.|
|Clientes activos|Cantidad de empresas usando ese plan.|
|Estado|Activo o inactivo para nuevas contrataciones.|

# **6. Operación y Soporte**
La sección de Operación y Soporte debe permitir controlar fricción, tickets, escalamiento, carga operativa y cumplimiento de SLA. Es la evolución natural del soporte MVP por WhatsApp + tabla interna.
## **6.1 KPIs operativos y de SLA**

|**KPI**|**Definición**|**Objetivo**|
| :- | :- | :- |
|Tickets abiertos|Tickets no resueltos ni cerrados.|Medir carga actual.|
|Tickets nuevos hoy|Casos creados durante el día.|Control de demanda diaria.|
|Tickets vencidos SLA|Casos que superaron el tiempo objetivo.|Identificar incumplimientos.|
|Tiempo de primera respuesta|Tiempo desde creación hasta primera respuesta.|Medir velocidad de atención.|
|Tiempo de resolución|Tiempo desde creación hasta resolución.|Medir eficiencia.|
|% SLA cumplido|Tickets dentro de SLA / tickets totales.|Control de calidad.|
|Tickets por cliente|Cantidad de casos por empresa.|Detectar cuentas problemáticas.|
|Tickets por módulo|Casos agrupados por módulo del producto.|Detectar fricción de UX/producto.|
|Escalados técnico|Tickets que requieren revisión técnica.|Medir estabilidad.|
|FAQ/video creado|Tickets convertidos en contenido de ayuda.|Aprendizaje operativo.|

## **6.2 SLA recomendado**

|**Prioridad**|**Tipo de caso**|**Primera respuesta**|**Resolución objetivo**|
| :- | :- | :- | :- |
|P0|Plataforma caída, cliente bloqueado o sin acceso operativo.|2 h hábiles|Mismo día hábil|
|P1|Problema operativo importante o datos críticos afectados.|4 h hábiles|24 h hábiles|
|P2|Duda funcional, facturación normal o solicitud menor.|8 h hábiles|24-48 h hábiles|
|P3|Mejora, consulta general o solicitud futura.|24 h hábiles|48-72 h hábiles|

## **6.3 Tabla interna de tickets**

|**Campo**|**Descripción**|
| :- | :- |
|Ticket|Código visible: SUP-000123.|
|Empresa|Empresa asociada al caso.|
|Categoría|Uso, datos, facturación, pagos, técnico, configuración, plan o cancelación.|
|Prioridad|P0, P1, P2 o P3.|
|Estado|Nuevo, en revisión, esperando cliente, escalado técnico, escalado comercial, resuelto o cerrado.|
|SLA|Estado de cumplimiento: dentro, por vencer, vencido.|
|Responsable|Usuario interno asignado.|
|Fechas|Creación, primera respuesta, última actualización, resolución y cierre.|

## **6.4 Alertas operativas**
- Cliente con más de X tickets en 7 días.
- Cliente sin login en 7 días.
- Cliente sin reportes descargados o revisados.
- Ticket P0 o P1 sin responsable asignado.
- Ticket próximo a incumplir SLA.
- Cliente con pago vencido y tickets abiertos.
- Cliente que reporta el mismo problema más de una vez.
- Cliente con consumo de soporte superior a su margen estimado.
# **7. Finanzas y Rentabilidad**
La sección financiera debe medir no solo ingresos, sino rentabilidad real por cliente. El objetivo es saber qué empresas y planes aportan margen y cuáles consumen operación.
## **7.1 KPIs financieros principales**

|**KPI**|**Definición**|
| :- | :- |
|MRR|Ingresos recurrentes mensuales activos.|
|ARR|MRR multiplicado por 12.|
|ARPA|Revenue promedio por cuenta activa.|
|Revenue mensual total|MRR + SQLs extra + add-ons no recurrentes del mes.|
|SQL revenue|Ingresos generados por SQLs extra.|
|Pagos pendientes|Monto pendiente de cobro.|
|Pagos vencidos|Monto vencido por clientes.|
|Gross margin|Revenue menos costos variables directos.|
|Contribution margin|Revenue menos costos variables, soporte y operación directa.|
|Churn MRR|MRR perdido por cancelaciones.|
|Expansion MRR|MRR ganado por upgrades, extras o add-ons.|
|NRR|Retención neta de ingresos incluyendo expansión.|

## **7.2 Rentabilidad por cliente**

|**Campo**|**Descripción**|
| :- | :- |
|Revenue cliente|Precio mensual del plan + cargos por SQL extra + add-ons.|
|Costos variables|IA, WhatsApp/API, hosting, herramientas y procesamiento asociado al cliente.|
|Costo de soporte|Horas de soporte del cliente x costo hora interno.|
|Margen bruto|Revenue cliente - costos variables directos.|
|Margen contribución|Revenue cliente - costos variables - soporte - costos operativos asignados.|
|Rentabilidad %|Margen contribución / revenue cliente.|

## **7.3 Fórmulas financieras clave**

|**Métrica**|**Fórmula**|
| :- | :- |
|Revenue cliente|precio mensual del plan + SQLs extra + add-ons|
|Costos variables|costo IA + WhatsApp/API + hosting + herramientas + procesamiento|
|Costo soporte|horas soporte del cliente x costo hora interno|
|Margen bruto|revenue cliente - costos variables|
|Margen contribución|revenue cliente - costos variables - costo soporte - operación directa|
|Rentabilidad %|margen contribución / revenue cliente|
|Break-even clientes|costos fijos mensuales SimpliaLeads / margen contribución promedio por cliente|

## **7.4 Rentabilidad por SQL**

|**Métrica**|**Fórmula / lectura**|
| :- | :- |
|Revenue por SQL|Revenue total del cliente / SQLs generados.|
|Costo por SQL|Costos variables asociados / SQLs generados.|
|Margen por SQL|Revenue por SQL - costo por SQL.|
|Uso menor a 30%|Riesgo de churn o plan demasiado alto.|
|Uso 50-80%|Rango saludable.|
|Uso 80-100%|Posible upgrade.|
|Uso superior a 100%|Generación de revenue extra o necesidad de cambio de plan.|

# **8. SaaS Metrics**
La sección SaaS Metrics debe entregar una vista gerencial de crecimiento, retención, expansión y unit economics. Para la Fase 2 MVP, varias métricas pueden ser calculadas con inputs manuales mientras se consolidan integraciones automáticas.

|**Métrica**|**Fórmula**|**Lectura**|
| :- | :- | :- |
|MRR|Suma de ingresos recurrentes mensuales activos.|Base de revenue mensual.|
|ARR|MRR x 12.|Proyección anualizada.|
|ARPA|MRR / clientes activos.|Revenue promedio por cuenta.|
|Customer Churn|Clientes perdidos / clientes al inicio del periodo.|Pérdida de clientes.|
|Revenue Churn|MRR perdido / MRR inicial.|Pérdida de revenue.|
|Expansion MRR|Upgrades + add-ons + extras recurrentes.|Crecimiento dentro de cuentas.|
|Contraction MRR|Downgrades o reducción de add-ons.|Pérdida parcial de revenue.|
|NRR|(MRR inicial + expansion - contraction - churn) / MRR inicial.|Retención neta de ingresos.|
|GRR|(MRR inicial - contraction - churn) / MRR inicial.|Retención sin expansión.|
|CAC|Ventas + marketing / nuevos clientes.|Costo de adquisición.|
|Payback|CAC / margen bruto mensual por cliente.|Meses para recuperar CAC.|
|LTV|ARPA x gross margin % / churn mensual.|Valor esperado del cliente.|
|LTV:CAC|LTV / CAC.|Calidad de unit economics.|

|<p>**Objetivos de referencia**</p><p>NRR mayor a 100% indica expansión neta. LTV:CAC de 3x o más suele considerarse saludable. Payback menor a 6 meses es ideal; 6-12 meses puede ser aceptable en etapa temprana.</p>|
| :- |

# **9. Alertas internas**

|**Alerta**|**Condición sugerida**|**Acción esperada**|
| :- | :- | :- |
|Cliente no rentable|Margen contribución menor a 0.|Revisar soporte, precio, plan o continuidad.|
|Bajo uso|Menos de 30% de SQLs incluidos usados.|Activación, educación o revisión de valor.|
|Exceso de soporte|Más de X tickets/mes o costo soporte alto.|Account review y ajuste de proceso.|
|Candidato a upgrade|Más de 90% de SQLs usados.|Oferta de plan superior.|
|Riesgo de churn|Bajo uso + muchos tickets + sin reportes.|Intervención comercial.|
|Pago vencido|Fecha de pago superada.|Cobranza y seguimiento.|
|Revenue at risk|Cancelación solicitada o cuenta at\_risk.|Plan de retención.|
|Plan poco rentable|Margen promedio bajo por plan.|Revisar pricing o límites del plan.|

# **10. Modelo de datos mínimo**
El siguiente modelo es suficiente para implementar la Fase 2 MVP. Puede ampliarse en Fase 3 con integraciones financieras y BI avanzado.

|**Tabla**|**Campos mínimos**|
| :- | :- |
|internal\_users|id, name, email, role, status, created\_at|
|companies|id, name, status, plan\_id, owner\_internal\_id, created\_at, activated\_at, churned\_at|
|plans|id, name, monthly\_price, included\_sqls, extra\_sql\_price, support\_level, is\_active|
|projects|id, company\_id, name, status, channel\_status, created\_at, last\_activity\_at|
|subscriptions|id, company\_id, plan\_id, status, billing\_cycle\_start, billing\_cycle\_end, next\_payment\_date|
|billing\_usage|id, company\_id, used\_sqls, included\_sqls, extra\_sqls, estimated\_extra\_charge, period\_start, period\_end|
|support\_tickets|id, company\_id, category, priority, status, assigned\_to, sla\_due\_at, first\_response\_at, resolved\_at|
|company\_costs|id, company\_id, period, ai\_cost, whatsapp\_cost, hosting\_cost, tools\_cost, support\_hours, support\_cost, other\_costs, total\_cost|
|financial\_metrics\_monthly|id, period, mrr, arr, arpa, gross\_margin, churn\_mrr, expansion\_mrr, nrr, grr, cac, ltv, payback\_period|
|audit\_logs|id, actor\_id, entity\_type, entity\_id, action, before\_json, after\_json, created\_at|


# **11. Eventos y auditoría**

|**Evento**|**Descripción**|
| :- | :- |
|internal\_dashboard\_viewed|Usuario interno abrió el dashboard general.|
|company\_status\_updated|Cambio de estado de empresa.|
|plan\_updated|Plan editado o asignado a empresa.|
|ticket\_created|Ticket interno creado.|
|ticket\_sla\_breached|Ticket incumplió SLA.|
|ticket\_resolved|Ticket marcado como resuelto.|
|payment\_status\_updated|Estado de pago actualizado manualmente.|
|cost\_record\_updated|Costo de cliente actualizado.|
|risk\_alert\_created|Sistema creó alerta de riesgo.|
|churn\_marked|Cliente marcado como churned.|
|upgrade\_opportunity\_created|Cliente identificado como candidato a upgrade.|

|<p>**Auditoría obligatoria**</p><p>Toda edición manual de plan, estado de empresa, facturación, costos, tickets críticos o cancelación debe quedar registrada en audit\_logs con usuario, fecha y valores antes/después.</p>|
| :- |

# **12. Requisitos de seguridad y permisos**
- El módulo interno no debe ser accesible para clientes.
- El acceso debe controlarse por rol interno y permisos explícitos.
- Finanzas sensibles, costos y rentabilidad deben estar restringidos a Super Admin y Finanzas.
- Los cambios de plan, estado de pago, suspensión y cancelación deben requerir permisos elevados.
- Toda acción crítica debe registrarse en auditoría.
- Debe existir protección contra acceso directo por URL a rutas internas no autorizadas.
- La información personal de contactos debe mostrarse solo a roles que la necesiten para operar.
# **13. Flujos internos principales**
## **13.1 Revisión diaria de operación**
1\.  Operaciones abre Dashboard General Interno.

2\.  Revisa tickets abiertos, SLA incumplidos y clientes en riesgo.

3\.  Filtra tickets P0/P1 y asigna responsables.

4\.  Revisa empresas con pagos vencidos o bajo uso.

5\.  Actualiza estados y registra acciones en notas internas.
## **13.2 Revisión semanal financiera**
1\.  Finanzas abre Finanzas y Rentabilidad.

2\.  Revisa MRR, pagos pendientes, pagos vencidos y SQL revenue.

3\.  Revisa rentabilidad por cliente y clientes con margen negativo.

4\.  Valida oportunidades de upgrade por exceso de SQLs.

5\.  Exporta o reporta métricas para dirección.
## **13.3 Revisión mensual SaaS**
1\.  Dirección abre SaaS Metrics.

2\.  Revisa MRR, ARR, ARPA, churn, expansion MRR, NRR, gross margin y payback.

3\.  Identifica cambios de pricing, planes poco rentables y clientes con riesgo de churn.

4\.  Define acciones de retención, expansión o mejora de producto.
# **14. Plan de implementación Fase 2 MVP**

|**Fase**|**Entregables**|**Prioridad**|
| :- | :- | :- |
|Sprint 1: Base interna|Roles internos, rutas protegidas, lista de empresas, perfil de empresa, estados y audit\_logs.|Crítica|
|Sprint 2: Operación y soporte|Tabla de tickets, estados, prioridades, SLA, responsables, filtros y alertas básicas.|Crítica|
|Sprint 3: Finanzas base|Planes, suscripciones, uso de SQLs, pagos, revenue por cliente y pagos pendientes/vencidos.|Alta|
|Sprint 4: Rentabilidad|Costos estimados por cliente, margen bruto, margen contribución y rentabilidad por empresa.|Alta|
|Sprint 5: SaaS Metrics|MRR, ARR, ARPA, churn, expansion/contraction MRR, NRR, CAC manual, LTV y payback estimado.|Media/Alta|
|Sprint 6: Alertas y QA|Alertas de riesgo, cliente no rentable, exceso de soporte, bajo uso, candidato a upgrade y SLA vencido.|Media|

# **15. Criterios de aceptación**
1\.  El módulo interno solo es accesible para usuarios internos autorizados.

2\.  Existe una lista de empresas con estado, plan, pago, SQLs, tickets y responsable interno.

3\.  Cada empresa tiene perfil interno con información general, operativa, financiera y de riesgo.

4\.  Se pueden administrar planes con precio, SQLs incluidos y precio por SQL extra.

5\.  Existe tabla de tickets con estado, prioridad, responsable y SLA.

6\.  El sistema calcula tickets vencidos y porcentaje de SLA cumplido.

7\.  Finanzas puede ver MRR, ARR, ARPA, pagos pendientes y pagos vencidos.

8\.  El sistema muestra SQLs extra estimados y revenue adicional por SQLs.

9\.  Se puede registrar costo estimado por cliente y calcular margen estimado.

10\.  El sistema identifica clientes no rentables, en riesgo y candidatos a upgrade.

11\.  Existe una sección de SaaS Metrics con métricas críticas de crecimiento, retención y unit economics.

12\.  Toda acción crítica queda registrada en audit\_logs.

13\.  La información financiera sensible está restringida por permisos.
# **16. Definition of Done**

|**Elemento**|**Condición para considerarse listo**|
| :- | :- |
|Administración|Empresas, planes, proyectos, responsables y estados gestionables desde consola interna.|
|Operación|Tickets, prioridades, SLA y responsables visibles y operables.|
|Finanzas|Revenue, pagos, uso de SQLs, extras y margen estimado visibles.|
|SaaS Metrics|Métricas clave calculadas o ingresadas manualmente y visibles por periodo.|
|Alertas|Alertas básicas de riesgo, SLA, pago, bajo uso, soporte excesivo y rentabilidad.|
|Seguridad|Permisos por rol, rutas protegidas y auditoría de acciones críticas.|
|QA|Cálculos validados con casos de prueba y datos de ejemplo.|
|Documentación|Criterios funcionales, estados, fórmulas y flujos documentados para desarrollo y operación.|

# **17. Recomendación final**
El módulo interno de administración debe convertirse en el centro de mando de SimpliaLeads. La prioridad no es tener visualizaciones complejas, sino contar con una fuente de verdad para operar clientes, cumplir SLA, controlar pagos, entender rentabilidad y tomar decisiones SaaS.

|<p>**Métrica más importante por cliente**</p><p>Rentabilidad por empresa = revenue mensual - costos variables - costo de soporte. Esta métrica permite identificar qué clientes hacen crecer SimpliaLeads y cuáles consumen operación sin aportar margen.</p>|
| :- |

SimpliaLeads - Documento técnico interno - Fase 2 MVP
