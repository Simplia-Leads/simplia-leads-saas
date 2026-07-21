**SimpliaLeads SaaS**

**Documento de Costos Estimados por Cliente\
y Validacion Tecnica**

Version final para equipo tecnico

|**Campo**|**Detalle**|
| :- | :- |
|Proyecto|SimpliaLeads SaaS|
|Proposito|Validar costos fijos de plataforma, costos marginales por cliente y costos variables por uso.|
|Planes considerados|Starter desde $149, Growth $499, Scale $999, Enterprise custom.|
|Supuesto clave|Chatwoot incremental fijo: $19 por cliente activo.|
|Comision de pagos|5% del cargo cobrado.|


# **1. Objetivo del documento**
Este documento estima los costos tecnicos y operativos de SimpliaLeads SaaS bajo tres escenarios: Light, Realista y Caro. Su objetivo es que el equipo tecnico valide cada supuesto, corrija los valores y confirme que el modelo de pricing puede sostener la operacion real de la plataforma.

- Confirmar cuanto cuesta mantener la plataforma activa.
- Confirmar cuanto cuesta agregar un cliente adicional.
- Separar costos fijos, marginales por cliente y variables por uso.
- Validar herramientas y ambientes de desarrollo, staging y produccion.
- Corregir supuestos antes de cerrar pricing definitivo y break-even.
# **2. Pricing comercial base**

|**Plan**|**Precio mensual base**|**Uso esperado**|
| :- | :- | :- |
|Starter|Desde $149|Cliente pequeno / bajo volumen|
|Growth|$499|Cliente principal / operacion normal|
|Scale|$999|Cliente grande / mayor volumen|
|Enterprise|Custom|Alto volumen, integraciones o SLA especial|

|**Concepto**|**Supuesto**|
| :- | :- |
|Comision boton de pagos|5% del cobro|
|Cobro base|Al inicio del mes|
|Sobrecargos|Al final del mes|
|Alertas de uso|70%, 90% y 100%|
|IVA|Validar si el precio se presenta con o sin IVA|
|Chatwoot incremental|$19 por cliente activo|

# **3. Stack tecnico considerado**

|**Capa**|**Plataforma / herramienta**|**Uso dentro de SimpliaLeads**|
| :- | :- | :- |
|Frontend SaaS|App web propia|Login, onboarding, dashboard cliente|
|Backend / API|Backend propio|Logica de negocio, multi-tenant, usuarios, planes y limites|
|Base de datos|Supabase / Postgres|Clientes, leads, mensajes, auditoria y configuracion|
|Automatizacion|n8n|Flujos, webhooks, integraciones, alertas y procesos internos|
|Inbox / CRM conversacional|Chatwoot|Bandeja de atencion, conversaciones, agentes y cuentas|
|WhatsApp|Meta WhatsApp Business Platform|Canal principal de conversacion con leads|
|IA / LLM|OpenAI / Claude / proveedor LLM|Clasificacion, scoring, respuestas, normalizacion y resumenes|
|Analytics / BI|Looker Studio / Metabase / dashboard propio|KPIs por cliente y plataforma|
|Storage|Supabase Storage / S3 / GCS|Archivos, logs exportables, evidencias y adjuntos|
|Monitoring|Sentry / logs cloud / uptime monitoring|Errores, fallos y alertas tecnicas|
|Hosting|Cloud Run / VPS / Render / Railway / AWS / GCP|Backend, workers y servicios internos|
|Seguridad / DNS|Cloudflare|DNS, SSL, WAF basico y reglas de seguridad|
|Email transaccional|Resend / SendGrid / SMTP|Invitaciones, alertas y recuperacion de contrasena|
|Pagos|Boton de pagos / gateway local|Cobro mensual y sobrecargos|
|Repositorio / DevOps|GitHub|Codigo, ramas, deploys e issues|
|Backups|Supabase backup / snapshots / storage externo|Recuperacion de datos|
|Admin interno|Modulo propio|Rentabilidad, uso, SLA, clientes, soporte y alertas|

*Notas referenciales para validacion: Supabase Pro parte desde $25/mes por proyecto; n8n Cloud cobra principalmente por ejecuciones de workflows; Chatwoot se modela con $19 incremental por cliente activo; WhatsApp Business Platform cobra por mensaje entregado y depende de pais/categoria. Estos valores deben ser confirmados por el equipo tecnico con los proveedores vigentes.*
# **4. Ambientes tecnicos considerados**

|**Ambiente**|**Uso**|**Componentes incluidos**|
| :- | :- | :- |
|Desarrollo|Construir nuevas funciones sin afectar clientes reales.|Frontend dev, backend dev, DB dev con datos dummy, n8n dev, Chatwoot dev opcional, WhatsApp sandbox, API key IA limitada y logs basicos.|
|Staging / QA|Probar flujos antes de produccion.|Frontend staging, backend staging, DB staging, n8n staging, Chatwoot staging, numero de prueba, API key IA separada, logs y backups recomendados.|
|Produccion|Ambiente usado por clientes reales.|Frontend prod, backend prod, DB prod, n8n prod, Chatwoot prod, WhatsApp prod, IA prod, logs, backups, monitoring y seguridad obligatoria.|

# **5. Separacion correcta de costos**

|**Tipo de costo**|**Definicion**|**Incluye**|
| :- | :- | :- |
|Costo fijo de plataforma|Existe aunque no se agregue ningun cliente nuevo.|Frontend, backend, base de datos, n8n, Chatwoot, monitoring, logs, backups, storage base, email base, Cloudflare, dashboard BI, admin interno, CI/CD, soporte tecnico base y mantenimiento preventivo.|
|Costo marginal por cliente adicional|Aparece o aumenta al agregar un cliente nuevo.|WhatsApp, IA/LLM, DB/storage incremental, n8n incremental, Chatwoot incremental, reporting, logs, email incremental, soporte, mantenimiento, customer success y comision de pagos.|
|Costo variable por uso|Crece segun el consumo real del cliente.|Leads procesados, mensajes de WhatsApp, categoria de mensajes, tokens, ejecuciones n8n, archivos, logs, reportes, cambios solicitados y horas de soporte.|

# **6. Escenario Light**
Escenario para operar un MVP eficiente, con pocos clientes, bajo volumen, infraestructura compartida y poco soporte humano.

|**Variable**|**Supuesto Light**|
| :- | :- |
|Clientes activos|1 a 5|
|Leads mensuales totales|500 a 1,500|
|Ambientes|Dev + staging basico + produccion|
|Automatizacion|Alta|
|Soporte tecnico|Bajo|
|Complejidad|Baja|
|Plan tipico|Starter|
|Precio tipico|$149|

## **6.1 Costo fijo mensual de plataforma - Light**

|**Categoria**|**Plataforma / herramienta**|**Costo mensual estimado**|
| :- | :- | :- |
|Frontend hosting|Vercel / Cloudflare Pages / similar|$0 - $20|
|Backend produccion|VPS / Render / Railway / Cloud Run basico|$20 - $60|
|Backend staging/dev|Instancias pequenas o compartidas|$10 - $30|
|Base de datos produccion|Supabase Pro minimo|$25 - $50|
|Base de datos dev/staging|Free o proyecto adicional|$0 - $20|
|n8n produccion|Self-hosted o cloud starter|$15 - $60|
|n8n dev/staging|Self-hosted mismo servidor o instancia pequena|$0 - $20|
|Chatwoot produccion|Costo base operativo|$20 - $80|
|Chatwoot dev/staging|Self-hosted o no separado|$0 - $20|
|Cloudflare / DNS / SSL|Cloudflare basico|$0 - $10|
|Logs / monitoring|Sentry free / basico|$0 - $30|
|Backups|Snapshots / storage basico|$5 - $20|
|Email transaccional|Resend / SendGrid basico|$0 - $20|
|Storage|Supabase / cloud storage|$0 - $10|
|GitHub / DevOps basico|GitHub free/team minimo|$0 - $10|
|Admin interno|Incluido en app propia|$0 - $20|
|Seguridad basica|Password policies, roles, backups|$0 - $20|

|**Concepto**|**Valor**|
| :- | :- |
|Costo fijo tecnico mensual estimado|$95 - $480|
|Rango razonable esperado|$150 - $300 / mes|

## **6.2 Costo marginal por cliente anadido - Light**

|**Categoria**|**Driver**|**Costo mensual por cliente**|
| :- | :- | :- |
|WhatsApp / Meta|Mensajes entregados / conversaciones|$5 - $25|
|IA / LLM|Tokens por lead y conversacion|$3 - $20|
|Supabase incremental|DB, storage, egress|$1 - $8|
|n8n incremental|Ejecuciones de workflows|$2 - $15|
|Chatwoot incremental|Cliente activo|$19|
|Reporting incremental|Dashboard + queries|$1 - $10|
|Logs incremental|Eventos / errores / trazas|$1 - $5|
|Email transaccional|Alertas y notificaciones|$0 - $5|
|Soporte operativo|1-2 horas mensuales|$20 - $60|
|Mantenimiento tecnico|Ajustes menores|$10 - $40|

|**Concepto**|**Valor**|
| :- | :- |
|Costo marginal sin comision|$62 - $207|
|Comision 5% sobre Starter $149|$7.45|
|Costo marginal total por cliente Starter|$69 - $214|

## **6.3 Lectura financiera - Light**

|**Concepto**|**Valor**|
| :- | :- |
|Precio Starter|$149|
|Costo marginal estimado objetivo|Idealmente menor a $90|
|Margen sano antes de plataforma|Minimo $50 - $60|
|Riesgo principal|Soporte humano y uso de WhatsApp/IA|

**Conclusion:** Starter solo funciona si esta muy limitado. No debe incluir soporte intensivo, integraciones, reportes personalizados ni cambios ilimitados.
# **7. Escenario Realista**
Escenario de operacion SaaS normal para clientes activos, con ambientes separados, monitoreo, backups, dashboard interno y soporte razonable.

|**Variable**|**Supuesto Realista**|
| :- | :- |
|Clientes activos|5 a 20|
|Leads mensuales totales|3,000 a 12,000|
|Ambientes|Dev + staging + produccion separados|
|Automatizacion|Alta, con soporte|
|Soporte tecnico|Medio|
|Complejidad|Media|
|Plan tipico|Growth|
|Precio tipico|$499|

## **7.1 Costo fijo mensual de plataforma - Realista**

|**Categoria**|**Plataforma / herramienta**|**Costo mensual estimado**|
| :- | :- | :- |
|Frontend produccion|Vercel / Cloudflare / similar|$20 - $50|
|Frontend dev/staging|Preview deployments / environments|$0 - $20|
|Backend produccion|Cloud Run / Render / Railway / VPS robusto|$80 - $250|
|Backend staging|Instancia separada|$20 - $80|
|Backend desarrollo|Instancia pequena|$10 - $40|
|Base de datos produccion|Supabase Pro + uso adicional|$50 - $150|
|Base de datos staging|Proyecto separado|$10 - $50|
|Base de datos desarrollo|Proyecto separado/free|$0 - $25|
|n8n produccion|Cloud Pro o self-hosted robusto|$60 - $200|
|n8n staging|Instancia separada|$20 - $60|
|n8n desarrollo|Instancia pequena|$0 - $30|
|Chatwoot produccion|Self-hosted robusto o cloud inicial|$80 - $250|
|Chatwoot staging/dev|Instancia pequena o compartida|$20 - $60|
|Cloudflare / DNS / SSL / WAF basico|Cloudflare|$5 - $25|
|Monitoring errores|Sentry Team / similar|$25 - $100|
|Uptime monitoring|Better Stack / UptimeRobot / similar|$0 - $30|
|Logs centralizados|Cloud logs / Sentry / Grafana|$20 - $100|
|Backups|DB snapshots + storage externo|$20 - $80|
|Storage archivos|Supabase / S3 / GCS|$10 - $50|
|Email transaccional|Resend / SendGrid|$10 - $40|
|Dashboard BI|Looker Studio / Metabase self-hosted|$0 - $80|
|Admin interno|Hosting + queries + mantenimiento|$20 - $100|
|GitHub / CI/CD|GitHub Team / Actions|$0 - $50|
|Seguridad basica|Secrets, roles, auditoria, backup testing|$20 - $100|

|**Concepto**|**Valor**|
| :- | :- |
|Costo fijo tecnico mensual estimado|$500 - $2,250|
|Rango razonable esperado|$800 - $1,500 / mes|

## **7.2 Costo marginal por cliente anadido - Realista**

|**Categoria**|**Driver**|**Costo mensual por cliente**|
| :- | :- | :- |
|WhatsApp / Meta|Mensajes entregados, plantillas, conversaciones|$20 - $80|
|IA / LLM|Clasificacion, respuesta, scoring, resumen|$15 - $60|
|Supabase incremental|DB, storage, egress, backups|$5 - $25|
|n8n incremental|Workflows por lead, retries, webhooks|$10 - $40|
|Chatwoot incremental|Cliente activo|$19|
|Reporting incremental|Dashboard, consultas, filtros|$5 - $25|
|Logs / monitoring incremental|Errores, trazas, eventos|$3 - $15|
|Email transaccional|Alertas y notificaciones|$1 - $10|
|Soporte operativo|2-4 horas mensuales|$50 - $150|
|Mantenimiento tecnico|Flujos, prompts, bugs menores|$30 - $100|
|Customer success / revision|Reporte mensual, seguimiento|$20 - $80|

|**Concepto**|**Valor**|
| :- | :- |
|Costo marginal sin comision|$178 - $604|
|Comision 5% sobre Growth $499|$24.95|
|Costo marginal total por cliente Growth|$203 - $629|

## **7.3 Lectura financiera - Realista**

|**Concepto**|**Valor**|
| :- | :- |
|Precio Growth|$499|
|Costo marginal objetivo|Idealmente $250 - $320|
|Margen bruto objetivo antes de plataforma|$180 - $250|
|Riesgo principal|Soporte, mantenimiento tecnico, WhatsApp e IA|

**Conclusion:** Growth debe ser el plan principal, pero necesita limites claros. Si un cliente Growth cuesta mas de $350 al mes, el margen empieza a deteriorarse. Si cuesta mas de $400 al mes, probablemente debe pasar a Scale o Enterprise.
# **8. Escenario Caro**
Escenario con clientes grandes, alto volumen, mas exigencia tecnica, mas soporte, mayor necesidad de estabilidad, monitoreo, backups y posible SLA.

|**Variable**|**Supuesto Caro**|
| :- | :- |
|Clientes activos|20 a 50+|
|Leads mensuales totales|15,000 a 60,000+|
|Ambientes|Dev + staging + produccion robustos|
|Automatizacion|Alta|
|Soporte tecnico|Medio-alto|
|Complejidad|Alta|
|Plan tipico|Scale / Enterprise|
|Precio tipico|$999+|

## **8.1 Costo fijo mensual de plataforma - Caro**

|**Categoria**|**Plataforma / herramienta**|**Costo mensual estimado**|
| :- | :- | :- |
|Frontend produccion|Vercel Pro / Cloudflare / similar|$50 - $150|
|Frontend dev/staging|Environments separados|$20 - $60|
|Backend produccion|Cloud Run / AWS / GCP autoscaling|$250 - $800|
|Backend staging|Instancia similar reducida|$80 - $250|
|Backend desarrollo|Instancia propia|$30 - $100|
|Workers / colas|Jobs, retries, procesamiento async|$80 - $300|
|Base de datos produccion|Supabase Pro escalado / Postgres dedicado|$150 - $600|
|Read replicas / performance|Si aplica|$50 - $300|
|Base de datos staging/dev|Proyectos separados|$30 - $120|
|n8n produccion|Cloud Business o self-hosted robusto|$200 - $800|
|n8n staging/dev|Instancias separadas|$50 - $200|
|Chatwoot produccion|Cloud Business o self-hosted robusto|$250 - $1,000|
|Chatwoot staging/dev|Instancia separada|$50 - $200|
|Cloudflare seguridad|WAF, reglas, rate limits|$20 - $250|
|Monitoring errores|Sentry Business / similar|$80 - $300|
|Logs centralizados|Logs, traces, retention|$100 - $500|
|Uptime / incident monitoring|Better Stack / PagerDuty basico|$20 - $150|
|Backups avanzados|Snapshots, retencion, restore testing|$80 - $300|
|Storage archivos|S3 / GCS / Supabase Storage|$50 - $250|
|Email transaccional|Mayor volumen|$30 - $150|
|Dashboard BI|Metabase robusto / Looker Studio / embedded|$50 - $300|
|Admin interno|Modulo financiero, SLA, rentabilidad|$100 - $400|
|GitHub / CI/CD|Actions, repos, seguridad|$25 - $150|
|Seguridad / compliance basico|Auditoria, secretos, accesos, permisos|$100 - $500|
|Soporte tecnico base plataforma|Revision semanal, mantenimiento, incidentes|$300 - $1,000|

|**Concepto**|**Valor**|
| :- | :- |
|Costo fijo tecnico mensual estimado|$2,255 - $9,680|
|Rango razonable esperado|$3,000 - $6,000 / mes|

## **8.2 Costo marginal por cliente anadido - Caro**

|**Categoria**|**Driver**|**Costo mensual por cliente**|
| :- | :- | :- |
|WhatsApp / Meta|Alto volumen de mensajes|$80 - $250|
|IA / LLM|Mas conversaciones, resumenes, clasificacion|$60 - $200|
|Supabase incremental|Mas registros, storage, backups|$20 - $80|
|n8n incremental|Mas ejecuciones, retries, errores|$30 - $120|
|Chatwoot incremental|Cliente activo|$19|
|Reporting incremental|Queries, dashboard, performance|$15 - $80|
|Logs / monitoring incremental|Mas eventos, trazas, retencion|$10 - $50|
|Email transaccional|Notificaciones, alertas, reportes|$5 - $25|
|Soporte operativo|4-8 horas mensuales|$120 - $350|
|Mantenimiento tecnico|Cambios, prompts, bugs, integraciones menores|$80 - $250|
|Customer success / cuenta|Reuniones, reportes, seguimiento|$50 - $200|
|Gestion de incidentes|Prorrateo por cliente exigente|$20 - $100|

|**Concepto**|**Valor**|
| :- | :- |
|Costo marginal sin comision|$509 - $1,724|
|Comision 5% sobre Scale $999|$49.95|
|Costo marginal total por cliente Scale|$559 - $1,774|

## **8.3 Lectura financiera - Caro**

|**Concepto**|**Valor**|
| :- | :- |
|Precio Scale|$999|
|Costo marginal objetivo|Idealmente menor a $550 - $650|
|Margen bruto objetivo antes de plataforma|$350 - $450|
|Riesgo principal|Cliente grande operado como servicio personalizado|

**Conclusion:** Scale de $999 solo funciona si el uso esta limitado. Si el cliente requiere alto volumen, integraciones, SLA, cambios frecuentes o soporte intensivo, debe pasar a Enterprise.
# **9. Resumen ejecutivo de costos**

|**Escenario**|**Costo fijo estimado**|**Rango razonable esperado**|
| :- | :- | :- |
|Light|$95 - $480|$150 - $300|
|Realista|$500 - $2,250|$800 - $1,500|
|Caro|$2,255 - $9,680|$3,000 - $6,000|

|**Escenario**|**Plan tipico**|**Precio mensual**|**Costo marginal estimado**|
| :- | :- | :- | :- |
|Light|Starter|$149|$69 - $214|
|Realista|Growth|$499|$203 - $629|
|Caro|Scale|$999|$559 - $1,774|

|**Escenario**|**Costo fijo plataforma**|**Costo marginal por cliente**|
| :- | :- | :- |
|Light|$225 / mes|$110 / cliente / mes|
|Realista|$1,150 / mes|$300 / cliente / mes|
|Caro|$4,500 / mes|$750 / cliente / mes|

# **10. Formulas de validacion**

|**Formula**|**Calculo**|
| :- | :- |
|Costo fijo mensual plataforma|Frontend prod/dev/staging + Backend prod/dev/staging + Base de datos prod/dev/staging + n8n prod/dev/staging + Chatwoot prod/dev/staging + Monitoring + Logs + Backups + Storage + Email transaccional + Cloudflare / seguridad + Dashboard BI + Admin interno + CI/CD + Soporte tecnico base|
|Costo marginal por cliente|WhatsApp por cliente + IA por cliente + DB/storage incremental + n8n incremental + Chatwoot incremental + reporting incremental + logs incremental + soporte humano + mantenimiento tecnico + customer success + comision de pago|
|Margen bruto por cliente|Precio mensual del plan - Costo marginal por cliente|
|Margen bruto porcentual|Margen bruto por cliente / Precio mensual del plan|
|Break-even de plataforma|Costo fijo mensual plataforma / Margen bruto por cliente|


SimpliaLeads SaaS - Documento de costos estimados para validacion tecnica
# **11. Checklist de validacion tecnica**
Los tecnicos deben completar la columna Estado con una de estas respuestas: Confirmado, Estimado, Incorrecto o Falta validar. La ultima columna debe incluir el valor corregido, comentario o evidencia tecnica.

|**Area**|**Pregunta de validacion**|**Valor actual asumido**|**Estado**|**Valor corregido / comentario**|
| :- | :- | :- | :- | :- |
|Arquitectura|La plataforma sera realmente multi-tenant?|Si|Pendiente||
|Arquitectura|Cada cliente tendra tenant separado o configuracion dentro de una misma base?|Multi-tenant compartido|Pendiente||
|Ambientes|Tendremos dev, staging y produccion separados?|Si|Pendiente||
|Frontend|Donde se hosteara el frontend?|Vercel / Cloudflare / similar|Pendiente||
|Backend|Donde se hosteara el backend?|Cloud Run / VPS / Render / Railway|Pendiente||
|Backend|Se necesitan workers o colas separadas?|Si en realista/caro|Pendiente||
|Supabase|Cuantos proyectos necesitamos?|Dev, staging, prod|Pendiente||
|Supabase|El plan Pro alcanza para produccion inicial?|Si, validar|Pendiente||
|Supabase|Cuanto pesa un lead completo con historial?|No definido|Pendiente||
|Supabase|Cuanto storage genera cada 1,000 leads?|No definido|Pendiente||
|n8n|n8n sera cloud o self-hosted?|Por definir|Pendiente||
|n8n|Cuantas ejecuciones genera un lead promedio?|No definido|Pendiente||
|n8n|Habra instancia dev, staging y prod?|Si|Pendiente||
|Chatwoot|Chatwoot cuesta $19 incremental por cliente?|$19|Pendiente||
|Chatwoot|Ese costo incluye inbox, agentes y volumen necesario?|Si, validar|Pendiente||
|Chatwoot|Se usara cloud o self-hosted?|Por definir|Pendiente||
|WhatsApp|Cual es el costo por mensaje entregado en Ecuador?|Variable|Pendiente||
|WhatsApp|Que categorias usaremos mas: marketing, utility, authentication o service?|Service / utility / marketing|Pendiente||
|WhatsApp|Cuantos mensajes promedio genera un lead?|No definido|Pendiente||
|IA|Que modelo se usara para respuesta?|Por definir|Pendiente||
|IA|Que modelo se usara para clasificacion/scoring?|Por definir|Pendiente||
|IA|Cuantos tokens consume un lead promedio?|No definido|Pendiente||
|IA|Cuanto cuesta una conversacion completa con IA?|No definido|Pendiente||
|Reporting|Looker, Metabase o dashboard propio?|Por definir|Pendiente||
|Reporting|El dashboard es estandar o personalizado por cliente?|Estandar|Pendiente||
|Logs|Que eventos se van a loggear por lead?|No definido|Pendiente||
|Monitoring|Usaremos Sentry, Grafana, Better Stack u otro?|Por definir|Pendiente||
|Backups|Cada cuanto se haran backups?|Diario en produccion|Pendiente||
|Backups|Cuanta retencion tendran los backups?|7-30 dias|Pendiente||
|Seguridad|Quien administra secretos, API keys y permisos?|Equipo tecnico|Pendiente||
|Seguridad|Hay separacion de permisos por cliente?|Si|Pendiente||
|Email|Que proveedor se usara para emails transaccionales?|Resend / SendGrid|Pendiente||
|Pagos|La comision del boton de pagos es exactamente 5%?|5%|Pendiente||
|Pagos|El 5% lo absorbe Simplia o se traslada al cliente?|Por definir|Pendiente||
|Soporte|Cuantas horas de soporte requiere un cliente Starter?|1-2 h/mes|Pendiente||
|Soporte|Cuantas horas de soporte requiere un cliente Growth?|2-4 h/mes|Pendiente||
|Soporte|Cuantas horas de soporte requiere un cliente Scale?|4-8 h/mes|Pendiente||
|Mantenimiento|Cuantos cambios mensuales estan incluidos por plan?|Por definir|Pendiente||
|Operacion|Que parte del onboarding sigue siendo manual?|Por definir|Pendiente||
|Operacion|Que parte del soporte sigue siendo manual?|Por definir|Pendiente||
|Finanzas|Podemos medir margen bruto por cliente desde el admin interno?|Debe existir|Pendiente||
|Finanzas|Podemos medir costo por lead procesado?|Debe existir|Pendiente||
|Finanzas|Podemos medir uso de WhatsApp, IA y n8n por cliente?|Debe existir|Pendiente||


SimpliaLeads SaaS - Documento de costos estimados para validacion tecnica
# **12. Variables criticas que deben medirse desde el MVP**

|**Metrica**|**Por que importa**|
| :- | :- |
|Costo por lead procesado|Define si el pricing por plan es rentable|
|Costo por conversacion WhatsApp|Principal costo variable del canal|
|Costo IA por lead|Controla consumo de tokens|
|Ejecuciones n8n por lead|Controla costo de automatizacion|
|Leads incluidos vs leads usados|Base para sobrecargos|
|Mensajes enviados por lead|Base para pricing WhatsApp|
|Horas de soporte por cliente|Principal riesgo oculto|
|Cambios solicitados por cliente|Evita operar como agencia|
|Incidentes tecnicos por cliente|Mide estabilidad y costo operativo|
|Margen bruto por cliente|KPI financiero central|
|Margen bruto por plan|Define pricing correcto|
|Costo fijo de plataforma|Define break-even|
|Costo marginal por cliente|Define escalabilidad|

# **13. Recomendacion final para tecnicos**
La validacion tecnica debe responder cinco preguntas principales:

- Cuanto cuesta mantener SimpliaLeads activo cada mes en produccion real?
- Cuanto cuesta agregar un cliente nuevo sin considerar soporte excesivo?
- Cuanto cuesta procesar un lead completo desde entrada hasta cierre del flujo?
- Cuales costos suben con volumen y deben tener sobrecargos?
- Que parte del sistema sigue siendo manual y puede destruir margen?

La rentabilidad de SimpliaLeads no depende solo del hosting. Depende principalmente de WhatsApp, IA, n8n, soporte humano, mantenimiento tecnico, nivel real de automatizacion y limites de uso por plan.

**Regla financiera clave:** Starter debe ser limitado, Growth debe ser el plan principal, Scale debe tener limites claros y Enterprise debe existir para cualquier cliente con alto volumen, integraciones o soporte intensivo.
SimpliaLeads SaaS - Documento de costos estimados para validacion tecnica
