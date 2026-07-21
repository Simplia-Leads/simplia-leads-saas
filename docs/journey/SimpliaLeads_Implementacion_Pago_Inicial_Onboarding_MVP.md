SimpliaLeads | Implementacion MVP - Pago inicial de onboarding

**SIMPLIALEADS**

**Documento formal de implementacion**

Pago inicial de onboarding, carga de comprobantes y verificacion manual

|<p>**Definicion ejecutiva**</p><p>Para el MVP, el cliente podra crear su cuenta y seleccionar transferencia bancaria como metodo de pago inicial. Debera subir entre 1 y 3 comprobantes. Simplia validara manualmente el pago. Hasta que el pago sea aprobado, el cliente no podra crear proyectos ni acceder al dashboard operativo.</p>|
| :- |

|**Producto**|SimpliaLeads|
| :- | :- |
|**Modulo**|Onboarding - Pago inicial|
|**Version**|MVP v1.0|
|**Perfil inicial**|Gerencia por empresa|
|**Estado objetivo**|Cuenta habilitada solo despues de aprobacion manual del pago|
|**Documento**|Especificacion funcional y tecnica para implementacion|

# **1. Objetivo del documento**
Este documento define la implementacion formal del flujo de pago inicial dentro del onboarding de SimpliaLeads. El objetivo es establecer una puerta de control antes de habilitar el uso operativo de la plataforma: el cliente puede crear cuenta y cargar comprobantes, pero no puede crear proyectos hasta que Simplia valide manualmente el pago.

|<p>**Principio rector**</p><p>Crear cuenta no significa activar cuenta. La activacion operativa de la empresa depende exclusivamente del estado payment\_approved.</p>|
| :- |

# **2. Alcance de implementacion MVP**
- **Incluye:** pantalla de metodo de pago, transferencia bancaria, carga de hasta 3 comprobantes, pantalla bloqueante de revision, aprobacion/rechazo manual y desbloqueo de creacion de proyectos.
- **No incluye:** cobro automatico con pasarela, conciliacion bancaria automatica, facturacion recurrente mensual o modulo completo de cobranzas dentro del dashboard. Esos componentes pertenecen a la segunda parte del proceso.
- **Restriccion clave:** el boton de pago online debe mostrarse como Disponible proximamente y permanecer deshabilitado durante el MVP.


# **3. Actores y responsabilidades**

|**Actor**|**Responsabilidad**|**Permisos MVP**|
| :- | :- | :- |
|Cliente - Gerencia|Crear cuenta, seleccionar transferencia, subir comprobantes y esperar aprobacion.|Solo onboarding hasta aprobacion. Despues puede crear proyectos.|
|Equipo Simplia - Operaciones/Admin|Revisar comprobantes, validar ingreso bancario y aprobar/rechazar pago.|Acceso a cola interna de pagos pendientes.|
|Sistema SimpliaLeads|Guardar archivos, estados, auditoria, notificaciones y bloquear rutas protegidas.|Aplicar reglas de acceso segun payment\_status.|

# **4. Journey funcional del cliente**

|Cliente crea cuenta<br>`        `↓<br>Sistema crea empresa en estado pending\_payment<br>`        `↓<br>Cliente visualiza dos metodos de pago<br>`        `↓<br>Transferencia bancaria disponible / boton de pago disponible proximamente<br>`        `↓<br>Cliente sube de 1 a 3 comprobantes<br>`        `↓<br>Sistema envia pago a revision manual<br>`        `↓<br>Cliente queda bloqueado en pantalla de espera<br>`        `↓<br>Simplia aprueba o rechaza<br>`        `↓<br>Si aprueba: se habilita creacion de proyectos<br>Si rechaza: cliente debe subir nuevos comprobantes|
| :- |

|**Etapa**|**Pantalla / Estado**|**Accion del cliente**|**Resultado esperado**|
| :- | :- | :- | :- |
|1|Cuenta creada|Completa registro inicial.|Empresa creada con estado pending\_payment.|
|2|Metodo de pago|Selecciona Transferencia bancaria.|Sistema muestra datos bancarios e instrucciones.|
|3|Carga de comprobantes|Sube entre 1 y 3 archivos.|Archivos guardados y asociados a empresa/usuario.|
|4|Revision pendiente|Espera validacion de Simplia.|Acceso operativo bloqueado.|
|5A|Pago aprobado|Entra nuevamente a la plataforma.|Puede crear su primer proyecto.|
|5B|Pago rechazado|Revisa motivo y carga comprobantes correctos.|Permanece bloqueado hasta aprobacion.|

# **5. Reglas de negocio obligatorias**
1. El cliente puede crear cuenta, pero la empresa inicia como pending\_payment.
1. Transferencia bancaria es el unico metodo de pago activo en el MVP.
1. El boton de pago online se muestra, pero debe estar deshabilitado con etiqueta Disponible proximamente.
1. El cliente debe subir minimo 1 comprobante y maximo 3 comprobantes.
1. La carga de comprobantes no activa la cuenta automaticamente.
1. La aprobacion del pago debe ser manual y ejecutada por un usuario interno autorizado de Simplia.
1. Mientras payment\_status sea distinto de approved, el cliente no puede crear proyectos.
1. Si el pago es rechazado, el cliente debe ver el motivo y puede volver a subir comprobantes.
1. Si el pago es aprobado, el sistema habilita la creacion de proyectos y cambia la empresa a active.
1. Toda aprobacion, rechazo o carga de comprobantes debe quedar auditada.

|<p>**Regla critica de bloqueo**</p><p>Ninguna ruta operativa debe depender solo de validacion visual del frontend. El bloqueo debe ejecutarse en backend/middleware usando el payment\_status de la empresa.</p>|
| :- |

# **6. Estados del flujo**

|**Estado tecnico**|**Descripcion**|**Acceso permitido**|
| :- | :- | :- |
|account\_created|Usuario y empresa creados, sin metodo de pago confirmado.|Onboarding basico.|
|payment\_method\_selected|Cliente selecciono transferencia bancaria.|Pantallas de pago.|
|payment\_proof\_uploaded|Cliente cargo al menos un comprobante.|Revision de estado y soporte.|
|payment\_pending\_review|Pago enviado a revision manual.|Bloqueado; no puede crear proyectos.|
|payment\_approved|Pago validado por Simplia.|Creacion de proyectos habilitada.|
|payment\_rejected|Pago no validado o incompleto.|Puede subir nuevos comprobantes; sigue bloqueado.|
|project\_creation\_enabled|Empresa habilitada operativamente.|Acceso a creacion de proyectos y dashboard segun permisos.|

# **7. Pantallas MVP requeridas**

|**Pantalla**|**Contenido minimo**|**Acciones**|
| :- | :- | :- |
|Seleccion de metodo de pago|Cards para Transferencia bancaria y Boton de pago. El boton online debe tener badge Disponible proximamente.|Elegir transferencia bancaria.|
|Datos de transferencia|Banco, tipo de cuenta, numero de cuenta, titular, RUC/ID, monto, concepto sugerido e instrucciones.|Continuar a carga de comprobantes.|
|Carga de comprobantes|Uploader para 1 a 3 archivos; campos de monto, fecha, banco origen, referencia y comentario opcional.|Enviar comprobante para revision.|
|Estado de revision|Mensaje de pago recibido, fecha de envio, archivos enviados y estado Pendiente de aprobacion.|Contactar soporte o cerrar sesion.|
|Pago rechazado|Motivo visible del rechazo y opcion de volver a cargar comprobantes.|Reemplazar/subir comprobantes.|
|Pago aprobado|Confirmacion de cuenta habilitada.|Crear primer proyecto.|

# **8. Copy UX recomendado**

|**Momento**|**Texto recomendado**|
| :- | :- |
|Transferencia bancaria|Realiza una transferencia bancaria a la cuenta de Simplia y sube el comprobante de pago. Nuestro equipo validara manualmente la transferencia antes de habilitar tu cuenta.|
|Boton de pago|El pago en linea estara disponible proximamente.|
|Carga de comprobantes|Sube hasta 3 capturas o comprobantes de pago. Una vez enviados, nuestro equipo revisara el pago manualmente.|
|Revision pendiente|<p>Recibimos tu comprobante de pago. Tu cuenta sera habilitada despues de la aprobacion manual de Simplia.</p><p></p><p>MAIL</p>|
|Intento de acceso bloqueado|<p>Tu pago inicial todavia esta pendiente de verificacion. Podras acceder a esta seccion cuando el equipo de Simplia apruebe tu pago.</p><p></p><p></p><p>MAIL </p>|
|Aprobacion|<p>Tu pago fue aprobado. Ya puedes comenzar a crear tus proyectos dentro de SimpliaLeads.</p><p></p><p>MAIL</p>|
|Rechazo|<p>No pudimos validar tu comprobante de pago. Revisa el motivo y vuelve a subir un comprobante valido.</p><p></p><p>MAIL</p>|

# **9. Bloqueo de acceso y rutas protegidas**
El sistema debe validar el estado de pago en cada intento de acceso a rutas operativas. El bloqueo debe ser server-side/middleware para evitar accesos directos por URL.

|**Tipo de ruta**|**Ejemplos**|**Regla**|
| :- | :- | :- |
|Permitidas antes de aprobacion|/onboarding/payment, /onboarding/payment-status, /terms, /support, /logout|Disponibles mientras payment\_status != approved.|
|Bloqueadas antes de aprobacion|/projects/new, /dashboard, /agent, /settings, /reports, /conversations|Redirigir a /onboarding/payment-status.|
|Permitidas despues de aprobacion|Creacion de proyectos y dashboard operativo|Disponibles cuando payment\_status == approved.|

|Guard condition sugerido:<br><br>if company.payment\_status !== 'approved':<br>`    `redirect('/onboarding/payment-status')<br><br>if company.payment\_status === 'approved' and company.project\_creation\_enabled === true:<br>`    `allow\_access()|
| :- |

# **10. Proceso interno de verificacion manual**
- Cada comprobante enviado debe aparecer en una cola interna de pagos pendientes.
- El equipo de Simplia revisa los archivos y valida el ingreso contra la cuenta bancaria.
- El equipo puede aprobar, rechazar o solicitar informacion adicional.
- Toda decision debe guardar usuario interno, fecha, comentario y estado resultante.

|**Accion interna**|**Resultado tecnico**|**Mensaje al cliente**|
| :- | :- | :- |
|Aprobar pago|payment\_status = approved; company.status = active; project\_creation\_enabled = true.|Tu pago fue aprobado. Ya puedes crear tu primer proyecto.|
|Rechazar pago|payment\_status = rejected; company.status = pending\_payment; project\_creation\_enabled = false.|No pudimos validar tu comprobante. Revisa el motivo y vuelve a subirlo.|
|Solicitar informacion|payment\_status = requires\_information; acceso operativo bloqueado.|Necesitamos informacion adicional para validar tu pago.|

# **11. Modelo de datos recomendado**
## **11.1 Tabla companies**

|**Campo**|**Tipo**|**Descripcion**|
| :- | :- | :- |
|id|uuid|Identificador de la empresa.|
|name|text|Nombre comercial de la empresa.|
|status|text|pending\_payment / active / suspended.|
|payment\_status|text|pending / pending\_review / approved / rejected / requires\_information.|
|project\_creation\_enabled|boolean|Habilita o bloquea la creacion de proyectos.|
|created\_at|timestamp|Fecha de creacion de empresa.|
|activated\_at|timestamp|Fecha de activacion operativa.|

## **11.2 Tabla payment\_proofs**

|**Campo**|**Tipo**|**Descripcion**|
| :- | :- | :- |
|id|uuid|Identificador del comprobante.|
|company\_id|uuid|Empresa asociada.|
|user\_id|uuid|Usuario que subio el comprobante.|
|file\_url|text|URL o path seguro del archivo.|
|file\_type|text|png / jpg / jpeg / pdf.|
|file\_name|text|Nombre original del archivo.|
|amount\_declared|numeric|Monto declarado por el cliente.|
|transfer\_date|date|Fecha indicada de transferencia.|
|source\_bank|text|Banco origen.|
|transfer\_reference|text|Referencia bancaria, si aplica.|
|status|text|uploaded / under\_review / approved / rejected.|
|uploaded\_at|timestamp|Fecha de carga.|

## **11.3 Tabla payment\_reviews**

|**Campo**|**Tipo**|**Descripcion**|
| :- | :- | :- |
|id|uuid|Identificador de revision.|
|company\_id|uuid|Empresa revisada.|
|reviewed\_by|uuid|Usuario interno de Simplia que reviso.|
|review\_status|text|approved / rejected / requires\_information.|
|review\_comment|text|Comentario visible o interno de revision.|
|reviewed\_at|timestamp|Fecha de revision.|

# **12. Reglas de archivos, seguridad y auditoria**

|**Categoria**|**Regla MVP**|
| :- | :- |
|Formatos permitidos|PNG, JPG, JPEG y PDF.|
|Limite de archivos|Minimo 1, maximo 3 comprobantes por envio.|
|Peso maximo sugerido|5 MB por archivo.|
|Almacenamiento|Bucket privado con URL firmada o acceso restringido a usuarios internos autorizados.|
|Inmutabilidad|Comprobantes aprobados no deben ser editables por el cliente.|
|Auditoria|Registrar cargas, reemplazos, aprobaciones, rechazos, usuario responsable y timestamp.|
|Permisos internos|Solo usuarios internos autorizados pueden aprobar o rechazar pagos.|

# **13. Eventos y notificaciones**

|**Evento**|**Disparador**|**Uso**|
| :- | :- | :- |
|account\_created|Cliente completa registro.|Tracking de inicio de onboarding.|
|bank\_transfer\_selected|Cliente elige transferencia.|Tracking de metodo elegido.|
|payment\_proof\_uploaded|Cliente sube archivo.|Auditoria y notificacion interna.|
|payment\_submitted\_for\_review|Cliente envia comprobantes.|Cambio a pending\_review.|
|payment\_approved|Simplia aprueba pago.|Activacion de cuenta.|
|payment\_rejected|Simplia rechaza pago.|Mantener bloqueo y solicitar nuevo comprobante.|
|project\_creation\_unlocked|Pago aprobado y permisos habilitados.|Permitir siguiente etapa del onboarding.|

|**Notificacion**|**Destinatario**|**Contenido minimo**|
| :- | :- | :- |
|Comprobante recibido|Cliente|Confirmacion de recepcion y aviso de revision manual.|
|Nuevo pago pendiente|Equipo Simplia|Empresa, usuario, monto declarado, fecha y link a revision.|
|Pago aprobado|Cliente|Cuenta habilitada y boton Crear primer proyecto.|
|Pago rechazado|Cliente|Motivo de rechazo y boton para volver a subir comprobante.|

# **14. Casos limite que debe cubrir el MVP**

|**Caso**|**Comportamiento esperado**|
| :- | :- |
|Cliente intenta entrar al dashboard por URL directa|Redirigir a pantalla de estado de pago.|
|Cliente sube archivo no permitido|Bloquear carga y mostrar formatos aceptados.|
|Cliente sube mas de 3 archivos|Bloquear el cuarto archivo.|
|Cliente cierra sesion durante revision|Al volver a entrar, debe ver estado pendiente.|
|Pago rechazado|Mostrar motivo y habilitar nueva carga.|
|Pago aprobado|Deshabilitar edicion de comprobantes aprobados y habilitar creacion de proyectos.|
|Error al cargar archivo|Mantener estado anterior y permitir reintento.|
|Aprobacion manual accidental|Registrar auditoria; correccion solo por rol interno autorizado.|

# **15. Criterios de aceptacion**

|**ID**|**Criterio**|
| :- | :- |
|AC-01|El cliente puede crear una cuenta sin acceso operativo inmediato.|
|AC-02|La pantalla de pago muestra transferencia bancaria disponible y boton de pago online como Disponible proximamente.|
|AC-03|El cliente puede subir minimo 1 y maximo 3 comprobantes.|
|AC-04|El sistema valida formato y peso de archivo antes de enviar.|
|AC-05|Despues de enviar comprobantes, la empresa queda en payment\_pending\_review.|
|AC-06|El cliente no puede crear proyectos mientras el pago no este aprobado.|
|AC-07|El equipo Simplia puede aprobar o rechazar manualmente el pago.|
|AC-08|Si se aprueba, se habilita project\_creation\_enabled y la empresa pasa a active.|
|AC-09|Si se rechaza, el cliente ve motivo y puede volver a subir comprobantes.|
|AC-10|Todas las acciones relevantes quedan registradas en auditoria.|
|AC-11|El sistema notifica al cliente y al equipo interno en los cambios criticos.|
|AC-12|Las rutas operativas estan protegidas desde backend/middleware, no solo desde frontend.|


# **16. Plan de implementacion recomendado**

|**Frente**|**Tareas**|
| :- | :- |
|Frontend onboarding|Pantallas de metodo de pago, datos bancarios, carga de comprobantes, estado pendiente, rechazo y aprobacion.|
|Backend/API|Endpoints para cargar comprobantes, consultar estado, enviar a revision, aprobar/rechazar y actualizar empresa.|
|Base de datos|Crear/ajustar companies, payment\_proofs y payment\_reviews.|
|Storage|Configurar bucket privado, validacion de tipo/peso y acceso restringido.|
|Admin interno|Cola de pagos pendientes con vista de archivos y acciones de aprobar/rechazar.|
|Seguridad|Middleware de bloqueo por payment\_status y roles internos para aprobacion.|
|Notificaciones|Emails o mensajes internos para comprobante recibido, nuevo pago pendiente, aprobado y rechazado.|
|QA|Pruebas de flujo feliz, rechazo, acceso bloqueado, carga invalida, maximo 3 archivos y reintentos.|

# **17. Definition of Done**
- El cliente puede completar el flujo de pago por transferencia sin asistencia tecnica.
- El cliente queda bloqueado correctamente mientras el pago esta pendiente.
- Simplia puede revisar, aprobar y rechazar pagos desde una vista interna.
- La aprobacion desbloquea exclusivamente la creacion de proyectos y el acceso operativo posterior.
- El rechazo mantiene el bloqueo y permite correccion por parte del cliente.
- El sistema guarda auditoria completa de cargas y revisiones.
- El boton de pago online queda visible pero deshabilitado como Disponible proximamente.
- El flujo esta documentado y testeado con los criterios de aceptacion definidos.

|<p>**Resultado esperado del MVP**</p><p>El pago inicial queda implementado como una puerta de seguridad comercial y operativa. Simplia evita activar cuentas sin pago confirmado y mantiene un flujo simple mientras desarrolla automatizacion de pagos en una fase posterior.</p>|
| :- |

Confidencial - Uso interno Simplia
