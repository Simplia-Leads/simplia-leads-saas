# Manual de Meta para negocios (v9)

> **Transcripción del documento original del dueño**, `01_Manual_Meta_para_Negocios_Simplia_Leads_v9.docx`, edición del 2026-12-14 (v9).
> Público: el negocio que configura Meta.
> **Esto es la fuente, no el runbook.** Lo que está vigente en el producto se describe en
> [`docs/integraciones/META_ADS_Y_CAPI.md`](../META_ADS_Y_CAPI.md); si los dos dicen cosas distintas,
> manda el runbook y hay que corregirlo allá, no aquí.
> Los `.docx` originales **no se versionan**: pesan 1,8 y 2,6 MB por las capturas incrustadas y este
> repositorio es público. El texto sí, porque es lo que se consulta.

---

Guía de integración con Meta
SIMPLIA LEADS | Manual para negocios · Edición 14/12/2026 · v9
Conecta tu WhatsApp, consulta tus campañas y comparte tus resultados comerciales con Meta. Esta guía explica qué debes hacer, por qué y qué recursos necesita cada integración. No necesitas conocimientos de programación.
Novedad v9: consulta el capítulo final actualizado y las guías 04 (Ads Manager), 05 (dataset principal) y 06 (WhatsApp con anuncio).
Encuentra lo que necesitas
01 | Entiende qué es cada cosa
02 | Conectar WhatsApp: nuevo o existente
03 | Verificar el número, nombre, foto y pagos
04 | Crear o localizar la cuenta publicitaria
05 | Crear o reutilizar la app en Meta Developers
06 | Asignar activos al usuario del sistema
07 | Generar el token y configurar Meta Ads
08 | Guía A: Meta CAPI general y primer dataset
09 | Guía B: atribuir anuncios de WhatsApp
10 | Ampliar una integración y reutilizar el token
11 | Checklist y ayuda
00 | Empieza desde cero
07B | Adelanta la integración sin WhatsApp
00B | Verifica tu portafolio empresarial
Elige tu ruta
Si quieres…
Recorre las secciones
Solo atender WhatsApp
00B → 01 → 02 → 03
Ver métricas de Meta Ads, sin WhatsApp
00B → 01 → 04 → 05 → 06 → 07
Enviar citas y ventas sin atribución específica de WhatsApp
00B → 01 → 04 → 05 → 06 → 07 → 08
Activar todo, incluidos anuncios a WhatsApp
00B → 01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09
Ya tienes Ads y quieres ampliar
00B → 10 (actualizar acceso y token) → 08 o 09

Regla: WhatsApp, Ads y CAPI son opcionales e independientes. La atribución específica de WhatsApp sí necesita una cuenta de mensajería vinculada. Configurar publicidad no es un requisito para atender mensajes. Puedes seguir las videoguías dentro de Simplia Leads → Integraciones → Ver guía paso a paso. Los nombres de botones pueden variar según idioma y versión de Meta.

00 | Empieza desde cero

---

Si tu negocio comienza desde cero, sigue este recorrido. No necesitas tener un número de WhatsApp, una aplicación ni campañas publicitarias para empezar a preparar tu cuenta. Activa solo lo que realmente vas a utilizar.
## Paso 1 | Crea el espacio del negocio en Meta
Entra a https://business.facebook.com/ con tu cuenta personal de Facebook y crea un portafolio empresarial si todavía no existe (Create business portfolio / Crear portafolio empresarial). Indica el nombre comercial y los datos que Meta solicite. En Configuración → Business info verifica el propietario, correo, administradores y requisitos de verificación. Si ya tienes un portafolio, utiliza ese mismo. Revisa Business verification status y sigue la sección 00B antes de continuar con las funciones que lo requieran.
## Paso 2 | Decide qué servicios vas a conectar
Solo conversaciones: conecta tus canales en Simplia Leads → Integraciones. Para WhatsApp sigue las secciones 02 y 03 (número nuevo o existente). No necesitas crear una app propia de Meta ni generar un token publicitario para atender mensajes.
Publicidad: crea o localiza la cuenta publicitaria (04). Si también utilizarás CAPI, crea el dataset principal siguiendo 08, apartados A1 y A2, antes de generar el token. Así podrás asignar todo de una vez. Si ya tienes un dataset adecuado no crees otro.
## Paso 3 | Prepara la autorización una sola vez
Crea o reutiliza la app (05), crea o selecciona el usuario del sistema y asigna los activos disponibles (06). Genera el token (07) con el paquete de permisos acorde con lo que utilizarás. Si planeas implementar también anuncios a WhatsApp, puedes seleccionar los seis permisos si Meta los ofrece, aun sin tener número. Consulta 07B para entender por qué.
## Paso 4 | Configura y amplía cuando estés listo
Pega el ID de la cuenta publicitaria y el token en Meta Ads Insights. Guarda el token en un gestor seguro. Cuando desees activar CAPI, reutiliza esa credencial si tiene acceso al dataset principal (08). Para atribuir anuncios de WhatsApp, conecta el número, asigna las dos cuentas de WhatsApp al mismo usuario del sistema y añade el WABA ID (09). Simplia Leads buscará o intentará crear el segundo dataset.
Si solo estás preparando CAPI para más adelante, no actives «Enviar eventos a Meta» todavía. Puedes dejar creados y asociados los activos en Meta; no es necesario registrar una segunda aplicación, un segundo número ni un segundo token si los permisos y accesos existentes bastan.

00B | Verifica tu portafolio empresarial

---

Antes de conectar servicios de Meta, revisa la identidad legal del negocio. Para el onboarding completo de Simplia Leads recomendamos alcanzar Verified; es una comprobación prioritaria, no un bloqueo universal de todos los servicios.
Dónde revisar y cómo verificar
1. Entra en https://business.facebook.com/settings/ y selecciona el portafolio propietario de tus activos. Abre Business info → Business verification status. Si aparece Verified, no repitas la verificación.
2. Si no está verificado, abre View details o https://business.facebook.com/settings/security. Si aparece Start verification, completa los datos legales (razón social, dirección, teléfono y web) tal como constan en tus documentos. Meta indicará cómo confirmar tu relación con el negocio y qué documentos aportar.
3. Si está pendiente, revisa las solicitudes de Meta. Si fue rechazada, corrige los datos o documentos solicitados. Si no aparece Start verification, revisa tu acceso administrativo y la elegibilidad; no crees otro portafolio para forzarlo. Puedes adelantar las configuraciones permitidas. Completa la verificación cuando Meta la exija para el permiso o servicio elegido.

Captura real recortada: estado Verified y opciones Data sharing. No contiene datos identificativos del portafolio.
Data sharing no es lo mismo que verificar el negocio
Cloud API WhatsApp message events comparte señales de envío, entrega o lectura; WhatsApp marketing message events comparte señales de mensajes de marketing, como entrega, lectura o clic. Evalúa estas opciones según tus objetivos y las condiciones de privacidad aplicables. No las actives por defecto: no sustituyen el token, los activos ni la configuración de CAPI; tampoco acreditan por sí solas que las citas y ventas se atribuyan a anuncios.
Referencia: Centro de seguridad de Meta (enlace anterior). La verificación empresarial no es una suscripción a Meta Verified ni la verificación del número telefónico.

01 | Entiende qué es cada cosa

---

Concepto
Explicación en palabras sencillas
Portafolio empresarial
El espacio que reúne las cuentas y recursos de tu negocio en Meta.
Activo
Un recurso concreto: cuenta publicitaria, aplicación, dataset, cuenta de WhatsApp, etc.
App de Meta
La identidad técnica que habilita los servicios de Meta y permite emitir un token. No es una aplicación móvil ni contiene el número de WhatsApp.
Caso de uso
Funcionalidad que habilitas en la app, como leer publicidad o gestionar eventos de WhatsApp.
Usuario del sistema
Una identidad automatizada del negocio. Le autorizas el acceso a activos concretos.
Token
Una llave secreta asociada a la app y al usuario del sistema, con los permisos seleccionados.
Ad account
La cuenta donde se administran y facturan campañas publicitarias.
Events Manager
El administrador de eventos, donde se crean y revisan conjuntos de datos.
Dataset
El destino donde Meta recibe los avisos de citas y ventas. Pertenece al portafolio y puede asociarse a cuentas publicitarias.
WhatsApp account
Representa el número y su identidad comercial.
Messaging account / WABA
Recurso de mensajería que agrupa plantillas, facturación y otros ajustes; conserva el antiguo WABA ID.

¿Qué hace Simplia Leads? Conecta tus canales para recibir conversaciones, consulta estadísticas con Meta Ads Insights y envía conversiones comerciales con Conversions API (CAPI). No es necesario crear una app propia únicamente para conectar WhatsApp mediante la configuración rápida.
Asignar un activo no lo mueve ni lo copia a una aplicación. Le das acceso al usuario del sistema sobre ese recurso. La app habilita qué permisos puedes seleccionar; el usuario determina sobre qué recursos puedes operar; el token autoriza las llamadas concretas. Los tres deben coincidir.
Antes de empezar: sigue 00 y 00B. En Business info comprueba el portafolio, acceso administrativo y estado de verificación empresarial. Recomendamos Verified para la integración completa; cumple los requisitos concretos de Meta.https://business.facebook.com/settings/

02 | Conectar WhatsApp: nuevo o existente

---

Ruta: https://simplialeads.com/integraciones → Canales → WhatsApp → Conectar. Sigue la guía del producto y el asistente de Meta (configuración rápida). Inicia sesión con el administrador del negocio.
1. Selecciona el portafolio correcto. Si Meta pide crear o seleccionar una cuenta de mensajería, sigue el asistente. Crear esa cuenta NO equivale a crear una app propia de Meta Developers.
2. Elige la situación de tu número en la tabla. Autoriza los recursos solicitados por el asistente y verifica el número si se solicita.
3. Finaliza la conexión, selecciona la bandeja y agentes necesarios, vuelve a Simplia Leads y confirma «Ya conecté, verificar» (si aparece). No compartas códigos SMS, PIN ni tokens.
Situación
Qué debes hacer
Número nuevo, no registrado
Add new number / Agregar número. Escribe el número, nombre comercial y verifica por SMS o llamada. Meta registra el número que ya posees; no te asigna necesariamente una nueva línea.
Número ya registrado en tu portafolio
Selecciona el número/cuenta existente si aparecen como elegibles. No lo vuelvas a registrar.
WhatsApp Business en tu celular
Selecciona la opción de conectar tu aplicación existente / coexistencia si está disponible y eres elegible. Permite mantener el uso del teléfono; no garantiza importar todo el historial ni todas las funciones.
WhatsApp personal o número con otro proveedor
No borres la cuenta ni desconectes el proveedor. Revisa con soporte la migración, coexistencia elegible o vínculo adicional. Puede haber restricciones de acceso, estado, país, facturación o proveedor.
No aparece o dice Ineligible
Comprueba portafolio, permisos de administrador, número, restricciones y método de conexión. Contacta soporte antes de cambiar o eliminar recursos.

¿Qué significa conectar? Meta registra o vincula el número dentro de tu portafolio empresarial, en Accounts → WhatsApp accounts, y crea o reutiliza su cuenta de mensajería vinculada. El negocio conserva sus activos según Meta. No se registra el número dentro de la app de Developers ni se crean permisos de Marketing API por conectar el canal.
Si ves una pantalla que pide App ID, Phone Number ID y token manualmente, puede tratarse de la vía manual. Regresa a la configuración rápida o consulta soporte. No crees una app adicional solo por ese aviso.

03 | Verificar el número, nombre, foto y pagos

---

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
En https://business.facebook.com/settings/ → Accounts (Cuentas) → WhatsApp accounts, selecciona la cuenta del número recién conectado. En la prueba del 11/12/2026, apareció con el nombre del número agregado. Puede figurar como Unknown, None o con otro nombre: comprueba el número vinculado y el estado antes de elegirlo; no registres otro por ese motivo.https://business.facebook.com/settings/
Cambiar nombre y logo de la cuenta: Accounts → WhatsApp accounts → selecciona la cuenta → Summary (Resumen) → menú de tres puntos (⋯) → Edit (Editar). Guarda los cambios. Si necesitas modificar el nombre visible o la foto del perfil del número, verifica si Meta exige hacerlo en WhatsApp Manager → Phone numbers → Profile o en el teléfono en coexistencia. Son datos distintos; el nombre visible puede estar sujeto a revisión.
Assign people: solo si necesitas que un administrador u operador tenga acceso. Assign partner: no añadas otro socio manualmente si la conexión ya quedó autorizada. No modifiques Conversation routing ni elimines conexiones existentes sin motivo. Verifica calidad, restricciones y estado de la cuenta.
Método de pago: Messaging accounts → selecciona la cuenta vinculada → WhatsApp Manager → Billing / Payment settings. Añade un medio de pago válido cuando Meta factura directamente; confirma la modalidad de facturación si es diferente. Esto permite pagar plantillas y mensajes sujetos a cobro. No todos los mensajes cuestan: depende de categoría y condiciones de Meta. El presupuesto de anuncios, la facturación de WhatsApp y la suscripción de Simplia Leads son conceptos separados.

04 | Crear o localizar la cuenta publicitaria

---

Entra a https://business.facebook.com/settings/ → Business assets → Ad accounts. Selecciona la cuenta publicitaria del negocio. Si no existe, usa Add → Create a new ad account (o equivalente). Indica nombre, moneda y zona horaria correctos; completa facturación si vas a publicar anuncios. Guarda el ID de cuenta. También puedes verlo desde https://adsmanager.facebook.com/.
¿Por qué primero? Simplia Leads consulta las métricas de esa cuenta. No es una página de Facebook ni un perfil de Instagram. Para CAPI, el conjunto de datos también podrá asociarse a esa cuenta publicitaria. Asegúrate de que todos los activos corresponden al mismo negocio (o están autorizados/compartidos de manera válida).
¿Qué debe existir antes de generar el token?
Funcionalidad
Recursos que debes preparar
Ads
Cuenta publicitaria y app compatible
Ads + CAPI general
Lo anterior + dataset principal (sección 08, pasos A1–A2)
Ads + CAPI con anuncios WhatsApp
Lo anterior + número conectado, WhatsApp account y Messaging account correspondiente (secciones 02–03 y 09)

Si vas a utilizar CAPI, prepara el dataset de la sección 08 (A1 y A2) antes de generar el token, para asignar todos los activos disponibles de una vez. Si todavía no quieres activar CAPI, basta dejarlo preparado en Meta. Consulta 07B si conectarás WhatsApp después.

05 | Crear o reutilizar la app en Meta Developers

---

¿Para qué? La app habilita los servicios que se usarán al generar el token del usuario del sistema. No necesitas registrar el número dentro de ella; los números existen como activos en Meta y la conexión se realiza desde Simplia Leads.
Si todavía no tienes una app adecuada
1. Crea o reutiliza una app del mismo portafolio. Usa el correo administrativo y el nombre «Nombre del negocio - Simplia Leads». La app define las capacidades disponibles; el usuario del sistema recibe acceso a los activos y el token autoriza sus operaciones. No registres nuevamente el número ni cambies la conexión de mensajería. Abre https://developers.facebook.com/apps/ → Create App.
2. Ruta preferida: My Apps → Create App → Add use cases → All. Para Ads marca Measure ad performance data with Marketing API; para Ads + CAPI añade Create &amp; manage ads with Marketing API; para preparar también la atribución de WhatsApp añade Connect with customers through WhatsApp. En el recorrido confirmado, las tres opciones se pueden seleccionar juntas. Next → Business → selecciona el portafolio empresarial correcto → completa los requisitos y crea la app. No aparece Select an app type (Business/Consumer) en este recorrido. Verifica los permisos al generar el token; seleccionar casos de uso no equivale a otorgar acceso a activos.
3. Ruta clásica (si sigue disponible): Looking for something else? → Other → Next → Select an app type → Business (no Consumer) → Next → Details → seleccionar portafolio y finalizar. El aviso «This option is going away soon» indica retirada prevista. Luego Products → Add Product → Marketing API → Set up; WhatsApp → Set up solo si hace falta. No usar Add phone number ni cambiar webhooks para publicidad.
Si ya tienes una app
Si ya existe una app del portafolio, reutilízala si tienes acceso de administración y los permisos necesarios. Interfaz nueva: Use cases → Add use cases / Customize. Interfaz antigua: Dashboard → Available products → Set up, o Products → Add Product. En Added products verifica Marketing API y WhatsApp (Settings). App Review → Permissions and Features, si aparece, sirve para revisar acceso; App roles → Test users no sirve para añadir capacidades. Comprueba los permisos al generar el token. Crear otra app es válido si no puedes ampliar la anterior; no borres, reconfigures ni revoques la app operativa. Si Meta no permite combinar capacidades, consulta soporte y evalúa credenciales separadas.
Si no aparece al generar token
Si no aparece al generar token: confirma que la app y el usuario del sistema pertenecen al mismo portafolio, que tienes acceso administrativo, Apps → Full access → Manage app, y que se completaron las capacidades y los requisitos de acceso de Meta (verificación/revisión cuando proceda). Si faltan scopes, añadir capacidades y emitir un token nuevo. Asignar activos no añade scopes a un token ya emitido.
Consulta los anexos visuales A y B a continuación. El criterio definitivo es comprobar los permisos disponibles al generar el token (sección 07).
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

06 | Asignar activos al usuario del sistema

---

En https://business.facebook.com/settings/system-users → Add → nombre «Simplia Leads - System User» → Employee si es suficiente (acceso explícito a activos). Reutiliza un usuario adecuado si ya existe. Selecciónalo → Assign assets.
Activo / interruptor
Solo Ads
Ads + CAPI
Ads + CAPI WhatsApp
Apps → Full access → Manage app
ON
ON
ON
Ad accounts → Partial access → View performance
ON
Incluido*
Incluido*
Ad accounts → Full access → Manage ad accounts
OFF
ON*
ON*
Datasets → Full access → Manage dataset
No
ON
ON
WhatsApp accounts → Full access
No
No
ON**
Messaging accounts → Full access
No
No
ON**
Facebook Pages / Instagram / Catalogs
No
No
No

* Acceso de gestión recomendado para automatizar la asociación; si ya se asocian manualmente, evaluar acceso menor. Full access concede también administración de finanzas y permisos. ** Selecciona únicamente las cuentas vinculadas al número correcto; el interruptor de control total puede aparecer como Everything u otra traducción. Meta admite acceso parcial adecuado, pero no hemos certificado el mínimo de tareas para todas las operaciones. No asignes todo el portafolio.

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
En Ad accounts, para Ads de lectura activa View performance y deja Manage campaigns (ads), Manage Creative Hub mockups y Manage ad accounts apagados. Para automatizar asociaciones, el acceso completo incluye el de lectura: no actives parciales adicionales individualmente. En Apps Manage app permite emitir el token; en Datasets Manage dataset autoriza administración del destino. En el modelo actual de WhatsApp, Employee requiere acceso a ambos tipos de cuenta. No asignes páginas/Instagram para este token: su autorización como canales es independiente.

07 | Generar el token y configurar Meta Ads

---

En System users → usuario → Generate token. Selecciona la app configurada (no un número ni un dataset): Meta emitirá la llave para ese usuario y esa app. Elige Never / Nunca si está disponible; el validador actual de CAPI requiere token sin vencimiento programado. Selecciona los permisos según la tabla.
Permiso
Solo Ads
Ads + CAPI
Completo
Para qué
ads_read
Sí
Sí
Sí
Leer métricas
ads_management
No
Sí
Sí
Gestión y asociación
business_management
No
Sí
Sí
Relacionar activos
whatsapp_business_management
No
No
Sí
Acceso cuenta WhatsApp
whatsapp_business_manage_events
No
No
Sí
Dataset de mensajería
whatsapp_business_messaging
No
No
Sí
Paquete de acceso WhatsApp recomendado

Son 1, 3 y 6 permisos según nuestra configuración estándar. Los de gestión permiten automatizaciones; no todos son mínimos de cada llamada. read_insights y manage_app_solution no son requisitos de estas integraciones. Guarda el token en un lugar seguro; Nunca no impide revocación. Si falta un permiso, vuelve a la sección 05.

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
En Simplia Leads → Integraciones → Meta Ads y CAPI → Meta Ads Insights, pega el Ad Account ID y token. Guarda. Usa la versión de API aprobada por el equipo de Simplia Leads; no copies una versión antigua solo por verla en una captura. En Dashboard → Tendencias podrás visualizar las métricas publicitarias. Si solo quieres Ads, termina aquí. Si vas a activar CAPI, utiliza el mismo token cuando tenga los permisos y accesos necesarios. Videoguía disponible en la tarjeta.

07B | Adelanta la integración sin WhatsApp

---

Ejemplo: hoy quieres ver tus campañas y en unas semanas conectar WhatsApp. Puedes avanzar casi toda la configuración de publicidad y conversiones sin esperar al número.
Qué puedes preparar hoy
1. Crea la app con los tres casos de uso de la sección 05. Crea o identifica Ad accounts y, si deseas CAPI, el dataset principal de la sección 08. Asocia el dataset a la cuenta publicitaria y verifica que ambos pertenecen o están autorizados al mismo portafolio.
2. Crea un usuario del sistema o reutiliza el existente. En Assign assets otorga Apps → Full access → Manage app; Ad accounts → Full access → Manage ad accounts para la asociación automática (View performance basta para solo lectura); Datasets → Full access → Manage dataset si ya existe.
3. En Generate token elige esa app y Never, si disponible. Para el plan de integración completa selecciona ads_read, ads_management, business_management, whatsapp_business_management, whatsapp_business_manage_events y whatsapp_business_messaging, siempre que Meta los ofrezca. Si prefieres limitar acceso a las funciones que ya utilizas, selecciona el paquete de 1 o 3 permisos y amplía posteriormente.
¿Por qué puedo seleccionar permisos de WhatsApp sin un número?
Porque los casos de uso de la app habilitan los tipos de permisos, no los números. El token es una llave que autoriza operaciones; todavía no tiene acceso a una cuenta de WhatsApp inexistente. El usuario del sistema es quien recibe acceso a los recursos específicos. Cuando conectes el número, Meta registrará o vinculará WhatsApp accounts y Messaging accounts en tu portafolio; no dentro de tu app publicitaria.
Qué harás después de conectar el número
Asigna ambos activos al mismo usuario: WhatsApp accounts y Messaging accounts → Linked accounts (control total recomendado sobre las cuentas concretas). Selecciona las dos cuentas vinculadas al mismo número, incluso si se llaman Unknown. Copia el WABA ID de la cuenta de mensajería (09). Si el token ya tiene los seis permisos y acceso efectivo, consérvalo; si faltan permisos o acceso, corrige y regenera si es necesario.
Guarda la misma credencial de forma segura: la pegarás en Meta Ads y Meta CAPI, cuando actives cada una. No compartas tokens por correo o chat. La plataforma no crea automáticamente el dataset principal; el segundo se resuelve a partir del WABA ID. Una vez guardado, revisa la asociación publicitaria.

08 | Guía A: Meta CAPI general y primer dataset

---

¿Qué es CAPI? Conversions API (API de conversiones) informa a Meta sobre resultados como citas agendadas y ventas. El dataset es el lugar donde llegan esos eventos; no es la cuenta publicitaria. Seleccionar Web al crear el dataset no significa que todos los eventos provengan de una web: Simplia Leads informa su origen real.
A1. Crear o reutilizar el dataset principal
1. Abre https://business.facebook.com/events_manager2/ → selecciona tu portafolio → Datasets. Si ya hay un dataset adecuado, selecciónalo y pasa al paso A2.
2. Connect data → Web → Create new dataset. Nómbralo «Nombre de tu negocio - CAPI Events». Categorías opcionales según actividad. Confirma la cuenta publicitaria si Meta muestra el selector.
3. See other ways to set up → Set up Conversions API → Set up manually. Desactiva Automatic events para este flujo. Selecciona Purchase y Schedule y los parámetros de la guía visual 05. Review Setup → Continue → See Instructions. No necesitas enviar correo, instalar un píxel ni concluir la guía que exige token adicional.
4. En Overview / Settings copia Dataset ID. El asistente puede ofrecer Generate access token: para el recorrido compartido utiliza el token del usuario del sistema con acceso al dataset, no generes otro innecesariamente.
A2. Asociar el dataset a la cuenta publicitaria
En Meta Business Suite → Settings → Data sources → Datasets and pixels (Conjuntos de datos y píxeles) → selecciona el dataset → Connected assets. Si la cuenta ya aparece, no cambies nada; si falta, Connect assets → elige tu cuenta publicitaria y confirma. Verifica que aparezca en la lista. El dataset pertenece al portafolio; no se mueve ni se duplica al asociarlo. Si falta acceso, pide ayuda al administrador.
A3. Configurar en Simplia Leads
Asigna el dataset al usuario del sistema (sección 06) y verifica que el token tenga los permisos de CAPI. En Integraciones → Meta Ads y CAPI → Meta CAPI introduce Dataset ID, el mismo token de Meta Ads, sitio web del negocio y nombre del sistema. Cuando estés listo para enviar conversiones, activa Enviar eventos a Meta y guarda. Si no deseas atribuir anuncios a WhatsApp, deja WABA vacío. No necesitas otro dataset. Si el sistema informa que no pudo asociar, realiza A2. Existe una videoguía de Meta CAPI dentro de la plataforma.

09 | Guía B: atribuir anuncios de WhatsApp

---

¿Qué significa con anuncio? Una persona ve un anuncio en Facebook o Instagram con botón que abre WhatsApp y Meta entrega el identificador real del clic (ctwa_clid). Si luego agenda o compra, Simplia Leads puede comunicar la conversión a Meta con ese identificador. WhatsApp orgánico (contacto directo, enlace o sin clic identificable) usa el dataset general; no se garantiza atribución a un anuncio concreto.
B1. Obtener el WABA ID correcto

Captura anonimizada de referencia; nombres y disponibilidad pueden variar.
En Meta Business Suite → Settings → Accounts (Cuentas) → Messaging accounts, selecciona la cuenta vinculada al número (puede llamarse Unknown). Debajo del nombre, en Summary, copia el campo ID: ese es el WABA ID. Comprueba la pestaña WhatsApp accounts y el número vinculado. No copies el ID del número, de WhatsApp accounts (WAAC) ni del portafolio.
B2. Activar el segundo destino
Asigna las dos cuentas al mismo usuario del sistema (06): WhatsApp accounts y Messaging accounts. Verifica los seis permisos y el acceso efectivo del token (07); sustitúyelo en ambas tarjetas solo si es necesario. En Meta CAPI pega el WABA ID en «ID de la cuenta de WhatsApp Business» y guarda.
Simplia Leads busca o crea automáticamente el dataset de mensajería. En la prueba del 11/12/2026 se creó «Unknown Event Data»; el prefijo corresponde al nombre de la cuenta y puede variar, mientras que el sufijo observado es «Event Data». Aparece en Events Manager y en los datasets del portafolio, pero puede no estar asociado a Ads. No crees un segundo dataset Web. Completa la conexión publicitaria como se indica abajo. Si no tienes WhatsApp, deja WABA vacío y usa CAPI general.
B3. Conectar el dataset a tu cuenta publicitaria
Meta Business Suite → Settings → Data sources → Datasets and pixels → selecciona el dataset de WhatsApp (por ejemplo, Unknown Event Data) → Connected assets → Connect assets → selecciona la cuenta publicitaria correcta y confirma. Verifica que aparezca como activo conectado. No se mueve el dataset fuera del portafolio ni se crea otro. Si no aparece la cuenta, revisa acceso y portafolio con el administrador.

10 | Ampliar una integración y reutilizar el token

---

¿Debo generar otro token si agrego activos? No siempre. Asignar un nuevo activo cambia el acceso del usuario del sistema; no añade permisos (scopes) a un token ya emitido. Si ya tenía los permisos adecuados y ahora puede acceder al recurso, puedes conservarlo. Si le falta un permiso, caducó, se revocó, pertenece a otra app o está limitado a otros recursos, emite uno nuevo y reemplázalo donde corresponda.
Antes → Después
Qué hacer
Ads (ads_read) → Ads + CAPI
Crear/seleccionar dataset, asignarlo; añadir ads_management y business_management en un nuevo token. Reemplazar el token en Ads y CAPI.
Ads + CAPI → atribución WhatsApp
Conectar número, asignar ambos activos WhatsApp, habilitar casos de uso y añadir los scopes WhatsApp si faltan. Guardar el WABA y el token adecuado en ambas tarjetas.
Token completo → nuevo dataset del mismo negocio
Asignar acceso y verificar; conservar si funciona. Regenerar solo si el alcance efectivo es insuficiente.
App diferente
Generar token para esa app, asignar accesos y verificar.

Antes de revocar un token anterior, comprueba que el nuevo funciona en las integraciones en las que se utiliza. Mantén los tokens protegidos: no los envíes por mensajes ni capturas. Revocar en la plataforma elimina/desactiva la credencial local; la revocación efectiva en Meta es una operación diferente.
Qué envía Simplia Leads
Acción
General
WhatsApp con anuncio y destino disponible
Cita confirmada (web, redes, WhatsApp)
Schedule
QualifiedLead
Venta exitosa
Purchase
Purchase
Registrar Venta Manual individual o masiva
Purchase
No se presume un clic publicitario

Una cita y una venta son resultados diferentes. Si CAPI no está configurado o se desactiva, no se envían conversiones comerciales a Meta. Los leads de anuncios de WhatsApp conservan el identificador de clic (ctwa_clid) y su fecha de ingreso cuando Meta los proporciona; un lead sin anuncio no tiene esos datos. La atribución específica requiere el clic real y el destino correcto. En los demás canales solo se envían señales generales; recibir eventos no garantiza atribución ni optimización.

11 | Checklist y ayuda

---

Si ves…
Revisa…
No aparece la app
## Sección 05: portafolio, rol, Manage app y recarga.
Solo permisos de WhatsApp
Añadir casos de Marketing API, después emitir token.
Solo permisos de publicidad
Agregar casos de WhatsApp si se desea atribución.
El número no aparece
## Sección 02: elegibilidad, cuenta correcta y proveedor anterior.
Nombre vacío
## Sección 03: número vinculado y perfil.
No hay estadísticas de Ads
Cuenta, permiso ads_read, rango con actividad.
El WABA no se acepta
Messaging account ID correcto, ambos activos, permisos y acceso.
Dataset creado sin cuenta publicitaria
Secciones 08–09: asociación y permisos.

Antes de cerrar: verifica que los activos son del negocio correcto, el número y facturación estén listos si aplica, que el token esté protegido y que los destinos CAPI estén identificados. Ads y CAPI se pueden dejar sin configurar. Las guías 04, 05 y 06 incluyen pruebas, medición y recorrido visual; consulta el capítulo 12. Comprueba también Business verification status (00B) y los requisitos aplicables a las funciones elegidas.
Enlaces útiles
Simplia Leads: https://simplialeads.com/integraciones (videoguías por tarjeta).
Meta Business Settings: https://business.facebook.com/settings/
Meta Developers: https://developers.facebook.com/apps/
Events Manager: https://business.facebook.com/events_manager2/
Ads Manager: https://adsmanager.facebook.com/
Documentación de Meta sobre cuentas: https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution
Documentación de tokens: https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens
Permisos del usuario del sistema: https://developers.facebook.com/docs/business-management-apis/system-users/overview/
Nota de alcance: los controles exactos de asignación pueden variar; las capturas son ejemplos reales anonimizados de la interfaz, no credenciales para reutilizar. Las mejoras de interfaz y verificación aún requieren implementación y validación. No se promete que toda asociación automática tenga éxito.

12 | Actualización v9: datasets, pruebas y Ads Manager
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
