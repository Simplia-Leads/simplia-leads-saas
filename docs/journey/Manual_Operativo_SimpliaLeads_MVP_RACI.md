SimpliaLeads MVP - Manual Operativo

**SIMPLIALEADS\
Manual Operativo MVP**

*Procesos operativos, paso a paso, controles y matriz RACI por actividad*

**Versión 1.0 | Julio 2026**

Documento preparado a partir de los archivos del MVP de SimpliaLeads: onboarding, pagos, alta de cliente, soporte, tutoriales/FAQs, facturación, renovación, administración interna y costos técnicos.


# **Índice operativo**

|**ID**|**Proceso**|
| :- | :- |
|P01|Registro de cuenta y creación de empresa|
|P02|Aceptación de Términos y Condiciones y política de datos|
|P03|Selección de método de pago y carga de comprobantes|
|P04|Verificación manual de pago y desbloqueo operativo|
|P05|Configuración interna pre-alta de cuenta|
|P06|Conexión de canales, WhatsApp, Chatwoot y accesos técnicos|
|P07|Configuración de embudo, definición de SQL y contexto comercial|
|P08|Reunión de alta y capacitación inicial|
|P09|Primer uso y rutina del dashboard cliente|
|P10|Operación diaria de leads, conversaciones y seguimiento|
|P11|Uso del Centro de Ayuda, Tutoriales y FAQs|
|P12|Mantenimiento de Tutoriales y FAQs|
|P13|Soporte por WhatsApp por empresa|
|P14|Registro, clasificación y priorización de tickets|
|P15|Resolución, cierre y aprendizaje de tickets|
|P16|Facturación recurrente y control de pagos|
|P17|Monitoreo de consumo de SQLs y cargos adicionales|
|P18|Solicitud de cambio de plan|
|P19|Solicitud de cancelación|
|P20|Revisión de valor y renovación del primer mes|
|P21|Administración interna de empresas, estados, planes y permisos|
|P22|Revisión diaria de operación y SLA|
|P23|Revisión semanal financiera y rentabilidad por cliente|
|P24|Revisión mensual SaaS metrics, pricing y salud de cartera|
|P25|Gestión de ambientes, herramientas y costos técnicos|
|P26|Auditoría, seguridad y cambios críticos|
|P27|Migración futura de soporte a WhatsApp general y chatbot|
# **1. Alcance y regla operativa central**
Este manual define cómo debe operar SimpliaLeads MVP desde el registro del cliente hasta soporte, facturación, renovación, administración interna y control financiero. La plataforma debe operar con procesos manuales controlados, no con operación informal.

- Crear cuenta no significa activar cuenta: la activación depende de pago aprobado, configuración lista y alta ejecutada.
- WhatsApp es canal de conversación; los tickets internos son la fuente oficial de trazabilidad.
- El dashboard del cliente muestra información; los cambios sensibles de plan, pago, cancelación y estados se gestionan manualmente en MVP.
- Cada proceso manual debe tener estado, responsable, SLA, registro y auditoría.
- La rentabilidad no depende solo del hosting: debe medir WhatsApp, IA, n8n, Chatwoot, soporte humano, operación y costos variables por cliente.
# **2. Roles RACI y abreviaturas**
R = Responsable de ejecutar. A = Accountable / dueño final de la decisión. C = Consultado antes o durante la actividad. I = Informado del resultado. El sistema puede aparecer como responsable operativo automático, pero siempre debe existir un accountable humano.

|**Abrev.**|**Rol**|**Responsabilidad**|
| :- | :- | :- |
|DIR|Dirección Simplia|Dueño final del negocio, prioridades, unit economics, decisiones críticas.|
|PO|Producto / Owner plataforma|Define alcance, UX, reglas funcionales, backlog y criterios de aceptación.|
|TECH|Tech Lead / Desarrollo|Implementa, mantiene y resuelve bugs, integraciones, datos, seguridad y ambientes.|
|OPS|Operaciones / Admin plataforma|Administra empresas, estados, pagos, colas, checklist operativo y trazabilidad.|
|IMP|Implementación|Configura cuenta, workspace, canales, embudo, contexto, reportes y alta técnica.|
|AM|Account Manager / Comercial|Gestiona relación con cliente, expectativas, renovación, riesgo, upgrades y cancelación.|
|SUP|Soporte|Atiende dudas, registra tickets, clasifica, da seguimiento y alimenta base de conocimiento.|
|FIN|Finanzas|Controla pagos, facturación, costos, rentabilidad, vencimientos y registros financieros.|
|CLI-G|Cliente - Gerencia|Usuario principal MVP: acepta, paga, consulta dashboard, facturación y decisiones.|
|CLI-O|Cliente - Operación/Comercial|Usuarios operativos del cliente cuando apliquen: seguimiento, conversaciones y actualización comercial.|
|SYS|Sistema SimpliaLeads|Ejecución automática: validaciones, bloqueos, estados, eventos, alertas y cálculos.|
# **3. Estados, prioridades y ritmos de operación**
## **3.1 Estados de empresa**

|**Estado**|**Uso operativo**|
| :- | :- |
|lead|Empresa interesada, todavía no cliente.|
|pending\_payment|Cuenta creada con pago inicial pendiente.|
|payment\_review|Comprobante subido y pendiente de revisión.|
|onboarding|Cliente pagado en configuración o alta.|
|active|Cliente operativo con acceso habilitado.|
|at\_risk|Cliente con riesgo por bajo uso, soporte excesivo, pago vencido o señal comercial.|
|suspended|Cuenta limitada por incumplimiento o decisión interna.|
|cancelled / churned|Suscripción cancelada o cliente perdido.|
## **3.2 Estados de pago inicial**

|**Estado**|**Acceso / significado**|
| :- | :- |
|account\_created|Usuario y empresa creados; solo onboarding básico.|
|payment\_method\_selected|Cliente eligió transferencia bancaria.|
|payment\_proof\_uploaded|Cliente cargó al menos un comprobante.|
|payment\_pending\_review|Pago enviado a revisión manual; acceso operativo bloqueado.|
|payment\_approved|Pago validado por Simplia; creación de proyecto habilitada.|
|payment\_rejected|Pago no validado; cliente puede cargar nuevos comprobantes.|
|project\_creation\_enabled|Empresa habilitada para creación de proyecto y siguiente etapa.|
## **3.3 Prioridades de soporte y SLA MVP**

|**Prioridad**|**Descripción**|**Tiempo objetivo MVP**|
| :- | :- | :- |
|P0 - Crítico|Cliente no puede acceder o usar la plataforma de forma crítica.|Mismo día hábil|
|P1 - Alto|Afecta operación comercial importante: leads no aparecen, dashboard no carga, error relevante.|24 horas hábiles|
|P2 - Medio|Duda funcional, interpretación de métricas, facturación o cambio de plan.|24-48 horas hábiles|
|P3 - Bajo|Consulta general, mejora o solicitud no urgente.|48-72 horas hábiles|
## **3.4 Cadencia mínima de operación interna**

|**Ritmo**|**Qué se revisa**|
| :- | :- |
|Diario|Pagos pendientes, tickets/SLA, clientes en onboarding, clientes bloqueados, alertas técnicas.|
|Semanal|Rentabilidad por cliente, soporte por cliente, dudas repetidas, actualización de FAQs/videos, clientes at\_risk.|
|Mensual|MRR, ARR, ARPA, churn, expansion/contraction, revisión de pricing, límites y unit economics.|
# **4. Manual operativo por proceso**
## **P01. Registro de cuenta y creación de empresa**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Crear la cuenta inicial de Gerencia y dejar la empresa en estado controlado antes de cualquier acceso operativo.|
|Disparador|Cliente decide iniciar el onboarding o recibe invitación de Simplia.|
|Entrada|Datos mínimos de empresa, usuario principal, correo, teléfono, país, plan o intención comercial.|
|Salida / DoD|Empresa creada en pending\_payment, usuario principal creado, acceso limitado a onboarding.|
|Frecuencia|Cada nuevo cliente.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Recibir solicitud de alta o registro desde landing, comercial o enlace interno.|AM|CRM / companies|Debe existir contacto principal y empresa identificada.|
|2|Crear o permitir creación de cuenta de Gerencia.|CLI-G / SYS|users / companies|Validar correo único y asociación correcta a empresa.|
|3|Asignar estado inicial pending\_payment y payment\_status pending.|SYS|companies|No habilitar dashboard ni proyectos.|
|4|Asignar owner interno de la cuenta.|OPS|companies.owner\_internal\_id|Toda empresa debe tener dueño interno.|
|5|Enviar instrucciones de pago inicial y siguiente paso.|SYS / OPS|email / onboarding|Cliente debe saber que crear cuenta no activa la plataforma.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Crear empresa y usuario inicial|SYS|OPS|AM, TECH|DIR|
|Validar datos mínimos|OPS|AM|CLI-G|PO|
|Asignar estado inicial y bloqueo|SYS|TECH|OPS|AM|
|Asignar owner interno|OPS|DIR|AM|SUP, FIN|
|Comunicar siguiente paso|AM|OPS|FIN|CLI-G|

### **Controles mínimos**
- Ninguna empresa nueva debe nacer como active.
- El acceso operativo debe quedar bloqueado server-side hasta aprobación de pago.
- Debe existir trazabilidad de fecha de creación y usuario creador.
## **P02. Aceptación de Términos y Condiciones y política de datos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Registrar aceptación expresa del cliente antes de operar la plataforma y tratar datos comerciales o personales.|
|Disparador|Primer ingreso al onboarding o antes de cargar información sensible.|
|Entrada|Versión vigente de T&C, política de privacidad, usuario autorizado y empresa asociada.|
|Salida / DoD|Aceptación registrada con versión, usuario, timestamp, IP/dispositivo si aplica y bloqueo levantado para continuar onboarding.|
|Frecuencia|Una vez por versión legal y por empresa/usuario autorizado.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Mostrar pestaña o pantalla de T&C dentro del onboarding.|SYS|onboarding\_ui|Debe estar antes de la operación real.|
|2|Permitir lectura o descarga del documento legal vigente.|SYS|legal\_documents|Debe mostrarse versión y fecha.|
|3|Solicitar aceptación mediante checkbox y botón “Acepto T&C”.|CLI-G|terms\_acceptances|No aceptar por silencio o navegación.|
|4|Guardar aceptación con usuario, empresa, versión y timestamp.|SYS|terms\_acceptances / audit\_logs|Registro no editable por cliente.|
|5|Bloquear avance si no existe aceptación válida.|SYS|middleware|El sistema no debe depender solo del frontend.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Mantener texto legal vigente|DIR|DIR|Legal externo, PO|OPS, AM|
|Mostrar T&C en onboarding|TECH|PO|DIR|AM|
|Aceptar T&C|CLI-G|CLI-G|AM|OPS|
|Registrar aceptación|SYS|TECH|OPS|DIR|
|Bloquear avance sin aceptación|SYS|TECH|PO|OPS|

### **Controles mínimos**
- Debe conservarse la versión aceptada, no solo un booleano.
- Cualquier cambio material de T&C debe requerir nueva aceptación.
- El soporte no debe activar manualmente cuentas sin aceptación legal registrada.
## **P03. Selección de método de pago y carga de comprobantes**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Permitir que el cliente pague por transferencia y cargue evidencia antes de revisión manual.|
|Disparador|Empresa creada y usuario entra al flujo de pago inicial.|
|Entrada|Datos bancarios de Simplia, monto a pagar, plan/paquete inicial, archivos de comprobante.|
|Salida / DoD|Comprobante(s) guardados, payment\_status pending\_review y cola interna de revisión creada.|
|Frecuencia|Cada pago inicial y reintento por rechazo.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Mostrar transferencia bancaria como único método activo.|SYS|onboarding\_payment|Botón de pago online visible pero deshabilitado como “Disponible próximamente”.|
|2|Mostrar instrucciones, datos bancarios y monto esperado.|SYS|onboarding\_payment|Evitar ambigüedad de monto/cuenta.|
|3|Cliente sube mínimo 1 y máximo 3 comprobantes.|CLI-G|payment\_proofs / storage|Validar formato, tamaño y asociación a empresa.|
|4|Cliente declara monto y referencia si aplica.|CLI-G|payment\_proofs|Facilita revisión financiera.|
|5|Sistema cambia a payment\_pending\_review y notifica internamente.|SYS|payment\_reviews / notifications|Crear tarea en cola de pagos pendientes.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Mostrar método de transferencia|SYS|PO|FIN, TECH|OPS|
|Subir comprobantes|CLI-G|CLI-G|AM|OPS, FIN|
|Guardar archivos seguros|SYS|TECH|OPS|FIN|
|Crear cola de revisión|SYS|OPS|FIN|AM|
|Notificar pago pendiente|SYS|OPS|FIN|AM|

### **Controles mínimos**
- Archivos privados con acceso restringido.
- No activar cuenta por simple carga de comprobante.
- Auditar cada carga de archivo.
## **P04. Verificación manual de pago y desbloqueo operativo**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Validar el ingreso bancario y activar la cuenta solo cuando el pago esté confirmado.|
|Disparador|Existe payment\_pending\_review con comprobante cargado.|
|Entrada|Comprobante, banco/cuenta, monto esperado, empresa, usuario, plan inicial.|
|Salida / DoD|Pago aprobado o rechazado; si aprobado, project\_creation\_enabled true y empresa pasa a onboarding/active según etapa.|
|Frecuencia|Cada comprobante enviado.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Revisar cola de pagos pendientes al menos una vez por día hábil.|OPS / FIN|payment\_reviews|SLA recomendado: menor a 24h hábiles.|
|2|Comparar comprobante con movimiento bancario real.|FIN|banco / payment\_proofs|Validar monto, fecha, referencia y beneficiario.|
|3|Aprobar, rechazar o solicitar información adicional.|OPS / FIN|payment\_reviews|Incluir comentario interno y visible si aplica.|
|4|Si se aprueba, cambiar payment\_status approved.|OPS / SYS|companies / audit\_logs|Guardar usuario, fecha y cambio de estado.|
|5|Desbloquear creación de proyecto y notificar al cliente.|SYS|companies / email|No desbloquear módulos no configurados si falta alta técnica.|
|6|Si se rechaza, mantener bloqueo y solicitar nuevo comprobante.|SYS / OPS|payment\_reviews|Motivo claro y accionable.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Revisar cola de pagos|OPS|OPS|FIN|AM|
|Validar contra banco|FIN|FIN|OPS|DIR|
|Decidir aprobación/rechazo|FIN / OPS|FIN|AM|CLI-G|
|Actualizar estados|OPS / SYS|OPS|TECH|AM, FIN|
|Notificar resultado|SYS / AM|OPS|FIN|CLI-G|

### **Controles mínimos**
- Aprobaciones y rechazos siempre en audit\_logs.
- No permitir que un usuario sin rol autorizado apruebe pagos.
- Estado visible para cliente durante revisión.
## **P05. Configuración interna pre-alta de cuenta**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Preparar la cuenta para que la reunión de alta ocurra con una plataforma lista y no incompleta.|
|Disparador|Pago aprobado o cuenta marcada para implementación.|
|Entrada|Empresa activa/en onboarding, plan, contexto empresarial, usuarios, requisitos de canales y reportes.|
|Salida / DoD|Checklist de cuenta lista validado antes de enviar acceso operativo completo.|
|Frecuencia|Cada nuevo cliente antes de alta.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Crear workspace/proyecto asociado a empresa.|IMP|projects|Debe quedar ligado a company\_id.|
|2|Crear usuarios iniciales y permisos.|IMP / OPS|users / roles|Gerencia como perfil MVP inicial.|
|3|Configurar embudo y estados comerciales.|IMP|project\_settings|Alinear al proceso real del cliente.|
|4|Configurar definición estándar de SQL.|IMP / PO|project\_settings|Debe ser entendida por cliente y facturación.|
|5|Cargar contexto empresarial base.|IMP|knowledge/context|Incluir horarios, agencias, FAQs, productos, restricciones.|
|6|Activar reportes críticos y validar filtros/exportación.|IMP / OPS|dashboard / reports|Prueba con fechas, canal y exportación.|
|7|Marcar cuenta lista para reunión de alta.|OPS|implementation\_checklist|No agendar alta sin checklist completado.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Crear workspace/proyecto|IMP|OPS|TECH|AM|
|Crear usuarios/permisos|OPS|OPS|TECH|AM, CLI-G|
|Configurar embudo|IMP|PO|AM, CLI-G|OPS|
|Configurar SQL estándar|PO / IMP|PO|FIN, AM|CLI-G|
|Validar reportes y filtros|IMP|OPS|TECH|AM|
|Aprobar cuenta lista|OPS|OPS|AM, IMP|DIR|

### **Controles mínimos**
- Checklist obligatorio antes de alta.
- Prueba de acceso antes de enviar link.
- Todo ajuste crítico debe quedar documentado.
## **P06. Conexión de canales, WhatsApp, Chatwoot y accesos técnicos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Conectar los canales necesarios para operar leads y conversaciones dentro del MVP.|
|Disparador|Cuenta en configuración o reunión de alta planificada.|
|Entrada|Accesos del cliente, Meta/WhatsApp, Chatwoot si aplica, tokens, permisos y datos de canal.|
|Salida / DoD|Canales conectados o estado de integración documentado con responsable y fecha.|
|Frecuencia|Cada nuevo cliente y cada nuevo canal.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Enviar al cliente lista de accesos/preparación antes de la reunión.|AM / IMP|email / WhatsApp|Cliente debe preparar tokens, cuentas y permisos.|
|2|Conectar cuenta/canal durante alta o sesión técnica.|IMP / TECH|integrations|Evitar pedir credenciales por canales inseguros.|
|3|Configurar Chatwoot o inbox conversacional asociado a empresa.|TECH / IMP|Chatwoot / support\_channels|Verificar costo incremental y ownership.|
|4|Probar recepción de mensajes/leads.|IMP / TECH|logs / test\_leads|Crear prueba controlada.|
|5|Documentar canal conectado, pendiente o bloqueado.|IMP|projects.channel\_status|No dejar integraciones en estado informal.|
|6|Escalar a técnico si hay error de API o permisos.|IMP|support\_tickets|Crear ticket técnico interno.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Preparar accesos del cliente|CLI-G|CLI-G|AM, IMP|OPS|
|Conectar canal|IMP / TECH|TECH|CLI-G|OPS|
|Configurar Chatwoot|TECH|TECH|IMP|FIN, OPS|
|Probar integración|IMP / TECH|IMP|OPS|AM|
|Documentar estado|IMP|OPS|TECH|AM, CLI-G|

### **Controles mínimos**
- No compartir credenciales en texto libre si se puede evitar.
- Toda integración debe tener estado: conectado, pendiente, fallido o no aplica.
- Prueba técnica obligatoria antes de declarar canal activo.
## **P07. Configuración de embudo, definición de SQL y contexto comercial**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Estandarizar cómo el sistema interpreta, mide y cobra el avance comercial de cada cliente.|
|Disparador|Cuenta técnicamente creada y antes de uso recurrente.|
|Entrada|Proceso comercial del cliente, criterios de calificación, origen de leads, etapas, productos, reglas de negocio.|
|Salida / DoD|Embudo activo, estados definidos, SQL estándar documentado, contexto cargado y aprobado.|
|Frecuencia|Alta inicial y cambios controlados durante el mes.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Levantar proceso comercial real del cliente.|AM / IMP|onboarding\_notes|Preguntar etapas, tiempos, responsables y criterios.|
|2|Definir etapas del embudo y equivalencias dentro del dashboard.|IMP / PO|project\_settings|Debe evitar estados ambiguos.|
|3|Definir SQL estándar y condiciones de contabilización.|PO / FIN / IMP|billing\_usage\_rules|Debe servir para operación y cobro.|
|4|Configurar preguntas filtro, mensajes, protección de datos y contexto.|IMP|automation\_config|Alinear a uso de WhatsApp/IA.|
|5|Validar con Gerencia del cliente.|AM|approval\_notes|Cliente debe entender qué se mide y qué se cobra.|
|6|Guardar versión de configuración.|SYS / OPS|audit\_logs|Cambios futuros deben ser trazables.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Levantar proceso comercial|AM|AM|IMP, CLI-G|PO|
|Configurar embudo|IMP|PO|AM, CLI-G|OPS|
|Definir SQL cobrable|PO|DIR|FIN, AM, IMP|CLI-G|
|Configurar contexto y prompts|IMP|PO|TECH, AM|SUP|
|Aprobar configuración con cliente|CLI-G / AM|AM|IMP|OPS|
|Versionar cambios|SYS / OPS|OPS|TECH|DIR|

### **Controles mínimos**
- La definición de SQL debe quedar visible/documentada.
- No cambiar reglas de SQL sin aviso interno y trazabilidad.
- Toda configuración debe ser replicable por checklist.
## **P08. Reunión de alta y capacitación inicial**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Entregar la plataforma al cliente con explicación clara de uso, módulos, rutinas, soporte y facturación.|
|Disparador|Cuenta lista para alta y cliente agendado.|
|Entrada|Checklist técnico completado, link de acceso, videos mínimos, usuarios invitados, agenda de reunión.|
|Salida / DoD|Cliente capacitado, reunión grabada si aplica, dudas registradas y siguiente rutina definida.|
|Frecuencia|Una vez por cliente; refuerzo si hay rotación o baja adopción.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Agendar reunión de 45-60 minutos con Gerencia y usuarios clave.|AM|calendar / CRM|Enviar objetivo, link y preparación.|
|2|Revisar contexto general de SimpliaLeads.|AM|meeting\_notes|Alinear qué es y qué no es la plataforma.|
|3|Mostrar navegación, filtros, fechas y exportación.|IMP / AM|dashboard|Evitar errores por mal uso de filtros.|
|4|Explicar módulos: estrategia, embudo, operación, seguimiento, conversaciones, reportes.|IMP / AM|dashboard|Explicar por pregunta de negocio.|
|5|Explicar Centro de Ayuda, soporte y facturación/SQLs.|AM / SUP|dashboard|Cliente sabe dónde resolver dudas.|
|6|Definir rutina diaria/semanal/mensual de uso.|AM|meeting\_notes|Gerencia entiende ritual operativo.|
|7|Registrar dudas, acuerdos y próximos pasos.|AM|CRM / ticketing|Dudas repetidas alimentan FAQs.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Agendar alta|AM|AM|IMP, CLI-G|OPS|
|Presentar plataforma|AM / IMP|AM|PO|CLI-G, CLI-O|
|Explicar módulos operativos|IMP|AM|PO|CLI-G, CLI-O|
|Explicar soporte y FAQs|SUP / AM|SUP|PO|CLI-G|
|Explicar facturación/SQLs|AM / FIN|FIN|PO|CLI-G|
|Registrar acuerdos|AM|AM|OPS|DIR|

### **Controles mínimos**
- No hacer alta si checklist técnico no está completo.
- Grabar o documentar reunión.
- Cliente debe salir con ruta de soporte y videos.
## **P09. Primer uso y rutina del dashboard cliente**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Asegurar que el cliente adopte el dashboard con una rutina simple y orientada a decisiones.|
|Disparador|Cliente recibe acceso operativo post-alta.|
|Entrada|Usuario activo, dashboard disponible, datos conectados o estado de datos documentado.|
|Salida / DoD|Cliente entra, revisa módulos clave, entiende primeras métricas y sabe cuándo escalar dudas.|
|Frecuencia|Primeros 7 días y luego recurrente.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Cliente ingresa con usuario de Gerencia.|CLI-G|auth\_events|Medir login inicial.|
|2|Revisa navegación general y filtros de fecha/canal.|CLI-G|dashboard\_events|Evitar lectura incorrecta.|
|3|Revisa Estrategia, Embudo y Calidad para lectura ejecutiva.|CLI-G|dashboard\_events|Gerencia identifica valor inicial.|
|4|Revisa Seguimiento y Conversaciones para entender operación diaria.|CLI-G / CLI-O|dashboard\_events|Validar que datos/conversaciones sean visibles.|
|5|Descarga o revisa Reportes si aplica.|CLI-G|report\_events|Medir uso de reportes.|
|6|Si hay duda, consulta Centro de Ayuda antes de WhatsApp.|CLI-G|help\_center\_events|Reducir soporte básico.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Ingresar y revisar dashboard|CLI-G|CLI-G|AM|AM, OPS|
|Medir login y eventos|SYS|TECH|PO|AM|
|Guiar lectura ejecutiva|AM|AM|PO|CLI-G|
|Guiar operación diaria|IMP / AM|AM|CLI-O|SUP|
|Atender dudas de primer uso|SUP|SUP|AM, IMP|PO|

### **Controles mínimos**
- Alertar internamente si no hay login en primeros días.
- Registrar dudas frecuentes.
- No permitir que soporte reemplace la capacitación básica: remitir a videos cuando aplica.
## **P10. Operación diaria de leads, conversaciones y seguimiento**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Mantener la operación comercial del cliente trazable y accionable dentro del sistema.|
|Disparador|Leads/conversaciones entran por canales conectados o equipo cliente actualiza estados.|
|Entrada|Leads, mensajes, estados, tareas, calificación, ventas manuales y eventos de seguimiento.|
|Salida / DoD|Leads gestionados, conversaciones auditables, seguimiento actualizado y datos confiables para reportes.|
|Frecuencia|Diaria.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Sistema recibe lead o conversación desde canal conectado.|SYS|leads / conversations|Debe guardar origen, fecha y company\_id.|
|2|Automatización/IA clasifica, normaliza o resume según configuración.|SYS|automation\_logs|Aplicar reglas aprobadas.|
|3|Equipo cliente revisa seguimiento y casos pendientes.|CLI-O / CLI-G|dashboard|Uso diario para acción comercial.|
|4|Cliente actualiza estados, ventas o información faltante cuando sea manual.|CLI-O|lead\_events|Evitar datos incompletos.|
|5|Gerencia revisa desempeño y cuellos de botella.|CLI-G|dashboard\_events|Ritual semanal recomendado.|
|6|Simplia monitorea anomalías de datos o caída de canal.|OPS / TECH|monitoring / tickets|Escalar incidentes si afecta operación.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Capturar leads/conversaciones|SYS|TECH|IMP|OPS, CLI-G|
|Clasificar/normalizar por IA|SYS|PO|TECH, IMP|AM|
|Gestionar seguimiento comercial|CLI-O|CLI-G|AM|OPS|
|Registrar ventas/manual updates|CLI-O|CLI-G|AM|SYS|
|Monitorear anomalías|OPS / TECH|OPS|SUP, IMP|AM|

### **Controles mínimos**
- company\_id obligatorio en toda data.
- Logs de automatización para depurar errores.
- Alertas si canal deja de recibir datos o dashboard queda vacío inesperadamente.
## **P11. Uso del Centro de Ayuda, Tutoriales y FAQs**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Resolver dudas básicas por autoservicio antes de consumir soporte humano.|
|Disparador|Cliente tiene duda de navegación, módulo, datos, facturación o soporte.|
|Entrada|Videos, FAQs, buscador simple, categorías y botón/contacto de soporte.|
|Salida / DoD|Duda resuelta por autoservicio o escalada con contexto mínimo.|
|Frecuencia|Cada duda funcional o primer uso.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Cliente entra a Centro de Ayuda desde dashboard.|CLI-G / CLI-O|help\_center\_events|Debe estar visible y ordenado por módulos.|
|2|Busca por tema, módulo o revisa “Empieza aquí”.|CLI-G / CLI-O|help\_center\_events|Priorizar videos críticos.|
|3|Visualiza video o FAQ correspondiente.|CLI-G / CLI-O|video\_events|Medir consumo de ayuda.|
|4|Si no resuelve, usa botón de soporte con mensaje prellenado.|CLI-G / CLI-O|support\_request|Debe incluir empresa, módulo, descripción y captura si aplica.|
|5|Sistema registra evento de escalamiento.|SYS|help\_center\_events / tickets|Permite medir gaps de ayuda.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Publicar centro de ayuda|PO / TECH|PO|SUP, IMP|AM|
|Consultar video/FAQ|CLI-G / CLI-O|CLI-G|SUP|AM|
|Escalar desde ayuda|CLI-G / CLI-O|CLI-G|SUP|AM|
|Registrar eventos de ayuda|SYS|TECH|PO|SUP|
|Medir dudas no resueltas|SUP|SUP|PO|DIR|

### **Controles mínimos**
- Videos primero, FAQs después, soporte como excepción.
- Toda duda repetida 3 veces debe evaluarse como FAQ o video.
- El Centro de Ayuda debe incluir facturación y SQLs.
## **P12. Mantenimiento de Tutoriales y FAQs**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Convertir dudas repetidas y tickets cerrados en contenido de autoservicio para reducir soporte futuro.|
|Disparador|Ticket cerrado, duda repetida, cambio de módulo o mejora UX detectada.|
|Entrada|Tickets, mensajes de WhatsApp, dudas frecuentes, cambios de producto, métricas de búsqueda/video.|
|Salida / DoD|FAQ/video actualizado, marcado como publicado y comunicado internamente.|
|Frecuencia|Semanal durante MVP; inmediato si el cambio afecta operación crítica.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Revisar tickets cerrados de la semana.|SUP|support\_tickets|Filtrar dudas repetidas y bugs comunes.|
|2|Identificar contenidos nuevos o desactualizados.|SUP / PO|faq\_backlog|Regla: duda repetida 3 veces = candidata.|
|3|Redactar FAQ o actualizar guion/video.|PO / SUP|faq\_items / tutorial\_videos|Lenguaje operativo y corto.|
|4|Validar exactitud con Producto/Implementación.|PO|content\_review|Evitar instrucciones incorrectas.|
|5|Publicar contenido y registrar versión.|PO / TECH|help\_center|Marcar fecha y responsable.|
|6|Informar a soporte y AM sobre nuevo recurso.|SUP|internal\_update|Permite remitir clientes al recurso correcto.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Revisar tickets cerrados|SUP|SUP|OPS|PO|
|Priorizar contenido|PO|PO|SUP, AM|DIR|
|Crear FAQ/video|PO / SUP|PO|IMP|AM|
|Publicar contenido|TECH / PO|PO|SUP|AM, OPS|
|Comunicar actualización|SUP|SUP|PO|AM, IMP|

### **Controles mínimos**
- No publicar contenido técnico sin validación.
- Mantener fecha/versión por contenido.
- Medir reducción de tickets por categoría después de publicar.
## **P13. Soporte por WhatsApp por empresa**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Dar acompañamiento cercano a los primeros clientes sin perder trazabilidad operativa.|
|Disparador|Cliente necesita ayuda y no resolvió con Centro de Ayuda.|
|Entrada|Grupo WhatsApp por empresa, participantes limitados, reglas de uso, mensaje de bienvenida.|
|Salida / DoD|Caso entendido, respondido o convertido a ticket interno.|
|Frecuencia|Durante los primeros 20 clientes o hasta migración a canal general.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Crear grupo con nombre “SimpliaLeads | [Empresa]”.|SUP / AM|support\_channels|Máximo gerencia + 1-2 usuarios adicionales del cliente.|
|2|Enviar mensaje de bienvenida y reglas.|AM / SUP|WhatsApp|Explicar horarios, información mínima y uso de FAQs.|
|3|Recibir solicitud del cliente.|SUP|WhatsApp|Pedir módulo, descripción y captura si falta contexto.|
|4|Responder si es duda simple y remitir a video/FAQ.|SUP|WhatsApp / help\_center|No crear ticket si no requiere seguimiento.|
|5|Crear ticket si es bug, datos, pagos, plan, cancelación, configuración o caso relevante.|SUP|support\_tickets|WhatsApp no es fuente oficial.|
|6|Cerrar conversación con resumen y siguiente paso.|SUP|WhatsApp / ticket|Evitar hilos abiertos sin dueño.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Crear grupo por empresa|SUP|AM|OPS|CLI-G|
|Definir participantes|AM|AM|CLI-G, SUP|OPS|
|Atender mensajes|SUP|SUP|AM|OPS|
|Crear ticket desde caso relevante|SUP|SUP|OPS|AM|
|Escalar a técnico/comercial/finanzas|SUP|SUP|TECH, AM, FIN|CLI-G|

### **Controles mínimos**
- No crear grupo general con todos los clientes.
- WhatsApp es canal de conversación; support\_tickets es fuente oficial.
- Limitar participantes para reducir ruido.
## **P14. Registro, clasificación y priorización de tickets**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Convertir solicitudes relevantes en tickets trazables con categoría, prioridad, responsable y SLA.|
|Disparador|Caso relevante llega por WhatsApp, dashboard, facturación, correo o operación interna.|
|Entrada|Empresa, descripción, módulo, captura/link, impacto, usuario solicitante y canal de origen.|
|Salida / DoD|Ticket creado, clasificado, priorizado, asignado y con SLA definido.|
|Frecuencia|Cada caso relevante.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Crear ticket con código visible o interno.|SUP / OPS|support\_tickets|No dejar casos relevantes solo en WhatsApp.|
|2|Registrar empresa, módulo, categoría y descripción.|SUP|support\_tickets|Categorías: uso, datos, reportes, conversaciones, seguimiento, facturación, pagos, plan, cancelación, técnico.|
|3|Asignar prioridad P0-P3 según impacto.|SUP|support\_tickets|P0 mismo día; P1 24h; P2 24-48h; P3 48-72h hábiles.|
|4|Asignar responsable interno.|SUP / OPS|support\_tickets.assigned\_to|Todo ticket debe tener dueño.|
|5|Definir estado inicial y SLA due date.|SYS / SUP|support\_tickets|Estado inicial: Nuevo o En revisión.|
|6|Notificar responsable y AM si afecta relación.|SYS / SUP|notifications|Evitar tickets invisibles.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Crear ticket|SUP|SUP|OPS|AM|
|Clasificar categoría|SUP|SUP|PO|OPS|
|Asignar prioridad/SLA|SUP|SUP|OPS|AM|
|Asignar responsable|OPS / SUP|OPS|TECH, FIN, AM|DIR|
|Notificar escalamiento|SYS / SUP|SUP|OPS|CLI-G si aplica|

### **Controles mínimos**
- P0/P1 deben tener alertas internas.
- Tickets sin responsable no están permitidos.
- Si falta información, estado = Esperando cliente.
## **P15. Resolución, cierre y aprendizaje de tickets**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Resolver casos con trazabilidad, comunicar solución y convertir aprendizajes en mejoras del producto o documentación.|
|Disparador|Ticket asignado en estado Nuevo/En revisión/Escalado.|
|Entrada|Ticket, responsable, evidencia, logs, contexto cliente y SLA.|
|Salida / DoD|Ticket resuelto/cerrado, cliente informado, causa registrada y candidato a FAQ/video/bug/backlog marcado.|
|Frecuencia|Cada ticket abierto.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Responsable analiza el caso y actualiza estado.|SUP / TECH / FIN / AM|support\_tickets|Estados: En revisión, Escalado técnico/comercial, Esperando cliente.|
|2|Solicitar información adicional si falta evidencia.|SUP|WhatsApp / ticket|Mover a Esperando cliente.|
|3|Resolver o ejecutar acción correctiva.|Responsable asignado|ticket / sistema|Registrar qué se hizo.|
|4|Comunicar solución al cliente o AM.|SUP / AM|WhatsApp / email|Lenguaje claro y siguiente paso.|
|5|Marcar ticket como Resuelto y luego Cerrado.|SUP|support\_tickets|Cierre administrativo con resolución.|
|6|Clasificar aprendizaje: FAQ, video, bug, mejora UX o no aplica.|SUP / PO|support\_tickets|Alimenta mejora continua.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Diagnosticar ticket|Responsable asignado|SUP|TECH/FIN/AM según caso|OPS|
|Resolver acción|Responsable asignado|Responsable asignado|SUP|AM, CLI-G|
|Comunicar solución|SUP / AM|SUP|Responsable asignado|CLI-G|
|Cerrar ticket|SUP|SUP|OPS|AM|
|Marcar aprendizaje|SUP / PO|PO|IMP, TECH|DIR|

### **Controles mínimos**
- No cerrar sin resolución o motivo.
- Incumplimientos de SLA deben quedar visibles.
- Cada ticket cerrado debe evaluarse como mejora documental/producto.
## **P16. Facturación recurrente y control de pagos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Mantener al cliente informado y a Simplia con control financiero de pagos, vencimientos y estados.|
|Disparador|Inicio/cierre de ciclo mensual, próxima fecha de pago o comprobante recibido.|
|Entrada|Suscripción, plan, monto base, extras, próxima fecha de pago, comprobantes y estado de cuenta.|
|Salida / DoD|Billing record actualizado, estado de pago correcto, cliente informado y cuenta activa/suspendida según regla.|
|Frecuencia|Mensual y cuando exista pago/comprobante.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Generar o revisar registro de cobro del periodo.|FIN / SYS|billing\_records|Base + extras estimados/finales.|
|2|Mostrar en dashboard plan, método, estado y próxima fecha.|SYS|billing\_module|Gerencia debe entender cuánto y cuándo paga.|
|3|Recibir comprobante o confirmación de pago manual.|CLI-G / FIN|billing\_records / storage|MVP sin conciliación automática.|
|4|Validar pago manualmente.|FIN|banco / billing\_records|Confirmar monto, periodo y empresa.|
|5|Actualizar estado: pending, under\_review, paid, overdue, suspended, cancelled.|FIN / OPS|subscriptions / billing\_records|Audit logs obligatorios.|
|6|Notificar cliente si está pagado, vencido o requiere información.|SYS / FIN|email / WhatsApp|Evitar sorpresas de bloqueo.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Generar/revisar cobro|FIN|FIN|OPS|DIR|
|Mostrar facturación en dashboard|SYS|TECH|PO, FIN|CLI-G|
|Recibir comprobante|FIN / OPS|FIN|CLI-G|AM|
|Validar pago|FIN|FIN|OPS|AM|
|Actualizar estado financiero|FIN / OPS|FIN|TECH|AM, CLI-G|
|Suspender por mora si aplica|OPS|DIR|FIN, AM|CLI-G|

### **Controles mínimos**
- Cambio de estado financiero siempre auditado.
- No suspender sin criterio interno y comunicación previa si aplica.
- Diferenciar estimado de cargo final.
## **P17. Monitoreo de consumo de SQLs y cargos adicionales**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Controlar uso de SQLs, anticipar cargos extra y detectar oportunidades de upgrade o riesgo de consumo.|
|Disparador|Generación de SQLs durante ciclo vigente o revisión de facturación.|
|Entrada|Plan, SQLs incluidos, SQLs usados, precio por SQL extra, definición vigente de SQL.|
|Salida / DoD|Consumo actualizado, alertas al 70/90/100%, extras calculados y visibilidad para cliente/finanzas.|
|Frecuencia|Continuo; revisión semanal y cierre mensual.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Registrar cada SQL generado según definición aprobada.|SYS|billing\_usage / lead\_events|Debe ser trazable al lead/evento.|
|2|Calcular SQLs restantes y extras.|SYS|billing\_usage|remaining = max(0, included - used).|
|3|Mostrar estado de consumo en facturación.|SYS|billing\_module|Normal 0-70%, atención 71-90%, crítico 91-100%, excedido >100%.|
|4|Disparar alertas internas/cliente al 70%, 90% y 100%.|SYS|events / notifications|Permite anticipar cargos o upgrade.|
|5|Revisar clientes con uso >80% como candidatos a upgrade.|AM / FIN|admin\_dashboard|Vincular a rentabilidad.|
|6|Cerrar ciclo con extras finales validados.|FIN|billing\_records|Evitar reclamos por diferencia entre estimado y final.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Registrar SQLs|SYS|TECH|PO|FIN|
|Calcular consumo y extras|SYS|TECH|FIN|CLI-G|
|Mostrar alertas de consumo|SYS|PO|FIN, AM|CLI-G|
|Revisar upgrade por consumo|AM|AM|FIN|DIR|
|Cerrar extras del ciclo|FIN|FIN|OPS|CLI-G, AM|

### **Controles mínimos**
- La definición de SQL debe estar congelada por periodo o comunicada si cambia.
- Extra charge estimado no debe presentarse como factura final.
- Auditar SQLs extra cobrables.
## **P18. Solicitud de cambio de plan**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Gestionar upgrades o downgrades sin automatizar cambios sensibles durante el MVP.|
|Disparador|Cliente solicita cambio desde módulo de facturación o AM detecta oportunidad/necesidad.|
|Entrada|Plan actual, plan solicitado, motivo, consumo, rentabilidad, fecha efectiva deseada.|
|Salida / DoD|Solicitud registrada, evaluada, aprobada/rechazada/programada y cliente informado.|
|Frecuencia|Bajo demanda.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Cliente solicita cambio desde facturación o vía AM.|CLI-G / AM|plan\_change\_requests|Registrar motivo y plan solicitado.|
|2|Sistema marca solicitud como pending.|SYS|plan\_change\_requests|No cambia plan automáticamente.|
|3|AM revisa motivo, uso y relación comercial.|AM|admin\_dashboard|Validar oportunidad o riesgo.|
|4|Finanzas revisa impacto de precio, extras y margen.|FIN|financial\_metrics|Especialmente downgrades.|
|5|Aprobar, rechazar o programar cambio.|AM / FIN / DIR|plan\_change\_requests|Definir fecha efectiva.|
|6|Actualizar suscripción manualmente y notificar.|OPS / FIN|subscriptions / audit\_logs|Cambio auditado.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Solicitar cambio|CLI-G / AM|CLI-G|AM|FIN|
|Registrar solicitud|SYS|TECH|PO|OPS|
|Evaluar comercialmente|AM|AM|FIN|DIR|
|Evaluar margen|FIN|FIN|AM|DIR|
|Aprobar/programar|AM / FIN|DIR|OPS|CLI-G|
|Aplicar cambio|OPS / FIN|OPS|TECH|AM, CLI-G|

### **Controles mínimos**
- No aplicar cambios automáticos en MVP.
- Todo cambio debe tener fecha efectiva.
- Downgrades deben revisar riesgo de churn y margen.
## **P19. Solicitud de cancelación**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Registrar y gestionar cancelaciones con oportunidad de retención, trazabilidad y cierre ordenado.|
|Disparador|Cliente solicita cancelar desde facturación, WhatsApp, AM o soporte.|
|Entrada|Empresa, suscripción, motivo, comentarios, estado de cuenta, fecha solicitada.|
|Salida / DoD|Solicitud pending/approved/rejected/completed, plan de retención o baja ejecutada y datos protegidos según política.|
|Frecuencia|Bajo demanda.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Registrar solicitud de cancelación con motivo.|CLI-G / AM / SUP|cancellation\_requests|No resolver solo por WhatsApp.|
|2|Marcar cliente como at\_risk si aún no está cancelado.|OPS / SYS|companies|Activar revisión de retención.|
|3|AM contacta a Gerencia para entender causa.|AM|CRM / cancellation\_requests|Velocidad crítica para evitar churn silencioso.|
|4|Finanzas revisa pagos pendientes y cargos.|FIN|billing\_records|Definir obligaciones pendientes.|
|5|Dirección/AM decide retención, downgrade, pausa o baja.|AM / DIR|cancellation\_requests|Registrar decisión.|
|6|Si se completa baja, actualizar subscription cancelled y company churned/cancelled.|OPS / FIN|subscriptions / companies / audit\_logs|Cierre auditado.|
|7|Documentar aprendizaje de churn.|AM / PO|churn\_notes / backlog|Motivo alimenta producto/pricing/soporte.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Registrar cancelación|SUP / AM / SYS|AM|CLI-G|OPS|
|Contactar cliente|AM|AM|DIR|SUP|
|Revisar deuda/cargos|FIN|FIN|AM|CLI-G|
|Definir decisión final|DIR / AM|DIR|FIN, PO|OPS|
|Ejecutar baja|OPS / FIN|OPS|TECH|AM, CLI-G|
|Registrar aprendizaje|AM / PO|PO|SUP|DIR|

### **Controles mínimos**
- Cancelaciones siempre como ticket/solicitud formal.
- No borrar datos sin política definida.
- Motivo de cancelación obligatorio.
## **P20. Revisión de valor y renovación del primer mes**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Asegurar que el cliente vea valor antes del segundo cobro y reducir churn temprano.|
|Disparador|Día 20-30 del primer ciclo o antes de renovación.|
|Entrada|Uso del dashboard, SQLs, tickets, reportes, adopción, métricas comerciales, feedback del cliente.|
|Salida / DoD|Cliente renovado, upgrade/downgrade/cancelación gestionada o plan de recuperación definido.|
|Frecuencia|Primer mes de cada cliente y luego mensual/trimestral según plan.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Monitorear adopción durante días 1-20.|AM / OPS|dashboard\_events / admin|Login, uso, tickets, consumo y dudas.|
|2|Detectar riesgo: bajo uso, muchos tickets, pago vencido o poca claridad de valor.|AM / SYS|company\_health|Marcar at\_risk si aplica.|
|3|Preparar resumen de valor: métricas, aprendizajes y acciones.|AM|value\_review\_doc|Debe conectar uso con impacto comercial.|
|4|Agendar o enviar revisión de valor a Gerencia.|AM|calendar / email|Ideal antes del vencimiento.|
|5|Realizar conversación de renovación/valor.|AM|meeting\_notes|Confirmar valor, dudas y siguiente paso.|
|6|Registrar decisión: renueva, upgrade, downgrade, cancela o requiere recuperación.|AM|CRM / companies|Actualizar estado interno.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Monitorear adopción|AM / OPS|AM|SUP, PO|DIR|
|Detectar riesgo|AM / SYS|AM|OPS|DIR|
|Preparar resumen de valor|AM|AM|FIN, SUP|CLI-G|
|Realizar revisión|AM|AM|DIR|CLI-G|
|Registrar decisión|AM|AM|OPS, FIN|DIR|

### **Controles mínimos**
- El cliente no debe renovar solo porque vence el mes; debe entender valor.
- Revisión de valor obligatoria para clientes nuevos.
- Clientes at\_risk deben tener owner y acción concreta.
## **P21. Administración interna de empresas, estados, planes y permisos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Centralizar control interno de clientes, estados, planes, proyectos, permisos y salud operativa.|
|Disparador|Alta, pago, cambio de plan, suspensión, cancelación, cambio operativo o revisión interna.|
|Entrada|companies, projects, subscriptions, plans, users, tickets, billing, métricas y costos.|
|Salida / DoD|Vista interna actualizada y auditable de cada empresa.|
|Frecuencia|Diaria y por evento crítico.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Revisar lista de empresas y estados.|OPS|admin\_dashboard|Estados: lead, pending\_payment, payment\_review, onboarding, active, at\_risk, suspended, cancelled/churned.|
|2|Actualizar owner interno y datos de empresa cuando cambien.|OPS|companies|Evitar cuentas sin dueño.|
|3|Gestionar estados de proyecto/canal.|IMP / OPS|projects|Documentar activo, pendiente, fallido, suspendido.|
|4|Gestionar planes activos y límites.|FIN / OPS|plans / subscriptions|Solo usuarios autorizados.|
|5|Gestionar roles internos y permisos.|OPS / TECH|internal\_users|Principio de mínimo privilegio.|
|6|Auditar toda edición crítica.|SYS|audit\_logs|Valores antes/después cuando aplique.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Revisar empresas/estados|OPS|OPS|AM, FIN|DIR|
|Actualizar datos empresa|OPS|OPS|AM|SUP|
|Gestionar proyectos/canales|IMP / OPS|OPS|TECH|AM|
|Gestionar planes/límites|FIN / OPS|FIN|DIR, TECH|AM|
|Gestionar permisos internos|OPS / TECH|DIR|PO|Equipo interno|
|Auditar cambios|SYS|TECH|OPS|DIR|

### **Controles mínimos**
- Permisos separados por rol.
- Finanzas sensible restringido.
- Toda edición manual crítica en audit\_logs.
## **P22. Revisión diaria de operación y SLA**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Controlar tickets abiertos, clientes bloqueados, pagos pendientes, activaciones y riesgos operativos.|
|Disparador|Inicio de cada día hábil.|
|Entrada|Dashboard interno, tickets, pagos pendientes, empresas en onboarding, alertas de canal, SLA.|
|Salida / DoD|Lista priorizada de acciones del día con responsables y SLA claros.|
|Frecuencia|Diaria.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Revisar pagos pendientes de aprobación.|OPS / FIN|payment\_reviews|Priorizar cuentas bloqueadas.|
|2|Revisar tickets nuevos, vencidos y por vencer.|SUP / OPS|support\_tickets|P0/P1 primero.|
|3|Revisar empresas en onboarding y altas pendientes.|OPS / IMP|companies / checklist|Evitar cuentas pagadas sin avance.|
|4|Revisar alertas de canal/datos/dashboard.|OPS / TECH|monitoring|Detectar caídas o datos vacíos.|
|5|Asignar responsables y deadlines del día.|OPS|daily\_ops\_board|Ninguna acción crítica sin dueño.|
|6|Escalar a Dirección bloqueos críticos.|OPS|internal\_alerts|P0, mora estratégica, churn, cliente grande.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Revisar pagos pendientes|FIN / OPS|FIN|AM|DIR|
|Revisar tickets/SLA|SUP|SUP|OPS|DIR|
|Revisar onboarding|OPS / IMP|OPS|AM|DIR|
|Revisar alertas técnicas|TECH / OPS|TECH|SUP|AM|
|Asignar acciones diarias|OPS|OPS|SUP, FIN, IMP|DIR|
|Escalar bloqueos|OPS|DIR|AM|Equipo interno|

### **Controles mínimos**
- Todo P0 debe tener dueño el mismo día.
- Pagos pendientes no pueden quedar sin revisión >24h hábiles.
- Clientes pagados sin alta deben aparecer en dashboard interno.
## **P23. Revisión semanal financiera y rentabilidad por cliente**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Medir si cada cliente aporta margen real considerando revenue, WhatsApp, IA, Chatwoot, soporte y operación.|
|Disparador|Cierre semanal o reunión de gestión.|
|Entrada|MRR, SQLs, costos variables, horas soporte, tickets, pagos pendientes, plan, uso.|
|Salida / DoD|Clientes rentables/no rentables, acciones de pricing, soporte, upgrade o corrección operativa.|
|Frecuencia|Semanal.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Actualizar costos variables por cliente.|FIN|company\_costs|IA, WhatsApp/API, hosting, herramientas, Chatwoot.|
|2|Actualizar costo de soporte por cliente.|SUP / FIN|support\_tickets / company\_costs|Horas x costo hora interno.|
|3|Calcular revenue, margen bruto y margen contribución.|FIN / SYS|financial\_metrics|Usar fórmula estándar.|
|4|Identificar clientes no rentables o con soporte excesivo.|FIN / DIR|admin\_dashboard|Definir acción.|
|5|Revisar candidatos a upgrade por uso 80-100% o >100%.|AM / FIN|billing\_usage|Acción comercial.|
|6|Registrar decisiones y responsables.|DIR / OPS|weekly\_finance\_notes|Seguimiento la semana siguiente.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Actualizar costos|FIN|FIN|TECH, OPS|DIR|
|Actualizar soporte por cliente|SUP / FIN|FIN|OPS|DIR|
|Calcular rentabilidad|FIN / SYS|FIN|DIR|AM|
|Definir acciones por cliente|DIR / AM|DIR|FIN, PO|OPS|
|Ejecutar upgrade/corrección|AM / OPS|AM|FIN|DIR|

### **Controles mínimos**
- No evaluar margen solo por hosting.
- Chatwoot incremental y soporte humano deben incluirse.
- Clientes Growth/Scale con costos altos deben revisarse para upgrade/Enterprise.
## **P24. Revisión mensual SaaS metrics, pricing y salud de cartera**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Controlar crecimiento, retención, expansión, contracción y unit economics del SaaS.|
|Disparador|Cierre mensual.|
|Entrada|MRR, ARR, ARPA, churn, expansion MRR, contraction MRR, clientes activos, at\_risk, tickets y rentabilidad.|
|Salida / DoD|Reporte mensual de salud SaaS y decisiones de producto, pricing, soporte y ventas.|
|Frecuencia|Mensual.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Cerrar base de clientes activos y estados del mes.|OPS / FIN|companies / subscriptions|Evitar contar cuentas no activas como MRR real.|
|2|Calcular MRR, ARR, ARPA, churn, expansion y contraction.|FIN / SYS|saas\_metrics|Usar fórmulas consistentes.|
|3|Revisar cohortes: nuevos, renovados, at\_risk, cancelados.|AM / FIN|admin\_dashboard|Conectar datos con causas.|
|4|Analizar tickets, uso y rentabilidad por plan.|DIR / PO|support / financial\_metrics|Detectar fricción de producto o plan mal diseñado.|
|5|Tomar decisiones: límites, pricing, soporte, roadmap, automatización.|DIR|monthly\_review|Priorizar margen y escalabilidad.|
|6|Comunicar acciones a equipo.|DIR / OPS|internal\_notes|Responsables y deadlines.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Cerrar base mensual|OPS / FIN|FIN|AM|DIR|
|Calcular SaaS metrics|FIN / SYS|FIN|DIR|Equipo interno|
|Analizar salud cartera|DIR / AM|DIR|FIN, PO|OPS|
|Definir decisiones|DIR|DIR|PO, FIN, AM|Equipo interno|
|Ejecutar seguimiento|OPS|DIR|AM, TECH, SUP|FIN|

### **Controles mínimos**
- Separar MRR activo de cuentas pending/onboarding no operativas si no corresponde.
- Churn y downgrade deben registrar motivo.
- Toda decisión de pricing debe contrastarse con costos reales.
## **P25. Gestión de ambientes, herramientas y costos técnicos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Mantener operación técnica controlada en desarrollo, staging y producción con costos visibles.|
|Disparador|Alta de plataforma, nuevo cliente, nueva integración, aumento de volumen o revisión de costos.|
|Entrada|Frontend, backend/API, Supabase, n8n, Chatwoot, WhatsApp, LLM, monitoring, backups y dominios.|
|Salida / DoD|Ambientes definidos, herramientas activas, costos validados y responsable técnico/financiero asignado.|
|Frecuencia|Mensual y por cambio técnico relevante.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Mantener inventario de herramientas y ambientes.|TECH / FIN|technical\_inventory|Dev, staging/QA y producción.|
|2|Validar costos fijos de plataforma.|FIN / TECH|costs\_sheet|Hosting, DB, n8n, Chatwoot, monitoring, backups.|
|3|Validar costos marginales por cliente.|FIN / TECH|company\_costs|WhatsApp, IA, storage, n8n, Chatwoot incremental.|
|4|Revisar límites de uso por plan.|PO / FIN|plans|Evitar que Starter/Growth destruyan margen.|
|5|Revisar seguridad, backups y monitoring.|TECH|monitoring / backup\_logs|Producción requiere control mínimo.|
|6|Reportar desviaciones de costo a Dirección.|FIN|monthly\_review|Acciones de pricing/automatización.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Inventariar herramientas|TECH|TECH|FIN|DIR|
|Validar costos fijos|FIN|FIN|TECH|DIR|
|Validar costos marginales|FIN / TECH|FIN|OPS|DIR|
|Definir límites de uso|PO / FIN|DIR|AM, TECH|OPS|
|Mantener backups/monitoring|TECH|TECH|OPS|DIR|

### **Controles mínimos**
- Producción no debe compartir credenciales/datos con desarrollo.
- Costos por cliente deben medirse desde MVP.
- Backups deben probarse, no solo existir.
## **P26. Auditoría, seguridad y cambios críticos**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Asegurar que cambios sensibles de estado, plan, pago, permisos y datos queden controlados y trazables.|
|Disparador|Cualquier cambio manual o automático crítico en plataforma.|
|Entrada|Usuario interno, entidad afectada, valor anterior, valor nuevo, motivo, timestamp.|
|Salida / DoD|Registro en audit\_logs, permiso validado y cambio ejecutado o bloqueado.|
|Frecuencia|Continuo.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Definir lista de acciones críticas auditables.|PO / TECH|audit\_policy|Pagos, planes, estados, tickets críticos, costos, cancelaciones, permisos.|
|2|Validar permisos antes de ejecutar acción.|SYS|middleware / RBAC|Mínimo privilegio.|
|3|Registrar cambio con before/after, usuario y fecha.|SYS|audit\_logs|No editable por usuarios comunes.|
|4|Mostrar historial a roles internos autorizados.|SYS|admin\_dashboard|Transparencia operativa.|
|5|Revisar auditoría ante incidentes o reclamos.|OPS / TECH|audit\_logs|Resolver disputas de pago/plan/estado.|
|6|Ajustar permisos si se detecta abuso o error.|DIR / OPS / TECH|internal\_users|Cierre de brechas.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Definir acciones auditables|PO / TECH|DIR|FIN, OPS|Equipo interno|
|Validar permisos|SYS|TECH|OPS|DIR|
|Registrar audit log|SYS|TECH|OPS|DIR|
|Revisar auditoría|OPS / TECH|OPS|FIN, AM|DIR|
|Ajustar permisos|OPS / TECH|DIR|PO|Equipo interno|

### **Controles mínimos**
- No usar usuarios compartidos para acciones críticas.
- Facturación y costos solo para roles autorizados.
- Toda aprobación/rechazo de pago debe ser auditable.
## **P27. Migración futura de soporte a WhatsApp general y chatbot**

|**Campo**|**Detalle**|
| :- | :- |
|Objetivo|Escalar el soporte cuando los grupos individuales de WhatsApp ya no sean sostenibles.|
|Disparador|Más de 20 clientes, alto volumen de soporte, pérdida de trazabilidad o decisión operativa.|
|Entrada|Base de conocimiento, tickets históricos, FAQs, videos, canal oficial WhatsApp y reglas de escalamiento.|
|Salida / DoD|Clientes migrados a canal oficial, grupos archivados y soporte centralizado con ticketing/chatbot según fase.|
|Frecuencia|Una vez al superar umbral operativo; luego mantenimiento continuo.|

### **Paso a paso operativo**

|**#**|**Actividad**|**Responsable primario**|**Registro / sistema**|**Control operativo**|
| :- | :- | :- | :- | :- |
|1|Definir fecha y alcance de migración.|DIR / OPS|migration\_plan|No improvisar con clientes activos.|
|2|Preparar canal oficial y flujo de ticketing.|TECH / SUP|support\_channels|Validar recepción, mensajes y escalamiento.|
|3|Comunicar cambio a cada cliente.|AM / SUP|WhatsApp / email|Explicar que no habrá grupo general compartido.|
|4|Archivar grupos individuales cuando aplique.|SUP|support\_channels|Mantener historial necesario.|
|5|Activar chatbot de soporte cuando base de conocimiento esté madura.|TECH / PO|support\_bot|Entrenar con FAQs, tutoriales, facturación y troubleshooting.|
|6|Medir reducción de tiempo de respuesta y tickets repetidos.|SUP / OPS|support\_metrics|Ajustar base de conocimiento.|

### **RACI por actividad**

|**Actividad**|**R**|**A**|**C**|**I**|
| :- | :- | :- | :- | :- |
|Decidir migración|DIR|DIR|OPS, SUP|AM, FIN|
|Preparar canal oficial|TECH / SUP|OPS|PO|AM|
|Comunicar a clientes|AM / SUP|AM|OPS|CLI-G|
|Archivar grupos|SUP|SUP|OPS|AM|
|Implementar chatbot|TECH / PO|PO|SUP|DIR|
|Medir impacto|SUP / OPS|OPS|PO|DIR|

### **Controles mínimos**
- Nunca crear grupo general con todos los clientes.
- El canal oficial debe crear trazabilidad.
- Chatbot solo cuando la base de conocimiento sea suficientemente confiable.
# **5. Checklists maestros**
## **5.1 Checklist de cuenta lista para alta**
- Pago aprobado y aceptación legal registrada.
- Empresa y usuario principal creados con permisos correctos.
- Workspace/proyecto creado y asociado a company\_id.
- Canales conectados o estado de integración documentado.
- Embudo, estados comerciales y definición de SQL configurados.
- Contexto empresarial cargado.
- Reportes críticos activos: gerencial, operación comercial, rendimiento de equipo y calidad de leads.
- Filtros por canal y fecha probados.
- Exportación de reportes probada.
- Módulo Tutoriales + FAQs visible.
- Grupo de WhatsApp por empresa creado si aplica.
- Link de acceso validado antes de enviarlo al cliente.
## **5.2 Checklist de ticket válido**
- Empresa asociada.
- Módulo o área afectada.
- Categoría.
- Prioridad P0-P3.
- Estado.
- Responsable asignado.
- SLA due date.
- Descripción clara.
- Evidencia: captura, link, conversación, log o ejemplo.
- Resolución final y aprendizaje marcado: FAQ, video, bug, mejora UX o no aplica.
## **5.3 Checklist de cierre mensual**
- Billing records revisados.
- Pagos pendientes y vencidos actualizados.
- SQLs incluidos, usados, extras y cargos revisados.
- MRR, ARR y ARPA calculados.
- Churn, downgrades, upgrades y expansion MRR registrados.
- Costos por cliente actualizados.
- Rentabilidad por cliente revisada.
- Clientes at\_risk con responsable y acción.
- Decisiones de pricing/límites/backlog documentadas.
# **6. Definition of Done global del MVP operativo**
- Cada proceso crítico tiene responsable, accountable, estado y registro.
- El pago inicial bloquea correctamente el acceso operativo hasta aprobación manual.
- La alta de cliente solo ocurre con checklist técnico completo.
- El cliente puede entender dashboard, facturación, SQLs, soporte y Centro de Ayuda.
- Los grupos de WhatsApp por empresa existen solo como canal de conversación, no como sistema oficial.
- Todo caso relevante queda registrado como ticket interno.
- Los cambios de plan y cancelaciones no se ejecutan automáticamente en MVP; se registran, revisan y auditan.
- Simplia puede calcular rentabilidad por cliente y detectar cuentas no rentables.
- Los eventos críticos y cambios manuales quedan en audit\_logs.
- El equipo puede revisar operación diaria, finanzas semanales y métricas SaaS mensuales.
Documento operativo interno | Versión 1.0
