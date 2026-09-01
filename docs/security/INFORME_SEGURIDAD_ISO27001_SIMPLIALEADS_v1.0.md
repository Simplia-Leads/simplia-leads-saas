# Informe de seguridad de la información — SimpliaLeads

**Código:** SL-SEC-001 · v1.0
**Fecha:** 2026-09-01
**Clasificación:** documento técnico de evidencia — no contiene secretos ni credenciales

## 1. Alcance y naturaleza de este documento

Este informe describe el **estado real de los controles de seguridad de la información** implementados en SimpliaLeads, organizado según las categorías de control del **Anexo A de ISO/IEC 27001:2022** (la norma internacional de sistemas de gestión de seguridad de la información) y la guía de implementación de **ISO/IEC 27002:2022**.

**Declaración obligatoria de alcance — léase antes de compartir este documento con un tercero:**

> **SimpliaLeads NO cuenta con una certificación ISO/IEC 27001 emitida por un organismo de certificación acreditado.** Este documento es una **autoevaluación técnica mapeada contra el marco de control de esa norma**, construida a partir de auditorías reales realizadas sobre el sistema en producción (Supabase Advisors, revisión manual de funciones con privilegios elevados, auditoría de perímetro/WAF, pruebas de aislamiento multiempresa) — no a partir de una auditoría externa independiente. Sirve como evidencia técnica seria y verificable de la postura de seguridad del producto, y como base de trabajo si en el futuro se decide perseguir una certificación formal. No debe presentarse ni interpretarse como "SimpliaLeads está certificado ISO 27001".

Cada control listado indica su **estado** (Implementado / Parcial / No evaluado / Gap conocido) y su **evidencia** — de dónde sale la afirmación, para que pueda verificarse. Los hallazgos negativos se documentan con la misma seriedad que los positivos: es la misma disciplina que gobierna el resto de la documentación técnica de este proyecto.

## 2. Resumen ejecutivo

| Categoría | Controles con evidencia real | Estado general |
|---|---|---|
| A.5 Organizacionales | 12 | Mayoritariamente implementados |
| A.6 Personas | 2 (de los 8 de la norma) | Fuera del alcance técnico — son procesos de RR.HH./organizacionales |
| A.7 Físicos | 0 propios | Delegados a proveedores cloud (ver §5) |
| A.8 Tecnológicos | 19 | Mayoritariamente implementados, 3 gaps conocidos declarados |

**Los 3 gaps conocidos y ya documentados internamente**, sin maquillar:

1. **Protección perimetral (WAF) parcial** — no hay un WAF explícitamente configurado sobre todas las superficies de producción; se depende de la mitigación DDoS automática de Cloudflare. Auditado en detalle el 2026-08-24, con plan de cierre. Ver §6.1.
2. **Backups administrados de la base de datos, recuperación punto-en-el-tiempo (PITR)** — evaluados y con una recomendación de compra formal (Supabase Pro) pendiente de aprobación/ejecución al momento de este corte. Ver §6.2.
3. **Sin entorno de staging para el motor conversacional (n8n)** — los cambios al flujo de negocio del bot se prueban contra el flujo en vivo; mitigado parcialmente con una batería de pruebas conversacionales dedicada, pero no es un entorno de pruebas aislado. Ver §6.3.

**Lo que sí está construido y verificado en producción**, no solo diseñado: control de acceso basado en roles con aislamiento multiempresa por Row-Level Security, autenticación multifactor nativa obligatoria para el personal interno, un motor de aprobación de cuatro ojos (maker/checker) para las acciones más sensibles, gestión de secretos centralizada (nunca en texto plano ni en el repositorio), trazabilidad completa de acciones tanto del personal interno como de los propios negocios clientes, y monitoreo activo con alertas automáticas cuando algo falla en silencio.

## 3. A.5 — Controles organizacionales

| # | Control (ISO 27001:2022 Anexo A) | Estado | Evidencia |
|---|---|---|---|
| A.5.1 | Políticas de seguridad de la información | Implementado (informal) | `CLAUDE.md` funge como política técnica gobernante del proyecto — reglas de arquitectura, capas de dependencia, convenciones de seguridad (nunca `any` sin validar, límites de capa, RLS obligatorio) aplicadas de forma consistente y verificadas en cada sesión de trabajo. |
| A.5.3 | Segregación de funciones | Implementado | RBAC interno de 11 roles finos (`platform_owner`, `security_admin`, `finance_admin`, `operations_admin`, `technical_admin`, `support_lead`, `support_agent`, `sales_onboarding_admin`, `marketing_admin`, `marketing_operator`, `auditor`) sobre el gate general `platform_admin`. Las 7 acciones críticas (borrar organización, cambiar plan, crear/editar descuentos, aprobar pagos) exigen aprobación de una **persona distinta** a quien la solicitó — verificado en producción que nadie puede autoaprobar su propia solicitud, incluso teniendo el rol necesario. |
| A.5.4 | Responsabilidades de la dirección | Parcial | Excepción de arranque para un solo aprobador (`platform_owner` solitario) auditada de forma permanente y con riesgo marcado explícitamente distinto a una decisión normal — deja de aplicar en cuanto existe un segundo aprobador, verificado en vivo. |
| A.5.9 | Inventario de activos de información | Implementado | Esquemas de base de datos documentados y con propósito declarado (`public`, `bre`, `cw`); catálogo de Edge Functions (23) documentado con su función y su modelo de autenticación. |
| A.5.10 | Uso aceptable de la información | Implementado | RLS como barrera de acceso a nivel de fila en todas las tablas multiempresa; helper único (`is_organization_member()`/`check_is_platform_admin()`) reutilizado, no reimplementado por tabla. |
| A.5.15 | Control de acceso | Implementado | Dos sistemas de rol independientes y verificados: 7 roles de negocio cliente (`src/domain/auth/permissions.ts`) y 11 roles internos de Simplia — nunca mezclados, cada uno con su propia matriz de capacidades y paridad probada entre el código del dominio y su espejo en el backend. |
| A.5.16 | Gestión de identidades | Implementado | Autenticación vía Supabase Auth; una fila de membresía por usuario y organización; sin credenciales predecibles — se eliminó deliberadamente un mecanismo legado que creaba usuarios con `email = password = nombre del negocio`. |
| A.5.17 | Información de autenticación | Implementado | Autenticación multifactor **nativa** (TOTP, nunca una implementación propia) obligatoria para todo el portal interno `/admin` antes de mostrar cualquier contenido. |
| A.5.18 | Derechos de acceso | Implementado | Alta/baja de personal interno vía API administrativa con envío de correo de definición de contraseña; revocación de rol pasa por el mismo motor de aprobación de cuatro ojos que la asignación. Acceso de emergencia ("break-glass") acotado: nunca para las 3 capacidades más sensibles (gestionar personal, aprobar acciones críticas, ver auditoría), máximo 30 minutos, con aviso inmediato y revisión posterior obligatoria — verificado que incluso una inserción directa en base de datos que intente saltarse esa restricción es rechazada. |
| A.5.23 | Seguridad para el uso de servicios en la nube | Implementado | Arquitectura 100% en proveedores gestionados (Supabase, Cloudflare Workers, Google Cloud Run, Railway) — sin infraestructura propia que mantener a nivel de sistema operativo o parche de seguridad. |
| A.5.24–A.5.28 | Gestión de incidentes de seguridad de la información | Implementado | Flujo de error único y centralizado para el motor conversacional, con destinatarios de alerta configurables desde el propio portal interno; monitoreo activo de disponibilidad del proveedor de mensajería (Chatwoot) con aviso automático al personal técnico. |
| A.5.35–A.5.36 | Revisión independiente / cumplimiento de políticas | Implementado | Auditorías de seguridad periódicas contra Supabase Advisors; revisión manual línea por línea de las funciones con privilegios elevados expuestas a usuarios autenticados (no solo el conteo automático del lint). |

**A.6 — Controles de personas**: la norma cubre 8 controles (verificación de antecedentes, términos de empleo, concienciación, proceso disciplinario, responsabilidades tras la finalización, acuerdos de confidencialidad, trabajo remoto, reporte de eventos). De estos, este documento solo puede dar evidencia técnica de **A.6.8 — reporte de eventos**: existe un registro de auditoría de las acciones de autoservicio de los propios negocios clientes (`organization_action_log`), distinto del registro de acciones del personal interno, con vista propia para cada negocio. **Los otros 7 son procesos organizacionales/de RR.HH., fuera del alcance de una revisión técnica del sistema** — no se declaran ni implementados ni ausentes, simplemente no evaluados aquí.

## 4. A.7 — Controles físicos

SimpliaLeads no opera **ningún** centro de datos, servidor físico ni oficina con infraestructura propia — la totalidad del sistema corre sobre proveedores de nube gestionados (Cloudflare, Supabase/AWS, Google Cloud Run, Railway). Los controles físicos (A.7.1 a A.7.14 de la norma: perímetros de seguridad física, controles de entrada, protección contra amenazas ambientales, cableado, mantenimiento de equipos, disposición segura) son **responsabilidad delegada a esos proveedores**.

Los proveedores de nube subyacentes de mayor tamaño publican sus propios reportes de cumplimiento (típicamente SOC 2 Tipo II e ISO/IEC 27001 propios) de forma pública. **Esta revisión no verificó copias específicas de esos certificados como parte de este corte** — es el siguiente paso recomendado si se necesita evidencia física formal para una entidad externa (solicitar los reportes de cumplimiento directamente a Cloudflare, Supabase y Google Cloud).

## 5. A.8 — Controles tecnológicos

| # | Control (ISO 27001:2022 Anexo A) | Estado | Evidencia |
|---|---|---|---|
| A.8.2 | Derechos de acceso privilegiados | Implementado | Ver A.5.15/A.5.18 — el mismo motor de RBAC + MFA + aprobación de cuatro ojos cubre este control. |
| A.8.3 | Restricción de acceso a la información | Implementado | Row-Level Security activo en la totalidad de las tablas multiempresa; las 18 funciones con privilegios elevados (`SECURITY DEFINER`) expuestas a usuarios autenticados fueron auditadas **una por una, leyendo el cuerpo completo**, no solo el conteo del lint automático — **0 vulnerabilidades reales encontradas**. Aislamiento cruzado entre negocios verificado en vivo insertando filas de prueba de un negocio y confirmando que otro no puede leerlas. |
| A.8.5 | Autenticación segura | Implementado | MFA nativo obligatorio para `/admin`; política de sesión de dos capas — duración máxima de 8 horas (barrido automático cada 15 minutos) e inactividad de 30 minutos (detectada en el navegador, ya que el servidor no puede saber cuándo un usuario dejó de interactuar). |
| A.8.8 | Gestión de vulnerabilidades técnicas | Implementado | Auditoría de seguridad de base de datos vía Supabase Advisors (129 hallazgos revisados: 0 de nivel error, y los de nivel advertencia/información revisados manualmente uno por uno, no solo contados). |
| A.8.9 | Gestión de la configuración | Implementado | Migraciones de base de datos versionadas en control de código; verificación de tipos obligatoria sobre las funciones de backend (Deno) además del frontend — cierra la clase de error donde un identificador inexistente pasaba desapercibida hasta fallar en producción. |
| A.8.10 | Eliminación de información | Implementado, con una excepción documentada | El borrado de una organización cubre las tablas relacionadas y los archivos en almacenamiento — corregido tras encontrarse que 10 tablas con relación `on delete set null` dejaban filas huérfanas. El registro antiabuso de pruebas gratuitas se conserva deliberadamente (marcado, no borrado) para que "eliminar mi negocio" no se convierta en un reinicio gratuito de la prueba — excepción documentada y justificada, no un olvido. |
| A.8.11 | Enmascaramiento de datos | Implementado | Los errores técnicos crudos de base de datos (con nombres de columna, códigos internos) nunca llegan al navegador del cliente final — se traducen a un mensaje seguro antes de cruzar esa frontera; el detalle completo solo llega a los registros internos. |
| A.8.12 | Prevención de fuga de datos | Implementado | El mecanismo que permite a un administrador de Simplia "entrar como" un negocio específico está acotado por cabecera y verificado en producción con filas de prueba cruzadas entre negocios — un administrador solo puede ver el negocio para el que se autorizó explícitamente, nunca todos a la vez. |
| A.8.15 | Registro (logging) | Implementado | Tres capas de auditoría independientes y con propósitos distintos: acciones del personal interno de Simplia, acciones de autoservicio de los negocios clientes dentro de su propia cuenta, y el historial de clasificación/estado de cada lead individual — cada una con su propia tabla, sus propias políticas de acceso y su propia vista. |
| A.8.16 | Actividades de monitoreo | Implementado | El 100% de los procesos programados internos (19 de 19) reportan una señal de vida real, no solo "la llamada HTTP se disparó" — un proceso programado que deja de correr en silencio genera una alerta automática. Un servicio externo e independiente de la propia infraestructura ("quién vigila al vigilante") confirma que ese sistema de alertas sigue funcionando. Monitoreo de disponibilidad en tiempo real del navegador de usuarios reales (errores de JavaScript, métricas de rendimiento), no solo de los servidores. |
| A.8.20–A.8.23 | Seguridad de redes / filtrado web | **Gap conocido — parcial** | No hay un firewall de aplicaciones web (WAF) explícitamente configurado sobre todas las superficies de producción; se depende de la mitigación DDoS automática de la plataforma base. Auditado formalmente el 2026-08-24, con plan de cierre priorizado. Ver §6.1. |
| A.8.24 | Uso de criptografía | Implementado | Ningún token de API, credencial de terceros ni secreto de negocio vive en texto plano en el código ni en la base de datos accesible — se resuelven a través de un almacén de secretos dedicado. Los enlaces de baja de comunicaciones y la verificación de webhooks entrantes usan firma criptográfica (HMAC), no un simple parámetro adivinable. |
| A.8.25 | Ciclo de vida de desarrollo seguro | Implementado | Arquitectura en capas con dirección de dependencia forzada (la lógica de negocio nunca depende de detalles de infraestructura ni de React) — reduce la superficie donde un error de una capa puede filtrarse a otra. |
| A.8.26 | Requisitos de seguridad de aplicaciones | Implementado | Cada escritura desde el navegador pasa por RLS del lado de base de datos, nunca confía solo en un chequeo del lado del cliente — verificado explícitamente para el caso de un candado de plan de suscripción, que se movió de "solo interfaz" a una verificación real del servidor tras confirmarse que el primero era evitable desde las herramientas de desarrollador del navegador. |
| A.8.28 | Codificación segura | Implementado | Sin tipo `any` permitido en código nuevo de las capas de dominio e infraestructura; más de 1.140 pruebas automatizadas en verde antes de considerar cualquier cambio terminado. |
| A.8.29–A.8.31 | Pruebas de seguridad / separación de entornos | **Gap conocido — parcial** | Sin entorno de staging aislado para el motor conversacional (n8n) — los cambios se prueban contra una batería de conversaciones reales dedicada antes de considerarse verificados, pero no existe un entorno separado de producción para ese componente específico. Ver §6.3. |
| A.8.32 | Gestión de cambios | Implementado, con una excepción declarada | Todo cambio de base de datos y de backend pasa por control de versiones con revisión. **Excepción declarada**: los flujos del motor conversacional (n8n) se editan directamente contra el sistema en producción — mitigado con una herramienta de verificación automática de 50 reglas que corre después de cada cambio, pero no es control de versiones real todavía (recomendación abierta: exportar la definición de esos flujos al repositorio en cada cambio). |
| A.8.34 | Protección de sistemas de información durante auditoría | Implementado | Toda auditoría de este tipo se realizó en modo de solo lectura, sin desplegar, modificar, eliminar ni rotar nada como parte del proceso de revisión — declarado explícitamente en cada auditoría de origen. |

## 6. Los 3 gaps conocidos, en detalle

### 6.1 Protección perimetral (WAF) — parcial

Auditoría dedicada del 2026-08-24 (`docs/operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md`), de solo lectura. Hallazgo central: hay mitigación DDoS automática de la plataforma base, pero no hay un WAF explícitamente configurado (reglas administradas, límite de tasa, reglas geográficas) sobre las superficies de producción. La causa raíz identificada es la ausencia de un dominio propio con zona administrada — sin eso, ciertas protecciones ni siquiera están disponibles para activar. **La migración a un dominio propio, ya planificada y documentada por separado, desbloquea esta protección como uno de sus efectos.** Plan de cierre priorizado ya definido en la propia auditoría (controles de aplicación primero, WAF administrado después, medido contra tráfico real antes de bloquear).

### 6.2 Backups administrados y recuperación punto-en-el-tiempo

Evaluado el 2026-08-21 (`docs/operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`). Recomendación formal: activar el plan pagado del proveedor de base de datos para tener respaldo diario administrado como mínimo indispensable; la recuperación a un punto exacto en el tiempo (PITR) queda como mejora de segunda fase, no como bloqueante inmediato. **Estado de la aprobación/ejecución de esa compra: a confirmar al momento de leer este informe** — este documento no asume que ya se haya realizado.

### 6.3 Sin entorno de staging para el motor conversacional

El motor que atiende las conversaciones reales de los clientes (n8n) no tiene un entorno de pruebas separado del de producción — los cambios se validan con una batería de conversaciones reales dedicada (25 casos, 96 turnos, contra 5 negocios de prueba) antes de considerarse verificados, y con una herramienta de verificación automática de 50 reglas sobre la estructura del flujo. Es una mitigación real, pero no reemplaza a un entorno aislado. Es, junto con la ausencia de control de versiones nativo para esos flujos, el principal riesgo de "un cambio afecta a todos los negocios a la vez" identificado en el análisis de capacidad y resiliencia de ese componente (`docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md`).

## 7. Cómo se construyó este informe

Cada afirmación de "Implementado" en este documento corresponde a un hallazgo verificado en el propio sistema en producción (consulta real a la base de datos, lectura del código real, o prueba en vivo) durante el trabajo de auditoría de este proyecto entre el 2026-08-24 y el 2026-09-01 — no a una intención de diseño ni a una suposición. Donde no hubo evidencia suficiente, se declara explícitamente como "Parcial", "Gap conocido" o "No evaluado", en vez de omitirlo. Este documento se regenera desde su fuente en Markdown; cualquier corrección de estado debe hacerse ahí, no directamente en el archivo Word.
