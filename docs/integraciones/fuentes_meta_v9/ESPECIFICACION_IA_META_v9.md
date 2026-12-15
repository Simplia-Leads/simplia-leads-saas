# Rediseño de Meta Ads y CAPI
**ESPECIFICACIÓN FUNCIONAL Y TÉCNICA | SIMPLIA LEADS**

Documento para desarrollo asistido por IA · 14 de diciembre de 2026 · v9

Repositorio: https://github.com/Simplia-Leads/simplia-leads-saas · rama main consultada

> Misión: mejorar Integraciones → Meta Ads y CAPI, sin romper la atención comercial ni los flujos existentes. El cliente debe saber qué tiene conectado, qué datos se envían, a qué dataset y cuenta publicitaria, cómo corregir permisos y cómo comprobar cada escenario.

## Alcance
| Prioridad | Entrega |
|---|---|
| P0 | Estados verificados, permisos, rutas, seguridad, no envío sin CAPI, pruebas seguras y deduplicación |
| P1 | Selección/asociación de cuenta publicitaria por destino, metadatos, pruebas Cita/Venta y mensajes contextuales |
| P2 | Actualizar guías y videos, accesibilidad, historial y diagnóstico, onboarding coherente |

**Instrucción para la IA implementadora:** inspeccionar primero el código y migraciones reales; reutilizar componentes y diseño actual; no reemplazar toda la página, no tocar flujos de otros canales ni credenciales de producción, no hacer cambios en vivo sin autorización. Este documento describe objetivos y brechas, no afirma que las mejoras se hayan implementado.

## Índice de navegación
Consulta los encabezados numerados de este documento.

---
# 01 | Línea base: código existente frente a objetivo
> Referencia visual: tarjeta Meta Ads actual del SaaS, con ID de cuenta, token y versión Graph.

| Hallazgo verificado en main | Acción requerida |
|---|---|
| MetaAdsConfigCard y MetaCapiConfigCard ya existen | Mantener diseño, incorporar estados verificables |
| Ads consulta /act_{id}/campaigns y /insights | Comprobar salud real, no solo campos guardados |
| CAPI valida token al guardar si enabled | Conservar gate, mensajes específicos y acceso efectivo |
| GET/POST WABA/dataset y asignación automática | Mostrar ambos destinos y asociación real; selección y recuperación |
| Solo WhatsApp en AD_ATTRIBUTION_CHANNELS | No activar Facebook/Instagram/TikTok por accidente |
| Tests no_ad y whatsapp_ad; preview y send | Extender a cita/venta y orígenes; controles de código/clic |
| ID por tipo/conversación/día y log de envíos | Reforzar idempotencia y concurrencia; evaluar múltiples conversiones |

La documentación anterior contiene contradicciones (por ejemplo nodo n8n activo/inactivo, y prueba ficticia frente a prueba por escenarios). La fuente de verdad de comportamiento debe ser el código de la rama objetivo, configuración de cada organización y pruebas del despliegue. No afirmar que main equivale a producción.

---
# 02 | Arquitectura funcional y reglas de alcance
> Diseño objetivo: Canales independientes de Ads y CAPI; app → usuario del sistema → token → APIs Meta.

- Separar Canales (Chatwoot Cloud) de Ads (lectura) y CAPI (escritura). Conectar un canal no activa publicidad ni crea una app propia del cliente.
- Ads y CAPI son opcionales e independientes. Permitir CAPI general sin Ads; la asociación a cuentas publicitarias puede no existir. Un negocio con CAPI activo pero sin WhatsApp tiene un destino general listo; no bloquearlo por un requisito opcional.
- Dataset general: reutilizar o crear manualmente en Events Manager; la UI no debe insinuar que el SaaS lo crea automáticamente. Dataset WhatsApp: resolver/reutilizar automáticamente por Messaging Account ID (antiguo WABA). Solo se necesita el segundo si se habilita atribución específica.
- Un número puede vincularse a varias Messaging Accounts. Validar cuenta de mensajería y WAAC concreta, no elegir por nombre ni por primer resultado. En instalaciones con múltiples números/WABA no utilizar un único WABA para todos sin comprobar correspondencia; si no se soportan varias cuentas, mostrar limitación y no enrutar a una cuenta incorrecta.
- No activar attribution channels adicionales por el simple hecho de que haya activos de Facebook o Instagram. TikTok Ads requiere integración distinta. CAPI general puede notificar conversiones de esos canales, sin atribución específica de anuncio por la lógica actual.

**Decisión de producto propuesta:** mantener el fallback al dataset general para WhatsApp con clic cuando el destino de mensajería no está configurado, claramente identificado como sin atribución CTWA específica. Si la ruta WhatsApp estaba lista pero falla transitoriamente, reintentar el mismo destino; no enviar a general y posteriormente a WhatsApp como doble conversión.

---
# 03 | Estados explícitos y experiencia de usuario
Conservar la paleta, tipografía, componentes, grid responsive y tabs actuales. Aumentar claridad con tarjetas y estados separados, no con una sola etiqueta «Configurado».
> Diseño objetivo: Guardado ≠ verificado ≠ asociado ≠ atribución confirmada.

| Estado visible | Condición y acción |
|---|---|
| Sin configurar | Falta ID/token; no enviar producción; CTA guía |
| Guardado, sin verificar | Campos persistidos, salud aún desconocida; verificar |
| Validando | Spinner y bloqueo de operaciones duplicadas |
| Activo / verificado | Enabled, acceso comprobado; indicar cuándo y qué prueba pasó |
| Desactivado | Credenciales conservadas; no envío comercial |
| Requiere atención | Token inválido/caducado, permisos, dataset o vínculo faltante; CTA específico |
| No aplica | WhatsApp opcional sin configurar; no tratar como error |
| Estado desconocido | Meta no disponible o error de red; no mostrar «Conectado» |

Separar estado de credencial, recepción de eventos, vínculo publicitario y capacidad de atribución. Mostrar fecha de última validación, fuente del estado y último intento con resultado. No inferir éxito de la mera presencia de ID. Si test válido recibe evento, indicar «Meta recibió»; si no se ha confirmado atribución, mostrar «Atribución aún no verificada».

---
# 04 | Tarjeta Meta Ads Insights
## Diseño objetivo (propuesta)
> Diseño objetivo: Tarjeta Ads: nombre de cuenta, ID last4, salud, fecha y CTA.

Campos actuales: ID ad account, token protegido y versión Graph. Mostrar nombre real de cuenta (si se puede leer), últimos cuatro del ID, moneda, estado de acceso y última verificación. Acciones: Ver guía, Verificar conexión, Guardar, Revocar credencial local. Evitar un campo adicional de token si reutiliza el ya guardado; nunca retornar el secreto al navegador.

Al guardar: normalizar ID con o sin act_, token con o sin Bearer; validar formato y acceso con lectura no destructiva de cuenta e insights. Si la consulta falla, comunicar el motivo; distinguir falta de permisos de cuenta sin datos o rango vacío. Persistir de forma segura y retornar solo metadatos permitidos. No invalidar credenciales previas válidas si el nuevo guardado falla.

Enlace a Dashboard → Tendencias con rango y cuenta correctos. No usar métricas de otro tenant ni variables globales. v20.0 está retirada: migrar por configuración compartida a una versión vigente y probada; cubrir endpoints de Ads, CAPI, token debug y datasets con smoke tests antes de desplegar. No dejar versiones inconsistentes entre funciones, cron, frontend y onboarding.

---
# 05 | CAPI: sección general y destino principal
> Diseño objetivo: Tarjeta CAPI: destino general, destino WhatsApp opcional, estados independientes.

**Formulario:** toggle Enviar eventos a Meta (producción), ID del dataset general, token (con opción server-side de reutilizar Ads), sitio web validado, nombre del sistema, selector de versión de Graph API (V9-01). Mantener código de prueba separado del modo productivo. Mostrar el nombre de dataset leído desde Meta, ID enmascarado con últimos 4 y enlace seguro al administrador de eventos.

**Guía A:** botón Crear o localizar dataset principal → pasos Web/Events Manager, permisos, copiar ID, asociar cuenta publicitaria, regresar y guardar. No crear un dataset general silenciosamente; si se propone automatizar su creación en futuro, tratarlo como otra funcionalidad con confirmación, API validada y permisos explícitos.

**Estado permanente:** «Destino general: {nombre} · ID …{last4}. Recibe citas y ventas de web, redes sociales, WhatsApp sin atribución CTWA y ventas manuales. Cuenta publicitaria: {nombre} · …{last4} / Sin asociación / No se pudo verificar». Mostrar última lectura y CTA Verificar asociación. CAPI puede recibir sin asociación, pero no prometer uso publicitario.

Si CAPI no configurado o desactivado: cortar antes de Graph en browser handler, bot, sweeper y bulk. Guardar el resultado comercial normal. No crear datasets ni enviar producción por activar WhatsApp. Logs de omisión si corresponden, sin generar alarma. Al reactivar no realizar backfill automático; establecer cutoff y política explícita.

---
# 06 | CAPI: atribución WhatsApp y asociación publicitaria
## Guía B y comportamiento de backend
- Mostrar estados independientes: canal WhatsApp conectado en Chatwoot, WAAC y Messaging account, WABA guardado, dataset creado y cuenta publicitaria vinculada. Al conectar un número, Meta lo muestra en Settings → Accounts → WhatsApp accounts (prueba 11/12/2026). Puede llamarse Unknown: no tratar como fallo ni crear otro. No bloquear general por un destino opcional.
- WABA = ID bajo el nombre de la cuenta en Settings → Accounts → Messaging accounts → Summary (puede llamarse Unknown). Verificar número vinculado, WAAC, ambos activos asignados al mismo usuario y scopes. No registrar número ni cambiar webhooks. GET /{WABA}/dataset; POST solo si no existe, tratar concurrencia. Ejemplo observado: Unknown Event Data (nombre variable + sufijo Event Data). Identificar siempre por ID; no renombrar ni duplicar. Si cambia WABA, revalidar y conservar historial.
- El código actual guarda datasetAssignment por ID y usa ad account de Ads. En la prueba 11/12/2026 se creó el dataset en el portafolio, pero no quedó asociado a Ads. Ampliar lectura de vínculos reales; no confiar en cache assigned=true. Si no hay Ads, ofrecer selector opcional autorizado; no exigirlo para recibir CAPI. Mostrar ruta manual precisa si no se asocia automáticamente.

## Ruta manual de recuperación

Meta Business Suite → Settings → Data sources → Datasets and pixels → selecciona el dataset de WhatsApp (por ejemplo, Unknown Event Data) → Connected assets → Connect assets → selecciona la cuenta publicitaria correcta y confirma. Verifica que aparezca como activo conectado. No se mueve el dataset fuera del portafolio ni se crea otro. Si no aparece la cuenta, revisa acceso y portafolio con el administrador.

La guía de WhatsApp debe mostrar Accounts → WhatsApp accounts → Summary → ⋯ → Edit para nombre y logo de cuenta. Distinguir perfil del número y posible revisión; no automatizar edición.

## Seleccionar cuenta por dataset (propuesto)
| Caso | Comportamiento objetivo |
|---|---|
| Ya asociado a cuenta elegida | Mostrar nombre, ID …últimos 4, fecha, verificado |
| Sin asociación y Ads guardado | Proponer cuenta Ads por defecto; confirmar al guardar y verificar |
| Varias cuentas disponibles | Listar solo cuentas autorizadas, nombre, ID, moneda; usuario elige |
| Asociación a otra cuenta existente | Mostrar todas si API permite; no eliminar vínculos sin consentimiento |
| No hay cuenta elegible | Recibir CAPI si válido; CTA para asignar activo o asociar manualmente |
| Meta rechaza asociación | Mostrar causa y ruta manual, botón Reintentar / Verificar |

No elegir silenciosamente la primera cuenta con permiso ni asignar una cuenta alternativa sin confirmación; si el ad account seleccionado no funciona, ofrecer alternativas. Preferir misma cuenta para ambos destinos cuando corresponda; permitir elección explícita si el negocio realmente necesita destinos distintos y se valida propiedad/acceso. El conjunto de datos es del portafolio y se comparte con cuentas publicitarias.

---
# 07 | App, permisos y guías contextuales
> Referencia visual: diálogo Generate token con solo permisos WhatsApp; falta habilitar Marketing API.

| Función | Activos del usuario de sistema | Scopes |
|---|---|---|
| Solo Ads | App Manage app, Ad account lectura | ads_read |
| CAPI general sin Ads | App + dataset, o token específico Events Manager | Acceso CAPI efectivo; probar /events |
| Ads + CAPI general | App, ad account, dataset principal | ads_read; ads_management/business_management para gestión recomendados |
| Ads + CAPI WhatsApp | Los anteriores + WAAC + Messaging account | ads_read, ads_management, business_management, whatsapp_business_management, whatsapp_business_manage_events; whatsapp_business_messaging recomendado |

read_insights y manage_app_solution no son requisitos. El primero se refiere a Insights orgánicos, no /act_{id}/insights. El validador exige cuatro scopes de gestión si WABA configurado, no exige whatsapp_business_messaging explícitamente; conservar diferencia entre requisito del código y paquete recomendado por Meta. No exigir Página o Instagram para alcance actual. Employee: acceso explícito a ambos activos WhatsApp; Admin: acceso predeterminado salvo restricción. Mínimo privilegio. No asignar todos los activos indiscriminadamente.

Guía app: Crea o reutiliza una app del mismo portafolio. Usa el correo administrativo y el nombre «Nombre del negocio - Simplia Leads». La app define las capacidades disponibles; el usuario del sistema recibe acceso a los activos y el token autoriza sus operaciones. No registres nuevamente el número ni cambies la conexión de mensajería. Ruta preferida: My Apps → Create App → Add use cases → All. Para Ads marca Measure ad performance data with Marketing API; para Ads + CAPI añade Create & manage ads with Marketing API; para preparar también la atribución de WhatsApp añade Connect with customers through WhatsApp. En el recorrido confirmado, las tres opciones se pueden seleccionar juntas. Next → Business → selecciona el portafolio empresarial correcto → completa los requisitos y crea la app. No aparece Select an app type (Business/Consumer) en este recorrido. Verifica los permisos al generar el token; seleccionar casos de uso no equivale a otorgar acceso a activos. Ruta clásica (si sigue disponible): Looking for something else? → Other → Next → Select an app type → Business (no Consumer) → Next → Details → seleccionar portafolio y finalizar. El aviso «This option is going away soon» indica retirada prevista. Luego Products → Add Product → Marketing API → Set up; WhatsApp → Set up solo si hace falta. No usar Add phone number ni cambiar webhooks para publicidad. Si ya existe una app del portafolio, reutilízala si tienes acceso de administración y los permisos necesarios. Interfaz nueva: Use cases → Add use cases / Customize. Interfaz antigua: Dashboard → Available products → Set up, o Products → Add Product. En Added products verifica Marketing API y WhatsApp (Settings). App Review → Permissions and Features, si aparece, sirve para revisar acceso; App roles → Test users no sirve para añadir capacidades. Comprueba los permisos al generar el token. Crear otra app es válido si no puedes ampliar la anterior; no borres, reconfigures ni revoques la app operativa. Si Meta no permite combinar capacidades, consulta soporte y evalúa credenciales separadas. Si no aparece al generar token: confirma que la app y el usuario del sistema pertenecen al mismo portafolio, que tienes acceso administrativo, Apps → Full access → Manage app, y que se completaron las capacidades y los requisitos de acceso de Meta (verificación/revisión cuando proceda). Si faltan scopes, añadir capacidades y emitir un token nuevo. Asignar activos no añade scopes a un token ya emitido. Si el token original ya incluye todos los permisos necesarios y tiene acceso efectivo a los activos que se asignen después, no hay que regenerarlo solo por agregar activos. Verifica el acceso antes de continuar. Si el token solo tiene ads_read y luego necesitas los permisos de CAPI o WhatsApp, genera uno nuevo y reemplázalo en las dos integraciones. Never no significa irrevocable.

---
## Anexo visual de referencia (v5): dos experiencias de Meta

- UI nueva: Add use cases → All. **Measure ad performance data with Marketing API** para lectura; **Create & manage ads with Marketing API** para gestión de asociaciones; **Connect with customers through WhatsApp** para preparar atribución. En el recorrido comprobado por el responsable del producto, se seleccionan los tres y Next lleva directamente a Business → seleccionar portafolio. No aparece el selector Business/Consumer. Verificar scopes al emitir token; no asumir que completar el asistente otorga permisos efectivos.
- UI antigua: Dashboard → Available products → Set up, o Products → Add Product. Added products → Settings muestra los productos ya incorporados (Marketing API, WhatsApp y Webhooks en la captura). App Review → Permissions and Features si aparece. App roles → Test users no habilita permisos del token. Other → Business es ruta heredada y muestra «This option is going away soon». No Consumer ni app sin caso de uso como ruta principal.
- La app nueva no modifica otras integraciones por sí misma. No revocar tokens, eliminar app ni cambiar webhooks/números activos. No registrar el número nuevamente. Si la app actual no admite scopes, usar una app del mismo negocio o credenciales separadas si corresponde.
- Mantener 1/3/6 como configuración estándar; los scopes nuevos requieren nueva emisión; activos nuevos con mismos scopes requieren verificar acceso, no regenerar por defecto.
- Capturas reales recortadas en el Word v5: selector All, Marketing API, WhatsApp y panel clásico (Available/Added products y Test users). El paso Business de selección de portafolio se describe por escrito según confirmación del responsable del producto; no hay captura de ese paso. No publicar identificadores o el nombre del proveedor en guías externas.
- Decisión de acompañamiento actual (Prodeseg): activar Ads primero; recomendar posponer CAPI durante la simplificación de UI. Esto es orientación de onboarding, no deshabilitar CAPI globalmente ni retirar el flujo actual para otros clientes.
- Referencia: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens

# 07B | Contrato de onboarding, permisos y documentación
Implementar matriz coherente para las guías y el UI. Estándar de producto 1/3/6 scopes: Ads = ads_read; Ads+CAPI = ads_read, ads_management, business_management; completo añade whatsapp_business_management, whatsapp_business_manage_events y whatsapp_business_messaging. No requerir read_insights ni manage_app_solution. El backend comprueba expresamente las dos parejas de gestión con WABA, el último scope de mensajería es recomendado por Meta, no una comprobación existente. No rechazar un token de Events Manager válido para CAPI general ni un token de alcance menor que realmente satisface el uso manual.

| Activo | Solo Ads | Ads+CAPI general | Completo |
|---|---|---|---|
| Apps | Full access → Manage app | Igual | Igual |
| Ad accounts | Partial access → View performance | Full access → Manage ad accounts* | Igual* |
| Datasets | No | Full access → Manage dataset | Igual |
| WhatsApp accounts | No | No | Full access sobre WAAC** |
| Messaging accounts | No | No | Full access sobre WABA** |
| Pages/Instagram/Catalogs | No | No | No |

* Configuración recomendada para automatizar asociación, no mínimo probado; explicar finanzas/permisos y opción de asociación manual con menos acceso. ** Meta permite Partial o Full sobre ambos; verificar etiquetas reales de control total (Everything o equivalente), evitar inventar switches. Para Employee ambos activos explícitos. En solo Ads: Manage campaigns (ads), Creative Hub, Manage ad accounts OFF. No solicitar otros activos. No confundir app View insights con read_insights.

**Rotación:** si faltan scopes, nueva app o token inválido, emitir token nuevo. Si solo cambian activos y el token ya tiene scopes adecuados, verificar acceso y conservar si funciona. Mostrar reutilizar token existente de Ads del lado servidor (no exponer secreto), sustituir las dos referencias de forma segura si usuario confirma. No tocar whatsapp_cloud_access_token de Campañas. Mantener opción de tokens separados por incompatibilidad/least privilege.

**Guías externas:** solo marcas Simplia Leads y Meta; no mostrar el proveedor ni enlaces internos al código, no mencionar pruebas avanzadas en manual básico hasta publicar UI. Explicar WhatsApp nuevo/existente/coexistencia/migración, nombre vacío, perfil, facturación, WABA en Messaging accounts, app y casos de uso, app ausente y pocos permisos, guía A manual Web y guía B automática. Incluir navegación, video existente con aviso de actualización, capturas censuradas; no reutilizar instrucciones antiguas de crear app propia por WhatsApp, borrar número o generar token adicional obligatorio. Documentación interna sí explica Chatwoot Cloud, n8n, Vault, limitaciones y pruebas.

---

---
# 07C | Onboarding progresivo y token compartido
Requisito transversal: permitir onboarding progresivo sin WhatsApp, con credenciales y activos preparados para ampliar después. Mantener los tres escenarios estándar 1/3/6 scopes, no exigir permisos de funciones no utilizadas ni bloquear Meta Ads por ausencia de dataset o WhatsApp.

## Flujo y mensajes que debe soportar la interfaz

A. Sin WhatsApp: la guía debe explicar que una app puede habilitar los seis scopes aun sin número si Meta los ofrece; el usuario del sistema solo recibe acceso a activos existentes. Para negocio que quiere integración completa, preparar app, ad account, dataset principal, asociaciones y token. Mostrar «WhatsApp no conectado / atribución opcional pendiente», no error global. Permitir guardar Ads sin CAPI. Permitir CAPI general sin WABA y mostrar destino general; desactivado implica cero envíos de producción.

B. Al conectar WhatsApp: recuperar/verificar WAAC y Messaging Account ID de la integración; si no es posible, guiar al usuario a Business assets → Messaging accounts → Summary y confirmar número vinculado. Explicar que se asignan al mismo System User, no a la app. No crear app, registrar número, alterar webhooks ni solicitar token de mensajería manual como efecto de activar publicidad.

C. Reutilización: no pedir regenerar token simplemente por alta de activo. Si la credencial de Ads ya dispone de scopes y acceso efectivo, permitir reutilización explícita server-side para CAPI sin devolver secreto. Si no, indicar exactamente si falta scope, activo o autorización granular. No confundir scope presente con acceso al recurso. Si el usuario sustituye el token, ofrecer actualizar ambas configuraciones con consentimiento, validar antes de guardar y preservar la credencial válida anterior si falla.

D. Preparación de CAPI: distinguir dataset principal creado por el negocio de dataset CTWA resuelto/creado por Simplia Leads. No realizar mutaciones en Meta por mostrar guía, por vista previa ni por guardar borrador. Resolver/asociar cuando se active o se solicite expresamente y verificar resultado. Nunca presentar el segundo destino como obligatorio para CAPI general.

## Criterios adicionales de aceptación

AC35: con Ads y token de seis scopes pero sin WhatsApp, Ads funciona y la tarjeta CTWA indica pendiente opcional. AC36: al asignar activos posteriores, token con permisos y acceso válidos se reutiliza sin generar otro; si Meta deniega acceso, se muestra la causa y acción. AC37: el manual externo parte de portafolio vacío y muestra ruta nueva y clásica, sin mencionar proveedor interno ni pruebas avanzadas. AC38: se puede preparar dataset principal sin activar CAPI; no hay eventos productivos ni creación CTWA por preparar documentación. AC39: rotación del token común actualiza ambas configuraciones solo tras confirmación y validación, sin tocar credencial de campañas WhatsApp. Cubrir con pruebas de regresión y aislamiento por organización.

---

---
# 07D | Verificación empresarial y diagnóstico

Requisito transversal P0 de onboarding: documentar Business info → Business verification status como control inicial. Recomendar Verified para integración completa y distinguir requisito real de Meta (según producto, revisión y permisos) de la recomendación comercial de Simplia Leads. No añadir un gate global que impida Ads/CAPI/canales únicamente por estado no verificado.

## Diseño y comportamiento requerido

Incluir en guías externas: Configuración del negocio → Business info → Business verification status → View details, o Centro de seguridad → Start verification si está disponible. Explicar documentos/datos legales, estado pendiente/rechazado, falta de elegibilidad y acceso administrativo; no exigir crear otra app/portafolio para forzar revisión.

En UI, si existe un estado verificable y acceso permitido, mostrar Verified, pendiente, no verificado, rechazado/revocado, no elegible o desconocido, con fecha y origen de comprobación. Si no hay evidencia, mostrar «No comprobado» con enlace de revisión manual. No pedir scopes adicionales solo para este indicador; no bloquear guardados ni envíos permitidos por la ausencia de una consulta de estado. Si Meta rechaza una operación por verificación, explicar el requisito concreto y cómo corregirlo.

Data sharing: documentar los switches Cloud API WhatsApp message events y WhatsApp marketing message events como opciones separadas, sujetas a decisión del negocio y privacidad. No activarlos automáticamente, no vincularlos a Enabled de CAPI ni inferir atribución por su estado.

## Criterios adicionales de aceptación

AC40: guías incluyen ruta de verificación y alternativas si no hay botón; verificación empresarial, App Review, token y número se explican como controles distintos. AC41: un negocio sin verificación confirmada puede continuar con las operaciones permitidas; error de Meta por verificación tiene acción específica. AC42: estado desconocido no se presenta como verificado o rechazado; Data sharing nunca se modifica por guardar Ads/CAPI y no se usa como prueba de conversión.

Fuente: https://developers.facebook.com/docs/business-management-apis/system-users/overview · https://business.facebook.com/settings/security. Confirmar requisitos actuales y permisos en la cuenta objetivo antes de implementar cualquier consulta automática.

---
# 08 | Enrutamiento de producción: reglas deterministas
> Diseño objetivo: General (sin atribución CTWA) → dataset principal; WhatsApp con clic válido y destino listo → dataset mensajería.

| Condición | Resultado |
|---|---|
| CAPI apagado/faltante/plan no permite | No llamada Graph; operación comercial intacta |
| CAPI activo sin WABA | Principal, según canal; no atribución CTWA |
| Canal WhatsApp, sin ctwa_clid real | Principal, chat |
| WhatsApp con clic real, WABA/dataset válidos | Dataset WhatsApp, business_messaging |
| WhatsApp con clic, sin destino configurado | Principal, chat; mostrar fallback sin atribución CTWA |
| WhatsApp con destino listo pero error temporal | Mantener ruta de conversión, retry controlado |
| Instagram, Messenger, TikTok, Telegram | Principal, chat, sin atribución específica de canal |
| Sitio web real | Principal, website, URL real |
| Venta manual | Principal, action_source según origen válido o system_generated |

Ruta debe persistirse por conversión en el momento de decisión; no re-evaluar silenciosamente hacia otro dataset en reintentos cuando cambia configuración. Un anuncio de WhatsApp puede originar dos eventos distintos (cita y venta), pero una conversión individual se envía solo a un destino. No fabricar clics ni pasar ctwa_clid al conjunto general como si fuera atribución de WhatsApp.

Conservar la información existente del lead procedente de anuncio: ctwa_clid real y fecha de ingreso registrada, sin editarla ni sustituirla al probar, agendar, vender, sincronizar o reintentar. Mantener referral original y timestamp del mensaje si están disponibles; no inventar fecha del clic ni inferirla de la fecha de ingreso. Para lead orgánico no crear ni mostrar campos de clic ficticios; ausencia de datos no prueba por sí sola que nunca vio publicidad. Proteger identificador por tenant, mostrar en datos del lead con copia autorizada para pruebas, sin incluirlo en logs públicos. No modificar el flujo de captura existente salvo corrección necesaria demostrada.

Si el usuario configura CAPI con WABA pero falla la creación: mostrar estado parcial y fallback conforme política explícita; no ocultar error ni afirmar que atribución funciona. Diferenciar falta de configuración inicial de error transitorio posterior. Si se cambia cuenta o WABA, presentar impacto y no reproducir historial.

---
# 09 | Disparadores y mapeo de eventos
| Disparador | Evento general | Evento WhatsApp con anuncio |
|---|---|---|
| Bot confirma cita/reunión | Schedule | QualifiedLead |
| Asesor marca Cita Agendada | Schedule | QualifiedLead |
| Asesor marca Venta exitosa | Purchase | Purchase |
| Etiqueta agregada por integración / sincronización | Sweeper según cita/venta | Según ruta resuelta |
| Registrar venta manual individual | Purchase; best effort | No inferir CTWA por teléfono |
| Registrar venta manual masiva | Purchase vía sweeper habilitado | No inferir CTWA por teléfono |
| Lead calificado (flag opcional) | Lead solo si está habilitado | Ver mapeo exacto y reglas Meta; no activar por defecto |

La implementación actual documenta los caminos browser (LeadActionQueue/ConversationsLayer/ManualSaleDialog), meta-capi-bot y cron. El lote usa RPC save_manual_sale_v2 por filas y el sweeper, no una llamada Graph por cada fila del navegador. Comprobar el despliegue n8n y banderas por organización, ya que la documentación contiene secciones contradictorias. El envío nunca debe impedir guardar una venta/cita ni mandar los correos de reserva.

No enviar al hacer clic en UI si todavía no se persistió el resultado comercial. Para producción, validar evento confirmado, fecha y datos de match, plan/suscripción, tenant y configuración. Cita confirmada hoy para visita futura: event_time de confirmación, no de visita; appointment_date/time como metadata. Venta: usar fecha real del cierre con zona de negocio y fuente trazable, no inventar fecha de envío. Una venta con monto inválido debe quedar pendiente/omitida con explicación; aplicar valor y moneda válidos también a Purchase general.

---
# 10 | Contrato de payload y privacidad
| Campo actual / propuesto | Regla |
|---|---|
| event_name | Schedule/QualifiedLead/Purchase según ruta; no cambiar con el tiempo |
| event_time | Unix seconds de la conversión; máximo 7 días en código actual |
| event_id | Estable, distinto por acción; pruebas UUID separado |
| action_source | website, chat, business_messaging o fuente manual real |
| user_data.em/ph/fn/ln/ct/country/external_id | Normalizar y SHA-256 conforme Meta; omitir ausentes |
| user_data.ctwa_clid / whatsapp_business_account_id | Sin hash solo cuando corresponde a mensajería WhatsApp |
| fbp/fbc, IP y user agent | Solo datos auténticos; IP/agente solo website; revisar origen de fbp/fbc |
| custom_data | source, system, origin_system, channel, appointment_status/date/time, conversation_id, meeting_id, event_kind, event_time_source; monto/moneda y metadatos pertinentes |
| messaging_channel | whatsapp, a nivel de evento para business_messaging |
| event_source_url | Para website; URL real validada |
| test_event_code | Solo test explícito, nunca producción |

El constructor actual fija USD y EC. Mantener compatibilidad local, pero documentar límite y parametrizar solo si hay requisito de negocio real y pruebas. No mostrar PII ni identificadores completos por defecto; hash no es anonimización. Revisar minimización de custom_data, no mandar mensajes/cédula/secretos ni datos sensibles. Implementar controles de acceso, retención y sanitización de logs. No registrar access_token en URL visible o telemetría.

Ejemplo ilustrativo, no ejecutar: {event_name: "QualifiedLead", action_source: "business_messaging", messaging_channel: "whatsapp", event_id: "appointment_demo_2026-12-10", user_data: {ctwa_clid: "<CLIC_REAL>", whatsapp_business_account_id: "<WABA>"}}. La llamada real incluye fecha, datos completos y payload conforme API; tokens exclusivamente server-side.

---
# 11 | Idempotencia, reintentos y trazabilidad
**Estado actual:** buildEventId forma tipo_conversación_día (Lead sin fecha). Bot y sweeper consultan log de éxito y guardan status por tipo. No es una garantía atómica frente a dos requests concurrentes, cambios de fecha, cambios de destino o múltiples transacciones en la misma conversación/día. La RPC manual utiliza identity_key; revisar si representa persona o venta y si puede colapsar compras reales.

**Objetivo P0:** definir identidad de conversión comercial inmutable (tenant + tipo + appointment_id/meeting_id o sale_id/transacción estable). Mantener mapeo retrocompatible de IDs históricos; no recrear eventos enviados. Usar outbox/claim atómico o mecanismo transaccional equivalente, restricción única y estado por conversión; navegador, bot y sweeper consumen la misma unidad. Si no hay ID estable, omitir y registrar motivo. Persistir event_id, event_name, dataset_id, event_time y hash de payload. Un reintento reutiliza la misma identidad y ruta; una nueva cita legítima o segunda compra usa otra identidad. No depender solo de Meta para deduplicar.

| Ejemplo | Resultado |
|---|---|
| Cita + venta posterior del mismo lead | Dos eventos válidos, no duplicado |
| Bot y asesor registran la misma cita | Un evento, mismo ID |
| Cron y navegador procesan a la vez | Un claim; sin doble envío |
| Timeout tras posible aceptación | Retry con mismo ID/destino/nombre |
| Segunda venta real del mismo día | ID de venta distinto |
| Reimportar mismo archivo manual | No duplicar ventas ni eventos |

Estados: pending, sending, sent, retryable_error, terminal_error, skipped y reason. Mapear estados existentes sent_browser/error_meta/skipped_* sin romper informes. Limitar intentos (actual 5), backoff y Retry-After, no reintentar errores permanentes. Bloquear evento >7 días; nunca cambiar fecha. Registrar tenant, intento, destino, resultado, código Meta y timestamps sin secretos.

---
# 12 | Rediseñar pruebas: dos dimensiones independientes
> Diseño objetivo: Simulador: origen + cita/venta + datos + preview + código del dataset + envío explícito.

Selector escenario General / WhatsApp con anuncio y acción Cita / Venta. Para general permitir canales actuales, web y manual. Para CTWA, exigir lead autorizado, dataset, número/cuenta correspondientes y clic real. Mostrar ctwa_clid conservado y fecha de ingreso del lead; no alterar datos existentes ni crear identificador para orgánicos. Venta exige monto positivo y moneda válida. Fecha de ingreso no equivale necesariamente a fecha del clic o de conversión.

**Actual:** MetaCapiConfigCard ya tiene no_ad/whatsapp_ad, códigos separados, Ver parámetros y Enviar prueba. meta-capi-test-scenario resuelve clic manual o reciente de conversaciones y kind test genera el nombre de cita. No se ha verificado selector de venta; implementarlo explícitamente separando eventKind simulado de test_mode (no reutilizar kind production que modifica estados).

Vista previa usa exactamente el mismo constructor y validación que envío, sin Graph de conversión, sin cambiar negocio y sin marcar estado productivo; indicar claramente si la consulta de metadata lee Meta. Mostrar destino, cuenta vinculada, tipo, acción, datos a enviar enmascarados, timestamp, estado de match, motivo de omisión y referencia de clic. No incluir token. Enviar prueba crea ID único y requiere código específico de sesión del dataset correcto; bloquear si no hay código. No usar código guardado general en ruta WhatsApp.

---
# 13 | Guías de prueba y catálogo de casos
| Caso | Resultado esperado |
|---|---|
| Cita Facebook Messenger | Schedule/chat, principal |
| Cita Instagram, TikTok, Telegram | Schedule/chat, principal |
| Cita WhatsApp sin anuncio | Schedule/chat, principal, sin ctwa_clid |
| Venta WhatsApp sin anuncio | Purchase/chat, principal, monto USD |
| Cita WhatsApp anuncio | QualifiedLead/business_messaging, destino WhatsApp |
| Venta WhatsApp anuncio | Purchase/business_messaging, monto USD, destino WhatsApp |
| Venta manual física/online | Purchase, origen real válido; principal |
| Web | website y URL real, principal |
| Clic inexistente o cuenta incorrecta | No enviar; mostrar motivo |
| Evento >7 días | No enviar; no falsear fecha |
| Sin código de prueba | Preview permitido, envío bloqueado |

**Guía general:** enlace al dataset principal por ID (Events Manager) → Probar eventos → seleccionar fuente correspondiente al evento (web/servidor u opción disponible) → copiar código vigente → seleccionar escenario y acción → vista previa → enviar prueba → comprobar recibido y panel.

**Guía WhatsApp:** enlace al dataset de mensajería → Probar eventos → Mensajes/Mensajería → WhatsApp si disponible → código propio. Consultar datos del lead: ctwa_clid real y fecha de ingreso; mostrar ID enmascarado con copia autorizada, fuente y WABA si verificado. Mantener referral original y su fecha si existe. Preferir clic reciente (p. ej. últimos 7 días, no caducidad universal); validar edad de conversión por separado. Sin clic válido no fabricar ni enviar.

Meta puede aceptar un test_event_code inválido como evento real. No prometer que todo test es aislado; validar sesión si existe API soportada, si no existe pedir confirmación explícita y preferir dataset/cuenta de pruebas. Si la respuesta alerta que se contó como real, mostrar error crítico, no reintentar automáticamente y no marcar prueba exitosa. events_received>0 no acredita atribución al anuncio. Nunca actualizar estados de conversión productivos en modo test.

---
# 14 | Seguridad, errores y respuesta de la UI
| Situación | Mensaje / CTA |
|---|---|
| Sin Ads | «Conecta una cuenta publicitaria para ver campañas. CAPI puede funcionar por separado.» |
| Sin CAPI | «No se envían citas ni ventas a Meta. Tu asistente sigue funcionando.» |
| Sin WhatsApp | «Puedes enviar eventos generales. Conecta WhatsApp si deseas atribución CTWA.» |
| Sin WABA | «Falta el ID de la cuenta de mensajería. Envío general disponible; atribución WhatsApp no activa.» |
| Dataset creado sin asociación | «{dataset} creado; falta vincularlo a una cuenta publicitaria. Ver pasos / Reintentar / Verificar. No afirmar recepción sin prueba.» |
| Permisos faltantes | Indicar scope y activo preciso, app/caso de uso y cómo regenerar |
| Error 190 | Token inválido/revocado, rotar y verificar |
| Error 100 | Parámetro, versión, ID o payload inválido; no decir siempre permisos |
| Error 10/200 | Revisar permiso/acceso efectivo al recurso |
| Error de red / 429 | Reintento controlado, no marcar conexión rota definitivamente |
| Código TEST no reconocido | Advertir posible evento real, detener reintentos |

**Seguridad:** roles owner/admin y platform admin contextual; verificar pertenencia del tenant en cada edge request y consulta. No exponer tokens ni usarlos desde frontend. Vault es fuente segura; revisar sincronización/compatibilidad de columna legado, no expandir almacenamiento en claro. Retirar token local desactiva integración, no revoca automáticamente en Meta. Rotar sin perder credencial válida. Validar IDs, URLs y paginación; sanear Graph responses, trazas, capturas y JSON. No usar token de otra organización. Preservar gates de plan y trial en todos los caminos, no solo overlay. Privacidad por diseño y tests de aislamiento.

---
# 15 | Criterios de aceptación: configuración
| ID | Dado / Cuando / Entonces |
|---|---|
| AC01 | Sin app / abre guía / All → casos de uso → Next → Business (selección de portafolio, sin Business/Consumer); alternativa Other heredada; no registrar WhatsApp |
| AC02 | App WhatsApp sin ads_read / genera token / guía a Marketing API; no exige nueva app si compatible |
| AC03 | Solo Ads / token lectura válido / carga insights sin pedir dataset, WABA o páginas |
| AC04 | CAPI general sin Ads / dataset autorizado / puede recibir, muestra cuenta no asociada |
| AC05 | CAPI apagado / se agenda/vende / cero llamadas de producción; negocio conserva operación |
| AC06 | WhatsApp conectado sin WABA / CAPI activo / general funciona; atribución no disponible |
| AC07 | WABA correcto / permisos y acceso válidos / reutiliza o crea dataset WhatsApp una vez |
| AC08 | WABA equivocado o no accesible / guardar / error explícito, no guardar configuración inválida activa |
| AC09 | Dataset no asociado / seleccionar cuenta / verifica asociación y muestra nombre e ID …4 |
| AC10 | Varias cuentas / falta permiso de elegida / no elegir otra silenciosamente, mostrar alternativa |
| AC11 | Ya asociado / verifica / no duplicar POST ni desconectar otras cuentas |
| AC12 | Cuenta cambia / guardar / revalida ambos destinos; no reenviar historia |
| AC13 | Token no aparece / guía / indica Manage app, propietario, scopes, rol y casos de uso |
| AC14 | Meta no disponible / verificar / estado desconocido; no mostrar «Listo» |

AC31: añadir activo con scopes suficientes conserva token tras verificación; añadir scope exige token nuevo, no modificar token en lugar. AC32: cliente sin atribución nunca necesita WAAC/WABA. AC33: guías externas sin proveedor interno y sin prometer funcionalidades no desplegadas. AC34: mostrar permisos exactos de lectura y advertir gestión completa, no exigir read_insights.

AC43: alta de WhatsApp muestra ruta Accounts → WhatsApp accounts; Unknown es un nombre posible y la guía distingue edición de cuenta y perfil del número. AC44: WABA se copia del campo ID de Messaging accounts; comprobar número y asignación de ambos activos. AC45: dataset Event Data creado sin vínculo muestra estado Sin asociación y ruta Connected assets → Connect assets; verificar asociación real después. AC46: datos del lead CTWA conservan identificador y fecha de ingreso durante acciones y sincronización; los orgánicos no muestran datos ficticios. AC47: prueba CTWA reutiliza el clic real y su fecha, sin mutar lead, sin cruzar tenants ni confundir fechas.

Cada criterio debe cubrir UI, backend y persistencia cuando corresponda. Usar mocks para Graph y fixtures por organización; no hacer llamadas de mutación a activos reales durante pruebas automatizadas. Validar responsive desktop/móvil, labels accesibles y navegación por teclado.

---
# 16 | Criterios de aceptación: eventos y test
| ID | Validación |
|---|---|
| AC15 | Cada canal y acción de la matriz produce nombre, origen y destino correctos |
| AC16 | Cita + venta del mismo lead se reportan como eventos distintos |
| AC17 | Doble clic, reintento y cron simultáneo no crean duplicados de misma conversión |
| AC18 | Dos compras legítimas mismo día no se colapsan por conversación |
| AC19 | Bulk repetido no duplica; sweeper recoge filas válidas si habilitado |
| AC20 | Meta falla / cita o venta persiste; error queda trazable |
| AC21 | Fecha de conversión fuera de margen (167 h en el constructor actual) y falta de match se omiten; venta inválida se explica |
| AC22 | Preview de cita/venta no llama /events, no toca status ni log productivo |
| AC23 | Test WhatsApp sin clic/código o destino incorrecto no se envía |
| AC24 | Test de cada dataset usa su propio código y no altera estados reales |
| AC25 | events_received=0 o HTTP error no se marca como éxito |
| AC26 | Advertencia test contado como real bloquea reintento automático |
| AC27 | Tenant A no puede leer ni usar tokens/activos/leads de tenant B |
| AC28 | Rotación con token inválido conserva previo válido; revocar desactiva |
| AC29 | Reintento conserva event_id, nombre, destino, fecha; cambio WABA no duplica |
| AC30 | Trial/plan no permitido no produce envío comercial; pruebas respetan gate |

Además verificar datos faltantes, fechas futuras, TZ Guayaquil, distintas monedas, teléfonos, múltiples WABA, clic de otro negocio, página/Instagram conectados sin scopes adicionales, mensajes orgánicos, campaña de TikTok y eventos sin contacto. Simular 429, timeout posterior a aceptación, 5xx, Graph 190/100/200 y caída de Vault. Revisar correlación de logs sin PII/token.

---
# 17 | Plan técnico de implementación
| Fase | Archivos y trabajo |
|---|---|
| 1. Inventario | MetaIntegrationsTab.tsx, MetaAdsConfigCard.tsx, MetaCapiConfigCard.tsx; dominio/hooks/clientes |
| 2. Estado y metadata | meta-campaign-insights, meta-capi, _shared/meta-token-check y transport; endpoints read-only, health y assignment |
| 3. Datos y routing | _shared/meta-capi-payload.ts, meta-capi-bot, meta-capi-sweeper, migraciones cw; idempotencia y gates |
| 4. Pruebas | _shared/meta-capi-test-scenario.ts, MetaCapiConfig.ts, UI y client; separar testMode de business kind |
| 5. Ventas | ManualSaleDialog.tsx, ManualSaleBulkPanel, useManualSaleBulkUpload, RPC save_manual_sale_v2, acciones cola/conversaciones |
| 6. Guías | src/shared/integration-guides/data/{meta-ads,meta-capi,whatsapp}.ts y HTML fuente, videos, docs/integraciones |

Inspeccionar los tipos reales y contratos antes de escribir migraciones. Propuesta de persistencia: metadata verificada por dataset, adsAccountTarget por destino, lista real de asociaciones, verifiedAt, health status, reason; guardar IDs completos solo donde necesario y devolver last4 + nombre a UI. No usar propiedades propuestas como si ya existieran. Migración compatible y reversible; backfill de metadata sin reenviar eventos comerciales. Conservar tokens y configuración previos. Cualquier nueva API de listing/asociación debe contrastarse con versión Graph soportada y probar permisos mínimos.

Ejecutar pruebas unitarias de payload y rutas, tests de features (repo documenta npm run test:features), build, smoke tests en staging con mocks/activos de test. Validar n8n con script verify:n8n si aplica y estado real del cron. Despliegue gradual por organización/flag, monitorizar skipped/error/sent y asociación; rollback de UI y lógica sin revocar tokens o reemitir conversiones. No modificar producción desde este documento.

---
# 18 | Textos de producto, fuentes y entregables
**Encabezado propuesto:** «Publicidad y conversiones en Meta. Consulta tus campañas y avisa a Meta cuando tu negocio agenda citas o registra ventas. Ambas conexiones son opcionales. Los canales de conversación se configuran por separado.»

**Destino general:** «Envía citas y ventas de los canales conectados. WhatsApp sin clic publicitario verificable también se envía aquí. No significa que estas conversiones se atribuyan a un anuncio concreto.»

**Destino WhatsApp:** «Envía conversiones de conversaciones que comenzaron desde un anuncio de clic a WhatsApp cuando se dispone del identificador real y la cuenta correspondiente. El sistema busca o crea su dataset; verifica la conexión con la cuenta publicitaria.»

**Pruebas:** «Ver parámetros no envía eventos. Enviar prueba llama a Meta con el código vigente del conjunto seleccionado. Si el código no corresponde a una sesión activa, Meta puede contar el evento como real. Comprueba el resultado en Probar eventos.»

**Fuentes:** repositorio Simplia-Leads/simplia-leads-saas, main, árbol consultado 7e843eebb3f80edd9e3176ef0a0e6fd082de7c98; docs/integraciones/META_ADS_Y_CAPI.md, CANALES_DE_CHATWOOT.md, archivos enumerados en fase 17. Las guías fuente están en docs/onboarding-cliente/guias-simples-integraciones/GUIA_META_ADS.html, GUIA_META_CAPI.html y GUIA_WHATSAPP.html. Assets de video metaads-completo.mp4, metacapi-completo.mp4 y whatsapp-completo.mp4. No se reprodujeron.

Meta: https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution · https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens · https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/ · https://developers.facebook.com/docs/graph-api/changelog/versions

Chatwoot: https://www.chatwoot.com/hc/user-guide/articles/1752129193-how-to-use-whatsapp-embedded-signup

**Definition of done:** PR revisable, cambios mínimos, pruebas con evidencia y screenshots anonimizados, guía actualizada, migraciones/rollback documentados, sin secretos, sin afirmar atribución no comprobada. Entregar matriz de AC cumplidos, pruebas pendientes y riesgos. Esta especificación es propuesta para implementar, no una certificación de producción; no se editaron repositorio ni cuentas Meta.


---
# 19 | Requisitos consolidados v9: versión Graph y validaciones

Actualización 14/12/2026. Se conserva la base v8; este capítulo prevalece sobre instrucciones anteriores incompatibles.

## Dataset principal: creación y acceso

Crear o reutilizar desde Events Manager → Connect data → Web → Create new dataset. Nombre: «Nombre de tu negocio - CAPI Events». Categorías opcionales: elegir las aplicables. Si aparece el selector de Ad accounts, confirmar la correcta (en la prueba ya venía seleccionada). See other ways to set up → Set up Conversions API, desactivar Automatic events solo para este flujo de servidor → See other ways to setup → Set up manually. Seleccionar Purchase y Schedule; en ambos marcar Event ID, City, Country, Email, External ID, First Name, Last Name y Phone, además de preseleccionados. Purchase incluye Currency/Value. No inventar datos. Review Setup → Continue → See Instructions. No enviar correo ni crear credencial adicional. Si Finish exige token, salir al dataset ya creado; la guía no es requisito de envío.

## Activos y token

Settings → Details: copiar Dataset ID y confirmar propietario. Business Settings → Data sources → Datasets & pixels → Connected assets: comprobar cuenta publicitaria, conectar manualmente solo si falta. Users → System users: verificar dataset del usuario que emitió el token; agregar solo si falta. En el recorrido se asignó automáticamente con Use events dataset (Partial access); se amplió a Manage events dataset (Full access) y se verificó el envío. Full access es necesario para las operaciones de administración que lo requieran, no debe describirse como mínimo universal. El token previo funcionó después de la asignación; emitir otro solo si scopes o acceso no son suficientes.

## Simplia Leads y verificación

Integraciones → Meta Ads y CAPI: guardar ID principal, token, web y nombre. Código de prueba opcional: solo se usa con Enviar prueba según UI. El WABA es opcional; guardar el WABA resuelve/crea el destino WhatsApp automáticamente, sin crear otro Web. Enviar evento de prueba → Otra red social, sin anuncio → canal → código de su dataset → Ver parámetros → Enviar prueba. En la prueba del 14/12/2026 se recibió Schedule/chat/Instagram con events_received=1, messages=[]; posteriormente apareció Schedule activo, 1 evento y Conversions API en Overview. Test Events no lo mostró durante la comprobación. Hasta 30 minutos es la referencia de interfaz, no un SLA. Filtrar fecha de la conversión y ampliar por zona horaria. No repetir a ciegas.

## Producción y Ads Manager

Overview registra actividad tanto de pruebas como de producción. El código TEST no es un sandbox: puede participar en medición. No afirmar que un test nunca sale en Ads Manager. En producción no enviar test_event_code (la UI afirma que lo omite automáticamente; confirmar con prueba real). Ads Manager → cuenta correcta → rango → Columns → Customize columns: seleccionar las 12 métricas de la guía 04 si existen. Save → Campaigns / Ad sets / Ads. Meta leads/Leads y Purchases son métricas de atribución, no exclusivas de esta integración. Un guion no demuestra fallo de CAPI. Cita CTWA usa QualifiedLead y clic real; venta usa Purchase, con valor/moneda. No hay atribución específica CTWA para las rutas generales. Para validar atribución usar una conversión legítima elegible; no se confirmó en las capturas.

## V9-01 | Selector de versión Graph API (P0)

Añadir en Integraciones → Meta Ads y CAPI → Meta CAPI un selector «Versión de Graph API» visible, con versión efectiva, estado de soporte y enlace al changelog. CAPI muestra v20.0 en el payload de la prueba del 14/12/2026 pese a que n8n probó v25.0. v20.0 expiró el 24/09/2026; Meta indica v27.0 como última consultada el 14/12/2026 y v25.0 vigente hasta 29/07/2028. No fijar la última automáticamente: lista server-side de versiones aprobadas y comprobadas por endpoint; v25.0 candidata por evidencia de recepción n8n, v27.0 candidata para validación, no afirmar compatibilidad completa sin tests. Selector de solo opciones soportadas; configuración editable por owner/admin autorizado dentro del tenant. Si se comparte versión con Ads, explicitar dependencia y aplicar cambio a ambas tarjetas de forma atómica; si se mantienen independientes, mostrar las dos efectivas y evitar que un cambio de CAPI altere Ads sin confirmación. Definir un resolver central y usarlo en preview/send, producción bot/browser/sweeper/bulk, validación de token, GET/POST WABA/dataset, asociación, health y consultas Ads donde aplique. Inspeccionar contratos reales antes de migrar. No permitir host/URL arbitrario. Guardar candidato solo tras validación no mutante; mostrar error y preservar versión/credencial previa. Registrar versión usada en historial y logs sin token. Migrar v20.0 a una versión aprobada con smoke tests, feature flag, rollout y rollback soportado; no reenviar eventos históricos. Si se retira una versión, advertir y bloquear configuración nueva incompatible; no depender de upgrade silencioso de Meta.

## V9-02 | Pruebas y estados (P0)

Mantener código de prueba por destino (general/WhatsApp); solo incluir test_event_code en el body del modo prueba. Vista previa sin POST de conversión. Mostrar claramente «Meta confirmó recepción de 1 evento; visualización y atribución no confirmadas». Añadir enlaces al dataset Test events y Overview, indicación de hasta 30 min, rango fecha conversión/zona horaria, y advertencia test no aislado. No prometer que test llega a Ads ni que nunca llega. Distinguir configuración guardada, acceso API, recepción, Overview y atribución; no simular confirmación de las dos últimas. Permitir confirmar manualmente evidencia con timestamp o consulta soportada, sin inventar una API de consulta individual. En mensajes al negocio y preview sanitizado sustituir nombre de proveedor interno por Simplia Leads; no exponer tokens, hashes ni datos personales completos, tampoco en capturas. No cambiar campos internos históricos sin comprobar consumidores.

## V9-03 | Fechas, deduplicación y privacidad (P0)

event_time en segundos debe ser instante confirmado de cita/venta, no appointment_date/time de asistencia; prueba usa instante de prueba, fecha programada queda metadata. En payload observado event_time_source=appointment: revisar origen real, no asumir bug confirmado; test cita futura/retroactiva/TZ. No corregir antigüedad falseando timestamp. Clic CTWA real, WABA correcto, ventana de atribución separada de antigüedad de evento; bloquear clic inventado, cruzado o no elegible. Identidad estable por conversión y outbox atómico; cita y venta distintas, no repetir una cita por cambios de fecha. Evitar duplicación bot/CRM/cron y reintentos ambiguos. Meta Business Messaging no debe tratarse como deduplicación garantizada por event_id. Hash no anonimiza: minimización, permisos, datos autorizados, no enviar información sensible; quitar provider de textos públicos.

## V9-04 | Guías contextuales y activos (P1)

Agregar guías 04 Ads Manager y 05 Dataset principal en Integraciones, con botones de video únicamente cuando exista video publicado, y guía 06 WhatsApp con anuncio. Mostrar asociación y acceso automático si se verifica, no exigir agregar de nuevo. Si falta cuenta: Data sources → Datasets & pixels → Connected assets → Connect assets. Si falta dataset de usuario: System users → Add/Assign assets → Datasets. Explicar Use events dataset y Manage events dataset; exigir solo capacidades efectivas. WABA crea/resuelve segundo destino automáticamente si corresponde, no manual Web. Informar si vínculo publicitario pendiente y no confundir con recepción. El recorrido observado muestra token reutilizado, un Schedule visible, QualifiedLead histórico; no se confirmó prueba CTWA completa por UI ni producción atribuida.

## V9-05 | Ads reporting (P1)

Incluir explicación/guía de 12 métricas: Leads, Meta leads, Cost per lead, Messaging conversations started, Cost per messaging conversation started, Appointments scheduled, Purchases, Meta purchases, Cost per purchase, Amount spent, Results, Attribution setting. Algunas no disponibles; no inventar métricas ni mapear QualifiedLead 1:1 con Meta leads. No crear campaña ni modificar presupuesto desde personalizar columnas. En reporting separar resultados atribuidos y conversiones enviadas; validar definiciones, cuenta, fecha de reporte, moneda, TZ y agregaciones; no sumar desgloses redundantes. Guía de lectura por Campaigns/Ad sets/Ads, ejemplos ficticios etiquetados. Verificar con datos reales únicamente con autorización.

## V9-06 | Criterios de aceptación y QA

AC48: selector guarda por tenant, lista aprobada, rol, rechazo v20.0/no válida, sin cambios cross-tenant; error mantiene anterior. AC49: todos los paths CAPI resuelven misma versión efectiva, preview coincide con envío; Ads no cambia sin política explícita; mock de GET/POST y reintentos. AC50: migración sin pérdida de token ni backfill y rollback seguro. AC51: modo test con código del destino en body, producción sin código aunque esté guardado; vista previa no envía. AC52: API recibida ≠ Overview ≠ atribución; texto y estado comprobados, filtro por conversión. AC53: cita futura no envía timestamp futuro, test instantáneo y TZ; conservar fecha real al reintentar. AC54: activos ya asignados no se duplican; errores precisos si falta permiso. AC55: guías públicas sin proveedor ni PII; capturas anonimizadas. AC56: no repetir evento en concurrencia, fallback y timeout; no doble envío a ambos destinos. AC57: prueba CTWA desde UI con clic real autorizado y código propio; verificar Purchase solo si UI lo soporta. Ejecutar unitarios, mocks, tests de integración, build, smoke staging y validación por tenant; no mutar activos de clientes ni probar con datos personales no autorizados.

## Fuentes y guías

- https://developers.facebook.com/docs/graph-api/changelog/versions/
- https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/
- https://developers.facebook.com/documentation/ads-commerce/conversions-api/using-the-api
- https://developers.facebook.com/documentation/ads-commerce/conversions-api/business-messaging
- https://www.facebook.com/business/learn/lessons/optimize-leads
- Guías 04, 05 y 06 v9.
