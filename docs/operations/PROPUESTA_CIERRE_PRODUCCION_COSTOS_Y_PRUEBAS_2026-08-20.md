# Propuesta de cierre de producción, pruebas pendientes y decisión de compras

**Sistema:** SimpliaLeads  
**Fecha de corte:** 20 de agosto de 2026  
**Versión:** 1.1  
**Audiencia:** Gerencia, responsable de producto y responsable técnico  
**Decisión de gerencia:** Comprar únicamente Supabase Pro; no contratar Compute Small ni PITR por ahora  
**Estado recomendado:** Aprobación condicionada con riesgo de recuperación aceptado; todavía no declarar el SaaS cerrado hasta completar la observación y restauración

## 1. Resumen ejecutivo

La estabilización principal de SimpliaLeads ya está implementada en el entorno productivo que actualmente contiene las cinco cuentas de prueba. El problema crítico de contaminación multiempresa por IDs numéricos repetidos de Chatwoot fue corregido con un modelo tenant-safe basado en `organization_id`. La sincronización completa, la reconciliación periódica, las etiquetas dinámicas, los dos modos de KPI y el tratamiento de borrados ya están desplegados.

La aplicación, sin embargo, todavía no debe declararse completamente cerrada. Quedan cuatro condiciones de salida críticas:

1. rotar todas las credenciales que fueron compartidas durante la intervención;
2. activar y comprobar el respaldo nocturno automático con credenciales dedicadas;
3. ejecutar una restauración integral en un proyecto aislado, no solo descargar y descifrar el paquete;
4. completar 72 horas continuas de observación sin diferencias entre organizaciones, sin fallos de backup y sin incidentes de seguridad.

La compra autorizada para esta primera salida es:

| Concepto | Precio de lista | Crédito aplicable | Costo mensual estimado |
|---|---:|---:|---:|
| Supabase Pro | USD 25 | El compute Micro queda cubierto por el crédito mensual incluido | USD 25 |
| Compute Small | No aprobado | — | USD 0 |
| PITR con 7 días | No aprobado | — | USD 0 |
| **Total autorizado** | **USD 25** | — | **USD 25/mes** |

Los valores son en dólares, antes de impuestos y consumos variables. No se recomienda comprar Team, Enterprise, IPv4 dedicado, dominio personalizado, Workers Paid ni otra ampliación para resolver esta estabilización. Al no contratar PITR, gerencia acepta que la recuperación administrada puede perder hasta casi 24 horas de cambios entre backups diarios; el respaldo externo nocturno reduce dependencia del proveedor, pero no ofrece restauración a nivel de minutos.

## 2. Qué ya está comprobado

### 2.1 Datos y aislamiento multiempresa

| Evidencia | Resultado actual |
|---|---|
| Cuenta QA 1 | 4 conversaciones en Chatwoot y 4 en el modelo nuevo |
| Cuenta QA 2 | 3 conversaciones en Chatwoot y 3 en el modelo nuevo |
| Cuenta QA 3 | 3 conversaciones en Chatwoot y 3 en el modelo nuevo |
| Cuenta QA 4 | 4 conversaciones en Chatwoot y 4 en el modelo nuevo |
| Cuenta QA 5 | 3 conversaciones en Chatwoot y 3 en el modelo nuevo |
| Fixtures históricos de la cuenta 4 | 12 conversaciones sintéticas aisladas; no cuentan en producción |
| Sincronizaciones más recientes | Cinco ejecuciones exitosas, completas y sin ausencias detectadas |
| Reconciliación | Se ejecuta cada cinco minutos |

El modelo nuevo usa claves compuestas por organización e ID de Chatwoot. Una conversación `1` de una organización ya no puede sobrescribir la conversación `1` de otra.

La última evidencia consultada para las cinco cuentas terminó entre las 23:00:02 y 23:00:08 UTC del 20 de agosto de 2026; todas reportaron `success`, `inventory_complete=true` y cero diferencias no explicadas. QA4 registró exactamente una tombstone esperada de la prueba sintética.

### 2.2 Borrados, tiempo real y KPIs

- La reconciliación completa recorre el inventario de Chatwoot sin limitarse a 72 horas.
- Una ausencia necesita dos recorridos completos exitosos, o un `404` confirmado, antes de borrar.
- El borrado controlado de prueba eliminó conversación, mensajes y PII operativa en 9 min 15 s, y dejó únicamente una tombstone mínima sin contenido personal.
- Existe una tombstone sintética de prueba como evidencia; no corresponde a un lead real.
- Las etiquetas desconocidas pueden entrar al catálogo de la organización sin despliegue.
- El dashboard dispone de `Hitos acumulados` y `Etapa actual`, evitando que el cambio SQL → cita se interprete como una pérdida de leads calificados.
- El webhook y el polling/realtime invalidan el snapshot para refrescar datos operativos.

### 2.3 Código, despliegue y automatizaciones

- `npm run check` pasó completo: TypeScript, pruebas unitarias y build.
- Las Edge Functions TypeScript/Deno verificadas pasaron sus chequeos.
- Los verificadores de los workflows n8n de citas, reuniones y campañas pasaron.
- El despliegue de Cloudflare responde correctamente.
- El worker de backup rechaza cargas no autenticadas con HTTP `401`.
- Se generó un primer backup cifrado de base y Storage, se subió a R2, se descargó, se descifró y se validó su checksum.

Lo anterior prueba que el paquete es íntegro y recuperable criptográficamente. No prueba todavía que todos los esquemas, objetos, permisos, RLS y flujos funcionen después de restaurarlo en una instancia nueva.

### 2.4 Protección contratada al corte

- El proyecto de Supabase continúa en plan Free.
- No tiene add-ons seleccionados.
- PITR está deshabilitado y la API de gestión no reporta backups administrados disponibles.
- El workflow externo existe, pero solo admite ejecución manual; el calendario nocturno sigue deliberadamente deshabilitado.
- Por tanto, el primer paquete externo verificado es evidencia técnica, no todavía una política de respaldo automatizada.

## 3. Qué quedó pendiente

### P0 — Obligatorio antes del cierre

| Pendiente | Motivo | Evidencia de cierre requerida |
|---|---|---|
| Rotar credenciales expuestas | Deben tratarse como comprometidas aunque no exista evidencia de abuso | Tokens antiguos revocados; consumidores actualizados; cuentas QA con contraseñas distintas; MFA administrativo |
| Completar observación de 72 horas | Detecta regresiones periódicas, carreras y contaminación entre tenants | 72 horas continuas sin discrepancias, incidentes cross-tenant ni fallos de backup |
| Activar backup nocturno | El workflow existe, pero el `schedule` está deshabilitado hasta instalar secretos dedicados | Primera ejecución manual exitosa, restauración validada y luego cron diario habilitado |
| Restaurar DB + Storage en proyecto aislado | Descargar/descifrar no demuestra restaurabilidad funcional | Restore completo, checksums, conteos, RLS negativas y E2E aprobados; RPO/RTO medidos |
| Prueba real de borrado desde Chatwoot | **Completada por API administrativa**; la UI de agente de esta versión no expone la acción | Aprobada: desaparición en 9 min 15 s y tombstone mínima sin PII |
| Prueba real de webhook/labels | **Completada en las cinco instalaciones** | Aprobada: 0,547–1,212 s; persistente tras recarga |
| Pruebas RLS negativas con sesiones reales | Lectura QA4↔QA5 aprobada: cada sesión vio una organización y cero filas del otro negocio; faltan escritura y view-as | Usuario A no lee/escribe/exporta datos B; view-as solo accede al negocio seleccionado |
| Replay y validación de webhooks | Evita duplicados o payloads dirigidos a otra integración | Replay idempotente; account/integration incompatibles rechazados |

### P1 — Ejecutar antes de incorporar clientes reales, o inmediatamente después del P0

- Probar paginación con más de 100 conversaciones y múltiples páginas de mensajes.
- Simular `429`, `500`, timeout y caída temporal de Chatwoot. Un inventario parcial nunca debe marcarse como exitoso ni avanzar watermarks.
- Ejecutar E2E de navegador de dashboard, conversaciones, seguimiento, importación, venta manual, onboarding, asistente, integraciones, campañas, reportes, ayuda, facturación, pagos, admin y view-as.
- Verificar PayPhone y correos transaccionales con sus entornos de prueba y trazabilidad de reintentos.
- Confirmar que reportes y exportaciones usan exactamente el mismo modo de KPI y la misma fecha de evento que las tarjetas.
- Medir latencia de webhook y tiempo de reconciliación por organización, con alertas cuando excedan 10 minutos.
- Revisar que el archivo `public → cw` procese backlog, actualizaciones y watermarks sin adelantar cursores por ejecuciones vacías o parciales.

### P2 — Operación continua

- Simulacro trimestral de restauración.
- Revisión mensual de costos, uso, crecimiento de R2 y minutos de GitHub Actions.
- Revisión trimestral de accesos, MFA, tokens y usuarios administrativos.
- Alertas de presupuesto al 75 %, 90 % y 100 % donde el proveedor lo permita.
- Retiro definitivo de tablas legacy únicamente después de la observación y del plazo de rollback.

## 4. Plan de prueba de cierre

### 4.1 Matriz funcional mínima por cada una de las cinco cuentas

1. Crear un lead nuevo en Chatwoot y registrar hora de creación.
2. Enviar un mensaje y comprobar que aparece en SimpliaLeads en menos de 10 segundos.
3. Recargar el navegador y confirmar persistencia.
4. Crear una etiqueta nueva, asignarla y confirmar que aparece en conversaciones y filtros.
5. Retirar la etiqueta y verificar el evento `removed` con la hora real.
6. Mover el lead a SQL y luego a cita.
7. En `Hitos acumulados`, comprobar que cuenta en calificado y cita.
8. En `Etapa actual`, comprobar que se mueve de calificado a cita.
9. Eliminar la conversación en Chatwoot.
10. Confirmar que desaparece del dashboard, conversaciones, reportes y exportaciones en un máximo de 10 minutos.
11. Comprobar en base que no queda contenido, mensaje, adjunto ni PII, únicamente la tombstone mínima.

### 4.2 Matriz de aislamiento

Se crearán en dos organizaciones diferentes una conversación, un contacto, un inbox y un mensaje con el mismo ID numérico. Se comprobará:

- aislamiento en tablas y RPC;
- aislamiento en dashboard y conversación;
- aislamiento en reporte, exportación y archivo;
- denegación al intercambiar manualmente `organization_id`, account ID o identificador de integración;
- comportamiento correcto de `platform_admin` con view-as y rechazo al negocio no seleccionado.

### 4.3 Matriz de backup y recuperación

1. Ejecutar manualmente el workflow con credenciales de backup dedicadas y de mínimo privilegio.
2. Verificar manifiesto SHA-256 y descifrado con la clave almacenada también fuera de GitHub.
3. Restaurar `public`, `cw`, `bre`, Auth/identidades aplicables y todos los objetos de Storage en un proyecto aislado.
4. Reaplicar el ledger de borrados para impedir la resurrección de PII eliminada.
5. Comparar conteos por organización y checksums de objetos.
6. Ejecutar RLS negativas y los E2E críticos contra la restauración.
7. Registrar:

   - RPO real: antigüedad del último dato recuperado;
   - RTO real: tiempo hasta que la aplicación restaurada vuelve a ser utilizable;
   - incidencias y pasos manuales;
   - responsable y fecha.

8. Solo después de aprobar la restauración, habilitar el cron nocturno en `.github/workflows/supabase-offsite-backup.yml`.

## 5. Compras propuestas

### 5.1 Supabase Pro — recomendado y necesario para un cierre productivo

**Precio:** desde USD 25/mes por organización de Supabase.

**Por qué comprarlo:**

- Supabase define Pro como el plan para aplicaciones de producción.
- Evita la pausa automática por inactividad del plan Free.
- Incluye backups diarios de base con siete días de retención.
- Habilita soporte por correo.
- Habilita la protección de contraseñas filtradas mediante Have I Been Pwned.
- Es requisito para poder contratar PITR.

**Riesgo de no comprarlo:** continuar en Free deja al sistema sin backups administrados descargables, sin PITR, sin protección de contraseñas filtradas y sujeto a las limitaciones del plan gratuito. Aunque exista el backup externo, una recuperación será más lenta y dependerá completamente de nuestra automatización.

**Fuente oficial:** [Precios de Supabase](https://supabase.com/pricing), [checklist oficial de producción](https://supabase.com/docs/guides/deployment/going-into-prod) y [seguridad de contraseñas](https://supabase.com/docs/guides/auth/password-security).

### 5.2 Compute Small — no aprobado; diferido

**Precio:** ~USD 15/mes, facturado por hora. El plan pagado incluye USD 10/mes de crédito de compute, por lo que con un solo proyecto Small el costo incremental esperado es ~USD 5/mes.

**Capacidad:** 2 vCPU compartidos, 2 GB de RAM, hasta 90 conexiones directas y 400 mediante pooler.

**Cuándo tendría sentido comprarlo:** Supabase exige al menos compute Small para habilitar PITR. También puede evaluarse si las métricas reales muestran presión sostenida de CPU, memoria o conexiones.

**Decisión actual:** no se compra. Se mantiene Micro y se revisarán métricas antes de justificar un aumento. Sin Small no puede activarse PITR.

**Fuente oficial:** [Compute y disco de Supabase](https://supabase.com/docs/guides/platform/compute-and-disk), [backups y requisito de Small](https://supabase.com/docs/guides/platform/backups) y [créditos de compute](https://supabase.com/docs/guides/platform/your-monthly-invoice).

### 5.3 PITR de siete días — no aprobado; riesgo aceptado

**Precio:** ~USD 100/mes para siete días; 14 días cuestan ~USD 200/mes y 28 días ~USD 400/mes.

**Qué aportaría:** permite restaurar la base a un punto específico con granularidad de segundos. Un backup diario puede perder hasta un día de cambios; PITR reduciría materialmente el riesgo para leads, citas, ventas, configuración y facturación.

**Qué no cubre:** PITR protege la base de datos, no sustituye el espejo externo de objetos de Storage. Comprobantes, adjuntos y archivos deben seguir respaldándose en R2.

**Decisión y riesgo aceptado:** no se compra en esta fase. El RPO administrado aceptado pasa de minutos a un máximo teórico cercano a 24 horas con backups diarios. La recuperación requiere más pasos manuales y el backup externo de DB + Storage pasa a ser un control obligatorio.

**Fuente oficial:** [Backups y precios PITR de Supabase](https://supabase.com/docs/guides/platform/backups).

### 5.4 Cloudflare R2 y Worker de ingreso — no requieren una compra adicional hoy

**Costo fijo esperado en la escala actual:** USD 0.

Cloudflare R2 Standard incluye mensualmente 10 GB-month de almacenamiento, un millón de operaciones Class A, diez millones de Class B y egreso sin costo. El primer backup cifrado observado fue de aproximadamente 13,4 MB. Si el tamaño permaneciera igual, 54 generaciones —30 diarias, 12 semanales y 12 mensuales— ocuparían aproximadamente 0,72 GB, por debajo del nivel gratuito.

El Worker de ingreso realiza una carga diaria. El plan Workers Free admite 100.000 solicitudes por día; este flujo está muy por debajo. No se justifica Workers Paid de USD 5/mes para esta necesidad puntual mientras no se excedan límites.

**Acción:** mantener alertas y revisar crecimiento. Si R2 supera el nivel gratuito, Standard cuesta USD 0,015 por GB-month, más operaciones. No usar Infrequent Access para este caso sin recalcular la retención mínima y los costos de recuperación.

**Fuente oficial:** [Precios de Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) y [precios de Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/).

### 5.5 GitHub Actions — no requiere compra adicional prevista

El workflow de backup usa un runner Linux estándar y no conserva el backup como artifact: lo transmite cifrado a R2. GitHub Free incluye 2.000 minutos mensuales para repositorios privados y GitHub Team incluye 3.000. Una ejecución nocturna tendría que consumir más de 66 minutos diarios en promedio para agotar 2.000 minutos; el job tiene un timeout de 120 minutos, pero su duración real esperada es mucho menor.

**Acción:** ejecutar tres respaldos manuales, medir duración media y configurar presupuesto/alerta. Si la cuenta ya consume muchos minutos por otros workflows, el responsable de GitHub debe revisar el saldo antes de habilitar el calendario.

**Fuente oficial:** [Uso incluido por plan de GitHub](https://docs.github.com/en/billing/reference/product-usage-included) y [facturación de GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

### 5.6 Proyecto aislado para el simulacro de restauración — costo puntual bajo

El simulacro trimestral no debe ejecutarse sobre producción. Si los límites de una cuenta Free permiten crear el proyecto de prueba, el costo esperado es USD 0. Después de contratar Pro, otra alternativa es levantar temporalmente un proyecto Micro adicional y eliminarlo al terminar la evidencia.

Micro cuesta USD 0,01344 por hora, aproximadamente USD 0,33 por 24 horas, antes de almacenamiento o consumos variables. El crédito mensual de USD 10 ya estaría aplicado al proyecto productivo, por lo que este compute temporal se facturaría aparte. No se propone mantener un segundo proyecto activo todo el mes.

**Fuente oficial:** [Compute y facturación horaria de Supabase](https://supabase.com/docs/guides/platform/compute-and-disk) y [FAQ de facturación para múltiples proyectos](https://supabase.com/docs/guides/platform/billing-faq).

### 5.7 Servicios existentes que no necesitan una compra nueva por esta estabilización

No se identificó una compra técnica nueva de Chatwoot, Railway/n8n, PayPhone, Resend u OpenAI causada por la corrección multiempresa o el sistema de backup. Sus planes y consumos deben seguir controlándose en la revisión financiera normal del producto, pero aumentar esos planes no reemplaza ninguno de los P0 de este documento.

## 6. Decisión de gerencia y alternativas descartadas

### Alternativa descartada — Pro + Small + PITR

| Componente | Estimado mensual |
|---|---:|
| Supabase Pro | USD 25 |
| Compute Small | USD 15 |
| Crédito de compute | -USD 10 |
| PITR 7 días | USD 100 |
| R2/Worker/GitHub incremental esperado | USD 0 |
| **Total estimado** | **USD 130/mes + impuestos/sobreconsumos** |

**Resultado técnico:** habría ofrecido un RPO objetivo de minutos, pero no fue aprobada por su costo mensual.

### Decisión aprobada — Supabase Pro sin PITR

| Componente | Estimado mensual |
|---|---:|
| Supabase Pro + Micro cubierto por crédito | **USD 25/mes + impuestos/sobreconsumos** |
| PITR | No incluido |

**Resultado:** backups diarios administrados con siete días y backup externo nocturno, pero sin restauración a minutos. Gerencia acepta un RPO potencial de hasta 24 horas y una recuperación más lenta. Small solo se contratará después si las métricas de carga lo justifican.

### Alternativa descartada — Mantener Free

**Costo:** USD 0.

**Resultado:** útil para continuar QA, pero no recomendado para declarar producción. No hay backup administrado descargable ni PITR, HIBP no está disponible y el proyecto puede estar sujeto a pausa por inactividad. Si se elige, debe registrarse como aceptación temporal de riesgo y no como cierre definitivo.

## 7. Implementación de la decisión

Se implementará **Supabase Pro por aproximadamente USD 25 mensuales**, manteniendo el compute Micro. Para que esta decisión sea aceptable operativamente deben cumplirse estas condiciones:

- el backup nocturno se automatice y supervise;
- el simulacro de restauración pase;
- se acepte explícitamente el RPO de hasta 24 horas;
- se reevalúe PITR cuando entren clientes reales, crezca el volumen o existan transacciones no reconstruibles;
- se creen alertas de capacidad para decidir Small por evidencia, no por anticipación.

No se recomienda comprar Supabase Team, Cloudflare Workers Paid, IPv4 dedicado o dominio personalizado como parte de esta estabilización. Esos productos responden a otras necesidades y no corrigen los riesgos pendientes descritos aquí.

## 8. Criterio final de go/no-go

El sistema puede declararse listo cuando todos los P0 tengan evidencia y se cumpla simultáneamente:

- [ ] Cinco cuentas con paridad exacta durante 72 horas.
- [ ] Cero incidentes de lectura/escritura cross-tenant.
- [x] Webhooks reales de mensaje, label y etapa visibles en menos de 10 segundos.
- [x] Borrado real desde Chatwoot procesado en menos de 10 minutos y sin PII residual.
- [ ] Backup nocturno autenticado y alertado.
- [ ] Restauración completa de base y Storage aprobada en proyecto aislado.
- [ ] Tokens comprometidos revocados y MFA administrativo habilitado.
- [ ] E2E críticos y RLS negativas aprobados.
- [ ] Alternativa de Supabase y riesgo de RPO aprobados por gerencia.

Si cualquiera de los primeros ocho puntos falla, la decisión técnica es **NO-GO** hasta corregirlo. La compra no sustituye las pruebas; las pruebas tampoco sustituyen la capacidad de recuperación.

## 9. Registro de decisión

- [x] **Decisión aprobada:** Supabase Pro sin PITR, ~USD 25/mes, aceptando un RPO potencial de hasta 24 horas.
- [x] **Compute:** mantener Micro; Small se difiere hasta que métricas reales lo justifiquen.
- [x] **Compras descartadas en esta fase:** PITR, Team, Enterprise, Workers Paid, IPv4 dedicado y dominio personalizado.

**Responsable que aprueba:** ______________________________  
**Cargo:** ______________________________  
**Fecha:** ______________________________  
**Presupuesto/centro de costo:** ______________________________  
**Observaciones:** ________________________________________________________________

## 10. Notas de control

- Precios consultados el 20 de agosto de 2026 en documentación oficial; pueden cambiar.
- Los importes no incluyen IVA, retenciones, tipo de cambio ni consumos por encima de cuotas.
- Ninguna credencial ni token está incluido en este documento.
- El procedimiento técnico detallado de corte y restauración se encuentra en [ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md](./ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md).
- La evidencia ejecutada el 20 de agosto se encuentra en [EVIDENCIA_QA_ESTABILIZACION_2026-08-20.md](./EVIDENCIA_QA_ESTABILIZACION_2026-08-20.md).
- El `schedule` del backup debe permanecer deshabilitado hasta instalar credenciales nuevas, ejecutar un backup manual y aprobar un restore real.
