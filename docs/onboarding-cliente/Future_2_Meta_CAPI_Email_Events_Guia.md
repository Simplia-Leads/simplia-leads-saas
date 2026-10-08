**Future 2: Guía completa para enviar eventos a Meta con Conversions API
(CAPI)**

> **Material de referencia técnica interna** (validación de API con Postman, no se muestra al cliente). Documento hermano: `GUIA_META_CAPI.html` (la guía simple para el cliente, en `guias-simples-integraciones/`). El `.docx` es el master visual —las 18 capturas de pantalla reales de Meta Events Manager/Postman— este `.md` es una conversión de solo texto para búsqueda y control de versiones.

Documento corregido con el orden exacto de las 18 imágenes del flujo
CAPI. La lógica queda alineada con el Future 1: cada captura explica qué
se selecciona, por qué se selecciona, qué alternativas existen, qué dato
técnico se obtiene y cómo se valida dentro de Meta, Postman y
posteriormente n8n.

Video guía:
<https://www.loom.com/share/84096970899c429e84343a47f8c67c7a>

## 1. Contexto general del feature

Este feature permite enviar a Meta eventos del negocio desde servidor
mediante Conversions API. En este caso, la acción que se quiere medir es
una agenda/cita o lead generado desde el flujo de Chatwoot, n8n o
Supabase. La información no se manda directamente a una campaña, sino al
Dataset/Píxel del Business Portfolio. Después Meta usa esos eventos para
medición, audiencias, atribución y optimización, siempre que el evento
esté bien construido y contenga identificadores válidos.

La idea base es: el usuario realiza una acción importante, n8n prepara
el payload, se envía un POST al endpoint de Meta y Events Manager
confirma si el Dataset recibió el evento. Primero se prueba con
test_event_code para no contaminar producción y luego se envía el evento
real sin ese código.

Componentes técnicos principales:

- Dataset/Píxel: activo de medición donde Meta recibe los eventos.

- Access token: credencial que autoriza enviar eventos al Dataset.

- Pixel/Dataset ID: ID que va dentro de la URL del endpoint /events.

- test_event_code: código para validar eventos en modo prueba.

- event_name: evento enviado a Meta, por ejemplo Schedule o Lead.

- user_data: datos del usuario normalizados y hasheados, por ejemplo
  email con SHA-256.

- action_source: origen de la acción. En este flujo se usa website.

**Accesos útiles:** [<u>Events
Manager</u>](https://business.facebook.com/events_manager2/) \| [<u>Meta
– Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)
\| [<u>Meta – Server Event
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event/)

## 2. Ingreso al Dataset correcto dentro de Events Manager

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image1.png"
style="width:6.65in;height:3.00541in" />

*Imagen 1. Dataset de Simplia Leads / CAPI Events dentro de Events
Manager*

**Qué se hace aquí:** se ingresa al apartado Datasets dentro de Events
Manager y se identifica el Dataset que se usará para recibir los eventos
por CAPI. En la captura se observa el Dataset asociado a Simplia Leads /
CAPI Events. Este Dataset funciona como el receptor de los eventos
enviados desde Postman o n8n.

**Por qué se valida aquí:** se debe confirmar que se está dentro del
Business Portfolio y Ad Account correctos. Si se genera token o se copia
el Pixel ID desde otro Dataset, el evento puede enviarse correctamente a
nivel técnico, pero aparecerá en otro activo o no se verá en el lugar
esperado.

**Lectura técnica / lógica del negocio:** el Dataset no representa una
campaña específica. La campaña del Future 1 genera tráfico o leads; el
Dataset recibe eventos. Luego Meta puede relacionar esos eventos con
campañas si existe coincidencia, configuración correcta y datos
suficientes.

**Qué información se obtiene:** Dataset ID, nombre del Dataset, estado
del activo, eventos recibidos y pestañas como Overview, Test events,
Diagnostics, History y Settings.

**Accesos útiles:** [<u>Events
Manager</u>](https://business.facebook.com/events_manager2/) \| [<u>Meta
– About
Datasets</u>](https://www.facebook.com/business/help/750785952855662)

## 3. Conexión de una nueva fuente de datos: seleccionar Web

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image2.png"
style="width:6.65in;height:2.78409in" />

*Imagen 2. Creación o conexión de fuente de datos para CAPI*

**Qué se hace aquí:** se abre Connect data y Meta muestra las opciones
Web, App, Offline, CRM y Messaging. Para este caso se debe seleccionar
Web, no App, porque el evento representa una conversión digital asociada
a un sitio, landing o embudo web, aunque el envío técnico se realice
desde n8n o Postman.

**Por qué se selecciona Web:** se usa Web porque el negocio quiere
“alimentar a Meta” cuando alguien agenda o deja datos desde un flujo
digital. El origen de la acción es web/server-side, no una app móvil ni
una compra física offline.

**Qué significan las otras opciones:** App se usaría para instalaciones
o eventos dentro de una aplicación móvil. Offline se usaría para ventas
o llamadas físicas fuera de internet. CRM se usaría para sincronizar
leads desde un CRM. Messaging se usaría cuando la medición se centra
directamente en WhatsApp, Messenger o Instagram. En este MVP lo correcto
es Web porque el evento se modela como conversión web enviada por
servidor.

**Resultado esperado:** continuar con una fuente web que permita
configurar Conversions API y eventos server-side.

**Accesos útiles:** [<u>Events
Manager</u>](https://business.facebook.com/events_manager2/) \| [<u>Meta
– Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)

## 4. Nombre del Dataset y categorías iniciales

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image3.png"
style="width:6.65in;height:5.03788in" />

*Imagen 3. Asignación del nombre del Dataset*

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image4.png"
style="width:6.65in;height:5.52439in" />

*Imagen 4. Categorías u opciones adicionales del Dataset*

**Qué se hace aquí:** en Name se coloca un nombre entendible, por
ejemplo “Simplia Consulting – CAPI Events” o “Chatwoot Simplia Leads”.
El nombre debe indicar claramente el negocio y el propósito técnico del
activo.

**Por qué se usa ese nombre:** un nombre descriptivo evita confusión
cuando existen varios datasets, píxeles o pruebas. Si luego se revisa
Postman, n8n, Events Manager o el token, debe ser fácil reconocer que
ese Dataset pertenece al flujo CAPI de Simplia Leads.

**Qué hacer con las categorías:** si Meta muestra opciones o categorías
como crédito, empleo, vivienda, temas sociales, ecommerce u otras
categorías, solo se seleccionan si realmente aplican. Para el caso
actual, como se está probando una automatización de agenda/leads y no un
rubro sensible específico, se dejan vacías.

**Resultado esperado:** se presiona Create para crear el Dataset. Al
finalizar, queda disponible el activo que recibirá eventos por CAPI.

**Accesos útiles:** [<u>Events
Manager</u>](https://business.facebook.com/events_manager2/)

## 5. Elegir Setup Conversions API y no solo Meta Pixel

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image5.png"
style="width:6.65in;height:5.86865in" />

*Imagen 5. Selección de Setup Conversions API*

**Qué se hace aquí:** Meta muestra dos opciones principales: Set up Meta
Pixel y Set up Conversions API. En este flujo se selecciona Set up
Conversions API porque el evento se enviará desde servidor, primero
desde Postman y luego desde n8n.

**Por qué se usa Conversions API:** Meta Pixel mide eventos desde el
navegador. Conversions API permite enviar eventos desde servidor, lo
cual ayuda cuando el evento ocurre en backend, automatizaciones o
integraciones como n8n, y también reduce dependencia de cookies o
bloqueadores.

**Qué pasa con Meta Pixel:** en producción se puede usar Pixel + CAPI al
mismo tiempo. En ese caso se debe enviar el mismo event_id desde
navegador y servidor para que Meta deduplique. Para esta prueba se
valida primero el envío CAPI de servidor para entender el request
completo.

**Resultado esperado:** entrar al asistente de CAPI para definir
eventos, parámetros y luego obtener token, endpoint y test_event_code.

**Accesos útiles:** [<u>Meta – Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/)
\| [<u>Meta – Deduplicate Pixel and Server
Events</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events/)

## 6. No escoger CAPI Gateway: usar otras formas de configuración

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image6.png"
style="width:6.65in;height:5.57121in" />

*Imagen 6. Pantalla de CAPI Gateway y acceso a otras formas de
configuración*

**Qué se hace aquí:** en esta pantalla no se debe continuar con Set up
Conversions API Gateway with Datahash para el caso actual. Se debe
seleccionar See other ways to set up y luego avanzar con Next.

**Por qué no se usa Gateway:** CAPI Gateway puede servir para
implementaciones administradas, pero aquí se necesita entender y
controlar manualmente la URL, el body JSON, el access_token, el
test_event_code y los campos que enviará n8n. Por eso se busca la
implementación manual.

**Qué se evita:** si se elige Gateway, Meta puede llevar a un camino de
infraestructura diferente al objetivo del MVP. Este feature necesita un
POST directo a Graph API para luego replicarlo en n8n HTTP Request.

**Resultado esperado:** abrir el flujo manual para seleccionar eventos y
preparar la guía técnica.

**Accesos útiles:** [<u>Meta – Conversions API
implementation</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/)

## 7. Implementación manual y lógica de envío

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image7.png"
style="width:6.65in;height:3.38631in" />

*Imagen 7. Vista de implementación manual de Conversions API*

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image8.png"
style="width:6.65in;height:5.59669in" />

*Imagen 8. Continuación del flujo manual de implementación*

**Qué se hace aquí:** se selecciona la ruta de implementación manual.
Meta muestra una explicación general: crear instrucciones, implementar
la API y confirmar que se reciben métricas/eventos. Aquí se continúa
porque el objetivo es usar los datos técnicos generados por Meta para
construir el request en Postman/n8n.

**Por qué se usa implementación manual:** la implementación manual
permite saber exactamente qué se manda, dónde se manda y cómo se valida.
Esto es clave para n8n, porque el nodo HTTP Request necesita URL,
método, headers/query params y body JSON.

**Alternativas disponibles:** si en producción se usa un plugin, partner
integration o Gateway, parte de esta configuración se automatiza. Sin
embargo, para documentar y probar el MVP se necesita la versión manual,
porque permite explicar cada parámetro y detectar errores de token,
formato o hashing.

**Resultado esperado:** llegar a la selección de eventos que se enviarán
por CAPI.

**Accesos útiles:** [<u>Meta – Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)

## 8. Selección del evento Schedule y parámetros del evento

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image9.png"
style="width:6.65in;height:2.39528in" />

*Imagen 9. Review Setup con evento Schedule y parámetros seleccionados*

**Qué se hace aquí:** se selecciona el evento Schedule porque el caso de
negocio está relacionado con agenda o cita. Si no aparece Schedule o si
el flujo representa un contacto más general, se puede seleccionar Lead.

**Por qué Schedule y no otro evento:** Schedule se usa cuando el usuario
agenda una cita, reserva o reunión. Lead se usa cuando el usuario deja
datos de contacto o solicita información. La elección debe alinearse con
el KPI: citas agendadas, leads captados, mensajes iniciados, compras o
formularios.

**Qué campos quedan configurados:** en Event Details se debe mantener
action_source = website y seleccionar email como Customer Information
Parameter. Email se usa porque es un identificador fuerte si se
normaliza y hashea con SHA-256 antes de enviarlo a Meta.

**Qué se podría agregar después:** se puede agregar phone, first_name,
last_name, external_id, city, country, client_ip_address,
client_user_agent, fbp y fbc, siempre que el negocio tenga esos datos y
exista consentimiento. Para el MVP se empieza con email para validar una
integración mínima pero útil.

**Accesos útiles:** [<u>Meta – Standard
Events</u>](https://developers.facebook.com/docs/meta-pixel/reference/)
\| [<u>Meta – Customer Information
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/)

## 9. Revisión final de Setup antes de continuar

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image10.png"
style="width:6.65in;height:3.22741in" />

*Imagen 10. Pantalla See Instructions luego de revisar Setup*

**Qué se hace aquí:** después de revisar el evento y los parámetros,
Meta muestra la pantalla de instrucciones. Aquí se confirma que el flujo
quedó listo para pasar a la implementación técnica.

**Qué opciones aparecen:** se observa que existen opciones como Send
instructions y Manually implement the API yourself. Para este caso no se
usa principalmente Send instructions, porque no se busca enviar un
correo a otro desarrollador; se necesita abrir la guía para copiar datos
técnicos.

**Qué seleccionar:** se debe continuar por Manually implement the API
yourself / Open implementation guide, porque ahí se encontrarán access
token, endpoint, código de prueba y estructura de request.

**Resultado esperado:** pasar a la guía de implementación y preparar los
valores que luego se usarán en Postman y n8n.

**Accesos útiles:** [<u>Meta – Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)

## 10. Abrir la guía de implementación de CAPI

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image11.png"
style="width:6.65in;height:2.91535in" />

*Imagen 11. Inicio de la guía Using the Conversions API*

**Qué se hace aquí:** se abre la guía Using the Conversions API y se
presiona Get Started. Esta pantalla marca el inicio de la configuración
técnica donde se obtienen los valores que se usarán en el request.

**Qué datos se van a buscar:** la guía permite ubicar los elementos
necesarios: Pixel/Dataset ID, Access Token, estructura del body JSON,
test_event_code y enlaces de depuración.

**Por qué es importante:** sin estos datos no se puede construir
correctamente el HTTP Request de n8n ni la prueba en Postman. El
endpoint necesita el Pixel/Dataset ID; el query necesita access_token; y
la prueba necesita test_event_code.

**Accesos útiles:** [<u>Meta – Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)

## 11. Obtención del access token, endpoint y código de prueba

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image12.png"
style="width:6.65in;height:3.40644in" />

*Imagen 12. Guía de CAPI con access token, POST request y build payload*

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image13.png"
style="width:6.65in;height:3.20219in" />

*Imagen 13. Sección Test Your Events dentro de la misma guía*

**Qué se hace aquí:** las imágenes 12 y 13 conforman el mismo paso
operativo. Aquí no se está construyendo todavía el request final de
Postman; primero se están localizando los datos técnicos que permitirán
construirlo correctamente.

**Qué valores se obtienen:** en la guía se obtiene el access token, se
identifica la estructura del POST request y se llega a Test Your Events
para abrir el flujo de prueba. El access token autoriza el envío; el
Pixel/Dataset ID identifica a dónde se envía; y el test_event_code
permite que el evento aparezca en Test events sin tratarlo como evento
normal de producción.

**Seguridad:** el token debe guardarse como secreto. No debe ir en
capturas compartidas, GitHub, documentos públicos ni campos visibles. En
n8n se debe manejar como credential o variable protegida.

**Errores comunes:** si Meta muestra errores de OAuth, normalmente el
token está mal copiado, vencido, no tiene permisos o no corresponde al
Dataset. Si el evento no aparece en Test events, puede faltar
test_event_code, estar mal el Pixel ID o existir un error en el body.

**Resultado esperado:** tener listos ACCESS_TOKEN, PIXEL_ID/DATASET_ID,
estructura base del endpoint y entrada a Test Events.

**Accesos útiles:** [<u>Meta – Access
Tokens</u>](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/)
\| [<u>Meta – Debug Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/debugging/)

## 12. Selección del canal Website y obtención del Test Event Code

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image14.png"
style="width:6.65in;height:3.43409in" />

*Imagen 14. Test events dentro del Dataset y selección del canal
Website*

**Qué se hace aquí:** se entra a la pestaña Test events del Dataset y se
selecciona Website como canal de marketing para recibir
instrucciones/código de prueba. Esta captura pertenece todavía a la
preparación de la prueba, no al request de Postman.

**Qué opción seleccionar:** se selecciona Website porque el evento que
se probará es web/server-side. No se selecciona Offline si el origen no
es una venta física o una acción fuera de internet. Tampoco se
selecciona App porque no se está midiendo una app móvil.

**Dónde va el código:** el Test Event Code sirve para que Meta muestre
el evento en la vista de pruebas. En el request de prueba debe enviarse
al mismo nivel que data, por ejemplo: { "data": \[...\],
"test_event_code": "TEST123" }.

**Resultado esperado:** validar recepción, URL, token, hashing y formato
del body antes de mandar eventos reales.

**Accesos útiles:** [<u>Meta – Send Test
Events</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/send-test-events/)
\| [<u>Meta – Conversions API
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event/)

## 13. Construcción del request de prueba en Postman

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image15.png"
style="width:6.65in;height:3.13721in" />

*Imagen 15. Request de prueba en Postman hacia el endpoint /events*

**Qué se hace aquí:** se construye un POST en Postman contra la URL de
Graph API del Dataset. La estructura general es:
https://graph.facebook.com/v20.0/{PIXEL_ID}/events. En Params se coloca
access_token y en Body se envía JSON con data y test_event_code.

**Por qué primero se prueba:** el request de prueba sirve para validar
la integración sin contaminar métricas reales. Por eso incluye
test_event_code. Cuando se pase a producción, ese campo se elimina.

**Qué representa cada parte:** la URL identifica el Dataset;
access_token autoriza el envío; data es el arreglo de eventos;
event_name indica Schedule; event_time va en segundos; action_source va
como website; event_source_url indica la landing o sitio; user_data.em
contiene el email normalizado y hasheado; event_id ayuda a deduplicar.

POST
https://graph.facebook.com/v20.0/{PIXEL_ID}/events?access_token={ACCESS_TOKEN}\
\
{\
"data": \[\
{\
"event_name": "Schedule",\
"event_time": 1710000000,\
"action_source": "website",\
"event_source_url": "https://www.simplia.../",\
"event_id": "schedule_real_001",\
"user_data": {\
"em": \["EMAIL_SHA256"\]\
}\
}\
\],\
"test_event_code": "TEST_EVENT_CODE"\
}

**Cómo ampliarlo en producción:** si se quiere mejorar el Event Match
Quality, se pueden agregar más campos en user_data: ph para teléfono
hasheado, fn y ln para nombre y apellido hasheado, external_id,
client_ip_address, client_user_agent, fbp y fbc. No se debe enviar
email, teléfono o nombres en texto plano si Meta espera hashing.

**Accesos útiles:** [<u>Meta – Server Event
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event/)
\| [<u>Meta – Customer Information
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/)

## 14. Validación de recepción del evento de prueba en Meta

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image16.png"
style="width:6.65in;height:3.21499in" />

*Imagen 16. Evento recibido en Test events después del request de
Postman*

**Qué se hace aquí:** después de enviar el request de prueba, se revisa
Test events. El evento debe aparecer como recibido recientemente. Esto
confirma que el endpoint, el token, el body y el test_event_code
funcionan.

**Qué significa la recepción:** esta validación no significa que el
evento ya se atribuyó a una campaña ni que mejoró automáticamente el
algoritmo. Solo confirma que Meta recibió y procesó el evento en modo
prueba.

**Qué revisar si falla:** si no aparece, revisar: Pixel/Dataset ID,
token, test_event_code, método POST, body en JSON raw, event_time en
segundos, action_source website y user_data con email hasheado
correctamente.

**Resultado esperado:** tener una prueba técnica exitosa antes de enviar
eventos reales.

**Accesos útiles:** [<u>Meta – Send Test
Events</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/send-test-events/)
\| [<u>Meta – Debugging
CAPI</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/debugging/)

## 15. Envío del evento real sin test_event_code

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image17.png"
style="width:6.65in;height:4.79528in" />

*Imagen 17. Request real de producción en Postman*

**Qué se hace aquí:** una vez validada la prueba, se prepara el request
real. La diferencia principal es que se elimina test_event_code. El
evento se envía al mismo endpoint /events con access_token y con el
arreglo data.

**Qué cambia frente a la prueba:** el evento real ya puede impactar la
vista Overview, Diagnostics y los procesos de medición de Meta. Por eso
no se debe usar con datos ficticios ni valores duplicados si se está
trabajando sobre un Dataset productivo.

**Recomendación para n8n:** event_id debe ser único por evento real. Si
se integra con n8n, conviene construirlo con el ID de cita, ID de lead o
timestamp controlado, por ejemplo
schedule\_{{\$json.lead_id}}\_{{\$now}}.

**Resultado esperado:** enviar un evento real con formato correcto y
poder comprobarlo en Overview/History/Diagnostics.

**Accesos útiles:** [<u>Meta – Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)
\| [<u>Meta –
Deduplication</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events/)

## 16. Comprobación final en Overview y Event Match Quality

<img
src="C:/Users/justi/AppData/Local/Temp/pandoc_out/future2_media/media/image18.png"
style="width:6.65in;height:3.21731in" />

*Imagen 18. Evento Schedule recibido en Overview con Event Match
Quality*

**Qué se hace aquí:** se vuelve al Overview del Dataset y se confirma
que el evento Schedule aparece como recibido por Conversions API.
También se observa Event Match Quality, total de eventos y hora de
última recepción.

**Qué significa el 5.0:** Event Match Quality 5.0/10 significa que Meta
recibió algunas señales de usuario, pero todavía puede mejorar la
calidad de coincidencia. No significa que el evento esté mal; significa
que con los datos enviados Meta tiene una capacidad media de relacionar
el evento con una persona/cuenta.

**Cómo mejorar:** para subir el EMQ se pueden agregar más datos válidos
y con consentimiento: teléfono, nombre, apellido, ciudad, país,
external_id, fbp, fbc, IP y user agent. En el MVP se usó email porque
era el dato base más directo, pero producción debería enriquecer el
payload según disponibilidad real.

**Resultado esperado:** que el Dataset muestre el evento activo,
recepción reciente y calidad de coincidencia evaluada. Esta es la
evidencia final de que el flujo CAPI está funcionando técnicamente.

**Accesos útiles:** [<u>Meta – Event Match
Quality</u>](https://www.facebook.com/business/help/765081237991954) \|
[<u>Meta – Customer Information
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/)

## 17. Estructura recomendada para llevarlo a n8n

Después de validar Postman, el mismo request se replica en n8n con un
nodo HTTP Request. El trigger puede venir de Chatwoot, Cal.com, Supabase
o del flujo donde se confirme la cita. Lo importante es que el body se
arme dinámicamente con los datos reales del lead.

const normalizedEmail = email.trim().toLowerCase();\
const hashedEmail = sha256(normalizedEmail);\
const eventTime = Math.floor(Date.now() / 1000);\
const eventId = \`schedule\_\${lead_id}\_\${eventTime}\`;

Campos mínimos recomendados para n8n:

- event_name: Schedule o Lead según regla de negocio.

- event_time: Math.floor(Date.now() / 1000).

- action_source: website.

- event_source_url: URL real del sitio o landing.

- event_id: ID único de cita/lead para deduplicación.

- user_data.em: email normalizado y hasheado con SHA-256.

- access_token: guardado como credencial/variable, no escrito
  directamente en el nodo si el workflow se comparte.

Para producción se elimina test_event_code. Solo se mantiene cuando se
quiere depurar en Test events. Si se deja test_event_code en producción,
los eventos se verán como prueba y no sirven para medición real.

## 18. Checklist final de validación

- Dataset correcto dentro del Business Portfolio correcto.

- Fuente de datos creada como Web, no App ni Offline.

- Evento elegido según la regla de negocio: Schedule para cita; Lead
  para captación general.

- Access token válido y guardado de forma segura.

- Endpoint construido con el Pixel/Dataset ID correcto.

- Email normalizado y hasheado con SHA-256 antes de enviarlo.

- test_event_code usado solo en prueba.

- Request real enviado sin test_event_code.

- Evento visible en Test events y luego en Overview.

- Event Match Quality revisado y plan de mejora definido con más
  parámetros de user_data.

## 19. Referencias técnicas

[<u>Meta. Using the Conversions
API</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api/)

[<u>Meta. Server Event
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event/)

[<u>Meta. Customer Information
Parameters</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/)

[<u>Meta. Send Test
Events</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/guides/send-test-events/)

[<u>Meta. Deduplicate Pixel and Server
Events</u>](https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events/)

Se necesita:

dataset_id:

access_token:

event_source_url: https://www.simpliaconsulting.com/

system_name:
