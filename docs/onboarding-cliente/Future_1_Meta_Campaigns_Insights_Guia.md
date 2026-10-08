# Future 1 – Meta Campaigns & Insights API

> **Material de referencia técnica interna** (validación de API con Postman, no se muestra al cliente). Documento hermano: `GUIA_META_ADS.html` (la guía simple para el cliente, en `guias-simples-integraciones/`). El `.docx` es el master visual —las 16 capturas de pantalla reales de Meta Ads Manager/Postman— este `.md` es una conversión de solo texto para búsqueda y control de versiones.

Guía funcional y técnica para crear una campaña de prueba en Meta,
validar la cuenta publicitaria correcta, generar el token de larga
duración y consultar campañas/métricas mediante Postman o un nodo HTTP
Request en n8n.

Guía video:
<https://www.loom.com/share/6f4e3e48acad444b86f8cb24f644701b>

# 1. Objetivo del Future 1

Este future busca validar que el dashboard pueda leer información real
de Meta Ads desde el portafolio del negocio. El flujo no alimenta el
algoritmo de Meta ni envía conversiones; únicamente obtiene datos
existentes de campañas y rendimiento para mostrarlos luego en un
dashboard interno o en un workflow de n8n.

El alcance se divide en dos lecturas de API: primero se consultan
campañas disponibles en una cuenta publicitaria específica y después se
consultan sus insights/métricas. Para que esto funcione, la campaña debe
existir dentro del mismo Ad Account ID que se usará en el endpoint y el
token debe tener permisos suficientes sobre ese activo.

| **Elemento** | **Qué significa** | **Dónde se usa** |
|----|----|----|
| Business Portfolio / Portafolio | Contenedor principal del negocio en Meta Business Settings. Desde aquí se administran usuarios, cuentas publicitarias, apps, pixeles y permisos. | Validación de que el Ad Account pertenece al negocio correcto. |
| Ad Account ID | Identificador de la cuenta publicitaria. En API se usa con el prefijo act\_, por ejemplo act_972437795379273. | Endpoint de campañas e insights. Si se usa otro ID, la respuesta puede venir vacía aunque existan campañas en otra cuenta. |
| Access Token de larga duración | Credencial que permite consultar la API sin depender del Graph API Explorer. Debe guardarse como secreto. | Postman, n8n HTTP Request y variables de entorno. |
| Campaign ID | Identificador de una campaña específica. | Permite cruzar lo que aparece en Ads Manager con lo que devuelve la API. |
| Insights | Métricas de rendimiento de campañas: impresiones, alcance, clics, gasto, CTR, CPC y acciones. | Dashboard de métricas y análisis de resultados. |

**Accesos útiles:** [<u>Business
Settings</u>](https://business.facebook.com/settings) \| [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)
\| [<u>Marketing API -
Campaigns</u>](https://developers.facebook.com/docs/marketing-api/reference/ad-account/campaigns/)
\| [<u>Marketing API -
Insights</u>](https://developers.facebook.com/docs/marketing-api/insights/)

# 2. Requisitos antes de probar

Antes de ejecutar Postman o n8n se deben tener listos los datos base. En
esta prueba se trabajó con el Ad Account ID 972437795379273, por lo que
los endpoints usan act_972437795379273. En otro cliente, ese valor se
reemplaza por el Ad Account ID real del portafolio del cliente.

| **Dato requerido** | **Ejemplo de la prueba** | **Cómo se obtiene** | **Riesgo si está mal** |
|----|----|----|----|
| Ad Account ID | 972437795379273 | Business Settings \> Accounts \> Ad accounts o desde Ads Manager. | La API devuelve vacío, error de permisos o campañas de otra cuenta. |
| Access token | No documentar el valor real | Business Settings \> System Users \> Generate token. | Token expirado, token sin permisos o exposición de credenciales. |
| Versión API | v20.0 en las pruebas | Se define en la URL de Graph API. | Cambios de campos o compatibilidad entre versiones. |
| Rango de fechas | last_30d | Parámetro date_preset o time_range en insights. | Métricas vacías si la campaña no tuvo actividad en ese rango. |

# 3. Permisos recomendados para el token

Para lectura de campañas e insights, el permiso crítico es ads_read. En
la prueba se recomienda generar el token desde System Users porque
permite controlar el acceso por activo y evitar tokens temporales del
Graph API Explorer. Si el flujo también crea, edita o administra
campañas, se requiere ads_management. Si el usuario del sistema
administra activos del negocio, puede requerirse business_management. Si
se consultan métricas ampliadas vinculadas a páginas/activos sociales,
puede aparecer read_insights o permisos relacionados según la app y el
activo.

| **Permiso** | **Uso dentro del Future 1** | **Cuándo es obligatorio** |
|----|----|----|
| ads_read | Leer campañas, anuncios, ad sets e insights de la cuenta publicitaria. | Sí, para el dashboard de campañas e insights. |
| ads_management | Crear o modificar campañas por API. | Solo si el future luego administra campañas; para solo lectura puede no ser necesario. |
| business_management | Administrar/consultar activos del negocio y asignaciones desde Business Manager. | Cuando el System User necesita operar activos del portafolio. |
| read_insights | Consultar insights en algunos activos o contextos de reporting. | Según configuración de app/activo; se habilita si aparece y el caso lo requiere. |

**Accesos útiles:** [<u>System
Users</u>](https://business.facebook.com/settings/system-users) \|
[<u>Marketing API -
Access</u>](https://developers.facebook.com/docs/marketing-api/access/)

## 5.1 Creación o selección de la cuenta publicitaria dentro del portafolio

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image1.png"
style="width:6.3in;height:2.76633in" />

*Imagen 1. Creación o selección de la cuenta publicitaria dentro del
portafolio*

**Qué representa esta captura:** Se observa Business Settings dentro del
portafolio Simplia Portafolio, en la sección de cuentas publicitarias.
La cuenta no debe crearse fuera del portafolio porque luego el token del
System User y la API no necesariamente tendrán acceso al mismo activo.

**Lógica de decisión:** Para este future es mejor crear o usar el Ad
Account dentro del portafolio del negocio. La alternativa de pedir
permisos a una cuenta externa también funciona, pero aumenta el riesgo
de que el usuario no acepte la solicitud, que el token quede sin
permisos o que se consulte un Ad Account diferente al que realmente
contiene las campañas.

**Qué hacer:** Entrar al portafolio correcto, ir a Accounts \> Ad
accounts y crear/asignar la cuenta publicitaria. El nombre debe ser
identificable, por ejemplo SimpliaRedes, para evitar confusiones al
probar la API.

**Resultado esperado:** La cuenta publicitaria aparece como activo del
portafolio y luego puede asignarse al System User que generará el token.

**Accesos útiles:** [<u>Business
Settings</u>](https://business.facebook.com/settings) \| [<u>Ad
Accounts</u>](https://business.facebook.com/settings/ad-accounts)

## 5.2 Confirmación de la cuenta publicitaria SimpliaRedes

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image2.png"
style="width:6.3in;height:2.98145in" />

*Imagen 2. Confirmación de la cuenta publicitaria SimpliaRedes*

**Qué representa esta captura:** Se confirma que la cuenta SimpliaRedes
fue creada o agregada correctamente dentro del portafolio. Este punto es
clave porque el dashboard no consulta “todo Meta” de forma global;
consulta un Ad Account específico.

**Lectura técnica:** El Ad Account es el contenedor de campañas,
conjuntos de anuncios, anuncios y métricas. En la API se consulta con el
formato act\_{AD_ACCOUNT_ID}. Para esta prueba se usó
act_972437795379273.

**Qué verificar:** Que el nombre del Ad Account sea el correcto, que
pertenezca al portafolio correcto y que el usuario/sistema que genera el
token tenga acceso a ese activo.

**Resultado esperado:** La cuenta publicitaria queda lista para crear
una campaña de prueba y luego consultar campañas/insights por API.

**Accesos útiles:** [<u>Ad
Accounts</u>](https://business.facebook.com/settings/ad-accounts)

## 5.3 Selección del objetivo “Get more website visitors”

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image3.png"
style="width:6.3in;height:2.96773in" />

*Imagen 3. Selección del objetivo “Get more website visitors”*

**Qué representa esta captura:** Se seleccionó la opción Get more
website visitors para crear una campaña de prueba orientada a tráfico
hacia el sitio web. Esta decisión fue adecuada para el MVP porque
permite generar métricas simples y rápidas como impresiones, alcance,
clics, CTR, CPC, landing page views y gasto.

**Por qué se usó esta opción:** El objetivo principal no era vender ni
capturar leads reales en esta fase, sino validar que Meta genere una
campaña que luego aparezca en el endpoint de campaigns y que, al estar
activa, produzca registros en insights. Por eso una campaña de tráfico
web es suficiente para comprobar el flujo técnico.

**Qué pasa con las otras opciones:** Otras opciones también serían
válidas si el negocio quiere medir otro KPI. Por ejemplo, Get more leads
se usaría si la campaña busca formularios o contactos; Get more calls si
el KPI son llamadas; Send messages si la conversión ocurre por
Messenger/WhatsApp/Instagram; Boost a post si se busca interacción de
publicaciones; Promote your Page si se busca crecimiento de página. La
API igual puede traer campañas, pero las acciones dentro de insights
cambian según el objetivo.

**Uso en producción:** En producción no se debe escoger el objetivo solo
para “que la API funcione”; se debe escoger según el KPI real del
cliente. Para campañas de tráfico se esperan métricas de clics/visitas;
para leads se esperan acciones de generación de lead; para mensajes se
esperan acciones de mensajería; para ventas se esperan acciones de
conversión si el pixel/CAPI están configurados.

**Resultado esperado:** La campaña queda creada con objetivo
LINK_CLICKS, lo cual luego se evidencia en la respuesta del endpoint
/campaigns.

| **Opción visible** | **Cuándo usarla** | **Qué se esperaría ver en insights** |
|----|----|----|
| Get more website visitors | Tráfico a landing page, validación rápida de clics y visitas. | impressions, reach, clicks, link_click, landing_page_view, CTR, CPC. |
| Get more leads / Apply now | Formularios, solicitudes, citas o registros. | lead, contact, complete_registration u otras acciones configuradas. |
| Send messages | Conversaciones por Messenger, Instagram o WhatsApp. | messaging_conversation_started u otras acciones de mensajería. |
| Get more calls | Negocios donde la llamada es la conversión principal. | call_confirmed/call-related actions si aplica. |
| Boost content | Interacción con publicación o alcance. | post_engagement, page_engagement, reactions, comments, shares. |

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.4 Creación de campaña desde el portafolio y cuenta publicitaria correcta

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image4.png"
style="width:6.3in;height:2.69082in" />

*Imagen 4. Creación de campaña desde el portafolio y cuenta publicitaria
correcta*

**Qué representa esta captura:** La campaña se está creando desde el
entorno del portafolio y no desde una cuenta publicitaria diferente.
Esto evita que el endpoint de API apunte a un Ad Account sin campañas o
sin permisos.

**Lectura técnica:** La API no busca campañas por nombre en todos los
portafolios. La URL define explícitamente el Ad Account. Por eso, si en
Postman se usa act_972437795379273, la campaña debe vivir dentro de esa
misma cuenta.

**Qué hacer:** Antes de avanzar, revisar en el encabezado de Ads Manager
que la cuenta seleccionada sea SimpliaRedes o la cuenta publicitaria
equivalente del cliente. Si aparece otra cuenta, cambiarla antes de
crear el anuncio.

**Resultado esperado:** La campaña queda asociada al Ad Account que
luego se consulta por API.

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.5 Configuración creativa: URL del sitio y llamada a la acción

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image5.png"
style="width:6.3in;height:3.40474in" />

*Imagen 5. Configuración creativa: URL del sitio y llamada a la acción*

**Qué representa esta captura:** Se configuró la URL
http://www.simpliaconsulting.com/ y una llamada a la acción tipo Learn
More. Esto permite que el anuncio tenga un destino medible y que Meta
pueda registrar clics hacia el sitio.

**Por qué Learn More en la prueba:** Learn More es una opción neutral
para tráfico informativo. Sirve cuando se busca que el usuario visite la
landing y conozca más. Para el MVP es útil porque no fuerza una
intención comercial específica y aun así produce clics/visitas medibles.

**Qué CTA usar en producción:** La CTA debe depender del objetivo real.
Learn More para contenido informativo; Apply Now o Sign Up para
formularios/citas/registros; Contact Us para contacto comercial; Book
Now si el negocio agenda citas; Send Message si el flujo convierte en
chat. La CTA no cambia el endpoint, pero sí influye en el comportamiento
del usuario y en los tipos de acciones que luego pueden aparecer en
insights.

**Validación técnica:** Si no se configura una URL o CTA coherente,
puede haber impresiones sin clics útiles. Para un dashboard de
performance, la URL y CTA ayudan a interpretar si el tráfico realmente
corresponde a la intención de la campaña.

**Resultado esperado:** El anuncio queda listo para generar métricas de
clics, visitas a landing y engagement.

| **CTA** | **Uso recomendado** | **Impacto esperado en métricas** |
|----|----|----|
| Learn More | Tráfico informativo o campañas de awareness con landing. | Más clics informativos; útil para validar link_click y landing_page_view. |
| Apply Now | Postulaciones, solicitudes o agendamientos. | Mejor alineación con leads/citas si el formulario está preparado. |
| Sign Up | Registros, newsletters, cuentas o demos. | Acciones asociadas a registro si el pixel/CAPI está configurado. |
| Contact Us | Clientes que necesitan hablar con ventas. | Puede mejorar intención comercial, depende del canal de contacto. |
| Book Now | Reservas o citas. | Ideal para agenda/citas si se mide el evento de reserva. |

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.6 Vista previa del anuncio y configuración mínima para generar datos

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image6.png"
style="width:6.3in;height:2.7827in" />

*Imagen 6. Vista previa del anuncio y configuración mínima para generar
datos*

**Qué representa esta captura:** La campaña ya tiene una estructura
publicable: objetivo, URL, contenido del anuncio y presupuesto. Para el
future no se está optimizando creatividad, sino preparando una campaña
mínima que pueda producir datos consultables.

**Qué revisar antes de publicar:** Validar URL, texto, CTA, presupuesto,
moneda, cuenta publicitaria y estado de la campaña. Si la campaña queda
pausada o sin entrega, el endpoint /campaigns la mostrará, pero
/insights puede devolver métricas en cero o data vacía.

**Resultado esperado:** La campaña puede publicarse o mantenerse como
prueba controlada. Para obtener métricas reales se necesita entrega
activa durante un período suficiente.

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.7 Evidencia de anuncio creado dentro de Ads Manager

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image7.png"
style="width:6.3in;height:1.72325in" />

*Imagen 7. Evidencia de anuncio creado dentro de Ads Manager*

**Qué representa esta captura:** Se observa que el anuncio/campaña ya
fue creado en Meta. Esta evidencia visual sirve para comparar luego lo
que aparece en la plataforma contra lo que responde la API.

**Lectura técnica:** La API debe devolver el mismo nombre o ID de
campaña que se observa en Ads Manager. Esta comparación evita errores de
cuenta, permisos o rango de fechas.

**Resultado esperado:** La campaña aparece en Ads Manager y queda
disponible para lectura por el endpoint /campaigns cuando el token tenga
permisos correctos.

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.8 Verificación de la cuenta publicitaria activa en Ads Manager

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image8.png"
style="width:6.3in;height:2.2694in" />

*Imagen 8. Verificación de la cuenta publicitaria activa en Ads Manager*

**Qué representa esta captura:** Se valida que la vista de Ads Manager
esté posicionada sobre el Ad Account correcto. Este paso es operativo
pero crítico: muchas pruebas fallan porque se copia un Ad Account ID de
una cuenta y se mira otra cuenta en pantalla.

**Qué hacer:** Confirmar que el nombre de la cuenta y el ID correspondan
al mismo valor que se usará en Postman/n8n. Si el dashboard del cliente
tendrá varias cuentas, este valor debe guardarse por cliente o por
portafolio.

**Resultado esperado:** Ads Manager y la API trabajan sobre el mismo
activo.

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)

## 5.9 Vista de la campaña dentro de Ads Manager

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image9.png"
style="width:6.3in;height:2.12368in" />

*Imagen 9. Vista de la campaña dentro de Ads Manager*

**Qué representa esta captura:** Se observa la campaña creada con su
estado, objetivo y configuración general. La campaña puede estar activa,
pausada o en revisión; de todas formas puede aparecer en /campaigns,
pero sus insights dependen de que haya entrega y actividad.

**Lectura técnica:** El endpoint de campañas sirve para inventario: qué
campañas existen, cómo se llaman, cuál es su estado y cuál es su
objetivo. No reemplaza al endpoint de insights, porque no trae
rendimiento detallado como impresiones o gasto.

**Resultado esperado:** La campaña está lista para validarse por API
cuando el token sea correcto.

**Accesos útiles:** [<u>Ads
Manager</u>](https://business.facebook.com/adsmanager/manage/campaigns)
\| [<u>Marketing API -
Campaigns</u>](https://developers.facebook.com/docs/marketing-api/reference/ad-account/campaigns/)

## 5.10 Prueba inicial en Postman antes del token correcto

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image10.png"
style="width:6.3in;height:2.88699in" />

*Imagen 10. Prueba inicial en Postman antes del token correcto*

**Qué representa esta captura:** Se intentó consultar el endpoint de
campañas, pero todavía no se tenía el token válido de larga duración.
Por eso esta captura no confirma la campaña; confirma que la estructura
del request ya estaba planteada, pero faltaba resolver autenticación.

**Interpretación del error:** El mensaje “Invalid OAuth access token -
Cannot parse access token” aparece cuando el valor enviado como
access_token no es un token real, está incompleto, fue pegado mal o se
usó un placeholder como TU_TOKEN. Este error no significa que la campaña
no exista.

**Qué hacer antes de repetir:** Generar el token desde System Users,
asignarle la app y los activos correctos, copiar el token completo y
colocarlo como Query Param access_token, no dentro del body.

**Endpoint que se está preparando:** GET
https://graph.facebook.com/v20.0/act_972437795379273/campaigns con
fields=id,name,status,effective_status,objective,created_time,start_time,stop_time.

**Resultado esperado luego de corregir token:** La respuesta debe
cambiar de error 190 a 200 OK con un arreglo data que contenga las
campañas accesibles para ese Ad Account.

> GET https://graph.facebook.com/v20.0/act_972437795379273/campaigns\
> Query params:\
> fields =
> id,name,status,effective_status,objective,created_time,start_time,stop_time\
> access_token = {{META_SYSTEM_USER_TOKEN}}

**Accesos útiles:** [<u>Marketing API -
Access</u>](https://developers.facebook.com/docs/marketing-api/access/)
\| [<u>Marketing API -
Campaigns</u>](https://developers.facebook.com/docs/marketing-api/reference/ad-account/campaigns/)

## 5.11 Ingreso a Business Settings \> System Users para preparar el token

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image11.png"
style="width:6.3in;height:3.03644in" />

*Imagen 11. Ingreso a Business Settings \> System Users para preparar el
token*

**Qué representa esta captura:** Se entra a System Users dentro del
portafolio. Aquí se selecciona o crea un usuario del sistema que será el
dueño técnico del token. Este token será usado por Postman o n8n para
consultar la API sin depender de una sesión personal temporal.

**Por qué no usar Graph API Explorer para producción:** Graph API
Explorer sirve para pruebas rápidas, pero los tokens suelen ser
temporales y dependen de la sesión del usuario. Para un flujo estable
conviene System Users porque el token queda asociado al negocio, app y
activos asignados.

**Qué validar:** El System User debe tener asignada la app correcta y el
Ad Account correcto. Si el generador muestra “No permissions available”,
normalmente falta asignar la app al System User o falta concederle
rol/permisos sobre los activos.

**Resultado esperado:** El System User queda listo para generar un token
con permisos de lectura de campañas e insights.

**Accesos útiles:** [<u>System
Users</u>](https://business.facebook.com/settings/system-users) \|
[<u>Marketing API -
Access</u>](https://developers.facebook.com/docs/marketing-api/access/)

## 5.12 Generación del token de larga duración y asignación de permisos

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image12.png"
style="width:6.3in;height:2.69139in" />

*Imagen 12. Generación del token de larga duración y asignación de
permisos*

**Qué representa esta captura:** Se visualiza el flujo de generación del
token. Aquí se selecciona la app, la expiración más larga disponible o
sin expiración si Meta lo permite, y los permisos necesarios.

**Permisos para este future:** Para el caso de campañas e insights se
debe habilitar ads_read como permiso base. Si el mismo token luego
administrará campañas, se añade ads_management. Si el System User opera
activos del negocio, se usa business_management. Si la app muestra
read_insights y se van a consultar reportes relacionados, se habilita
también.

**Qué guardar:** El token completo debe guardarse en un gestor de
secretos, variable de entorno o credencial de n8n. No debe pegarse en
documentos, capturas, GitHub ni campos visibles.

**Qué no confundir:** El token no es el Ad Account ID. El Ad Account ID
identifica la cuenta publicitaria; el token autoriza la consulta. Ambos
son necesarios.

**Resultado esperado:** Se obtiene un token que permite ejecutar
/campaigns y /insights sobre el Ad Account asignado.

| **Permiso** | **Motivo de selección en esta guía** |
|----|----|
| ads_read | Leer campañas e insights. Es el permiso clave para el dashboard. |
| ads_management | Solo necesario si se crean/editan campañas por API; útil si el future crece. |
| business_management | Permite operar activos asignados desde el negocio cuando aplica. |
| read_insights | Complementa lecturas de reporting/insights cuando la app y el activo lo requieren. |

**Accesos útiles:** [<u>System
Users</u>](https://business.facebook.com/settings/system-users) \|
[<u>Marketing API -
Access</u>](https://developers.facebook.com/docs/marketing-api/access/)

## 5.13 Consulta exitosa de campañas en Postman

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image13.png"
style="width:6.3in;height:3.43765in" />

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image14.png"
style="width:6.3in;height:3.00051in" />

*Imagen 13. Consulta exitosa de campañas en Postman*

**Qué representa esta captura:** Ahora el request devuelve 200 OK y la
API responde con la campaña creada. Esto valida que el token funciona,
que el Ad Account ID es correcto y que el usuario del sistema tiene
acceso al activo.

**Qué obtiene este endpoint:** Este endpoint obtiene inventario de
campañas, no métricas de rendimiento. Sirve para poblar un selector de
campañas, validar estados y cruzar Campaign ID con el dashboard.

**Campos obtenidos:** id identifica la campaña; name muestra el nombre
visible; status es el estado configurado; effective_status es el estado
efectivo considerando revisión/pausa/problemas; objective indica el
objetivo creado; created_time/start_time/stop_time permiten ordenar y
filtrar por fechas.

**Escenario con varias campañas:** Si existen varias campañas en el Ad
Account, el arreglo data devolverá varios objetos. El dashboard debe
recorrer data\[\] y no asumir que solo habrá una campaña.

**Escenario sin campañas:** Si data llega vacío, las causas probables
son: Ad Account equivocado, token sin permisos sobre esa cuenta,
campañas fuera del filtro solicitado o cuenta sin campañas creadas.

**Configuración en n8n:** Usar un nodo HTTP Request con Method GET, URL
base https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/campaigns,
Query Params fields y access_token. El token debe venir de
credenciales/variables, no estar escrito en el nodo de forma visible.

> GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/campaigns\
> Query params:\
> fields =
> id,name,status,effective_status,objective,created_time,start_time,stop_time\
> access_token = {{META_SYSTEM_USER_TOKEN}}\
> \
> Respuesta esperada:\
> {\
> "data": \[\
> {\
> "id": "120245143583140049",\
> "name": "\[5/26/2026\] Promoting http://www.simpliaconsulting.com/",\
> "status": "PAUSED",\
> "effective_status": "PAUSED",\
> "objective": "LINK_CLICKS",\
> "created_time": "2026-05-26T11:43:17-0500",\
> "start_time": "2026-05-26T11:43:47-0500"\
> }\
> \]\
> }

**Accesos útiles:** [<u>Marketing API -
Campaigns</u>](https://developers.facebook.com/docs/marketing-api/reference/ad-account/campaigns/)

## 5.14 Consulta inicial de insights sin datos suficientes

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image15.png"
style="width:6.3in;height:2.66043in" />

*Imagen 14. Consulta inicial de insights sin datos suficientes*

**Qué representa esta captura:** Se prepara el endpoint de insights.
Cuando la campaña recién se crea o no ha tenido entrega suficiente, es
normal que la API devuelva data vacío o métricas en cero. Esto no
significa que el endpoint esté mal si /campaigns ya respondió
correctamente.

**Diferencia con /campaigns:** /campaigns responde qué campañas existen.
/insights responde qué rendimiento tuvieron esas campañas dentro de un
rango de fechas y un nivel de agregación. Por eso una campaña puede
existir pero aún no tener insights.

**Rango de fechas:** En la prueba se usa date_preset=last_30d. Esto toma
el rango de los últimos 30 días. También se puede usar last_7d,
yesterday, today u otros presets disponibles; para rangos exactos
conviene usar time_range con since y until.

**Resultado esperado:** Si la campaña no tuvo impresiones/clics todavía,
la respuesta puede venir vacía. Después de que la campaña entregue, debe
aparecer una fila por campaña o por entidad según el level elegido.

> GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/insights\
> Query params:\
> level = campaign\
> date_preset = last_30d\
> fields =
> campaign_id,campaign_name,impressions,reach,clicks,inline_link_clicks,cpc,ctr,spend,actions,cost_per_action_type\
> access_token = {{META_SYSTEM_USER_TOKEN}}

**Accesos útiles:** [<u>Marketing API -
Insights</u>](https://developers.facebook.com/docs/marketing-api/insights/)

## 5.15 Insights con datos luego de actividad en la campaña

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image16.png"
style="width:6.3in;height:3.86313in" />

*Imagen 15. Insights con datos luego de actividad en la campaña*

**Qué representa esta captura:** Después de dejar activa la campaña
durante un tiempo, el endpoint de insights ya devuelve métricas. Aquí se
confirma que la API no solo lista campañas, sino que también obtiene
rendimiento de la campaña en el rango last_30d.

**Qué significa cada métrica principal:** impressions indica cuántas
veces se mostró el anuncio; reach indica personas únicas alcanzadas;
clicks son clics totales; inline_link_clicks son clics en enlaces dentro
del anuncio; cpc es costo por clic; ctr es porcentaje de clics sobre
impresiones; spend es gasto registrado; actions contiene eventos
agregados como link_click o landing_page_view; cost_per_action_type
muestra costo por cada tipo de acción.

**Por qué algunos valores pueden verse raros:** Puede haber
inline_link_clicks mayor que clicks o diferencias entre acciones porque
Meta usa definiciones distintas por tipo de clic/acción, atribución y
procesamiento. Por eso el dashboard debe mostrar el nombre exacto de la
métrica y no mezclar conceptos.

**Métricas detalladas recomendadas:** Además de los campos básicos, se
pueden pedir campos como cpm, frequency, unique_clicks, outbound_clicks
y date_start/date_stop. Algunos campos pueden no devolver valor según
objetivo, delivery, privacidad o disponibilidad del reporte.

**Resultado esperado con varias campañas:** La respuesta data\[\] puede
traer una fila por campaña cuando level=campaign. Si se requiere detalle
por día, se puede agregar time_increment=1; si se requiere detalle por
anuncio, se cambia level=ad.

| **Campo de insights** | **Interpretación para dashboard** | **Nota de uso** |
|----|----|----|
| campaign_id | ID de la campaña que se puede cruzar con /campaigns. | Clave para relacionar campañas y métricas. |
| campaign_name | Nombre visible de la campaña. | Útil para mostrar al usuario final. |
| impressions | Cantidad de veces que se mostró el anuncio. | No son usuarios únicos. |
| reach | Personas únicas alcanzadas. | Puede ser menor que impressions. |
| frequency | Promedio de impresiones por persona alcanzada. | Se puede pedir como métrica adicional. |
| clicks | Clics totales registrados. | Incluye más tipos de clic que solo enlaces. |
| inline_link_clicks | Clics en enlaces del anuncio. | Más útil para tráfico web. |
| outbound_clicks | Clics que llevan fuera de Meta. | Puede venir como arreglo/acción si aplica. |
| ctr | Porcentaje de clics sobre impresiones. | Indicador de interés del anuncio. |
| cpc | Costo promedio por clic. | Depende de spend y clicks. |
| cpm | Costo por mil impresiones. | Útil para evaluar costo de alcance. |
| spend | Gasto de la campaña en el rango consultado. | Puede estar en 0 si no hubo facturación/entrega. |
| actions | Arreglo de acciones como link_click o landing_page_view. | Se debe parsear por action_type. |
| cost_per_action_type | Costo por tipo de acción. | Se debe parsear por action_type. |

**Accesos útiles:** [<u>Marketing API -
Insights</u>](https://developers.facebook.com/docs/marketing-api/insights/)
\| [<u>Ads Action
Stats</u>](https://developers.facebook.com/docs/marketing-api/reference/ads-action-stats/)

## 5.16 JSON recibido y preparación para HTTP Request en n8n

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future1_media/media/image16.png"
style="width:6.3in;height:3.86313in" />

*Imagen 16. JSON recibido y preparación para HTTP Request en n8n*

**Qué representa esta captura:** La imagen contiene el JSON real
devuelto por el endpoint de insights después de activar la campaña. Este
JSON es la base que consumiría n8n para guardar, transformar o mostrar
métricas en el dashboard.

**Cómo se debe leer el JSON:** El nodo HTTP devuelve un objeto con
data\[\]. Cada elemento de data representa la métrica agregada de una
campaña en el rango solicitado. Los arreglos actions y
cost_per_action_type deben recorrerse buscando action_type, por ejemplo
link_click, landing_page_view, post_engagement o page_engagement.

**Configuración recomendada del nodo HTTP Request:** Method GET; URL
https://graph.facebook.com/v20.0/act\_{{ad_account_id}}/insights;
Authentication none o header manual si se decide enviar Bearer; Query
Params level, date_preset/time_range, fields y access_token. Para
seguridad, access_token debe venir de credenciales o variables de
entorno.

**Campos adicionales para producción:** Para una vista más detallada se
recomienda usar
fields=campaign_id,campaign_name,objective,impressions,reach,frequency,clicks,unique_clicks,inline_link_clicks,outbound_clicks,cpc,cpm,ctr,spend,actions,cost_per_action_type,date_start,date_stop.
Si algún campo no aplica, Meta puede omitirlo o devolverlo vacío.

**Resultado esperado en dashboard:** Para una campaña se mostrará una
fila con sus métricas. Para varias campañas, se mostrará una fila por
campaña. Si se agrega time_increment=1, el dashboard puede mostrar
evolución diaria; si se cambia level=adset o level=ad, se puede bajar el
detalle.

**Reglas de validación:** Si data viene vacío, revisar rango de fechas,
estado de campaña, entrega, permisos y Ad Account ID. Si aparece error
190, revisar token. Si aparece error de permisos, revisar System User,
app y assets asignados.

> GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/insights\
> Query params recomendados:\
> level = campaign\
> date_preset = last_30d\
> fields =
> campaign_id,campaign_name,objective,impressions,reach,frequency,clicks,unique_clicks,inline_link_clicks,outbound_clicks,cpc,cpm,ctr,spend,actions,cost_per_action_type,date_start,date_stop\
> access_token = {{META_SYSTEM_USER_TOKEN}}\
> \
> Alternativa con rango exacto:\
> time_range = {"since":"2026-05-01","until":"2026-05-26"}\
> \
> Alternativa para desglose diario:\
> time_increment = 1

**Accesos útiles:** [<u>Marketing API -
Insights</u>](https://developers.facebook.com/docs/marketing-api/insights/)

# 6. Resultado esperado del Future 1

Al terminar el flujo, se debe poder demostrar lo siguiente: la campaña
existe en Ads Manager dentro del Ad Account correcto; el token de larga
duración puede leer ese Ad Account; /campaigns devuelve el inventario de
campañas; /insights devuelve métricas cuando la campaña tiene actividad
dentro del rango consultado.

| **Validación** | **Cómo comprobar** | **Resultado correcto** |
|----|----|----|
| Cuenta publicitaria correcta | Revisar Ads Manager y Business Settings. | Nombre/ID coincide con act_972437795379273 o el ID real del cliente. |
| Token correcto | Ejecutar /campaigns en Postman. | 200 OK con data\[\]. |
| Campañas disponibles | Leer id, name, status, effective_status y objective. | La campaña creada aparece en la respuesta. |
| Insights disponibles | Ejecutar /insights con last_30d o time_range. | Métricas aparecen si hubo entrega en ese rango. |
| Dashboard futuro | Parsear data\[\] y actions\[\]. | Una fila por campaña con métricas principales y acciones. |

# 7. Plantilla final para Postman y n8n

## 7.1 Obtener campañas

> GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/campaigns\
> \
> Query Params:\
> fields=id,name,status,effective_status,objective,created_time,start_time,stop_time\
> access_token={{META_SYSTEM_USER_TOKEN}}

Uso: obtener listado de campañas. No devuelve performance. Sirve para
seleccionar campañas, validar Campaign ID y mostrar estado/objetivo.

## 7.2 Obtener insights detallados por campaña

> GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/insights\
> \
> Query Params:\
> level=campaign\
> date_preset=last_30d\
> fields=campaign_id,campaign_name,objective,impressions,reach,frequency,clicks,unique_clicks,inline_link_clicks,outbound_clicks,cpc,cpm,ctr,spend,actions,cost_per_action_type,date_start,date_stop\
> access_token={{META_SYSTEM_USER_TOKEN}}

Uso: obtener métricas agregadas por campaña. Si se quiere histórico
diario, añadir time_increment=1. Si se quiere un rango exacto,
reemplazar date_preset por time_range con since/until.

## 7.3 Obtener insights detallados por conjunto de anuncios

GET https://graph.facebook.com/v20.0/act\_{{AD_ACCOUNT_ID}}/insights

Query Params:

level=adset

date_preset=last_30d

fields=campaign_id,campaign_name,adset_id,adset_name,objective,impressions,reach,frequency,clicks,unique_clicks,inline_link_clicks,outbound_clicks,cpc,cpm,ctr,spend,actions,cost_per_action_type,action_values,purchase_roas,date_start,date_stop

access_token={{META_SYSTEM_USER_TOKEN}}

Uso: obtener métricas detalladas de rendimiento por conjunto de
anuncios. Esta consulta permite identificar a qué campaña y conjunto de
anuncios pertenece cada métrica, además de mostrar resultados
principales como gasto, impresiones, alcance, frecuencia, clics, CTR,
CPC, CPM, acciones generadas, costo por acción, valor de conversión y
ROAS cuando estén disponibles.

Esta versión usa level=adset porque el dashboard necesita mostrar
información más específica que solo la campaña. A diferencia de
level=campaign, que agrupa los resultados por campaña, level=adset
permite ver el rendimiento de cada conjunto de anuncios dentro de una
campaña.

**Los campos incluidos permiten obtener:**

\- campaign_id y campaign_name: identifican la campaña a la que
pertenece el conjunto de anuncios.

\- adset_id y adset_name: identifican el conjunto de anuncios
específico.

\- objective: muestra el objetivo configurado para la campaña.

\- impressions: cantidad de veces que se mostró el anuncio.

\- reach: cantidad de personas únicas alcanzadas.

\- frequency: promedio de veces que una persona vio el anuncio.

\- clicks: clics totales registrados por Meta.

\- unique_clicks: usuarios únicos que realizaron clics.

\- inline_link_clicks: clics en enlaces dentro del anuncio.

\- outbound_clicks: clics que llevan al usuario fuera de Meta, por
ejemplo hacia una landing page.

\- cpc: costo promedio por clic.

\- cpm: costo por mil impresiones.

\- ctr: porcentaje de clics sobre impresiones.

\- spend: presupuesto gastado en el rango consultado.

\- actions: arreglo de acciones generadas, como link_click,
landing_page_view, post_engagement, lead, purchase u otros eventos según
la configuración de la campaña.

\- cost_per_action_type: costo por cada tipo de acción registrada.

\- action_values: valor monetario asociado a conversiones, si el evento
tiene valor configurado.

\- purchase_roas: retorno sobre gasto publicitario, si existen compras o
conversiones con valor.

\- date_start y date_stop: rango de fechas que cubre la consulta.

Para campañas de tráfico, normalmente se esperan métricas como
impressions, reach, clicks, inline_link_clicks, landing_page_view, CTR,
CPC, CPM y spend. Para campañas de leads, se espera encontrar acciones
tipo lead dentro de actions. Para campañas de ventas o conversiones, se
espera encontrar eventos como purchase, action_values y purchase_roas,
siempre que el Pixel o Conversions API estén correctamente configurados.

Si se requiere histórico diario, se puede añadir:

time_increment=1

Si se requiere un rango exacto, se puede reemplazar date_preset por:

time_range={"since":"2026-05-01","until":"2026-05-26"}

Nota: aunque la consulta incluye action_values y purchase_roas, estos
campos solo aparecerán si Meta tiene eventos de conversión con valor
monetario configurado. Si la campaña solo tiene tráfico o visitas a
landing page, es normal que no aparezcan leads, revenue ni ROAS.

# 8. Errores comunes y solución

| **Error / síntoma** | **Causa probable** | **Solución** |
|----|----|----|
| Invalid OAuth access token / Cannot parse access token | Token incompleto, placeholder o mal pegado. | Regenerar token desde System Users y pegarlo completo en access_token. |
| Session has expired | Token temporal del Graph API Explorer o sesión expirada. | Usar token de larga duración del System User. |
| data vacío en /campaigns | Ad Account incorrecto o sin campañas accesibles. | Validar act\_{ID}, portafolio y permisos del System User. |
| data vacío en /insights | Campaña sin entrega en el rango consultado. | Activar campaña, esperar actividad o cambiar date_preset/time_range. |
| No permissions available al generar token | App no asignada al System User o sin rol/permisos. | Asignar app y activos al System User; revisar permisos del negocio. |
