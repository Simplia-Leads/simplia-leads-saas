# Manual interno de Meta (v9)

> **Transcripción del documento original del dueño**, `02_Manual_Interno_Meta_Simplia_Leads_v9.docx`, edición del 2026-12-14 (v9).
> Público: Simplia: soporte y quien configura un negocio.
> **Esto es la fuente, no el runbook.** Lo que está vigente en el producto se describe en
> [`docs/integraciones/META_ADS_Y_CAPI.md`](../META_ADS_Y_CAPI.md); si los dos dicen cosas distintas,
> manda el runbook y hay que corregirlo allá, no aquí.
> Los `.docx` originales **no se versionan**: pesan 1,8 y 2,6 MB por las capturas incrustadas y este
> repositorio es público. El texto sí, porque es lo que se consulta.

---

Manual interno de operación Meta
SIMPLIA LEADS | Manual general para operaciones, producto y soporte · v9
WhatsApp Cloud · Meta Ads Insights · Conversions API (CAPI)
Novedad v9: consulta el capítulo final actualizado y las guías 04 (Ads Manager), 05 (dataset principal) y 06 (WhatsApp con anuncio).
Edición 10 de diciembre de 2026 | Para equipo interno · incluye arquitectura, datos, incidencias y pruebas
Objetivo: conectar las cuentas del negocio sin duplicar números ni aplicaciones, configurar publicidad y verificar qué conversiones se envían y a dónde.
Elige tu recorrido
Quiero…
Debo configurar
¿WhatsApp obligatorio?
Atender mensajes
Canales / Chatwoot Cloud
Solo si lo uso
Ver campañas
Meta Ads Insights
No
Informar citas y ventas
Meta CAPI general
No
Atribuir citas/ventas a anuncios que abren WhatsApp
CAPI general + atribución WhatsApp
Sí

Orden recomendado
1. Preparar el portafolio empresarial, verificar su estado (02B) y crear activos publicitarios si se requieren.
2. Conectar canales: Web → Telegram → TikTok → Instagram → Facebook → WhatsApp.
3. Verificar el número, cuenta de mensajería y facturación de WhatsApp.
4. Crear o reutilizar la app empresarial de Meta y configurar el usuario del sistema.
5. Generar el token para el alcance previsto, configurar Ads y después CAPI. Se puede preparar la integración antes de conectar WhatsApp (08C); verificar los destinos cuando corresponda.
Importante: la guía distingue las funciones disponibles en el código revisado de las mejoras propuestas. Las pantallas marcadas como propuesta todavía no deben presentarse al cliente como disponibles. No se realizaron cambios ni envíos reales en Meta. Este documento es interno, a diferencia del manual externo sin nombre del proveedor ni instrucciones de prueba.
Índice de navegación
01 | Entiende las tres integraciones
02 | Preparar el negocio
03 | Conectar WhatsApp con Chatwoot Cloud
04 | Después de conectar: número, perfil y pagos
05 | Encontrar el WABA correcto
06 | Crear o reutilizar la app de Meta
07 | Usuario del sistema y activos mínimos
07B | Interruptores de activos y por qué
08 | Generar el token y comprobar permisos
08B | App, acceso efectivo y rotación progresiva
09 | Configurar Meta Ads Insights
10 | Guía A: crear el dataset principal de CAPI
11 | Guía B: configurar CAPI y dataset de WhatsApp
12 | Qué envía Simplia Leads y cuándo
13 | Datos, privacidad y control de duplicados
14 | Pruebas del dataset principal
15 | Pruebas del dataset de WhatsApp
16 | Resolver problemas y cerrar onboarding
17 | Fuentes y material audiovisual
08C | Onboarding progresivo
02B | Verificación empresarial y Data sharing

01 | Entiende las tres integraciones

---

Diagrama conceptual / propuesta, no una pantalla desplegada.
Chatwoot Cloud se encarga de los canales de conversación. En la configuración rápida, utiliza la integración de Meta del proveedor. No crea necesariamente una app propia visible en Meta Developers del negocio. El negocio autoriza sus recursos, no necesita registrar el mismo número de nuevo para publicidad.
Meta Ads Insights consulta campañas y estadísticas: gasto, impresiones, clics y resultados que devuelve Meta. No crea conversiones ni conecta el canal de WhatsApp.
Meta CAPI comunica resultados comerciales del CRM. El destino general recibe las conversiones de distintos canales; el destino de mensajería WhatsApp permite enviar eventos con el identificador de clic real. Recibir un evento no significa que Meta lo atribuya a un anuncio ni que optimice automáticamente cualquier campaña.
Identidad
Responsabilidad
Portafolio empresarial
Propiedad/administración de activos
App propia
Casos de uso y permisos del token de publicidad
Usuario del sistema
Acceso autorizado a activos específicos
Token
Credencial de esa app y usuario con permisos seleccionados

Conectar conversaciones y configurar publicidad son decisiones independientes. Un negocio sin anuncios puede omitir Ads y CAPI sin afectar el asistente.

02 | Preparar el negocio

---

Paso 1. Portafolio y administrador
Entra en https://business.facebook.com/settings/ y selecciona el portafolio de tu negocio. Si no existe, créalo. Comprueba que el administrador pueda gestionar los activos. En Business info / Información del negocio revisa razón social, país, correo, seguridad y verificación empresarial. Complétala si Meta la exige o el negocio necesita ampliar capacidades. No es un requisito universal para todos los canales. Sigue el procedimiento detallado de la sección 02B.https://business.facebook.com/settings/
Paso 2. Cuenta publicitaria (solo si se necesita)
Business assets → Ad accounts → Add. Reutiliza una cuenta existente del negocio o crea una nueva. Selecciona cuidadosamente moneda y zona horaria; agrega su medio de pago si vas a publicar anuncios. Copia el ID. No confundas la página de Facebook con la cuenta publicitaria. Un ad account puede publicar con varias identidades autorizadas.
Paso 3. Dataset general (si quieres CAPI)
Prepara un conjunto de datos de Events Manager del mismo negocio. En la sección 10 de esta guía se explica su creación detallada. No crees un dataset nuevo si uno adecuado ya existe; verifica propietario, datos recibidos y conexión publicitaria. El dataset pertenece al portafolio y se comparte/asocia a la cuenta publicitaria: no está literalmente contenido dentro de ella.
Paso 4. Conectar canales de conversación
Orden sugerido
Acción principal
Sitio web
URL y widget instalado; mensaje de prueba
Telegram
BotFather, token del bot, prueba
TikTok
Autorizar cuenta elegible en Chatwoot
Instagram
Autorizar cuenta profesional y acceso necesario
Facebook
Autorizar página correspondiente
WhatsApp
Configuración rápida, número, facturación y prueba

Abre https://simplialeads.com/integraciones → Canales. Usa «Ver guía paso a paso» donde esté disponible. Los canales de Meta se conectan con la autorización del proveedor y no con el token de Ads.

02B | Verificación empresarial y Data sharing

---

Estándar de onboarding: comprobar Business info → Business verification status en el portafolio propietario antes de emitir credenciales y activar servicios. Recomendar Verified para la integración completa; Meta puede exigirlo para determinados permisos, App Review o capacidades. No inventar una prohibición general de Ads, CAPI o mensajería en cuentas no verificadas.
Procedimiento de soporte
1. En https://business.facebook.com/settings/ seleccionar el portafolio, comprobar acceso administrativo, titularidad y estado. View details o https://business.facebook.com/settings/security → Start verification cuando esté disponible. Confirmar datos legales y aportar documentación auténtica según Meta.
2. Registrar resultado: Verified; pendiente de revisión/documentos; no verificado; rechazado/revocado; no elegible o estado desconocido. Si hay bloqueo, documentar el error real y el requisito de Meta. Si no hay opción, comprobar elegibilidad y acceso de administrador; no duplicar portafolios ni intentar eludir la revisión.
3. La verificación del portafolio es distinta de App Review, Standard/Advanced Access, verificación por SMS/llamada del número, calidad, límites de mensajería, facturación, permisos del token y asociación de datasets. Cada control se valida por separado; Verified no garantiza que el token tenga acceso.

Business info, captura real recortada y anonimizada. Data sharing se administra aparte.
Intercambio de señales de WhatsApp
Los dos switches Data sharing de la captura se refieren a señales de actividad de mensajes (Cloud API: envío/entrega/lectura; marketing: entrega/lectura/clic). No constituyen la configuración de CAPI ni el envío de Schedule, QualifiedLead o Purchase. No asumir que son requisitos universales del backend. El administrador del negocio decide según finalidad, información a clientes, permisos y términos de Meta. No modificarlos automáticamente.
Fuentes: https://developers.facebook.com/docs/business-management-apis/system-users/overview · https://business.facebook.com/settings/security. Para diagnóstico técnico, Meta expone estados de verificación de negocio en Graph; consultar solo si el token lo permite y no convertir falta de acceso en «no verificado».

03 | Conectar WhatsApp con Chatwoot Cloud

---

Paso a paso
1. En Simplia Leads → Integraciones → Canales → WhatsApp, pulsa Conectar.
2. En Chatwoot selecciona WhatsApp Cloud y la configuración rápida de Meta (Embedded Signup). Inicia sesión con el administrador correcto.
3. Selecciona el portafolio empresarial y autoriza los recursos solicitados. Si necesitas una cuenta de mensajería nueva, sigue el asistente de Meta.
4. Selecciona un número elegible o Add new number; completa los datos comerciales y el código de verificación si se solicita. No compartas OTP ni PIN.
5. Finaliza la conexión, configura la bandeja y los agentes necesarios. Regresa a Simplia Leads y pulsa «Ya conecté, verificar».
6. Envía un mensaje desde otro teléfono, comprueba entrada, respuesta y que la bandeja correcta esté disponible. Si el asistente no responde, revisa la asignación y configuración de la automatización.
¿Qué número puedo usar?
Situación
Qué hacer
Número nuevo
Add new number, verificar SMS/llamada si procede
Número existente en portafolio
Seleccionar cuenta y número si Meta y Chatwoot lo permiten
WhatsApp Business en teléfono
Coexistence si es elegible; los chats anteriores no se importan automáticamente
Número ya conectado a API/proveedor
Revisar opciones de conexión manual, asociación adicional o migración con proveedor; no borrar ni desconectar sin plan
No aparece o es Ineligible
Revisar portafolio, rol, restricciones, proveedor previo y método compatible; no asumir que siempre es necesario un número nuevo

Si el flujo pide crear una cuenta WhatsApp/Messaging Account, eso no es crear una app de Meta Developers. Si pide explícitamente App ID, Phone Number ID, WABA y token, probablemente estás en la vía manual: vuelve a Quick setup si usas Cloud. Solo crea/configura una app de mensajería propia si realmente usarás la vía manual o una instalación propia. Consulta soporte si Quick setup no está disponible.
Video interno: Integraciones → WhatsApp → guía paso a paso (whatsapp-completo.mp4). Documentación de Chatwoot: https://app.chatwoot.com/hc/user-guide/articles/1784258728-como-configurar-un-canal-de-whats_app-registro-integrado

04 | Después de conectar: número, perfil y pagos

---

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
Validación del 11/12/2026: Meta Business Suite → Settings → Accounts → WhatsApp accounts. El número conectado desde Simplia Leads aparece allí con el nombre agregado; puede aparecer Unknown, None o con otro nombre. Verifica número vinculado, estado Connected y calidad. No crear otro número por un nombre provisional.
Assign people: únicamente los administradores/operadores que necesiten acceso. Si ya tienen acceso suficiente, no repetir.
Assign partner: no agregar manualmente otro proveedor si Embedded Signup ya autorizó Chatwoot. Revisar la relación y no quitar partners ni alterar Conversation routing sin una razón.
Facturación: Messaging accounts → cuenta correspondiente → WhatsApp Manager → Billing / Payment settings. Añade tarjeta o método aceptado si se facturan mensajes directamente; si el proveedor factura por otra vía, confirma quién paga. Las plantillas sujetas a cobro requieren facturación válida; no todos los mensajes cuestan. Separa ese pago del presupuesto Ads y la suscripción del SaaS.
Nombre y logo de la cuenta: Accounts → WhatsApp accounts → selecciona la cuenta → Summary → menú ⋯ → Edit. Ruta confirmada en pruebas del negocio. Distinguir estos datos de cuenta del nombre visible y foto del número: si Meta los administra en otra pantalla, usar WhatsApp Manager → Phone numbers → Profile o WhatsApp Business en coexistencia; el Display name puede requerir revisión. La app y la bandeja no cambian el nombre comercial por sí solas.

05 | Encontrar el WABA correcto

---

Desde el cambio de modelo de Meta de 2026, WhatsApp accounts (WAAC) y Messaging accounts son recursos diferentes. El antiguo WABA ID permanece como ID de la cuenta de mensajería.

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
1. Meta Business Suite → Settings → Accounts → Messaging accounts → selecciona la cuenta de mensajería vinculada al número. Puede llamarse Unknown.
2. Summary → copia el campo ID que aparece debajo del nombre: es el WABA ID. No uses el WAAC ID, Phone Number ID ni Business ID. La captura muestra el ID censurado.
3. Pestaña WhatsApp accounts → confirma que el número vinculado es el que usa Chatwoot para el negocio. Si hay varias cuentas de mensajería para un mismo número, confirma la integración/proveedor específico; no elijas por nombre solamente.
4. Asigna WhatsApp accounts y Messaging accounts al mismo usuario del sistema (ver 07/07B); comprueba ambos recursos vinculados. Guarda el ID de mensajería en Meta CAPI → ID de la cuenta de WhatsApp Business.
ID
¿Se pega en CAPI como WABA?
Messaging Account ID (antiguo WABA)
Sí
WhatsApp Account ID / WAAC
No
Phone Number ID o teléfono
No
Business ID, App ID, Ad Account ID o Dataset ID
No

Ejemplo de la captura: la cuenta Simplia Leads tiene WABA terminado en 5761; coincide con la configuración observada anteriormente. Comprueba el número vinculado antes de concluir que toda la atribución está activa. La asociación no prueba permisos ni recepción de conversiones.

06 | Crear o reutilizar la app de Meta

---

Caso A. No existe una aplicación apropiada
Crea o reutiliza una app del mismo portafolio. Usa el correo administrativo y el nombre «Nombre del negocio - Simplia Leads». La app define las capacidades disponibles; el usuario del sistema recibe acceso a los activos y el token autoriza sus operaciones. No registres nuevamente el número ni cambies la conexión de mensajería. Ruta preferida: My Apps → Create App → Add use cases → All. Para Ads marca Measure ad performance data with Marketing API; para Ads + CAPI añade Create &amp; manage ads with Marketing API; para preparar también la atribución de WhatsApp añade Connect with customers through WhatsApp. En el recorrido confirmado, las tres opciones se pueden seleccionar juntas. Next → Business → selecciona el portafolio empresarial correcto → completa los requisitos y crea la app. No aparece Select an app type (Business/Consumer) en este recorrido. Verifica los permisos al generar el token; seleccionar casos de uso no equivale a otorgar acceso a activos.
Ruta clásica (si sigue disponible): Looking for something else? → Other → Next → Select an app type → Business (no Consumer) → Next → Details → seleccionar portafolio y finalizar. El aviso «This option is going away soon» indica retirada prevista. Luego Products → Add Product → Marketing API → Set up; WhatsApp → Set up solo si hace falta. No usar Add phone number ni cambiar webhooks para publicidad. En Chatwoot Cloud no crear app de mensajería propia ni registrar otra vez el número para CAPI.
Caso B. Ya existe una app
Si ya existe una app del portafolio, reutilízala si tienes acceso de administración y los permisos necesarios. Interfaz nueva: Use cases → Add use cases / Customize. Interfaz antigua: Dashboard → Available products → Set up, o Products → Add Product. En Added products verifica Marketing API y WhatsApp (Settings). App Review → Permissions and Features, si aparece, sirve para revisar acceso; App roles → Test users no sirve para añadir capacidades. Comprueba los permisos al generar el token. Crear otra app es válido si no puedes ampliar la anterior; no borres, reconfigures ni revoques la app operativa. Si Meta no permite combinar capacidades, consulta soporte y evalúa credenciales separadas.
Caso C. No aparece al generar token
Si no aparece al generar token: confirma que la app y el usuario del sistema pertenecen al mismo portafolio, que tienes acceso administrativo, Apps → Full access → Manage app, y que se completaron las capacidades y los requisitos de acceso de Meta (verificación/revisión cuando proceda). Si faltan scopes, añadir capacidades y emitir un token nuevo. Asignar activos no añade scopes a un token ya emitido.
Video: Meta Ads Insights → Ver guía paso a paso. La experiencia antigua del video puede diferir del panel actual. Si el token original ya incluye todos los permisos necesarios y tiene acceso efectivo a los activos que se asignen después, no hay que regenerarlo solo por agregar activos. Verifica el acceso antes de continuar. Si el token solo tiene ads_read y luego necesitas los permisos de CAPI o WhatsApp, genera uno nuevo y reemplázalo en las dos integraciones. Never no significa irrevocable.
## Anexo visual A | Crear con casos de uso (ruta preferida)
En developers.facebook.com/apps/ selecciona Create App. Nombre: «Nombre del negocio - Simplia Leads»; correo de contacto del negocio; elige el portafolio correcto cuando Meta lo solicite. En Add use cases, pulsa All; no es necesario marcar todos los casos.

Captura real: Add use cases → All. Las dos primeras opciones son Marketing API; no seleccionar Capture &amp; manage ad leads para este alcance.
Solo Ads: Measure ad performance data with Marketing API. Ads + CAPI: añade Create &amp; manage ads with Marketing API. Para preparar la integración completa: marca también Connect with customers through WhatsApp. No se crearán anuncios desde Simplia Leads.

Captura real: Connect with customers through WhatsApp. Se puede añadir aunque el número aún no esté conectado; no registra el número en la app.
Pulsa Next. El recorrido confirmado permite marcar las tres opciones a la vez y lleva directamente al paso Business, donde eliges el portafolio empresarial. No es una selección del tipo de app y no aparecen Business/Consumer. Completa los requisitos que Meta muestre y finaliza. Luego verifica los scopes al generar el token. Si otra cuenta presenta restricciones, revisa Customize o utiliza una app compatible.
No elijas Create an app without a use case: no habilita las capacidades requeridas. No necesitas Facebook Login, Page Insights, Catalog API, Ads MCP ni formularios de clientes potenciales. Other → Business es una alternativa heredada en retirada, no la ruta principal.
## Anexo visual B | Aplicaciones existentes: productos
Si el panel no muestra Use cases, abre Dashboard y revisa Available products (Set up) y Added products (Settings). También existe Products → Add Product. No es un error: es la experiencia clásica.

Aplicación existente
Products → Add Product → Marketing API → Set up. Si Marketing API y WhatsApp ya están visibles, no volver a agregarlos.
App Review → Permissions and Features (si está disponible): revisar permisos y acceso. No cambiar Live/Development, webhooks, número o credenciales sin validar requisitos.
Si no puede habilitar los permisos necesarios, crea otra app en el mismo portafolio. No elimines la anterior.

Captura real: Dashboard clásico. Marketing API, WhatsApp y Webhooks ya figuran en Added products; no hace falta agregarlos de nuevo. Identidad de la app oculta.

Captura real: App roles → Test users administra cuentas de prueba, no permisos del token. Revisa App Review si necesitas permisos y niveles de acceso; no crees usuarios de prueba para Ads/CAPI.
La selección definitiva se verifica en System Users → Generate token. Asignar la app no mueve los números ni los datasets a ella; solo autoriza a ese usuario para emitir credenciales y acceder a recursos asignados.
Fuente: capturas reales del 10/12/2026, recortadas para omitir nombres e identificadores. Referencia Meta: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens

07 | Usuario del sistema y activos mínimos

---

En https://business.facebook.com/settings/system-users, elige el portafolio → Add → nombre «Simplia Leads - System User». Reutiliza uno existente si es adecuado. Employee con acceso explícito es preferible a Admin global. Assign assets → asigna únicamente los recursos requeridos.

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
Activo
Solo Ads
Ads + CAPI general
Ads + CAPI WhatsApp
Apps
Manage app
Manage app
Manage app
Ad accounts
Ver rendimiento
Gestión para asociar
Gestión para asociar
Dataset principal
—
Manage dataset
Manage dataset
WhatsApp accounts
—
—
Acceso a la WAAC
Messaging accounts
—
—
Acceso a la WABA
Facebook Pages / Instagram
—
—
—

Para CAPI general sin Ads: app y dataset si usas un token de sistema; también puedes usar un token CAPI del dataset (Events Manager). La cuenta publicitaria no es necesaria para recibir eventos, aunque sí para utilizarlos en publicidad.
En el modelo nuevo Meta exige al usuario Employee acceso a ambos activos de WhatsApp si trabaja con ellos; el panel no hereda automáticamente el acceso. Admin suele tenerlos por defecto salvo restricciones. Revisa permisos efectivos y usa los controles de administración del recurso que realmente se necesita. No hace falta asignar todas las cuentas del negocio ni duplicar Pixels/Datasets con el mismo ID.

07B | Interruptores de activos y por qué

---

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
Recurso
Configuración estándar y justificación
Apps
Full access → Manage app ON. Identidad para emitir token. No activar parciales extra.
Ad accounts, solo Ads
Partial access → View performance ON. Manage campaigns (ads), Manage Creative Hub mockups, Manage ad accounts OFF: solo lectura.
Ad accounts, Ads+CAPI
Full access → Manage ad accounts ON para automatizar asociaciones; incluye finanzas y permisos. No es mínimo demostrado: si se vincula manualmente, usar acceso inferior si funciona.
Datasets
Full access → Manage dataset ON para gestionar destino. No duplicar Pixels/Datasets con el mismo ID.
WhatsApp accounts
Acceso explícito a la WAAC correspondiente; Full access recomendado de arranque, puede mostrarse Everything.
Messaging accounts
Acceso explícito al WABA vinculado. En Linked accounts si corresponde; no elegir por nombre solo. Full access recomendado, etiqueta a confirmar.
Pages, Instagram, Catalogs, Offline event sets
No asignar para Ads+CAPI actual. Los canales se autorizan por otro flujo.

El acceso de Meta a WAAC y Messaging account es separado para Employee en Business Suite; el rol Admin normalmente hereda acceso a todos, por eso preferimos Employee con asignación explícita. Fuente: Access Tokens Guide de Meta. No hemos probado el mínimo de tareas parciales para /shared_accounts ni para todos los endpoints de mensajería; los nombres de los switches de WhatsApp necesitan capturas de confirmación. No convertir recomendaciones en restricciones de validación. Si la cuenta de mensajería aparece en Standalone, revisar si realmente corresponde al número; el nombre de subcategoría no basta para decidir.

08 | Generar el token y comprobar permisos

---

En System users selecciona el usuario → Generate token → app correcta → caducidad Never/Nunca si disponible → permisos → Generate token. Copia el secreto directamente en Simplia Leads o en un gestor seguro. Un token sin caducidad programada puede revocarse o perder acceso.

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
Permiso
Uso y criterio
ads_read
Consulta de campañas (mínimo Ads)
ads_management
Asociación/gestión publicitaria; exigido por validador WhatsApp
business_management
Administración empresarial; exigido por validador WhatsApp
whatsapp_business_management
Leer/gestionar WABA; exigido con WABA
whatsapp_business_manage_events
Dataset y conversiones WhatsApp; exigido con WABA
whatsapp_business_messaging
Recomendado en el paquete WhatsApp de Meta; no exigido explícitamente por el validador CAPI
read_insights
No requerido: Ads usa /act_{id}/insights con ads_read
manage_app_solution
No requerido para este alcance

Estándar operativo: solo Ads = 1 (ads_read); Ads + CAPI general = 3 (ads_read, ads_management, business_management) para automatizar asociación; completo = los seis permisos de la matriz. No exigir read_insights ni manage_app_solution. El paquete de 3 es estándar, no mínimo universal de envío. Si no aparece ads_read, la app de la captura solo habilita WhatsApp: agrega Marketing API o usa otra app compatible. Si más adelante agregas activos, comprueba el acceso; si faltan scopes, emite un token nuevo. Ver sección 08B para ampliaciones y rotación. Los dos campos del SaaS admiten tokens separados si es necesario.

08B | App, acceso efectivo y rotación progresiva

---

Elegir una app en Generate token instala/autoriza esa identidad de aplicación para el usuario del sistema y emite una credencial con los scopes seleccionados. El token no contiene necesariamente una lista fija de todos los activos: Meta comprueba el acceso efectivo del usuario a cada recurso. Agregar activos no añade scopes a un token emitido. Si los scopes ya eran suficientes, comprobar acceso; conservar si funciona. Si faltan scopes o el token está limitado a otros recursos, emitir otro. Meta puede cambiar acceso, revocar o restringir un token sin caducidad programada.
Transición
Pasos y verificación
Solo Ads (ads_read) → Ads+CAPI
Dataset del portafolio, asociación al ad account, asignar al usuario; habilitar Marketing API de gestión; emitir token con los 3 scopes, guardar en ambos campos.
Ads+CAPI → CAPI WhatsApp
Conectar canal; verificar WAAC y Messaging ID, asignar ambos, añadir caso de uso WhatsApp, emitir token completo si faltan scopes; guardar en Ads+CAPI y resolver dataset.
Token completo → nuevo activo
Asignarlo y consultar acceso efectivo sin escritura; si funciona no regenerar. Si hay scopes/granular targets insuficientes, rotar.
Token nuevo o app distinta
Verificar propiedad/app/usuario/alcance y ambas tarjetas. No revocar anterior hasta validar el reemplazo.

Operación interna: Meta Ads y CAPI guardan sus credenciales por separado (meta_ads_access_token, meta_capi_access_token). Reutilizar el mismo secreto no implica sincronización automática; mantener ambos actualizados. Campañas directas WhatsApp usan otra configuración (whatsapp_cloud_access_token), WABA y phone_number_id; no asumir que pegar Ads habilita plantillas. whatsapp_business_messaging tiene utilidad para ese módulo y forma parte de la configuración WhatsApp de Meta, pero el validador CAPI exige explícitamente solo los 4 scopes de gestión en presencia de WABA. read_insights no es requisito: Ads usa Marketing API, no Page Insights. Nunca mostrar tokens completos en logs, capturas o cliente.
Fuente: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/ y https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens

08C | Onboarding progresivo: sin WhatsApp y ampliación

---

Caso de operación: negocio nuevo sin WhatsApp conectado, pero con intención de habilitar Ads, CAPI general y luego atribución CTWA. No bloquear el avance por la ausencia de WAAC/WABA; la conexión de mensajería no es requisito de Marketing API.
Fase A | Preparación del negocio y autorización
Crear/reutilizar portafolio, ad account y dataset principal Web si aplica. Asociar el dataset con la cuenta publicitaria y asignar al usuario del sistema. Crear app con los tres casos de uso confirmados: Create &amp; manage ads with Marketing API, Measure ad performance data with Marketing API y Connect with customers through WhatsApp. Next → Business → portafolio. App propia no registra número, no sustituye al proveedor ni cambia webhooks.
El usuario del sistema puede tener solo Apps, Ad accounts y Datasets al inicio. Los scopes de WhatsApp pueden estar disponibles sin activos WhatsApp: la disponibilidad depende de capacidades, nivel de acceso y requisitos de Meta. Solicitar el paquete de seis solo cuando el negocio planee utilizar la integración completa y acepte ese alcance; con alcance menor usar 1/3. Nunca garantizar que los seis aparecerán en cualquier app. Manage app autoriza emitir token; View performance permite lectura; Manage ad accounts y Manage dataset permiten gestión/asociación (acceso amplio recomendado, mínimo no certificado).
Fase B | Al conectar WhatsApp
Embedded Signup de Chatwoot Cloud crea/reutiliza las cuentas y autoriza su integración de mensajería. El número y las cuentas WAAC/WABA están en el portafolio. Identificar el vínculo concreto en Meta, no por nombre ni por la primera cuenta disponible. Asignar ambos activos al usuario del sistema publicitario; para Employee, explícitamente. El token no adquiere scopes nuevos al hacerlo. Verificar debug_token, scopes/granular_scopes, expiración, lectura WABA/dataset y acceso a la cuenta publicitaria; no confiar en la fecha Never ni en la existencia del activo.
Fase C | Reutilizar o sustituir credencial
Si el token tiene todos los scopes y el acceso efectivo comprobado, no reemitir. Si le faltan scopes, está revocado, limitado a recursos distintos o pertenece a otra app, generar uno nuevo y verificar antes de rotar. Ads y CAPI tienen secretos independientes: pegar el mismo token en ambas tarjetas o reutilizar del lado servidor cuando se implemente. No sincronizar automáticamente whatsapp_cloud_access_token ni revocar el anterior antes de comprobar todos sus usos.
Si CAPI aún no se quiere activar, crear y asociar el dataset principal en Meta es suficiente; no activar envíos. Al habilitar atribución, el backend intenta resolver/crear dataset por WABA y asociar los destinos. Verificar la operación antes de comunicar éxito. Los eventos generales continúan sin WABA; no se certifica atribución CTWA únicamente por recepción del evento.

09 | Configurar Meta Ads Insights

---

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
1. En Ads Manager o Business assets → Ad accounts selecciona la cuenta correcta y copia el ID (con o sin act_).
2. Simplia Leads → Integraciones → Meta Ads y CAPI → Meta Ads Insights.
3. Pega el ID y token de larga duración. El backend acepta con o sin Bearer. Si el campo está vacío conserva el token guardado; no significa que se haya eliminado.
4. Utiliza la versión Graph aprobada por Simplia. La v20.0 visible en la captura está retirada; el equipo debe validar una versión soportada para Graph y Marketing API (v27.0 es la última indicada por Meta al revisar, no un cambio para aplicar a ciegas).
5. Guarda y abre Dashboard → Tendencias. Comprueba que carga datos de la cuenta/periodo correcto. Un cero puede ser legítimo; diferencia cero gasto de error de acceso.
Prueba: selecciona un periodo con campañas conocidas y compara gasto e impresiones con Ads Manager usando moneda, zona horaria y filtros equivalentes. Guardado no equivale a consulta exitosa.
Siguiente paso: si también vas a configurar CAPI, conserva este token y úsalo si dispone de los permisos y accesos requeridos. Si no vas a medir conversiones, termina aquí.

10 | Guía A: crear el dataset principal de CAPI

---

Diagrama conceptual / propuesta, no una pantalla desplegada.
1. Entra en https://business.facebook.com/events_manager2/ con el portafolio correcto → Conectar origen de datos / Connect data → Web (o el flujo equivalente de dataset de Meta).
Crear o reutilizar desde Events Manager → Connect data → Web → Create new dataset. Nombre: «Nombre de tu negocio - CAPI Events». Categorías opcionales: elegir las aplicables. Si aparece el selector de Ad accounts, confirmar la correcta (en la prueba ya venía seleccionada). See other ways to set up → Set up Conversions API, desactivar Automatic events solo para este flujo de servidor → See other ways to setup → Set up manually. Seleccionar Purchase y Schedule; en ambos marcar Event ID, City, Country, Email, External ID, First Name, Last Name y Phone, además de preseleccionados. Purchase incluye Currency/Value. No inventar datos. Review Setup → Continue → See Instructions. No enviar correo ni crear credencial adicional. Si Finish exige token, salir al dataset ya creado; la guía no es requisito de envío.
3. Selecciona el dataset → Overview/Settings y copia Dataset ID. Confirma el propietario. Para un token específico del dataset, busca la generación de access token de CAPI en Settings (si disponible); para el flujo unificado usa el token del usuario del sistema.
4. Settings → Details: copiar Dataset ID y confirmar propietario. Business Settings → Data sources → Datasets &amp; pixels → Connected assets: comprobar cuenta publicitaria, conectar manualmente solo si falta. Users → System users: verificar dataset del usuario que emitió el token; agregar solo si falta. En el recorrido se asignó automáticamente con Use events dataset (Partial access); se amplió a Manage events dataset (Full access) y se verificó el envío. Full access es necesario para las operaciones de administración que lo requieran, no debe describirse como mínimo universal. El token previo funcionó después de la asignación; emitir otro solo si scopes o acceso no son suficientes.
5. En Simplia Leads pega el Dataset ID, token y web. El dataset general recibe las conversiones de conversaciones no atribuibles específicamente a WhatsApp Ads, más web, ventas manuales y otros orígenes soportados. No es un dataset «sin publicidad» en sentido estricto: Meta puede encontrar coincidencias para atribución general, sin garantía.
El SaaS actual intenta asociar automáticamente los datasets al ad account guardado en Ads Insights. Si no hay cuenta guardada, el intento no ocurre. Si falla, asocia manualmente. La elección de cuenta y visualización por nombre/ID son mejoras solicitadas, no funciones confirmadas en esta revisión.

11 | Guía B: configurar CAPI y dataset de WhatsApp

---

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
Campos generales: Dataset ID, token, sitio web real (se completa https:// si falta), nombre del sistema y código de prueba opcional. Activa «Enviar eventos a Meta» si quieres producción. Guarda; con envío activado el backend valida token y acceso. No añadas el código TEST a eventos reales.
Si no necesitas atribución WhatsApp: deja el WABA vacío. El dataset general seguirá recibiendo conversiones válidas de los canales conectados. Si CAPI está apagado o no configurado, no se envían conversiones de producción; las citas y ventas siguen funcionando.
Para atribución WhatsApp: asigna WAAC + Messaging account al mismo usuario, verifica scopes y acceso, pega el WABA ID y guarda. Simplia busca GET /{WABA_ID}/dataset y, si no existe, intenta POST /{WABA_ID}/dataset. En prueba del 11/12/2026 se creó «Unknown Event Data»: prefijo de nombre de la cuenta (variable) + sufijo observado «Event Data». Identifica por ID, no por nombre. No crear un segundo dataset Web manualmente.
El dataset aparece en Events Manager y en el portafolio; en la prueba no quedó asociado a la cuenta publicitaria. Aunque el código intenta asociarlo al ad account guardado, la creación no garantiza asociación. Si no está vinculado, ejecutar la ruta manual B3. Dos datasets solo si se habilita atribución de WhatsApp; de lo contrario basta uno. Si cambia WABA, revalida antes de enviar nuevos eventos.
B3. Asociación manual confirmada
Meta Business Suite → Settings → Data sources → Datasets and pixels → selecciona el dataset de WhatsApp (por ejemplo, Unknown Event Data) → Connected assets → Connect assets → selecciona la cuenta publicitaria correcta y confirma. Verifica que aparezca como activo conectado. No se mueve el dataset fuera del portafolio ni se crea otro. Si no aparece la cuenta, revisa acceso y portafolio con el administrador.

12 | Qué envía Simplia Leads y cuándo

---

Acción / origen real
Dataset general
Dataset WhatsApp
Cita web
Schedule / website
—
Cita Instagram, Messenger, TikTok o Telegram
Schedule / chat
—
Cita WhatsApp orgánica
Schedule / chat
—
Cita WhatsApp con clic real y destino listo
—
QualifiedLead / business_messaging
WhatsApp con clic pero sin dataset de mensajería
Schedule / chat
—
Venta exitosa general
Purchase / origen real
—
Venta WhatsApp con clic y destino listo
—
Purchase / business_messaging
Registrar venta manual individual o masiva
Purchase / origen elegido o system_generated
—

Nombres estándar indicados según el constructor actual y configuración por defecto. Los eventos de chat de Instagram, Facebook y TikTok no tienen atribución específica de campaña activada; TikTok Ads necesitaría su propia API de eventos. Para WhatsApp orgánico se avisa a Meta pero no se atribuye específicamente a un anuncio mediante ctwa_clid. Meta puede realizar coincidencias generales según datos y ventanas; no prometas atribución.
Disparadores: confirmación del bot de citas/reuniones (documentación describe nodo interno activo; verificar despliegue), acciones de cola/Conversaciones y venta manual individual, más barrido periódico para etiquetas y ventas masivas. El lote no llama a CAPI desde el navegador por cada fila: depende del sweeper habilitado. El código documenta cron cada 15 min y procesamiento con límites, no garantiza entrega a los 15 min.
Cita y venta del mismo lead: son dos conversiones distintas. Una cita no es una venta. No se debe eliminar la venta por haber reportado una cita. Repetir la misma conversión sí debe evitarse; no sumar ambos eventos como ventas en informes.

13 | Datos, privacidad y control de duplicados

---

Campo
Qué representa
event_name / event_time
Tipo y momento de la conversión, en segundos Unix
event_id
Identificador estable de conversión real; prueba usa ID distinto
action_source
Lugar real de la acción, no quién hizo clic en el CRM
user_data
Correo, celular, nombres, ciudad, país e ID externo cuando disponibles; normalizados/hash SHA-256
custom_data
Sistema/origen, canal, cita, conversación, reunión, valor y moneda si aplica; metadatos publicitarios disponibles
messaging_channel / ctwa_clid / WABA
Para la ruta WhatsApp de anuncio; identificadores sin hash
event_source_url / IP / agente
URL web; IP/agente real solo si origen web y están disponibles
test_event_code
Únicamente en ensayos explícitos

El código actual usa país EC y moneda USD cuando corresponde; no afirmes soporte internacional sin adaptar esa lógica. Las ventas manuales pueden carecer de correo. Una venta WhatsApp con monto no positivo se omite; para la ruta general el equipo debe garantizar valor y moneda válidos antes de enviar Purchase. Los datos identificadores se hashéan, pero no son anónimos ni equivalen a cifrado; otros campos pueden viajar sin hash. Usa datos mínimos, fundamento legal y políticas de Meta; jamás enviar secretos ni información sensible del chat.
Duplicados: el código genera ID tipo_conversación_día (Lead sin día), y bot/barrido consultan el historial de éxito. Es una protección, no garantía absoluta de concurrencia ni de varias compras legítimas el mismo día. El equipo debe validar idempotencia atómica por conversión, misma ruta y mismo nombre al reintentar. Si llega una cita y luego una venta, se usan IDs y nombres diferentes.
El constructor revisado aplica un margen de seguridad: 7 días menos 1 hora (167 h) desde event_time; no enviar eventos fuera de ese margen. El límite se refiere a event_time de la conversión, no necesariamente a la edad del clic. Un clic debe ser real y elegible para la cuenta y ventanas de Meta. No cambies fechas para forzar aceptación.

14 | Pruebas del dataset principal

---

Antes de enviar
En Events Manager selecciona el dataset general por su nombre e ID. Abre Probar eventos / Test events y copia el código de la sesión de pruebas de ese conjunto. Busca la modalidad de sitio web/servidor o la fuente que corresponda al action_source; las opciones de Meta pueden variar. No utilices el código del dataset de WhatsApp.
En Simplia Leads → Meta CAPI → Enviar un evento de prueba, elige «Otra red social, sin anuncio» (no_ad). Selecciona Instagram, Messenger, TikTok, Telegram o WhatsApp sin anuncio. Completa datos de prueba autorizados. Presiona «Ver parámetros» para inspeccionar el destino, event_name, action_source, event_time y datos sin llamar a Meta. Después pega el código y presiona «Enviar prueba» solo si la sesión está activa.
Escenario
Resultado esperado
Cita Facebook Messenger
Schedule, chat, dataset general
Cita Instagram / TikTok
Schedule, chat, dataset general
Cita WhatsApp sin anuncio
Schedule, chat, sin ctwa_clid
Venta WhatsApp orgánica
Purchase, chat, valor y moneda (mejora de prueba)
Venta manual física
Purchase, physical_store u origen válido (mejora de prueba)
Cita desde sitio web
Schedule, website (ampliar selector de prueba)

Actualmente las dos pruebas del código se enfocan en la cita (kind test). La selección Cita/Venta con monto y origen manual/web es una mejora solicitada. No cambies el nombre de evento en configuración productiva solo para simular una venta. Para los casos aún no soportados utiliza un entorno de pruebas aislado o espera a que el equipo habilite la prueba correspondiente.
Meta debe confirmar recepción; Test Events puede no mostrar el evento. Consultar Overview con fecha real de conversión, hasta 30 min como referencia de UI. Si el código es inválido o de otra sesión, la recepción no garantiza clasificación como prueba. No reintentar a ciegas.

15 | Pruebas del dataset de WhatsApp

---

Paso a paso para un clic real
1. Comprueba que el WABA, número y dataset de WhatsApp están configurados y vinculados a la cuenta publicitaria prevista. El anuncio debe dirigir al número correcto.
2. Selecciona un lead real del negocio procedente de un anuncio CTWA. En los datos del lead conserva/consulta el ctwa_clid y la fecha de ingreso registrada (y fecha del referral inicial si existe). No sobrescribir ni regenerar esos datos; un lead orgánico no los tiene. Si falta el identificador real, revisa el referral original de Chatwoot con soporte autorizado. Preferir un clic reciente (p. ej., últimos 7 días); no confundir fecha de ingreso, fecha del clic y límite de antigüedad del evento.
3. En Events Manager → dataset de WhatsApp → Probar eventos → Mensajes/Mensajería → WhatsApp cuando esté disponible. Copia el código vigente de ese dataset específico.
4. En Simplia Leads elige «WhatsApp con anuncio». Consulta el ctwa_clid del lead y su fecha de ingreso; pega el clic o verifica la sugerencia de la UI. Confirma mismo negocio/número/WABA; usa el código de prueba del dataset WhatsApp. En «Ver parámetros» revisa QualifiedLead, business_messaging, messaging_channel=whatsapp, WABA y ctwa_clid real.
5. Envía la prueba únicamente si el código es correcto y se encuentra en una sesión activa. Comprueba respuesta y visualización en Test events. Si no aparece o hay advertencia de código inválido, detente y revisa; no repitas ciegamente.
Qué confirma la prueba
Vista previa: solo simula el payload; no envía ni registra una conversión comercial.
Envío test: realiza una llamada a Meta; comprobar recepción, Test Events y Overview por separado. Meta puede contabilizar pruebas en medición incluso con código válido. No es sandbox.
Una respuesta exitosa confirma recepción, no garantiza atribución ni optimización. Verifica después una conversión comercial autorizada y la atribución en informes de Ads respetando las ventanas.
La prueba Purchase con monto positivo y USD está propuesta para la UI; hoy no debe presentarse como ya disponible.

16 | Resolver problemas y cerrar onboarding

---

Síntoma
Acción
No aparece app al generar token
Portafolio, titularidad, Manage app, rol y recargar
Solo aparecen permisos WhatsApp
Agregar casos de Marketing API a app compatible
WhatsApp no aparece en Chatwoot
Elegibilidad, roles, proveedor y configuración rápida
No aparece dataset general
Portafolio, crear/reutilizar en Events Manager, asignar acceso
Error WABA
Confirmar Messaging Account ID, WAAC vinculada, ambos activos y scopes
Dataset creado pero no asociado
Connected assets → cuenta publicitaria correcta; solicitar acceso
OAuth 190 / Bad signature
Revisar token completo, caducidad, revocación y reemplazar ambos si se comparte
Graph 100 / parámetros
Revisar versión, ID y payload, no atribuir todo a permisos
No aparecen campañas
Comprobar cuenta, ads_read, filtros, versión, respuesta real
CAPI test no aparece
Código y dataset correctos, filtros, fuente, recepción; no reintentar sin verificar
No llega venta masiva
Revisar sweeper, plan, monto/datos/fecha y estado de evento

Checklist de entrega
□ Portafolio y acceso correcto. □ Canales que el negocio usa conectados y probados. □ Número/perfil/facturación revisados. □ App, usuario y activos adecuados. □ Token almacenado con seguridad. □ Ads validado si aplica. □ Dataset principal configurado y asociado si corresponde. □ WABA y dataset mensajería verificados si aplica. □ Prueba por destino y seguimiento de conversiones. □ Cliente conoce qué no está activado y cómo revocar/rotar credenciales. □ Estado de verificación empresarial revisado; requisitos de Meta cumplidos para el alcance contratado. □ Data sharing revisado sin cambios automáticos.
Si se desactiva CAPI o se retira el token local en Simplia Leads, la atención comercial continúa; no se debe prometer reenvío retroactivo automático. La revocación local no necesariamente invalida el token en Meta: retíralo también allí si corresponde. Para rotar, guarda y prueba el nuevo antes de invalidar el anterior.

17 | Fuentes y material audiovisual

---

Guías existentes dentro de Simplia Leads: en Integraciones → cada tarjeta → Ver guía paso a paso. En el repositorio se identifican metaads-completo.mp4, metacapi-completo.mp4 y whatsapp-completo.mp4. El equipo debe actualizar la narración y las capturas cuando cambie Meta; el contenido de los videos no se reprodujo en esta revisión.
Meta y Chatwoot (consultados 10/12/2026):
Nuevo modelo de cuentas: https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution
Tokens y acceso a ambos activos: https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens
Marketing API: https://developers.facebook.com/documentation/ads-commerce/marketing-api
Parámetros CAPI: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/
Versiones: https://developers.facebook.com/docs/graph-api/changelog/versions
Quick setup: https://www.chatwoot.com/hc/user-guide/articles/1752129193-how-to-use-whatsapp-embedded-signup
Guía de perfil (referencia complementaria): https://help.superchat.com/en/articles/28837-how-to-change-your-whatsapp-display-name
Código y documentación interna: https://github.com/Simplia-Leads/simplia-leads-saas
docs/integraciones/META_ADS_Y_CAPI.md y CANALES_DE_CHATWOOT.md
supabase/functions/_shared/meta-capi-payload.ts, meta-capi-test-scenario.ts, meta-capi-transport.ts, meta-token-check.ts
supabase/functions/meta-capi/index.ts, meta-capi-bot/index.ts, meta-capi-sweeper/index.ts
src/features/integrations/ui/MetaCapiConfigCard.tsx y MetaAdsConfigCard.tsx
src/shared/integration-guides/data/meta-ads.ts, meta-capi.ts, whatsapp.ts
Capturas del negocio aportadas en la conversación, recortadas y censuradas. Las ilustraciones son esquemas explicativos, no capturas nuevas. La revisión del código corresponde a la rama main consultada; no acredita que todos los cambios de esa rama estén desplegados ni que todos los eventos hayan sido aceptados por Meta. Rutas y etiquetas externas pueden cambiar. Para nuevas capturas reales de creación de app, asociación de dataset y Test events, pedir imágenes sin tokens ni datos personales.

18 | Actualización operativa v9: validación de datasets y Ads Manager
Actualización: 14 de diciembre de 2026. Se conserva la base v8; este capítulo prevalece ante instrucciones anteriores incompatibles. Evidencia del recorrido y las capturas aportadas, sin afirmar que los cambios de producto estén desplegados.
Dataset principal: creación y acceso
Crear o reutilizar desde Events Manager → Connect data → Web → Create new dataset. Nombre: «Nombre de tu negocio - CAPI Events». Categorías opcionales: elegir las aplicables. Si aparece el selector de Ad accounts, confirmar la correcta (en la prueba ya venía seleccionada). See other ways to set up → Set up Conversions API, desactivar Automatic events solo para este flujo de servidor → See other ways to setup → Set up manually. Seleccionar Purchase y Schedule; en ambos marcar Event ID, City, Country, Email, External ID, First Name, Last Name y Phone, además de preseleccionados. Purchase incluye Currency/Value. No inventar datos. Review Setup → Continue → See Instructions. No enviar correo ni crear credencial adicional. Si Finish exige token, salir al dataset ya creado; la guía no es requisito de envío.
Activos y token
Settings → Details: copiar Dataset ID y confirmar propietario. Business Settings → Data sources → Datasets &amp; pixels → Connected assets: comprobar cuenta publicitaria, conectar manualmente solo si falta. Users → System users: verificar dataset del usuario que emitió el token; agregar solo si falta. En el recorrido se asignó automáticamente con Use events dataset (Partial access); se amplió a Manage events dataset (Full access) y se verificó el envío. Full access es necesario para las operaciones de administración que lo requieran, no debe describirse como mínimo universal. El token previo funcionó después de la asignación; emitir otro solo si scopes o acceso no son suficientes.
Simplia Leads y verificación
Integraciones → Meta Ads y CAPI: guardar ID principal, token, web y nombre. Código de prueba opcional: solo se usa con Enviar prueba según UI. El WABA es opcional; guardar el WABA resuelve/crea el destino WhatsApp automáticamente, sin crear otro Web. Enviar evento de prueba → Otra red social, sin anuncio → canal → código de su dataset → Ver parámetros → Enviar prueba. En la prueba del 14/12/2026 se recibió Schedule/chat/Instagram con events_received=1, messages=[]; posteriormente apareció Schedule activo, 1 evento y Conversions API en Overview. Test Events no lo mostró durante la comprobación. Hasta 30 minutos es la referencia de interfaz, no un SLA. Filtrar fecha de la conversión y ampliar por zona horaria. No repetir a ciegas.
Producción y Ads Manager
Overview registra actividad tanto de pruebas como de producción. El código TEST no es un sandbox: puede participar en medición. No afirmar que un test nunca sale en Ads Manager. En producción no enviar test_event_code (la UI afirma que lo omite automáticamente; confirmar con prueba real). Ads Manager → cuenta correcta → rango → Columns → Customize columns: seleccionar las 12 métricas de la guía 04 si existen. Save → Campaigns / Ad sets / Ads. Meta leads/Leads y Purchases son métricas de atribución, no exclusivas de esta integración. Un guion no demuestra fallo de CAPI. Cita CTWA usa QualifiedLead y clic real; venta usa Purchase, con valor/moneda. No hay atribución específica CTWA para las rutas generales. Para validar atribución usar una conversión legítima elegible; no se confirmó en las capturas.

Columnas y ejemplo
Columna
Interpretación
Leads
Leads atribuidos en los orígenes incluidos. No es exclusivo de Simplia Leads.
Meta leads
Leads de fuentes de Meta, incluidos mensajería cuando corresponda; no es un contador exclusivo de QualifiedLead.
Cost per lead
Inversión dividida por leads reportados.
Messaging conversations started
Conversaciones iniciadas atribuibles según definición de Meta.
Cost per messaging conversation started
Inversión / conversaciones reportadas.
Appointments scheduled
Citas atribuidas, si existe esta métrica y admite Schedule.
Purchases
Compras atribuidas.
Meta purchases
Compras de orígenes de Meta, si está disponible.
Cost per purchase
Inversión / compras reportadas.
Amount spent
Importe gastado en el periodo.
Results
Resultados definidos por el objetivo/configuración de campaña.
Attribution setting
Ventana/configuración aplicable a la atribución.
Ejemplo ficticio: $100 de inversión, 50 conversaciones, 10 leads y 3 compras atribuidas → $2 por conversación, $10 por lead y $33,33 por compra. Si Meta leads muestra 5, reporta cinco leads bajo esa definición, no necesariamente cinco citas de Simplia Leads. Revisar CRM y origen.
Evidencias del recorrido

Cuenta publicitaria asociada en el recorrido real.

Schedule activo y un evento recibido (captura real anonimizada).

Informe de campañas con columnas agregadas; sin atribución visible.
Pendientes técnicos y escalación
Centralizados en la especificación v9 (V9-01 a V9-06): selector de versión de Graph API, migración v20.0, event_time, trazabilidad, privacidad, deduplicación, estados y pruebas. Guardar fbtrace_id de forma protegida y escalar con dataset/hora/respuesta; no prometer confirmación individual de atribución.
Documentos complementarios
04_Guia_Ads_Manager_Atribucion_v9.docx · 05_Guia_Visual_Dataset_Principal_Sin_Anuncio_v9.docx · 06_Guia_Prueba_WhatsApp_Con_Anuncio_v9.docx (prueba desde UI pendiente de completar).
Enlaces y referencias
Meta Business Settings: https://business.facebook.com/settings/
Events Manager: https://eventsmanager.facebook.com/
Ads Manager: https://adsmanager.facebook.com/
Simplia Leads: https://simplialeads.com/integraciones
Meta CAPI: https://developers.facebook.com/documentation/ads-commerce/conversions-api/using-the-api
Business Messaging: https://developers.facebook.com/documentation/ads-commerce/conversions-api/business-messaging
Meta Blueprint (leads): https://www.facebook.com/business/learn/lessons/optimize-leads
Versiones: https://developers.facebook.com/docs/graph-api/changelog/versions/
Parámetros: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/
