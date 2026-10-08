# Chatwoot Cloud: guía operativa de integraciones de redes sociales

**Requisitos, permisos, pasos y escenarios para Facebook, Instagram,
WhatsApp y TikTok**

> **Material de referencia técnica interna** (runbook operativo de Chatwoot Cloud, no se muestra al cliente). Documentos hermanos: `GUIA_WHATSAPP.html`, `GUIA_FACEBOOK.html`, `GUIA_INSTAGRAM.html` y `GUIA_TIKTOK.html` (las guías simples para el cliente, en `guias-simples-integraciones/`), y `docs/integraciones/CANALES_DE_CHATWOOT.md` (el runbook vigente de cómo el producto real conecta estos canales hoy — autoservicio para WhatsApp, asistido vía ticket de soporte para Facebook/Instagram/TikTok). El `.docx` es el master visual —las 5 capturas de pantalla reales de Chatwoot— este `.md` es una conversión de solo texto.

Este documento inicia desde un punto ya definido: el workspace de
Chatwoot Cloud ya existe y el equipo implementador tiene acceso. No
cubre contratación, creación de cuenta ni infraestructura self-hosted.
Su objetivo es validar qué falta en Meta/TikTok, conectar cada canal y
definir qué hacer en escenarios con varios negocios, páginas, números o
workspaces.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>DECISION: decisión principal</strong></p>
<p>En Chatwoot Cloud no se crea una app de Meta for Developers para
conectar Facebook, Instagram, TikTok ni WhatsApp con Embedded Signup. La
app de Meta solo entra si WhatsApp se configura por Manual Setup
avanzado.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

| **Regla operativa** | **Aplicación práctica** | **Riesgo que evita** |
|----|----|----|
| El cliente conserva la propiedad | El cliente inicia sesión, autoriza permisos y mantiene 2FA/códigos bajo su control. | Evita que un proveedor quede como dueño de páginas, números o portafolios. |
| Un canal o número = un inbox | Cada Página, Instagram, número WhatsApp o TikTok se conecta como bandeja independiente. | Evita mezcla de conversaciones, reportes, agentes y permisos. |
| No crear apps sin diagnóstico | Si un activo no aparece, primero se revisan permisos, portafolio y sesión. | Evita resolver un problema de acceso con una configuración técnica innecesaria. |
| No tocar lo que ya funciona | Las integraciones activas se auditan antes de modificar o revocar permisos. | Evita interrupciones en producción. |

# 1. Alcance y uso del documento

| **Punto** | **Definición** |
|----|----|
| Aplicación | Integraciones nativas de redes sociales en Chatwoot Cloud. |
| Canales cubiertos | Facebook Messenger, Instagram DM, WhatsApp Cloud API y TikTok Business Messaging. |
| Responsable de activos | El cliente o negocio propietario de las cuentas, páginas, portafolios y números. |
| Responsable de implementación | El equipo que configura Chatwoot, guía la autorización, asigna agentes y documenta pruebas. |
| Fuera de alcance | Railway, Docker, variables de entorno, Super Admin y configuración Self-Hosted. |

| **Momento** | **Actividad** | **Resultado esperado** |
|----|----|----|
| Antes de conectar | Inventariar activos, validar permisos, definir responsables y agentes. | La sesión no se bloquea por falta de acceso. |
| Durante la conexión | El cliente autoriza; el implementador crea inboxes y selecciona activos correctos. | Cada canal queda conectado en su bandeja. |
| Después de conectar | Probar entrada/salida, asignación, responsables y limitaciones. | Integración aprobada con evidencia. |

# 2. Términos operativos

| **Término** | **Definición operativa** | **Uso dentro de la integración** |
|----|----|----|
| Chatwoot | Plataforma donde llegan y se responden conversaciones. | Centraliza mensajes por inbox. |
| Inbox o bandeja | Instancia de un canal conectado a Chatwoot. | Cada inbox tiene agentes, reglas, reportes y configuración propia. |
| Perfil personal de Facebook | Cuenta real de la persona que inicia sesión. | Recibe permisos; no representa al negocio. |
| Portafolio comercial de Meta | Contenedor empresarial de páginas, Instagram, WhatsApp, personas y permisos. | Define propiedad y acceso a los activos. |
| Meta Business Suite | Interfaz donde se administran portafolios, activos y permisos. | Se usa para validar si el usuario puede conectar. |
| Página de Facebook | Página oficial del negocio. | Base para conectar Messenger. |
| Instagram Business | Cuenta profesional empresarial de Instagram. | Requisito para recibir DMs en Chatwoot. |
| WABA | WhatsApp Business Account dentro de Meta. | Contiene los números de WhatsApp Platform. |
| Embedded Signup | Flujo guiado de Meta dentro de Chatwoot para WhatsApp. | Ruta recomendada: evita tokens y webhooks manuales. |
| Manual Setup | Configuración técnica de WhatsApp desde Meta Developer Console. | Solo para casos avanzados o bloqueados por Embedded Signup. |

# 3. Responsabilidades

| **Actividad** | **Cliente / negocio** | **Equipo implementador** |
|----|----|----|
| Definir responsable interno | Designa una persona con autoridad real sobre los activos. | Valida que esa persona esté presente en la sesión. |
| Iniciar sesión en Facebook, Instagram, WhatsApp o TikTok | Ejecuta con sus propias cuentas. | Guía la navegación y verifica pantallas. |
| Aprobar permisos OAuth | Autoriza permisos solicitados por Meta/TikTok. | Explica qué se está autorizando y para qué. |
| Crear inboxes en Chatwoot | Valida nombres y canales. | Ejecuta configuración en Chatwoot Cloud. |
| Asignar agentes | Define quién atiende cada canal. | Configura accesos según la lista aprobada. |
| Pruebas de mensajes | Envía/valida mensajes reales. | Documenta resultado y evidencia. |
| Seguridad | No comparte contraseñas, 2FA, tokens ni códigos. | No solicita ni almacena claves personales. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: control de propiedad</strong></p>
<p>Las cuentas, páginas, números, WABAs y portafolios deben pertenecer
al cliente o estar compartidos formalmente. El equipo implementador no
debe reclamar activos de un cliente dentro del portafolio de
otro.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 4. Checklist previo

## 4.1 Responsable autorizado

**☐** Nombre, cargo, correo y teléfono del responsable definidos.

**☐** Acceso al Facebook personal que administra el portafolio y las
páginas.

**☐** Doble factor de autenticación activo y teléfono de verificación
disponible.

**☐** Permiso interno para aprobar accesos de Meta, WhatsApp, Instagram
y TikTok.

**☐** Capacidad de recibir SMS o llamada para validar número WhatsApp.

## 4.2 Activos mínimos por canal

| **Canal** | **Debe existir antes de conectar** | **Validación previa** |
|----|----|----|
| Facebook | Página oficial del negocio. | El usuario puede seleccionarla y tiene permisos suficientes. |
| Instagram | Cuenta Instagram Business. | Se puede iniciar sesión y aceptar gestión de mensajes. |
| WhatsApp | Número definido, WABA existente o flujo para crearlo. | El número no está bloqueado por otro proveedor o flujo sin resolver. |
| TikTok | Cuenta TikTok Business. | Región elegible y mensajes directos habilitados. |
| Agentes | Lista de usuarios que atenderán. | Correo, canal, supervisor y horario definidos. |

## 4.3 Controles de seguridad

**☐** No compartir contraseñas ni códigos de doble autenticación.

**☐** No borrar integraciones existentes antes de tener pruebas
completas del nuevo flujo.

**☐** No revocar permisos masivos durante diagnóstico.

**☐** Registrar qué usuario autorizó cada canal y en qué fecha.

**☐** Definir quién asume cargos de WhatsApp/Meta.

**☐** Mantener una ficha por negocio: portafolio, página, Instagram,
WABA, número, TikTok, usuario autorizador y estado.

# 5. Preparación de Meta Business

Esta sección aplica a Facebook, Instagram y WhatsApp. TikTok se autoriza
por separado. La validación principal es propiedad + permisos + activo
correcto.

| **Paso** | **Acción** | **Criterio de aceptación** |
|----|----|----|
| 1 | Entrar a business.facebook.com con el perfil personal del responsable. | El usuario ve el selector de negocio/portafolio. |
| 2 | Seleccionar el portafolio comercial que pertenece al negocio. | El nombre legal/comercial coincide con el cliente o grupo dueño. |
| 3 | Crear portafolio si no existe. | Datos básicos completos: nombre, correo, país, web/dominio, dirección y teléfono si Meta los solicita. |
| 4 | Activar 2FA del responsable y administradores clave. | 2FA activo antes de autorizar integraciones. |
| 5 | Agregar o confirmar Página de Facebook. | La Página aparece en activos del portafolio o está compartida formalmente. |
| 6 | Confirmar Instagram Business. | La cuenta es profesional/business y está bajo control del negocio. |
| 7 | Confirmar WABA/número o preparar Embedded Signup. | El número puede verificarse y no tiene un bloqueo de proveedor anterior. |
| 8 | Asignar activos al usuario que conectará. | El usuario tiene permisos suficientes sobre cada página, Instagram, WABA/número. |
| 9 | Preparar verificación de negocio si Meta la solicita. | Documentos, dominio y datos coherentes disponibles. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: si un activo no aparece en Meta</strong></p>
<p>Detener el flujo. Primero se corrige propiedad, portafolio, permisos
o sesión. Si el activo no aparece en Meta Business Suite, normalmente
tampoco aparecerá correctamente en Chatwoot.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

**Fuente oficial:** [<u>Meta Business
Suite</u>](https://business.facebook.com/)

**Fuente oficial:** [<u>Meta - crear portafolio
comercial</u>](https://www.facebook.com/business/help/1710077379203657)

**Fuente oficial:** [<u>Meta - personas y
permisos</u>](https://www.facebook.com/business/help/2169003770027706)

**Fuente oficial:** [<u>Meta - asignar
activos</u>](https://www.facebook.com/business/help/325571851329683)

# 6. Decisión sobre app de Meta for Developers

| **Situación** | **¿Crear app de Meta?** | **Decisión** |
|----|----|----|
| Facebook Messenger en Chatwoot Cloud | No | Usar login de Facebook desde Chatwoot y seleccionar la Página. |
| Instagram directo en Chatwoot Cloud | No | Usar Continue with Instagram y aceptar permisos de mensajes. |
| WhatsApp Embedded Signup | No | Usar flujo guiado de Meta desde Chatwoot; se configuran tokens y webhooks automáticamente. |
| WhatsApp Manual Setup | Sí | Solo si Embedded Signup no aplica o hay una razón técnica documentada. |
| TikTok | No | Se autoriza desde TikTok Business, no desde Meta. |
| Segundo negocio o segunda página no aparece | No como primer paso | Crear una app no corrige falta de permisos, propiedad o sesión equivocada. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>DECISION: regla de uso</strong></p>
<p>La app de Meta pertenece al escenario avanzado de WhatsApp Manual
Setup. Para integraciones estándar de Chatwoot Cloud, la prioridad es
revisar permisos y usar los flujos OAuth/Embedded oficiales.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

**Fuente oficial:** [<u>Chatwoot - WhatsApp
overview</u>](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel)

**Fuente oficial:** [<u>Chatwoot - WhatsApp Manual
Setup</u>](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow)

# 7. Integración de Facebook Messenger

| **Requisito** | **Validación** |
|----|----|
| Página oficial | Debe ser la Página que recibirá mensajes. |
| Permisos | El usuario que autoriza puede administrar o conectar la Página. |
| Portafolio | Recomendado que la Página esté en el portafolio correcto o compartida formalmente. |
| App de Meta | No se crea para Chatwoot Cloud. |

| **1** | Abrir Chatwoot Cloud: Settings \> Inboxes \> Add Inbox. |
|:--:|----|
| **2** | Seleccionar Messenger/Facebook. |
| **3** | Iniciar sesión con el Facebook personal autorizado. |
| **4** | Aceptar todos los permisos requeridos por Facebook. |
| **5** | Seleccionar la Página exacta del negocio. |
| **6** | Agregar agentes al inbox. |
| **7** | Probar con un mensaje real enviado a la Página desde una cuenta externa. |

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/redes_media/media/image1.jpg"
style="width:5.8in;height:3.36136in"
alt="Selección de Página durante la conexión de Facebook." />

Selección de Página durante la conexión de Facebook. - [<u>Chatwoot -
Facebook
channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel)

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: si Facebook no aparece</strong></p>
<p>Revisar sesión, permisos, asignación de activo, propiedad del
portafolio y permisos rechazados durante OAuth. No crear una app como
primer diagnóstico.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 8. Integración de Instagram

| **Requisito** | **Validación** |
|----|----|
| Instagram Business | La cuenta debe ser profesional/business. |
| Permiso de mensajes | Durante OAuth se debe aceptar acceso y administración de mensajes. |
| Página de Facebook | No es obligatoria en la ruta directa actual; sí aplica en la ruta vía Facebook. |
| App de Meta | No se crea para Chatwoot Cloud. |

| **1** | Confirmar que Instagram sea Business.                          |
|:-----:|----------------------------------------------------------------|
| **2** | Abrir Chatwoot: Settings \> Inboxes \> Add Inbox \> Instagram. |
| **3** | Seleccionar Continue with Instagram.                           |
| **4** | Iniciar sesión con la cuenta Instagram correcta.               |
| **5** | Aceptar permiso para acceder y administrar mensajes.           |
| **6** | Agregar agentes al inbox.                                      |
| **7** | Probar con un DM real desde otra cuenta.                       |

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/redes_media/media/image2.jpg"
style="width:5.75in;height:5.04722in"
alt="Conexión directa de Instagram desde Chatwoot Cloud." />

Conexión directa de Instagram desde Chatwoot Cloud. - [<u>Chatwoot -
Instagram direct
login</u>](https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login)

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: si Instagram no aparece</strong></p>
<p>Confirmar tipo Business, sesión correcta, permisos aceptados y si la
cuenta está vinculada o reclamada por otra Página/portafolio.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 9. Integración de WhatsApp

WhatsApp requiere definir el estado del número antes de conectar. La
ruta recomendada para Chatwoot Cloud es Embedded Signup.

| **Situación del número** | **Acción** | **Observación** |
|----|----|----|
| Nuevo o libre | Conectar por Embedded Signup y verificar por SMS/llamada. | Escenario más directo. |
| WhatsApp Business App en celular | Intentar coexistencia si Meta la ofrece en el flujo. | No borrar la app ni desinstalar antes de validar. |
| Otro proveedor API/BSP | Planificar migración o liberación. | No conectar el mismo número en dos proveedores API a la vez. |
| Otro flujo Embedded activo | Revisar migración o desconexión del flujo anterior. | Evitar duplicidad de configuración. |
| Número personal | No recomendado. | Usar número empresarial dedicado. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: historial y coexistencia</strong></p>
<p>La coexistencia puede permitir usar WhatsApp Business App y Chatwoot
con el mismo número si Meta muestra esa opción. No asumir importación de
historial anterior en Chatwoot; registrar esa limitación antes de
producción.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

## 9.1 Embedded Signup

| **1** | Abrir Chatwoot: Settings \> Inboxes \> Add Inbox \> WhatsApp. |
|:--:|----|
| **2** | Seleccionar WhatsApp Cloud y Connect with WhatsApp Business. |
| **3** | Iniciar sesión con el Facebook que administra el portafolio correcto. |
| **4** | Seleccionar o crear el WABA del negocio. |
| **5** | Agregar número nuevo o seleccionar número existente si Meta permite coexistencia/migración. |
| **6** | Verificar el número por SMS o llamada. |
| **7** | Confirmar nombre visible y requisitos de negocio. |
| **8** | Regresar a Chatwoot, asignar agentes y probar mensajes entrantes/salientes. |

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/redes_media/media/image3.jpg"
style="width:5.8in;height:3.69091in"
alt="Opciones de WhatsApp Cloud dentro de Chatwoot." />

Opciones de WhatsApp Cloud dentro de Chatwoot. - [<u>Chatwoot - WhatsApp
channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel)

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/redes_media/media/image4.jpg"
style="width:5.55in;height:4.79318in"
alt="Referencia de coexistencia de WhatsApp Business App con Cloud API." />

Referencia de coexistencia de WhatsApp Business App con Cloud API. -
[<u>Chatwoot - WhatsApp
coexistence</u>](https://www.chatwoot.com/blog/enhanced-whatsapp-templates-coexistence-and-small-fixes)

## 9.2 Manual Setup

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>NO HACER: uso restringido</strong></p>
<p>Manual Setup se usa solo si Embedded Signup no aplica o si el
proyecto requiere una configuración técnica administrada desde Meta
Developer Console.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

**☐** Crear o usar Meta Developer Account.

**☐** Crear app Business en el portafolio correcto.

**☐** Agregar producto WhatsApp a la app.

**☐** Crear System User y asignar permisos a WABA/app.

**☐** Generar token con permisos WhatsApp requeridos.

**☐** Copiar Phone Number ID y Business Account ID.

**☐** Crear inbox WhatsApp en Chatwoot y pegar número, IDs y token/API
key.

**☐** Copiar webhook URL y verification token de Chatwoot a Meta
Developer Console.

**☐** Suscribir evento messages.

**Fuente oficial:** [<u>Chatwoot - WhatsApp Embedded
Signup</u>](https://www.chatwoot.com/hc/user-guide/articles/1752129193-how-to-use-whatsapp-embedded-signup)

**Fuente oficial:** [<u>Chatwoot - problemas comunes de
WhatsApp</u>](https://www.chatwoot.com/hc/user-guide/articles/1768986869-common-whats_app-issues-and-how-to-fix-them)

# 10. Integración de TikTok

| **Requisito** | **Validación** |
|----|----|
| TikTok Business Account | La cuenta debe ser empresarial y estar en región elegible. |
| Mensajes directos | Configurar DMs para aceptar mensajes de todos cuando la región lo permita. |
| Inicio de conversación | El cliente debe iniciar la conversación. |
| Restricciones | Ventana de 48 horas, formatos limitados y límite operativo de mensajes antes de respuesta del cliente. |
| App de Meta | No aplica. |

| **1** | Confirmar que la cuenta sea TikTok Business. |
|:--:|----|
| **2** | Configurar Direct Messages para aceptar mensajes de todos si aplica. |
| **3** | Abrir Chatwoot: Settings \> Inboxes \> Add Inbox \> TikTok. |
| **4** | Seleccionar Continue with TikTok. |
| **5** | Autorizar permisos solicitados por TikTok. |
| **6** | Agregar agentes al inbox. |
| **7** | Probar con un DM real desde otra cuenta. |

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/redes_media/media/image5.jpg"
style="width:5.8in;height:4.48454in"
alt="Autorización de TikTok Business Account desde Chatwoot Cloud." />

Autorización de TikTok Business Account desde Chatwoot Cloud. -
[<u>Chatwoot - TikTok
channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1769595702-how-to-setup-a-tik_tok-channel)

# 11. Escenarios con varios negocios, páginas, números o workspaces

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>DECISION: criterio general</strong></p>
<p>Chatwoot permite crear varios inboxes. Meta permite administrar
varios activos en un portafolio, pero la decisión correcta depende de la
propiedad legal, permisos, aislamiento de datos y estado del
número/canal.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

| **Escenario** | **Se puede** | **Qué hacer** | **App de Meta** |
|----|----|----|----|
| Mismo dueño legal, otra Página/Instagram | Sí | Mantener en el mismo portafolio si corresponde y crear inbox nuevo por activo. | No. |
| Mismo dueño legal, otro número WhatsApp | Sí | Agregar número/WABA según disponibilidad de Meta y crear inbox separado. | No con Embedded; Manual solo si el caso lo exige. |
| Cliente o empresa legal independiente | Sí, pero separado | Usar portafolio propio del cliente. Recomendado separar también workspace si hay datos de distintos clientes. | No con Embedded; si Manual, app del portafolio del cliente. |
| Mismo portafolio con varios Chatwoot/workspaces | Posible, no recomendado para el mismo activo | Definir un único workspace productivo por canal. Si se migra, desconectar o reautorizar ordenadamente. | No resuelve duplicidad. |
| Mismo número WhatsApp en dos Chatwoot | No para uso productivo normal | Usar un solo inbox/espacio activo por número o planificar migración. | No con Embedded; Manual no debe duplicar proveedor activo. |
| Página o Instagram no aparece | Diagnóstico requerido | Revisar sesión, permisos, activo asignado, portafolio dueño y permisos OAuth. | No como primer paso. |

## 11.1 Proceso para agregar otro negocio o activo

| **1** | No modificar la integración que ya funciona. |
|:--:|----|
| **2** | Inventariar el nuevo activo: Página, Instagram, WABA, número, TikTok, dueño y portafolio actual. |
| **3** | Definir si pertenece al mismo dueño legal o a otro cliente/empresa. |
| **4** | Si es otro cliente, usar su propio portafolio o acceso partner; no mezclar activos de clientes distintos en un portafolio ajeno. |
| **5** | Asignar permisos al usuario que conectará. |
| **6** | Crear un inbox nuevo por canal o número. |
| **7** | Durante OAuth/Embedded, seleccionar únicamente el activo correcto. |
| **8** | Nombrar el inbox con negocio + canal + país/número si aplica. |
| **9** | Probar y documentar antes de aprobar. |

## 11.2 Cuando el cliente dice “otro chatbot”

| **Puede significar** | **Interpretación correcta** | **Decisión recomendada** |
|----|----|----|
| Otro canal del mismo negocio | Otro inbox dentro del mismo workspace. | Crear inbox separado. |
| Otro negocio del mismo grupo | Otro conjunto de activos dentro del mismo portafolio o grupo. | Separar por inbox; evaluar workspace separado si equipos/datos cambian. |
| Otro cliente | Otra empresa legal y otros activos. | Portafolio propio y, preferiblemente, workspace propio. |
| Mismo canal en dos Chatwoot | Duplicidad de integración. | Evitar; migrar o definir un solo Chatwoot productivo. |

# 12. Pruebas y aceptación

| **Prueba** | **Criterio de aceptación** |
|----|----|
| Mensaje entrante | Llega al inbox correcto desde una cuenta externa. |
| Respuesta saliente | El cliente recibe respuesta enviada desde Chatwoot. |
| Asignación | La conversación puede asignarse al agente correcto. |
| Identificación de canal | El canal, contacto e inbox coinciden con el activo conectado. |
| Permisos | Solo los agentes definidos ven la bandeja. |
| Limitaciones | Historial, coexistencia, región, pago o proveedor anterior quedan registrados. |

| **Canal** | **Entrada** | **Respuesta** | **Agentes** | **Aprobado** |
|-----------|-------------|---------------|-------------|--------------|
| Facebook  | ☐           | ☐             | ☐           | ☐            |
| Instagram | ☐           | ☐             | ☐           | ☐            |
| WhatsApp  | ☐           | ☐             | ☐           | ☐            |
| TikTok    | ☐           | ☐             | ☐           | ☐            |

**☐** Los activos siguen bajo propiedad del cliente.

**☐** No se compartieron contraseñas ni códigos 2FA.

**☐** Los agentes correctos tienen acceso.

**☐** Los costos de WhatsApp/Meta quedaron definidos.

**☐** Las limitaciones quedaron registradas.

**☐** El cliente aprobó pruebas por canal.

# 13. Diagnóstico rápido

| **Problema** | **Revisar primero** | **Acción** |
|----|----|----|
| No aparece Facebook | Sesión y acceso completo a la Página. | Cerrar sesiones equivocadas, confirmar permisos y reautorizar. |
| No aparece Instagram | Tipo de cuenta y sesión correcta. | Confirmar Business, usar ruta directa y aceptar gestión de mensajes. |
| WhatsApp no permite número | Proveedor anterior, OTP, coexistencia o migración. | Decidir coexistencia, migración o liberación antes de conectar. |
| Meta pide verificación | Estado del portafolio y documentos. | Preparar documentos legales, dominio y datos coherentes. |
| TikTok no recibe mensajes | DMs y región. | Activar mensajes de todos y revisar disponibilidad. |
| Segundo negocio no aparece | Propiedad, portafolio y permisos del nuevo activo. | No copiar configuración anterior sin revisar dueño y usuario autorizador. |
| Mensajes llegan al inbox incorrecto | Activo seleccionado durante OAuth. | Crear/reautorizar inbox con el activo correcto; no mezclar agentes ni canales. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>CUIDADO: orden de diagnóstico</strong></p>
<p>Primero permisos y propiedad. Luego sesión y OAuth. Después estado
del activo. Solo al final evaluar configuraciones avanzadas como Manual
Setup o app de Meta.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 14. Entregable final por negocio

**☐** Listado de inboxes conectados y fecha.

**☐** Listado de agentes por inbox.

**☐** Usuario que autorizó cada canal.

**☐** Portafolio, Página, Instagram, WABA, número y TikTok vinculados.

**☐** Resultado de pruebas por canal.

**☐** Limitaciones o pendientes documentados.

**☐** Responsable de costos WhatsApp/Meta.

**☐** Canal de soporte posterior.

# 15. Fuentes oficiales

**Chatwoot - canales e inboxes:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1677492191-adding-inboxes</u>](https://www.chatwoot.com/hc/user-guide/articles/1677492191-adding-inboxes)

**Chatwoot - Facebook channel:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel)

**Chatwoot - Instagram directo:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login</u>](https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login)

**Chatwoot - Instagram vía Facebook:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1677829420-how-to-setup-an-instagram-channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1677829420-how-to-setup-an-instagram-channel)

**Chatwoot - WhatsApp overview:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel)

**Chatwoot - WhatsApp Embedded Signup:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1752129193-how-to-use-whatsapp-embedded-signup</u>](https://www.chatwoot.com/hc/user-guide/articles/1752129193-how-to-use-whatsapp-embedded-signup)

**Chatwoot - WhatsApp Manual Setup:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow</u>](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow)

**Chatwoot - WhatsApp coexistencia:**
[<u>https://www.chatwoot.com/blog/enhanced-whatsapp-templates-coexistence-and-small-fixes</u>](https://www.chatwoot.com/blog/enhanced-whatsapp-templates-coexistence-and-small-fixes)

**Chatwoot - problemas comunes de WhatsApp:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1768986869-common-whats_app-issues-and-how-to-fix-them</u>](https://www.chatwoot.com/hc/user-guide/articles/1768986869-common-whats_app-issues-and-how-to-fix-them)

**Chatwoot - TikTok:**
[<u>https://www.chatwoot.com/hc/user-guide/articles/1769595702-how-to-setup-a-tik_tok-channel</u>](https://www.chatwoot.com/hc/user-guide/articles/1769595702-how-to-setup-a-tik_tok-channel)

**Meta Business Suite:**
[<u>https://business.facebook.com/</u>](https://business.facebook.com/)

**Meta - portafolio comercial:**
[<u>https://www.facebook.com/business/help/1710077379203657</u>](https://www.facebook.com/business/help/1710077379203657)

**Meta - personas y permisos:**
[<u>https://www.facebook.com/business/help/2169003770027706</u>](https://www.facebook.com/business/help/2169003770027706)

**Meta - asignar activos:**
[<u>https://www.facebook.com/business/help/325571851329683</u>](https://www.facebook.com/business/help/325571851329683)

**Meta - verificación de negocio:**
[<u>https://www.facebook.com/business/help/1095661473946872</u>](https://www.facebook.com/business/help/1095661473946872)

**WhatsApp Business Platform pricing:**
[<u>https://business.whatsapp.com/products/platform-pricing</u>](https://business.whatsapp.com/products/platform-pricing)

**TikTok - direct message settings:**
[<u>https://ads.tiktok.com/help/article/how-to-update-your-tiktok-direct-message-permission-for-tiktok-messaging-ads?lang=en</u>](https://ads.tiktok.com/help/article/how-to-update-your-tiktok-direct-message-permission-for-tiktok-messaging-ads?lang=en)

**FIN - GUÍA OPERATIVA CHATWOOT CLOUD**
