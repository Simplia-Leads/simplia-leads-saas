# Plan Centro de Ayuda, Soporte y Videos SimpliaLeads v2

**Version:** 3.1
**Fecha de corte:** 4 de septiembre de 2026 (guiones verificados contra producto en vivo el 7 de septiembre de 2026 — ver §13)
**Estado:** infraestructura desplegada; FAQs publicadas; soporte hibrido (tickets + WhatsApp) en vivo; produccion de video en curso (Videos 1 y 2 compilados, en `draft`)
**Uso:** documento interno de aprobacion, produccion y publicacion
**Supera a:** `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.md` (retirado) y a la version 2.1 de este mismo documento (29 de julio de 2026), cuyo catalogo de 20 videos quedo desactualizado frente a seis modulos que nacieron despues: Campanas, Integraciones/Canales, Asistente de Ventas, Catalogo+RAG, Preguntas filtro y Reparto de leads por producto. El registro de la decision que origino la version 2 es `docs/business/SL-PMO-009_Revision_Funcional_Control_Cambios_Soporte_SimpliaLeads_v1.0.md`.

> Este Markdown y el Word del mismo nombre se generan desde `scripts/docs_generation/create_help_center_video_plan_docx.py`. Las modificaciones del catalogo y de los guiones deben hacerse en esa fuente para conservar paridad.

## 1. Objetivo y resumen ejecutivo

Definir de inicio a fin la experiencia del Centro de Ayuda de SimpliaLeads, el modelo de soporte, el catalogo de 26 videos, los guiones tecnicos completos, las FAQs candidatas y los criterios de aprobacion, grabacion y publicacion.

La infraestructura ya esta desplegada: sidebar global, ruta `/ayuda`, tres pestanas cliente, formulario de soporte con categoria y adjuntos, ticketing con "Mis solicitudes" visible para el cliente, notificacion por correo, administracion interna, base de datos, permisos y telemetria. Las FAQs ya estan publicadas (23, con cobertura minima cumplida en las 6 categorias exigidas); Videos guia sigue en "Proximamente" hasta que existan los 12 Loom del lanzamiento. El interruptor de FAQs esta activo; el de videos permanece apagado.

El soporte es hibrido: el ticket es el registro unico y visible para el cliente en "Mis solicitudes" (estado, respuesta del equipo, adjuntos y reapertura); WhatsApp es una puerta de entrada adicional mediante un grupo propio por empresa, y todo lo que llega por ahi tambien queda registrado como ticket con su codigo SUP. El destinatario de notificacion interna por correo se administra internamente y no se muestra al cliente. El detalle operativo completo (matriz de SLA, reglas de pausa/cierre, proceso del grupo de WhatsApp) vive en `docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md`.

## 2. Estado de implementacion

| Componente | Estado al 29/07/2026 | Observacion |
| --- | --- | --- |
| Sidebar global | Desplegado | Responsive; Onboarding no aparece. |
| /ayuda | Desplegada | Videos guia, Preguntas FAQ y Soporte (Contactarnos). |
| Mockups de Videos guia | Desplegados | Visibles mientras el interruptor de videos permanece apagado. |
| FAQs | Publicadas | 23 preguntas, cobertura minima cumplida en las 6 categorias exigidas (Empieza aqui, Dashboard, Datos en cero, SQL, Facturacion, Soporte). |
| Formulario de soporte | Desplegado | Crea ticket SUP con categoria y adjuntos; envia aviso por correo. |
| Mis solicitudes | Desplegado | El cliente ve estado, respuesta del equipo, adjuntos y puede reabrir un caso. |
| WhatsApp por empresa | Desplegado, en poblacion | Un grupo por negocio, cargado durante la activacion de Chatwoot (ver `OPERACION_SOPORTE_SLA_Y_CANALES.md`). Ningun negocio real tiene grupo cargado todavia. |
| /admin > Soporte | Desplegado | Tickets, canales, contenido y previsualizacion. |
| Datos y seguridad | Desplegados | RLS cerrada y operaciones por support-api. |
| Videos finales | Pendientes | Aprobacion, grabacion, Loom y publicacion (12 minimos). |

## 3. Mapa de navegacion lateral

| Item | Ruta | Estado | Comportamiento |
| --- | --- | --- | --- |
| Dashboard | / | Activo | Dashboard con sus tabs internas. |
| Ayuda | /ayuda | Activo | Centro de Ayuda filtrado por rol y estado. |
| Ajustes | /ajustes | Activo | Página única con submenú propio a la izquierda: Cuenta, Actividad, Notificaciones, Facturación y Equipo (Elegir plan aparece dentro de Facturación cuando aplica); qué ítems ve cada usuario depende de rol/estado. |
| Asistente de Ventas | /asistente-de-ventas | Activo / admin | Disponibilidad, comportamiento, versiones y publicación del asistente. |
| Integraciones | /integraciones | Activo / admin | Telegram y sitio web según tier. |
| Campanas | /campanas | Activo / admin | Seguimiento automático, ventana abierta (‑24 h), plantillas de WhatsApp (+24 h) e historial. |

Facturación (`/ajustes/facturacion`), Equipo (`/ajustes/equipo`) y Elegir plan (`/ajustes/elegir-plan`) no son ítems principales.

`Onboarding` no aparece en el sidebar. `ProtectedRoute` lo abre automaticamente solo cuando el negocio todavia debe completarlo, en la ruta `/configuracion-inicial` (el enlace historico `/onboarding-bre` sigue funcionando mediante una redireccion permanente). Dentro de Ayuda se conserva como categoria educativa.

## 4. Estructura de la pagina Ayuda

| Seccion | Que contiene | Objetivo de UX |
| --- | --- | --- |
| Videos guia | Tutoriales por Empieza aqui, Onboarding, Integraciones, Dashboard, Facturacion, Equipo, Ajustes y Soporte. | Dar una ruta visual y breve para aprender cada modulo. |
| Preguntas FAQ | Respuestas por categoria, buscables y enlazables a videos relacionados. | Resolver dudas comunes sin depender del equipo humano. |
| Soporte (Contactarnos) | Boton de WhatsApp (si el negocio tiene grupo activo) + formulario con modulo, categoria, urgencia, descripcion y adjuntos; confirmacion con codigo de seguimiento; acceso a Mis solicitudes. | Recibir solicitudes completas por el canal que el cliente prefiera, sin mostrar detalles operativos internos. |

Categorias internas de Videos guia y Preguntas FAQ: Empieza aqui, Onboarding, Integraciones, Dashboard, Datos en cero, SQL, Facturacion, Equipo, Ajustes y Soporte.

La interfaz cliente no muestra correos internos, estrategia de canal, estados editoriales, cantidades pendientes, decisiones de MVP ni detalles del proceso de escalamiento o SLA. Esa informacion pertenece a `/admin` y a la documentacion interna.

Estados administrables: `draft`, `published`, `future` y `archived`.

## 5. Catalogo completo de videos

Catalogo total: 26 videos (20 originales + 6 anadidos el 4 de septiembre de 2026 para cubrir modulos que no existian en julio). Minimo de lanzamiento: 12. Ningun video puede superar cinco minutos; los contenidos futuros no se graban hasta tener pantalla final.

| # | Video | Seccion | Estado | Duracion |
| --- | --- | --- | --- | --- |
| 1 | Bienvenida a SimpliaLeads | Empieza aqui | Grabable ahora | 2-3 min |
| 2 | Acceso, navegacion, filtros y exportacion | Empieza aqui / Dashboard | Grabable ahora | 4-5 min |
| 3 | Ruta general de la configuracion inicial | Onboarding | Grabable ahora | 4 min |
| 4 | Fuentes y contexto del negocio | Onboarding | Grabable ahora | 4-5 min |
| 5 | Objetivo, agenda, sedes y campos del lead | Onboarding | Grabable ahora | 4-5 min |
| 6 | Estilo del asistente y generacion | Onboarding | Grabable ahora | 4 min |
| 7 | Integracion Meta Ads Insights | Integraciones | Grabable ahora | 4 min |
| 8 | Integracion Meta CAPI | Integraciones | Grabable ahora | 4 min |
| 9 | Integracion Google Calendar | Integraciones | Condicional | 4 min |
| 10 | Como leer Estrategia | Dashboard | Grabable ahora | 4-5 min |
| 11 | Como leer Embudo | Dashboard | Grabable ahora | 4-5 min |
| 12 | Como usar Operacion | Dashboard | Grabable ahora | 4-5 min |
| 13 | Como usar Seguimiento | Dashboard | Grabable ahora | 5 min |
| 14 | Como revisar Conversaciones | Dashboard | Grabable ahora | 4-5 min |
| 15 | Como leer Rendimiento Humano | Dashboard | Grabable ahora | 4 min |
| 16 | Como leer Tendencias y Calidad | Dashboard | Grabable ahora | 5 min |
| 17 | Como descargar y usar Reportes | Dashboard | Grabable ahora | 4-5 min |
| 18 | Plan, consumo, facturacion y pagos | Facturacion | Grabable ahora | 4 min 50 seg |
| 19 | Equipo, permisos y ajustes | Equipo / Ajustes | Grabable ahora | 4 min |
| 20 | Soporte y problemas comunes | Soporte | Grabable ahora | 4 min |
| 21 | Campanas de seguimiento automatico | Campanas | Grabable ahora | 4 min |
| 22 | Canales de conversacion en Integraciones | Integraciones | Grabable ahora | 4-5 min |
| 23 | Asistente de Ventas: disponibilidad y configuracion | Asistente de Ventas | Grabable ahora | 5 min |
| 24 | Catalogo de productos y busqueda inteligente | Asistente de Ventas | Grabable ahora | 4 min |
| 25 | Preguntas filtro del asistente | Asistente de Ventas | Grabable ahora | 4 min |
| 26 | Reparto de leads por producto y asesor | Seguimiento / Equipo | Grabable ahora | 4 min |

## 6. Reglas de contenido

- No presentar TikTok como integracion self-service.
- No presentar Chatwoot como configuracion que el cliente realiza.
- No solicitar OpenAI al negocio.
- Distinguir entre grabable ahora, condicional y futuro.
- Mantener cada video entre uno y cinco minutos.
- Partir del tono tecnico claro y convertirlo a tono comercial antes de grabar.
- No exponer datos o decisiones internas en la UI cliente.
- No usar el termino "BRE" en ningun guion ni pantalla dirigida al cliente: usar "configuracion inicial" para el proceso general y "configuracion del agente" para el asistente especificamente.
- No decir "RUC" como si fuera el unico documento fiscal posible: desde el 6 de agosto de 2026 el campo acepta el numero de identificacion de cualquier pais; usar "numero de identificacion de tu negocio" y mencionar RUC solo como ejemplo para Ecuador.
- No presentar Meta Ads Insights ni Meta CAPI como pasos obligatorios: son opcionales desde el 13 de agosto de 2026 y su configuracion definitiva vive en Integraciones, no solo en la configuracion inicial.

## 7. Fichas y scripts completos

Cada ficha contiene la narracion completa y la accion que debe verse en pantalla.

### Video 1. Bienvenida a SimpliaLeads

- **Seccion:** Empieza aqui
- **Estado:** Grabable ahora
- **Duracion objetivo:** 2-3 min
- **Audiencia:** Gerencia, administradores y nuevos usuarios
- **Objetivo:** Alinear expectativas sobre que es SimpliaLeads, que problema resuelve y como debe usarse.
- **Descripcion:** Presentacion corta de la plataforma como control comercial operativo para leads, conversaciones, seguimiento, calidad y reportes.
- **Pantalla o flujo:** Dashboard principal con sidebar conceptual, tabs del dashboard y una vista general de KPIs.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:20 | Hola, bienvenido a SimpliaLeads. En este video vamos a ver, en menos de tres minutos, que es la plataforma y como debe usarse durante las primeras semanas. | Mostrar logo, sidebar y dashboard en estado inicial. |
| 0:20-0:55 | SimpliaLeads es un sistema de control comercial. No reemplaza al equipo humano ni promete ventas automaticamente; ordena la informacion de leads, conversaciones, seguimiento, calidad y reportes para que Gerencia tome decisiones con datos. | Recorrer visualmente Estrategia, Seguimiento, Conversaciones y Reportes sin entrar en detalle. |
| 0:55-1:35 | La plataforma se usa en tres ritmos: diario para revisar seguimiento y conversaciones; semanal para revisar estrategia, embudo, operacion y rendimiento; mensual para comparar tendencias, reportes y decisiones comerciales. | Mostrar cambio entre tabs y resaltar filtros de fecha/canal. |
| 1:35-2:15 | Si ves datos en cero, no siempre significa que algo este mal. Puede ser el rango de fechas, un canal filtrado, una integracion pendiente o que todavia no hay leads en esa etapa. Por eso siempre revisa filtros antes de pedir soporte. | Mostrar filtro de fechas y canal. |
| 2:15-2:45 | Para empezar, entra a Ayuda y sigue la ruta Empieza aqui. Despues puedes profundizar por modulo o buscar una pregunta puntual en FAQs. Si algo sigue sin resolverse, ahi si contactas soporte con el modulo, descripcion y captura. | Mostrar Centro de Ayuda y bloque de soporte. |

**Dudas que cubre:** Creer que la plataforma garantiza ventas por si sola; confundir dashboard con CRM conversacional; esperar configuraciones de Chatwoot visibles al cliente.

**Nota para ajuste comercial:** Transformar el cierre hacia promesa de valor: visibilidad, orden y accion diaria, sin hablar demasiado de arquitectura.

### Video 2. Acceso, navegacion, filtros y exportacion

- **Seccion:** Empieza aqui / Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Todos los usuarios
- **Objetivo:** Ensenar a entrar, moverse por sidebar/tabs, usar filtros globales, actualizar datos y exportar informacion.
- **Descripcion:** Guia practica para operar la interfaz base antes de interpretar metricas.
- **Pantalla o flujo:** Login, dashboard, sidebar, tabs horizontales, selector de canales, fechas, boton actualizar y menus de exportacion.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:30 | En este video veremos como ingresar, navegar y preparar la vista correcta antes de analizar cualquier numero. Este paso es clave porque la mayoria de dudas iniciales vienen de filtros o fechas mal seleccionadas. | Mostrar login y entrada al dashboard. |
| 0:30-1:10 | Al entrar veras la navegacion principal. Dashboard lleva a los indicadores comerciales; Ayuda contiene videos, preguntas frecuentes y contacto; Ajustes concentra cuenta, notificaciones, plan, facturacion y equipo; Asistente de Ventas, Integraciones y Campanas son visibles solo para roles administrativos y controlan el asistente, los canales de conversacion y el seguimiento automatico. Onboarding no aparece en este menu: solo se abre automaticamente cuando el negocio debe completar su configuracion inicial. | Mostrar sidebar real sin item Onboarding; abrir Ajustes brevemente y resaltar Asistente de Ventas, Integraciones y Campanas. |
| 1:10-2:00 | Dentro del dashboard, las tabs organizan las preguntas de negocio. Estrategia da el panorama general y Embudo muestra donde se pierden las conversiones. Operacion y Rendimiento Humano miden la velocidad de respuesta y el trabajo del equipo. Seguimiento reune las tareas del dia. Tendencias y Calidad revisan la evolucion historica y el potencial de cada lead. Conversaciones guarda el detalle de cada chat, y Reportes exporta resultados. | Recorrer las nueve tabs; hacer clic en Embudo, Seguimiento y Reportes. |
| 2:00-3:00 | Antes de analizar, revisa dos filtros: canal y periodo. Si eliges Todos los canales, ves una lectura consolidada. Si eliges un canal especifico, los numeros cambian. Lo mismo pasa con el rango de fechas: no es lo mismo mirar esta semana que todo el mes. | Cambiar canal y fechas mostrando que los KPIs se recalculan. |
| 3:00-3:45 | El boton Actualizar solicita datos recientes. No cambia la definicion de las metricas, solo vuelve a pedir informacion disponible. Si los datos siguen vacios, revisa fecha, canal, integraciones y si ya existen leads reales. | Mostrar boton actualizar y badge de datos. |
| 3:45-4:40 | Cuando necesites compartir informacion, usa exportacion desde el modulo correspondiente. Antes de descargar, confirma que los filtros sean los correctos. Asi evitas enviar un reporte con un periodo incompleto o un canal aislado por error. | Mostrar menu de exportacion en tab disponible. |

**Dudas que cubre:** No encontrar una pantalla; comparar numeros con filtros distintos; exportar sin validar fechas; pensar que el boton actualizar cambia reglas de negocio.

**Nota para ajuste comercial:** Mantenerlo muy practico: 'asi evitas revisar informacion equivocada'.

### Video 3. Ruta general de la configuracion inicial

- **Seccion:** Onboarding
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y responsables de implementacion
- **Objetivo:** Explicar el camino desde pago aprobado hasta dashboard activo.
- **Descripcion:** Vision de punta a punta de la configuracion inicial, incluyendo espera de activacion por Simplia.
- **Pantalla o flujo:** Checkout aprobado, login, ruta /configuracion-inicial, wizard por etapas y pantalla de espera.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Este video explica la ruta completa de la configuracion inicial: que pasa despues del pago aprobado, que debe completar el cliente y cuando queda activo el dashboard. | Mostrar diagrama simple o pasos del wizard. |
| 0:25-1:05 | Primero, Simplia aprueba el pago inicial y se habilita el registro. Despues el usuario entra a la configuracion inicial. Un negocio trabaja con un proyecto principal, y ese proyecto contiene el contexto que usara la plataforma. | Mostrar entrada a /configuracion-inicial. |
| 1:05-1:55 | La configuracion inicial recopila fuentes, completa contexto, define objetivo operativo, agenda, campos del lead, estilo y genera la configuracion base del asistente. No se trata solo de llenar formularios: cada respuesta afecta como se interpretan leads y conversaciones. | Recorrer etapas del wizard. |
| 1:55-2:45 | En demo, el cliente completa correo y correos de notificación; Telegram y sitio web son opcionales. Meta Ads/CAPI y la clave de OpenAI no se muestran: Simplia carga Chatwoot y las claves temporales desde el portal interno. Si luego contrata, la app le exige reemplazar la clave temporal del bot por su propia clave y le muestra la guía antes de continuar. | Mostrar ConnectStep de demo y la pantalla obligatoria de OpenAI posterior al pago. |
| 2:45-3:30 | Cuando las integraciones estan completas, la plataforma avisa a Simplia. El cliente ve un estado de espera mientras el equipo conecta Chatwoot, valida webhooks y activa el dashboard. | Mostrar pantalla de espera. |
| 3:30-4:00 | La regla es simple: completa los pasos de la configuracion inicial, revisa los videos de integraciones y espera el correo de activacion. Si algo no avanza, contacta soporte indicando empresa, etapa y captura. | Cerrar en Centro de Ayuda / Soporte. |

**Dudas que cubre:** Esperar dashboard antes de completar integraciones; creer que Chatwoot se configura por cliente; confundir pago aprobado con activacion tecnica terminada.

**Nota para ajuste comercial:** Enfatizar tranquilidad: el cliente completa su parte y Simplia termina la activacion tecnica.

### Video 4. Fuentes y contexto del negocio

- **Seccion:** Onboarding
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia, marketing e implementacion
- **Objetivo:** Explicar como las fuentes publicas y respuestas internas construyen el contexto comercial.
- **Descripcion:** Guia para entender por que se piden sitio, redes y datos faltantes en la configuracion inicial.
- **Pantalla o flujo:** Etapas de fuentes, procesamiento, campos de contexto y faltantes.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | En este video veremos para que sirven las fuentes de la configuracion inicial y por que el contexto del negocio es una de las partes mas importantes de SimpliaLeads. | Mostrar etapa Fuentes. |
| 0:25-1:10 | Las fuentes publicas, como sitio web y redes disponibles, ayudan a obtener productos, servicios, tono, preguntas frecuentes y senales comerciales. No todas las redes permiten lectura automatica; si una plataforma bloquea acceso, el sistema lo marca y pide completar la informacion manualmente. | Mostrar URLs y estado de procesamiento. |
| 1:10-2:00 | Despues del analisis, el sistema propone campos de contexto. El objetivo no es aceptar todo sin revisar, sino validar que la informacion sea correcta: que vende el negocio, a quien atiende, que objeciones aparecen y que datos necesita para calificar. | Mostrar campos de contexto. |
| 2:00-2:55 | Si aparecen faltantes, responde con informacion concreta. Por ejemplo, no escribas 'vendemos varios servicios'; es mejor decir que servicio se ofrece, para que cliente ideal, en que zona y que criterio define un lead calificado. | Mostrar preguntas faltantes y ejemplo. |
| 2:55-3:45 | Este contexto luego alimenta la configuracion del asistente y ayuda a que el dashboard interprete conversaciones y calidad con mayor precision. Un contexto pobre produce dudas, respuestas genericas y mas trabajo de soporte. | Mostrar transicion hacia generacion. |
| 3:45-4:30 | Antes de continuar, revisa nombres, productos, zonas, horarios, sedes y FAQs candidatas. Si algo no representa al negocio, corrijelo en esta etapa; es mas rapido ajustar aqui que corregir despues de activar. | Cerrar con checklist visual. |

**Dudas que cubre:** Pegar URLs incorrectas; esperar scraping perfecto de redes bloqueadas; dejar respuestas genericas que luego afectan el bot.

**Nota para ajuste comercial:** Traducir tecnica a confianza: 'mientras mejor contexto, mejor interpretacion de leads'.

### Video 5. Objetivo, agenda, sedes y campos del lead

- **Seccion:** Onboarding
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia, operaciones y responsables comerciales
- **Objetivo:** Explicar las decisiones operativas que definen citas, reuniones y captura de datos.
- **Descripcion:** Video para configurar el objetivo del negocio y los datos que el asistente debe pedir al prospecto.
- **Pantalla o flujo:** Objetivo operativo, sedes, agenda, campos del lead y reglas de telefono.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:30 | Ahora vamos a revisar las decisiones operativas de la configuracion inicial: objetivo, agenda, sedes y campos del lead. Esta parte define que debe hacer el asistente cuando llega un prospecto. | Mostrar etapa Objetivo. |
| 0:30-1:15 | El objetivo puede orientarse a citas, reuniones u otro flujo comercial. Si el negocio atiende en una sede o necesita asignar ubicacion, se configura la parte de sedes. Si el cierre ocurre por reunion virtual, Google Calendar puede volverse necesario. | Mostrar objetivo y sedes. |
| 1:15-2:10 | La agenda define disponibilidad, horarios y reglas basicas. Aqui conviene ser concreto: dias de atencion, ventanas validas, duracion esperada y cualquier limitacion que el equipo realmente pueda cumplir. | Mostrar agenda. |
| 2:10-3:05 | Luego vienen los campos del lead: nombre, telefono, producto de interes, ciudad, presupuesto u otros datos. La recomendacion es pedir lo necesario para calificar sin convertir la conversacion en un formulario largo. | Mostrar campos del lead. |
| 3:05-3:45 | Una regla importante: si el lead viene de WhatsApp, normalmente ya existe numero. Por eso el sistema puede no volver a pedir telefono salvo que lo marques como estrictamente obligatorio por una razon comercial. | Mostrar regla por canal. |
| 3:45-4:35 | Antes de guardar, revisa que cada campo tenga un proposito: calificar, agendar, segmentar o dar seguimiento. Si un dato no se usa para tomar una decision, probablemente no debe ser obligatorio. | Cerrar con checklist de configuracion. |

**Dudas que cubre:** Elegir reuniones cuando son citas presenciales; pedir demasiados datos; marcar telefono obligatorio cuando viene de WhatsApp.

**Nota para ajuste comercial:** Enfatizar que menos friccion puede mejorar conversion si la data esencial queda cubierta.

### Video 6. Estilo del asistente y generacion

- **Seccion:** Onboarding
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia, marketing e implementacion
- **Objetivo:** Explicar como se define el tono del asistente y que significa generar la configuracion.
- **Descripcion:** Cubre estilo, emojis, voz comercial y la transicion a revision/conexion.
- **Pantalla o flujo:** Estilo, preferencias de comunicacion, generacion, estado listo para revision.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | En este video veremos como definir el estilo del asistente y que pasa cuando se genera la configuracion final de la configuracion inicial. | Mostrar etapa Estilo. |
| 0:25-1:10 | El estilo controla como habla el asistente: mas comercial, mas moderado, con o sin emojis y con una forma de responder alineada al negocio. La recomendacion es elegir un tono natural, claro y profesional. | Mostrar opciones de estilo. |
| 1:10-1:55 | No se trata de hacerlo sonar bonito solamente. El estilo afecta confianza, claridad y conversion. Un tono excesivamente informal puede restar seriedad; uno demasiado rigido puede bajar respuesta del prospecto. | Mostrar ejemplos de texto. |
| 1:55-2:40 | Cuando presionas generar, el sistema combina contexto, objetivo, agenda, campos del lead y estilo para preparar la configuracion base. Esto no significa que el dashboard ya este activo; aun falta revision e integraciones. | Mostrar generacion. |
| 2:40-3:20 | Si eres platform admin, puedes revisar elementos tecnicos antes de activar. Si eres cliente, avanzas a la conexion del dashboard y completas las integraciones disponibles. | Mostrar diferencia de roles si aplica. |
| 3:20-4:00 | Antes de generar, valida que el contexto represente al negocio. Despues de generar, completa Google, tu clave de OpenAI y los correos de notificacion; Meta Ads y Meta CAPI son opcionales. Si surge una duda, revisa la seccion Integraciones en Ayuda. | Cerrar con siguiente paso. |

**Dudas que cubre:** Usar un tono demasiado informal; dejar emojis sin criterio; creer que generar significa activar automaticamente.

**Nota para ajuste comercial:** Hablar de experiencia de cliente y consistencia de marca.

### Video 7. Integracion Meta Ads Insights

- **Seccion:** Integraciones
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia, marketing o responsable de pauta
- **Objetivo:** Explicar que datos pide Meta Ads Insights y para que se usan.
- **Descripcion:** Guia para guardar ID de cuenta publicitaria y token de larga duracion de Meta.
- **Pantalla o flujo:** Tarjeta Meta Ads Insights del ConnectStep y referencia al Administrador de Anuncios/Meta.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Este video explica la integracion opcional Meta Ads Insights. Sirve para que SimpliaLeads pueda leer informacion de campanas y relacionarla con el comportamiento comercial del dashboard; un negocio que no hace pauta en Meta puede omitirla sin que eso bloquee su activacion. | Mostrar tarjeta Meta Ads Insights, marcada Opcional. |
| 0:25-1:10 | La pantalla pide dos datos: el ID de la cuenta publicitaria y un token de larga duracion. El ID normalmente tiene formato act_ seguido de numeros. Es importante no confundirlo con el ID de pagina o de Business Manager. | Resaltar campos. |
| 1:10-2:00 | El token debe tener permisos suficientes y duracion adecuada. Si se usa un token temporal, la integracion puede funcionar al inicio y fallar despues. Por eso se solicita token de larga duracion. | Mostrar campo token en password. |
| 2:00-2:45 | Cuando guardas Meta Ads Insights, el sistema valida y conserva la configuracion en staging mientras Simplia termina la activacion de Chatwoot. El cliente no tiene que configurar Chatwoot para esto. | Mostrar guardar y estado configurado. |
| 2:45-3:25 | Este mismo token se reutiliza luego para Meta CAPI, por eso conviene guardar primero Meta Ads Insights y despues avanzar a CAPI. Si el token esta mal, la segunda integracion tambien puede quedar bloqueada. | Mostrar orden de acordeones. |
| 3:25-4:00 | Antes de contactar soporte, verifica que el ID tenga el formato correcto, que el token no tenga espacios copiados y que pertenezca a la cuenta publicitaria correcta. Puedes revocar el token si necesitas reemplazarlo, y si prefieres configurarla mas adelante, esta misma tarjeta vive en Integraciones, pestana Meta Ads y CAPI, una vez tu dashboard este activo. | Cerrar con checklist, boton de revocar token y referencia a Integraciones. |

**Dudas que cubre:** Usar un token corto; confundir cuenta publicitaria con pagina; olvidar el prefijo act_; pegar espacios; no saber como reemplazar un token expuesto.

**Nota para ajuste comercial:** No convertirlo en tutorial profundo de Meta Business; mantenerlo en lo que SimpliaLeads necesita.

### Video 8. Integracion Meta CAPI

- **Seccion:** Integraciones
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia, marketing o responsable de medicion
- **Objetivo:** Explicar la relacion entre Meta CAPI, eventos de conversion y configuracion previa de Meta Ads.
- **Descripcion:** Guia para ingresar Dataset ID y entender que eventos puede enviar la plataforma.
- **Pantalla o flujo:** Tarjeta Meta CAPI, Dataset ID, estados de guardado y ejemplos de citas/ventas.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Meta CAPI significa Meta Conversions API. Es una integracion opcional que en SimpliaLeads se usa para enviar eventos importantes, como citas o ventas, hacia Meta cuando la configuracion lo permite. | Mostrar tarjeta Meta CAPI, marcada Opcional. |
| 0:25-1:10 | Antes de guardar CAPI, Meta Ads Insights debe estar configurado porque ambos usan el token de Meta. Si el paso anterior no esta listo, esta tarjeta aparecera bloqueada o mostrara que debes guardar primero el token. | Mostrar dependencia. |
| 1:10-1:55 | El dato principal aqui es el Dataset ID. Este identificador viene desde Meta Events Manager. No es necesariamente el mismo ID de la cuenta publicitaria; debe corresponder al dataset donde quieres recibir eventos. | Resaltar campo Dataset ID. |
| 1:55-2:40 | El sistema completa automaticamente algunos valores, como la URL de origen del evento y el nombre del sistema, usando el sitio web y el nombre del proyecto. Por eso es importante que la configuracion inicial tenga sitio web registrado. | Mostrar event_source_url/system_name automaticos. |
| 2:40-3:20 | CAPI no sustituye la gestion comercial ni garantiza que una campana mejore sola. Su objetivo es mejorar trazabilidad de conversiones para que marketing tenga senales mas completas. | Mostrar ejemplo de cita/venta enviada. |
| 3:20-4:00 | Si algo falla, revisa tres puntos: Meta Ads guardado, Dataset ID correcto y sitio web disponible en fuentes. Ambas integraciones tambien se pueden guardar, editar o revocar mas adelante desde Integraciones, pestana Meta Ads y CAPI. Si todo parece correcto, contacta soporte con captura del error. | Cerrar con checklist y referencia a Integraciones. |

**Dudas que cubre:** Intentar guardar antes de Meta Ads; usar ID de pixel equivocado; no tener sitio web en fuentes; esperar que CAPI arregle campanas automaticamente.

**Nota para ajuste comercial:** Enfatizar medicion y atribucion, sin prometer resultados de performance automaticos.

### Video 9. Integracion Google Calendar

- **Seccion:** Integraciones
- **Estado:** Condicional
- **Duracion objetivo:** 4 min
- **Audiencia:** Negocios con objetivo de reuniones/Google Meet
- **Objetivo:** Explicar cuando aplica Google Calendar y como completar OAuth.
- **Descripcion:** Guia condicional para clientes cuyo flujo requiere reuniones y conexion con calendario.
- **Pantalla o flujo:** Tarjeta Google Calendar, redirect URL, Client ID, Client Secret y boton conectar.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Esta integración aplica para citas y para reuniones, pero no exactamente igual: en ambos casos debes habilitar Gmail API, porque el asistente envía los correos desde tu propia cuenta; Google Calendar API solo es necesaria si tu objetivo es reuniones. | Mostrar el requisito común (Gmail) y el condicional (Calendar). |
| 0:25-1:10 | La integracion permite conectar un calendario para gestionar disponibilidad y reuniones. La pantalla muestra una OAuth Redirect URL que debes copiar en tu configuracion de Google Cloud. | Mostrar redirect URL. |
| 1:10-2:00 | Despues se ingresan Client ID y Client Secret. Estos datos pertenecen al cliente OAuth de Google. Si los datos no coinciden con la redirect URL autorizada, la conexion puede fallar. | Mostrar campos Client ID/Secret. |
| 2:00-2:45 | Cuando guardas la credencial, falta un segundo paso: conectar con Google. Ese boton abre la autorizacion de Google para conceder permisos de calendario y correo. La conexion termina cuando vuelves a SimpliaLeads con estado conectado. | Mostrar boton conectar. |
| 2:45-3:25 | El sistema solicita permisos de calendario y correo porque el asistente envia correos y, en el flujo de reuniones, crea eventos desde la cuenta de Google del propio negocio. No se usa para configurar Chatwoot ni para acceder a informacion fuera del alcance de agenda y correo. | Mostrar permisos solicitados. |
| 3:25-4:00 | Si falla, revisa redirect URI, Client ID, Client Secret y que estes usando la cuenta de Google correcta. Luego contacta soporte con captura y el paso donde se detuvo. | Cerrar con troubleshooting. |

**Dudas que cubre:** Intentar configurar Calendar sin objetivo de reuniones; no pegar redirect URI; perder refresh token por no usar consentimiento offline.

**Nota para ajuste comercial:** Explicar solo lo que el cliente debe hacer; no profundizar en Google Cloud mas de lo necesario.

### Video 10. Como leer Estrategia

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia
- **Objetivo:** Explicar la salud comercial general y los KPIs principales.
- **Descripcion:** Lectura de leads, calificados, citas, ventas, conversion, ganancias y datos en cero.
- **Pantalla o flujo:** Tab Estrategia, resumen de negocio y tarjetas KPI.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | La seccion Estrategia responde una pregunta central: como esta funcionando mi negocio comercialmente en el periodo seleccionado. | Mostrar tab Estrategia. |
| 0:25-1:15 | Primero revisa filtros de fecha y canal. Los numeros de Estrategia dependen de esos filtros. Si miras julio completo veras una lectura distinta a los ultimos siete dias. | Mostrar filtros. |
| 1:15-2:05 | Total Leads muestra volumen de prospectos entrantes. Leads calificados o SQLs representan oportunidades que cumplen criterios comerciales. No son lo mismo: volumen alto sin calificacion puede indicar ruido o mala calidad. | Mostrar tarjetas de leads y SQLs. |
| 2:05-2:55 | Luego revisa citas, ventas y conversion. La conversion ayuda a entender si el volumen se transforma en avance real. Si hay muchos leads pero pocas citas, el problema puede estar en calidad, respuesta o proceso. | Mostrar conversion a cita/venta. |
| 2:55-3:35 | Ganancias o montos ayudan a conectar actividad con resultado economico. Si la data no esta completa, interpreta esta metrica como referencia operativa, no como contabilidad final. | Mostrar tarjeta de ventas/ganancias si existe. |
| 3:35-4:30 | Si ves datos en cero, revisa primero fecha, canal, integracion y si existen leads en esa etapa. Solo despues de validar esos puntos conviene pedir soporte. | Cerrar con checklist de datos en cero. |

**Dudas que cubre:** Comparar periodos distintos; interpretar cero como error; confundir lead total con SQL.

**Nota para ajuste comercial:** Usar preguntas ejecutivas: 'que esta pasando con mi negocio este mes?'.

### Video 11. Como leer Embudo

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia y marketing
- **Objetivo:** Ensenar a detectar donde se pierden oportunidades.
- **Descripcion:** Lectura de etapas, tasas de conversion, cuellos de botella y perdida por etapa.
- **Pantalla o flujo:** Tab Embudo y componentes de funnel.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | El Embudo responde: en que etapa se estan quedando mis leads y donde se pierden oportunidades. | Mostrar tab Embudo. |
| 0:25-1:10 | Igual que en Estrategia, empieza por fecha y canal. Un embudo por todos los canales muestra panorama general; un embudo por canal ayuda a detectar si una fuente trae mejor calidad. | Mostrar filtros por canal. |
| 1:10-2:00 | Lee el embudo por etapas: entrada, calificacion, cita, venta o las etapas configuradas. La caida entre etapas indica donde se esta perdiendo volumen. | Mostrar funnel visual. |
| 2:00-2:45 | Si hay muchos leads al inicio y pocos calificados, revisa segmentacion y calidad. Si hay calificados pero pocas citas, revisa respuesta, agenda o seguimiento humano. | Mostrar ejemplo de caidas. |
| 2:45-3:30 | Un embudo vacio puede significar que no hay datos en el periodo, que el canal seleccionado no tiene leads o que las integraciones aun no entregan informacion historica suficiente. | Mostrar estado vacio o filtros. |
| 3:30-4:30 | La accion esperada de Gerencia es escoger un cuello de botella y asignar una mejora concreta: cambiar pauta, ajustar criterios, capacitar al equipo o revisar seguimiento. | Cerrar con plan de accion. |

**Dudas que cubre:** Esperar embudo lleno con pocos datos; comparar campanas sin volumen; asumir que toda perdida es culpa del equipo.

**Nota para ajuste comercial:** Traducir a decision: donde invertir, donde mejorar respuesta, donde capacitar.

### Video 12. Como usar Operacion

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia y responsables operativos
- **Objetivo:** Controlar velocidad de respuesta, responsables y salud operativa.
- **Descripcion:** Explica tiempos de respuesta, leads sin respuesta, asignaciones y desempeno operativo.
- **Pantalla o flujo:** Tab Operacion y componentes de eficiencia.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Operacion responde una pregunta diaria: mi equipo esta respondiendo y gestionando bien los leads? | Mostrar tab Operacion. |
| 0:25-1:10 | El primer indicador a revisar es tiempo de respuesta. Una respuesta lenta puede reducir conversion, especialmente en canales donde el prospecto espera atencion inmediata. | Mostrar gauge o KPI de respuesta. |
| 1:10-1:55 | Luego mira leads sin respuesta. Estos casos deben revisarse rapido porque pueden representar oportunidades perdidas o conversaciones que necesitan intervencion humana. | Mostrar lista o KPI de leads sin respuesta. |
| 1:55-2:40 | Tambien revisa responsables y asignacion. Si un responsable concentra demasiados leads, la demora puede ser problema de carga, no de actitud individual. | Mostrar responsables/desempeno. |
| 2:40-3:25 | Interpreta los datos con contexto: horario, volumen, canal y tipo de lead. No es lo mismo un lead entrante fuera de horario que un lead ignorado durante el dia laboral. | Mostrar filtros/periodo. |
| 3:25-4:30 | La accion esperada es clara: reasignar, priorizar, contactar leads pendientes y revisar con el equipo los casos de demora. Si detectas error de datos, levanta soporte con modulo, periodo y captura. | Cerrar con accion operativa. |

**Dudas que cubre:** Ver operacion como reporte historico solamente; no actuar sobre leads sin respuesta; interpretar tiempos sin contexto de horario.

**Nota para ajuste comercial:** Enfatizar que es una pantalla para corregir operacion, no solo mirar numeros.

### Video 13. Como usar Seguimiento

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 5 min
- **Audiencia:** Operacion, ventas y gerencia
- **Objetivo:** Explicar la cola diaria y las acciones humanas esperadas.
- **Descripcion:** Cubre cola de trabajo, prioridades, estados, citas, seguimiento humano y venta manual.
- **Pantalla o flujo:** Tab Seguimiento, cola de leads, filtros, cambios de estado y venta manual.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Seguimiento es la pantalla mas operativa del dashboard. Responde: que leads necesitan accion humana hoy? | Mostrar tab Seguimiento. |
| 0:25-1:05 | La cola diaria ordena leads que requieren revision, contacto, cambio de estado o seguimiento. No es solo un reporte; es una lista de trabajo. | Mostrar cola de leads. |
| 1:05-1:55 | Antes de actuar, usa filtros de prioridad, estado, canal o responsable. Esto permite concentrarse en los leads mas urgentes o en los que pertenecen a un asesor especifico. | Mostrar filtros de cola. |
| 1:55-2:45 | Para cada lead, revisa el contexto antes de cambiar estado. Si existe historial de mensajes, primero valida que paso en la conversacion. Cambiar estados sin contexto puede contaminar el dashboard. | Abrir detalle/historial si disponible. |
| 2:45-3:35 | Cuando un lead avanza, registra la accion correcta: seguimiento humano, cita, venta manual u otro estado configurado. Cada cambio alimenta metricas de operacion, rendimiento y conversion. | Mostrar cambio de estado y venta manual. |
| 3:35-4:25 | Si una accion dispara Meta CAPI, la plataforma puede enviar eventos como cita o venta a Meta cuando la configuracion este lista. Si CAPI falla, el cambio se guarda, pero se reporta el fallo para revisar medicion. | Mostrar mensaje o referencia CAPI. |
| 4:25-5:00 | La recomendacion es revisar Seguimiento todos los dias. Gerencia puede usarlo para detectar carga, prioridades y oportunidades que no deben quedar sin accion. | Cerrar con rutina diaria. |

**Dudas que cubre:** Usar seguimiento como lista pasiva; cambiar estados sin revisar conversacion; registrar venta sin evidencia.

**Nota para ajuste comercial:** Convertirlo en rutina: 'esta es la lista de trabajo del dia'.

### Video 14. Como revisar Conversaciones

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Operacion, ventas, gerencia y soporte
- **Objetivo:** Auditar historial y contexto de leads.
- **Descripcion:** Explica busqueda, listado, canal, estado, producto, URL y auditoria.
- **Pantalla o flujo:** Tab Conversaciones, listado, filtros, busqueda e historial.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Conversaciones sirve para auditar que paso con un lead. Responde: cual es el historial y contexto antes de tomar una decision? | Mostrar tab Conversaciones. |
| 0:25-1:10 | Puedes buscar por nombre, telefono, identificador u otros datos disponibles. Si no encuentras un lead, prueba con otra referencia o cambia filtros de fecha y canal. | Mostrar busqueda. |
| 1:10-1:55 | En el listado revisa canal, estado, producto o informacion disponible. Esto ayuda a entender de donde vino el lead y que tipo de interaccion tuvo. | Mostrar columnas/metadata. |
| 1:55-2:45 | Al abrir una conversacion, lee el historial antes de actualizar seguimiento o reportar un problema. La conversacion puede explicar por que un lead no avanzo o por que se descalifico. | Abrir historial. |
| 2:45-3:30 | Conversaciones no reemplaza el soporte interno. Si detectas un error tecnico o dato incorrecto, usa soporte indicando el modulo, lead, periodo y captura. La conversacion es evidencia para revisar. | Mostrar ejemplo de dato para soporte. |
| 3:30-4:30 | La rutina recomendada es usar Conversaciones para auditorias puntuales: reclamos, ventas, citas, leads de alto valor o dudas del equipo comercial. | Cerrar con casos de uso. |

**Dudas que cubre:** Tomar decisiones sin leer historial; buscar solo por nombre exacto; confundir conversacion con ticket de soporte.

**Nota para ajuste comercial:** Enfatizar control y transparencia del historial comercial.

### Video 15. Como leer Rendimiento Humano

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y lideres comerciales
- **Objetivo:** Medir intervencion humana, citas, ventas y conversion por equipo.
- **Descripcion:** Explica como evaluar desempeno humano sin aislarlo del volumen y calidad de leads.
- **Pantalla o flujo:** Tab Rendimiento Humano y KPIs de citas/ventas/asesores.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Rendimiento Humano responde: que tan bien convierte mi equipo cuando hay intervencion humana? | Mostrar tab Rendimiento Humano. |
| 0:25-1:10 | Revisa citas, ventas, total vendido, ticket promedio y conversion. Estas metricas muestran resultado, pero deben leerse junto con volumen y calidad de leads. | Mostrar KPIs. |
| 1:10-1:55 | Si comparas responsables, valida que tengan cargas similares. Un asesor con mas leads frios puede convertir menos aunque este trabajando correctamente. | Mostrar comparacion por responsable. |
| 1:55-2:40 | El ticket promedio ayuda a diferenciar cantidad de ventas de valor vendido. A veces menos ventas con mayor ticket pueden ser mejor resultado comercial. | Mostrar ticket promedio/ventas. |
| 2:40-3:25 | Usa esta pantalla semanalmente para detectar necesidad de capacitacion, reasignacion o cambios de proceso. No la uses sola para evaluar desempeno individual sin revisar Conversaciones y Seguimiento. | Mostrar enlaces conceptuales a otras tabs. |
| 3:25-4:00 | La accion esperada es escoger una mejora: mejores guiones, mayor velocidad, reasignacion de leads o revision de canales que traen baja calidad. | Cerrar con accion gerencial. |

**Dudas que cubre:** Comparar asesores con cargas distintas; juzgar conversion sin canal/calidad; mirar total vendido sin ticket promedio.

**Nota para ajuste comercial:** Cuidar tono: no es una pantalla para culpar, es para gestionar capacidad y mejora.

### Video 16. Como leer Tendencias y Calidad

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 5 min
- **Audiencia:** Gerencia y marketing
- **Objetivo:** Analizar patrones por canal, campana, tiempo y calidad de leads.
- **Descripcion:** Une Tendencias y Calidad para una lectura compacta de patrones, scoring y calidad.
- **Pantalla o flujo:** Tabs Tendencias y Calidad, graficos de canal/campana/scoring.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Tendencias y Calidad responden dos preguntas conectadas: de donde vienen los mejores leads y que patrones se repiten en el tiempo? | Mostrar tabs Tendencias y Calidad. |
| 0:25-1:10 | En Tendencias revisa canales, campanas y picos de ingreso. El objetivo es detectar si el volumen sube o baja por fuente, periodo o accion comercial. | Mostrar graficos de tendencia/canal. |
| 1:10-1:55 | No confundas volumen con calidad. Un canal puede traer muchos leads, pero pocos calificados. Por eso se complementa con Calidad o Scoring. | Cambiar a Calidad. |
| 1:55-2:45 | Calidad muestra como se distribuyen los leads segun criterios configurados. Sirve para priorizar seguimiento, revisar campanas y detectar entradas que no cumplen perfil comercial. | Mostrar scoring/distribucion. |
| 2:45-3:35 | Si una campana trae leads de bajo score, no significa apagarla automaticamente. Primero revisa mensaje, segmentacion, formulario, oferta y respuesta comercial. | Mostrar ejemplo por campana. |
| 3:35-4:25 | La lectura correcta combina tres cosas: canal, calidad y conversion. Si un canal trae menos volumen pero convierte mejor, puede merecer mas atencion que uno mas grande y menos calificado. | Mostrar comparativa conceptual. |
| 4:25-5:00 | La accion esperada es llevar hallazgos a marketing y ventas: ajustar campanas, mejorar preguntas de calificacion o priorizar leads con mayor probabilidad de cierre. | Cerrar con plan de accion. |

**Dudas que cubre:** Tomar decisiones con pocos datos; confundir volumen con calidad; asumir que un canal malo siempre debe apagarse.

**Nota para ajuste comercial:** Enfocar en decisiones de marketing y proceso, no en terminologia tecnica de scoring.

### Video 17. Como descargar y usar Reportes

- **Seccion:** Dashboard
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia, marketing y operaciones
- **Objetivo:** Explicar exportaciones, reportes gerenciales, reportes de calidad y reportes programados.
- **Descripcion:** Guia para usar Reportes sin perder contexto de filtros y periodo.
- **Pantalla o flujo:** Tab Reportes, exportaciones, perfiles de reporte y programacion.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Reportes ayuda a convertir la informacion del dashboard en archivos y analisis compartibles para Gerencia, marketing u operacion. | Mostrar tab Reportes. |
| 0:25-1:10 | Antes de generar o descargar, confirma filtros: periodo, canal y modulo. El reporte refleja lo que estas mirando o el perfil configurado, por eso el contexto importa. | Mostrar filtros. |
| 1:10-1:55 | Los reportes manuales permiten exportar informacion para revision puntual. Utilizalos cuando necesitas enviar evidencia, analizar fuera de la plataforma o compartir con un equipo. | Mostrar exportacion. |
| 1:55-2:45 | Los perfiles criticos, como operaciones diarias o calidad de marketing, organizan la informacion para un objetivo. No todos los roles ven los mismos perfiles, porque algunos reportes son mas sensibles. | Mostrar perfiles/roles. |
| 2:45-3:35 | Si hay reportes con IA, la calidad depende del contexto de empresa y de la data disponible. Si faltan columnas o datos, el reporte debe indicarlo en vez de inventar informacion. | Mostrar configuracion/contexto si disponible. |
| 3:35-4:25 | Para reportes programados, revisa frecuencia, destinatarios y objetivo. Evita enviar reportes automaticos a correos que no necesitan esa informacion. | Mostrar tabla de programados. |
| 4:25-4:50 | La recomendacion es usar reportes para cierre semanal o mensual, siempre con periodo validado y una decision esperada. | Cerrar con uso recomendado. |

**Dudas que cubre:** Descargar sin revisar periodo; enviar reporte equivocado al perfil; esperar analisis de IA sin contexto de empresa.

**Nota para ajuste comercial:** Resaltar que los reportes ayudan a tomar decisiones en menos tiempo.

### Video 18. Plan, consumo, facturacion y pagos

- **Seccion:** Facturacion
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min 50 seg
- **Audiencia:** Propietarios, administradores y responsable administrativo del negocio
- **Objetivo:** Que el cliente comprenda que incluye su plan, cuanto ha consumido, cuando se generan excedentes, cuanto podria pagar y como completar el pago sin sorpresas.
- **Descripcion:** Recorrido completo por Ajustes → Facturación: plan contratado, consumo de SQLs y WhatsApp, evidencia por lead, proximo cobro, datos fiscales, facturas descargables y periodos. Guion aprobado por jefatura (`Video_18_Plan_Consumo_Facturacion_Pagos_SimpliaLeads`, 29 de julio de 2026); actualizado el 7 de septiembre de 2026 tras verificar la pantalla real: Facturación ya no es una ruta de primer nivel, vive dentro del hub `/ajustes` con submenu propio (Cuenta, Actividad, Notificaciones, Facturación, Equipo), y desde el 25 de agosto de 2026 existe un desglose de evidencia por lead y desde el 6 de agosto de 2026 una seccion de Facturas descargables que el guion anterior no mencionaba.
- **Pantalla o flujo:** Ruta `/ajustes/facturacion` dentro del hub de Ajustes: tarjeta de plan, consumo de SQLs y WhatsApp, detalle de SQLs calificados (evidencia por lead), proximo pago, datos de facturacion, Facturas (comprobante/factura descargable) y Pagos e historial con carga de comprobante.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | En este video veremos como revisar tu plan contratado, controlar el consumo de SQLs y WhatsApp, anticipar posibles sobrecargos, descargar tus facturas y enviar un comprobante de transferencia. | Abrir Ajustes en el menu lateral, entrar a Facturación y mostrar la vista general. |
| 0:25-1:00 | En la parte superior encontraras el resumen de tu suscripcion: nombre del plan, valor mensual base, periodo de facturacion y recursos incluidos. El valor base se cobra al comienzo de cada periodo; los consumos adicionales, si existen, se calculan y cobran al finalizar ese periodo. | Resaltar nombre del plan, valor base, inicio y cierre del ciclo. |
| 1:00-1:45 | La primera seccion de consumo corresponde a los SQLs: un lead que cumple los criterios comerciales de calificacion definidos para tu empresa. Revisa cuantos incluye tu plan, cuantos has utilizado y cuantos permanecen disponibles. Al superar la cantidad incluida, cada SQL adicional se calcula segun la tarifa de tu plan; el consumo se reinicia en cada ciclo. Si quieres saber exactamente por que lead te cobraron, abre Detalle de SQLs calificados: ahi ves fecha, hora y motivo de cada uno. | Mostrar SQLs incluidos/utilizados/disponibles y abrir Detalle de SQLs calificados. |
| 1:45-2:15 | Tambien puedes revisar el consumo de WhatsApp: cantidad incluida, consumo acumulado y uso adicional. WhatsApp no es ilimitado; si superas la bolsa mensual incluida, el excedente se calcula segun la tarifa vigente de tu plan. | Mostrar mensajes incluidos, consumidos, disponibles y excedentes. |
| 2:15-2:45 | SimpliaLeads te muestra alertas cuando te acercas al limite de SQLs o WhatsApp incluido, y una estimacion del consumo adicional acumulado. Este valor es referencial mientras el periodo continua y se confirma al cerrar el ciclo. | Mostrar alertas de consumo y estimacion de excedentes. |
| 2:45-3:10 | En Proximo pago encontraras la fecha de cobro, el valor base y una estimacion de los consumos adicionales generados hasta ese momento. El valor final puede cambiar si sigues utilizando SQLs o WhatsApp antes del cierre del periodo. | Mostrar proxima fecha, valor base, extras estimados y total estimado. |
| 3:10-3:35 | En Datos de facturacion puedes revisar tu numero de identificacion de negocio (documento y pais configurable, no solo RUC), razon social, direccion fiscal, telefono y correo de facturacion. Los cambios aplican solo a documentos futuros; nunca a los ya emitidos. | Recorrer los campos fiscales y el aviso de "documentos futuros". |
| 3:35-4:10 | En Facturas encuentras un comprobante descargable por cada periodo, con su desglose de lineas. Se llama Comprobante de cobro hasta que Simplia registra el numero de factura del SRI o del organismo fiscal de tu pais; desde ese momento se llama Factura, sin que cambie el documento. | Mostrar la seccion Facturas y descargar un comprobante en PDF. |
| 4:10-4:35 | En Pagos e historial puedes consultar cada periodo, su valor y estado. Cuando un periodo este pendiente, selecciona Pagar por transferencia, verifica los datos bancarios y adjunta una imagen o PDF legible del comprobante. Despues del envio, el estado cambia a Comprobante en revision y no necesitas volver a cargarlo. | Mostrar Pagos e historial y simular la carga de un comprobante. |
| 4:35-4:50 | Si tienes dudas sobre un SQL contabilizado, un consumo de WhatsApp, un sobrecargo o un comprobante, entra a Contactarnos: puedes escribir por WhatsApp al grupo de tu empresa o enviar una solicitud que despues podras seguir en Mis solicitudes. | Mostrar Contactarnos con las dos opciones de contacto. |

**Dudas que cubre:** Confundir el total estimado con el valor final; no saber por que aparece un excedente; no encontrar la evidencia de un SQL cobrado; no encontrar donde descargar una factura o revisar un comprobante ya enviado; pensar que un cambio de numero de identificacion modifica documentos ya emitidos.

**Nota para ajuste comercial:** No grabar hasta validar en el ambiente de demostracion que el total proyectado coincide exactamente con el desglose, y que los montos mostrados en pantalla sean coherentes entre si.

### Video 19. Equipo, permisos y ajustes

- **Seccion:** Equipo, Ajustes y Asistente de Ventas
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Company owner, company admin y gerencia
- **Objetivo:** Explicar invitaciones, roles, Ajustes y el módulo Asistente de Ventas.
- **Descripcion:** Guion para `/ajustes/equipo`, las subrutas de Ajustes y el Asistente de Ventas.
- **Pantalla o flujo:** Ajustes → Equipo/Cuenta/Notificaciones y Asistente de Ventas.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Este video cubre Ajustes y Asistente de Ventas. Ajustes concentra cuenta, notificaciones, plan, facturacion y equipo; Asistente de Ventas controla cuándo y cómo responde el asistente. | Mostrar sidebar y navegación interna de Ajustes. |
| 0:25-1:10 | Desde Ajustes → Equipo, un administrador puede invitar usuarios por correo y asignar rol. No todos los usuarios necesitan acceso completo; el rol debe corresponder al trabajo real de la persona. | Mostrar /ajustes/equipo. |
| 1:10-1:50 | Roles como administrador de proyecto, marketing, operador o solo lectura limitan que tabs puede ver cada usuario. Esto protege informacion y evita que personas operativas entren a configuraciones que no necesitan. | Mostrar tabla simple de roles. |
| 1:50-2:20 | Propietario y administrador tienen mas visibilidad, incluida facturacion y equipo. Deben usarse para responsables reales, no como rol por defecto. Administrador de plataforma corresponde a Simplia, no al cliente. | Resaltar roles admin. |
| 2:20-2:55 | Ajustes se organiza en un solo lugar con su propio menu: Cuenta permite cambiar el nombre del negocio y la contraseña; Actividad muestra el historial de acciones de tu negocio, quien configuro que y cuando; Notificaciones define los correos de avisos; según el estado también aparecen Facturación y Equipo. | Recorrer el menu de Ajustes, deteniendose en Actividad. |
| 2:55-3:35 | Asistente de Ventas es un módulo aparte, fuera de Ajustes, para FAQs, plantillas, tono, sedes, horarios y disponibilidad. | Abrir Asistente de Ventas. |
| 3:35-4:10 | Cada cambio del asistente crea una nueva versión que primero se revisa y luego se publica. Si no funciona como esperabas, puedes volver a una anterior. El objetivo —citas o reuniones— se definió durante la configuración inicial y no cambia aquí. | Mostrar publicar versión e historial. |

**Dudas que cubre:** Invitar usuarios con rol incorrecto; dar permisos de admin por comodidad; no saber donde revisar quien cambio que en la cuenta; editar el asistente sin revisar el cambio antes de publicar.

**Nota para ajuste comercial:** Enfatizar seguridad y control: cada usuario con el permiso que necesita y cada cambio del asistente publicado a propósito.

### Video 20. Soporte y problemas comunes

- **Seccion:** Soporte
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Todos los usuarios
- **Objetivo:** Explicar como usar Videos guia, Preguntas FAQ, WhatsApp y el formulario de Contactarnos antes de escalar una duda, y como dar seguimiento en Mis solicitudes.
- **Descripcion:** Guia para encontrar ayuda, elegir el canal correcto y dar seguimiento a una solicitud ya enviada.
- **Pantalla o flujo:** Centro de Ayuda con sus tres pestanas, categorias, boton de WhatsApp, formulario de Contactarnos, confirmacion con codigo de seguimiento y Mis solicitudes.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | En este video veremos como pedir soporte correctamente, elegir el canal adecuado y dar seguimiento a una solicitud ya enviada. | Mostrar Centro de Ayuda. |
| 0:25-1:00 | El primer paso es revisar Videos guia y Preguntas FAQ. Muchas consultas sobre filtros, datos en cero, reportes o conceptos comerciales se resuelven con un recorrido corto o una respuesta directa. | Abrir Videos guia y Preguntas FAQ. |
| 1:00-1:40 | Si necesitas hablar directamente con el equipo, usa el boton de WhatsApp en Contactarnos: te conecta con el grupo de tu empresa. Cualquier caso que reportes ahi tambien queda registrado como solicitud, con su propio codigo. | Mostrar el boton de WhatsApp. |
| 1:40-2:30 | Si prefieres el formulario, selecciona el modulo, la urgencia, describe que intentabas hacer, que ocurrio y desde cuando, y adjunta una captura si ayuda a explicar el problema. | Mostrar los campos del formulario, incluida la opcion de adjuntar. |
| 2:30-3:05 | Usa urgencia critica solo cuando el problema impide continuar una operacion importante. Para dudas generales, selecciona urgencia media o baja. | Mostrar selector de urgencia. |
| 3:05-3:35 | Al enviar, veras una confirmacion con un codigo de seguimiento. Ese mismo caso queda disponible en Mis solicitudes, donde puedes ver su estado, leer la respuesta del equipo y responder si hace falta mas informacion. | Mostrar la confirmacion y abrir Mis solicitudes. |
| 3:35-4:00 | Si el equipo marca tu caso como resuelto y la duda continua, puedes reabrirlo respondiendo desde el mismo hilo, sin crear una solicitud nueva. | Mostrar el boton de responder/reabrir en un caso resuelto. |

**Dudas que cubre:** Enviar 'no funciona' sin modulo ni contexto; elegir una urgencia incorrecta; no saber que un caso reportado por WhatsApp tambien queda registrado; no encontrar donde ver la respuesta a una solicitud ya enviada.

**Nota para ajuste comercial:** Mantener tono cercano: soporte ayuda mejor cuando llega informacion completa, y el cliente nunca pierde de vista su caso.

### Video 21. Campanas de seguimiento automatico

- **Seccion:** Campanas
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y administradores de negocio
- **Objetivo:** Explicar como funciona el seguimiento automatico a leads que dejan de responder.
- **Descripcion:** Cubre a que leads les escribe la campana segun en que quedo la conversacion, los recordatorios configurables, el paso a seguimiento humano y el costo de WhatsApp. Actualizado el 7 de septiembre de 2026: el selector "¿A que leads?" no existia cuando se aprobo la version anterior de este guion.
- **Pantalla o flujo:** Tab Campanas, pestana Seguimiento automatico: interruptor general, selector "¿A que leads?", formulario de recordatorios y tabla de historial.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Campanas responde una pregunta que normalmente exige seguimiento manual: que hacemos cuando un lead deja de contestar? | Mostrar tab Campanas. |
| 0:25-1:00 | Antes de nada, decides a que leads les escribe la campana segun en que quedo la conversacion: recien llegados, preguntando, interesados, no interesados, ya agendaron o pidieron hablar con una persona. Solo se escribe a los que marques, y en cuanto un lead pasa a seguimiento humano, sale de la campana automaticamente. | Mostrar el selector "¿A que leads?" con sus seis opciones. |
| 1:00-1:35 | El seguimiento automatico envia hasta dos recordatorios configurables, y si el lead sigue sin responder, la conversacion pasa a seguimiento humano para que el equipo la retome directamente. El reloj corre desde el ultimo mensaje del lead, nunca desde el mensaje del asistente. | Mostrar formulario con los dos recordatorios y el paso a humano. |
| 1:35-2:10 | Puedes ajustar cada tiempo segun tu operacion: un negocio de reuniones puede necesitar un recordatorio mas rapido que uno de citas presenciales. El paso final a seguimiento humano tiene un tope maximo para respetar la ventana de veinticuatro horas de WhatsApp. | Mostrar los campos de tiempo y su limite. |
| 2:10-2:45 | Activar la campana no aplica retroactivamente: solo toma conversaciones con actividad despues del momento en que la activaste. Las conversaciones antiguas no se ven afectadas de golpe. | Mostrar el momento de activacion. |
| 2:45-3:15 | Los mensajes de campana por WhatsApp se facturan igual que cualquier mensaje saliente del asistente. El formulario te lo recuerda antes de guardar. | Mostrar el aviso de consumo. |
| 3:15-3:45 | En el historial puedes ver el estado de cada paso: enviado, omitido o en curso. Si una conversacion se elimina en Chatwoot, sale de la campana automaticamente sin generar un envio. | Mostrar tabla de historial con estados. |

**Dudas que cubre:** No saber por que un lead nunca recibe recordatorios (no esta marcado en "¿A que leads?"); pensar que la campana escribe con el negocio; esperar que aplique a conversaciones viejas al activarla; no saber que un recordatorio por WhatsApp se factura.

**Nota para ajuste comercial:** Enfatizar que ningun lead se queda sin seguimiento por descuido humano.

### Video 22. Canales de conversacion en Integraciones

- **Seccion:** Integraciones
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4-5 min
- **Audiencia:** Gerencia y administradores de negocio
- **Objetivo:** Explicar los seis canales disponibles, cuales conecta el propio negocio y cuales pide Simplia.
- **Descripcion:** Cubre WhatsApp, Telegram y Sitio web como autoservicio, y Facebook, Instagram y TikTok como asistidos por Simplia.
- **Pantalla o flujo:** Tab Integraciones, pestana Canales, tarjetas de canal y estado de salud.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Integraciones, pestana Canales, muestra por donde puede conversar tu asistente con tus leads. | Mostrar tab Integraciones, pestana Canales. |
| 0:25-1:15 | Tres canales son de autoservicio: WhatsApp, Telegram y tu sitio web. Puedes conectarlos tu mismo desde esta pantalla, sin esperar a Simplia. | Mostrar tarjetas de WhatsApp, Telegram y Sitio web. |
| 1:15-2:05 | Los otros tres, Facebook, Instagram y TikTok, requieren que Simplia los conecte por ti: son integraciones que dependen de una autorizacion controlada por Meta y TikTok y no se pueden habilitar desde aqui. Si los necesitas, se solicitan como un caso de soporte y quedan visibles aqui apenas Simplia los active. | Mostrar tarjetas de Facebook, Instagram y TikTok con el boton de solicitud. |
| 2:05-2:50 | Cada canal muestra un estado de salud: si el proveedor esta funcionando, si la conexion sigue vigente y si hay actividad reciente. Sin suficiente evidencia, el estado dice Sin verificar en vez de asumir que todo esta bien. | Mostrar los indicadores de estado por canal. |
| 2:50-3:35 | Si una credencial vence, puedes reconectar el canal sin perder el historial de conversaciones; la reconexion nunca borra mensajes anteriores. | Mostrar el boton de reconectar. |
| 3:35-4:15 | Recuerda: esta pantalla es distinta de Meta Ads y CAPI, que es la otra pestana de Integraciones. Aqui configuras por donde te escriben tus leads; alla configuras publicidad y medicion de conversiones. | Mostrar ambas pestanas para diferenciarlas. |

**Dudas que cubre:** Esperar poder conectar Facebook o Instagram sin pasar por soporte; confundir Canales con Meta Ads y CAPI; pensar que reconectar borra el historial.

**Nota para ajuste comercial:** Explicar la diferencia autoservicio/asistido sin entrar en detalles tecnicos de por que Meta lo exige.

### Video 23. Asistente de Ventas: disponibilidad y configuracion

- **Seccion:** Asistente de Ventas
- **Estado:** Grabable ahora
- **Duracion objetivo:** 5 min
- **Audiencia:** Gerencia y administradores de negocio
- **Objetivo:** Diferenciar el interruptor de disponibilidad del ciclo de publicacion de contenido del asistente.
- **Descripcion:** Cubre encendido/apagado, horario de atencion, los modulos de configuracion y el ciclo publicar/revertir.
- **Pantalla o flujo:** Ruta /asistente-de-ventas, pestanas Disponibilidad del asistente y Configuracion del asistente.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Asistente de Ventas tiene dos pestanas que resuelven preguntas distintas: si el asistente esta respondiendo ahora mismo, y que dice cuando responde. | Mostrar las dos pestanas. |
| 0:25-1:10 | Disponibilidad del asistente es el interruptor general y el horario de atencion por dia de la semana. Los cambios aqui aplican de inmediato, sin publicar nada. Puedes apagar el asistente por completo o cerrar un solo dia sin tocar el resto. | Mostrar el interruptor y el horario por dia. |
| 1:10-2:00 | Configuracion del asistente es distinta: agrupa los modulos que arman lo que dice tu asistente, como su comportamiento, preguntas frecuentes, plantillas de mensajes, filtros de calificacion, datos que pide al lead, sedes, agenda y restricciones. | Recorrer los modulos disponibles. |
| 2:00-2:45 | Un cambio en cualquier modulo queda como borrador. No afecta ninguna conversacion real hasta que lo publiques, y antes de publicar puedes ver exactamente que cambio respecto a la version actual. | Mostrar el borrador pendiente y la vista de cambios. |
| 2:45-3:30 | El objetivo comercial, citas o reuniones, se definio en la configuracion inicial y no se puede cambiar desde aqui: cambiarlo implicaria rehacer buena parte del comportamiento del asistente. | Mostrar el objetivo como dato fijo. |
| 3:30-4:15 | Si publicas una version y algo no funciona como esperabas, puedes volver a una version anterior desde el historial. Revertir no borra el historial; solo vuelve a dejar activa la version anterior. | Mostrar historial y boton de revertir. |
| 4:15-4:45 | En prueba gratuita, Configuracion del asistente esta bloqueada para edicion; Disponibilidad del asistente sigue abierta porque es un control operativo basico, no una personalizacion. | Mostrar el bloqueo en cuenta de prueba si aplica. |

**Dudas que cubre:** Publicar un cambio sin revisar el diff; confundir apagar el asistente con archivar una version; intentar cambiar el objetivo comercial desde aqui.

**Nota para ajuste comercial:** Insistir en control: nada le llega al cliente real hasta que decides publicarlo.

### Video 24. Catalogo de productos y busqueda inteligente

- **Seccion:** Asistente de Ventas
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y administradores de negocio
- **Objetivo:** Explicar para que sirve cargar un catalogo de productos o servicios.
- **Descripcion:** Cubre la carga del catalogo, que ve el asistente en cada conversacion y como se usa para filtrar leads.
- **Pantalla o flujo:** Pestana Productos dentro de Configuracion del asistente, fichas de producto y seccion Documentos.
- **Nota de precision (7 de septiembre de 2026):** verificado contra la pantalla real: la pestana se llama "Productos", no "Catalogo" (el nombre del video es la etiqueta comercial del concepto, no el nombre exacto de la pestana). Ademas de las fichas escritas a mano existe una seccion Documentos que el guion anterior no mencionaba: sube catalogos, listas de precios o fichas tecnicas (PDF/DOCX/XLSX/CSV/TXT/MD) y el asistente los consulta por busqueda cuando el lead pregunta algo que las fichas no cubren en detalle.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Si tu negocio vende varios productos o servicios, la pestaña Productos, dentro de Configuración del asistente, le enseña al asistente qué ofreces y a qué precio. | Mostrar la pestaña Productos. |
| 0:25-1:10 | Cada ficha lleva nombre, tipo, categoría, precio y una descripción breve. Puedes cargar hasta sesenta fichas a mano; si tienes más productos, sube tu catálogo o lista de precios como documento y el asistente lo consulta igual. | Mostrar una ficha completa y la sección Documentos. |
| 1:10-2:00 | El asistente siempre conoce el nombre, categoria y precio de cada producto, para poder responder que vendes en cualquier momento. La descripcion detallada solo se trae a la conversacion cuando el lead pregunta especificamente por ese producto, para no saturar cada respuesta con informacion que nadie pidio. | Mostrar un ejemplo de conversacion con y sin detalle. |
| 2:00-2:45 | Cada producto que cargues aparece automaticamente como opcion para repartir leads en Equipo, sin que tengas que configurarlo dos veces. | Mostrar la lista de productos asignables en Equipo. |
| 2:45-3:30 | Si tu negocio no vende varios productos distintos, este modulo es opcional: el asistente sigue funcionando con la informacion general de tu negocio. | Mostrar el estado sin catalogo cargado. |
| 3:30-4:00 | Mantener las fichas y los documentos actualizados mejora tanto las respuestas del asistente como el reparto de leads por producto entre tu equipo. | Cerrar con el vinculo entre productos y reparto. |

**Dudas que cubre:** Pensar que hay que repetir el catalogo para el reparto de leads; esperar que el asistente recite el catalogo completo en cada respuesta; creer que este modulo es obligatorio.

**Nota para ajuste comercial:** Explicar el beneficio practico: respuestas mas precisas sin sobrecargar la conversacion.

### Video 25. Preguntas filtro del asistente

- **Seccion:** Asistente de Ventas
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y administradores de negocio
- **Objetivo:** Explicar el arbol de preguntas de calificacion antes de agendar.
- **Descripcion:** Cubre preguntas condicionales, opciones numeradas, la casilla bloqueante y el tope de preguntas.
- **Pantalla o flujo:** Pestana Preguntas filtro dentro de Configuracion del asistente, editor de arbol y ejemplo de conversacion.
- **Nota de precision (7 de septiembre de 2026):** verificado contra la pantalla real: existe una pestana vecina llamada solo "Filtros", con reglas tecnicas en texto libre (identificadores en ingles, sin numerar) — es un editor mas avanzado, distinto de "Preguntas filtro". El guion aclara la diferencia para que el cliente no abra la pestana equivocada.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Preguntas filtro te permite definir que debe preguntar el asistente antes de agendar una cita o reunion, para llegar con un lead mejor calificado. Es la pestaña "Preguntas filtro"; la vecina "Filtros" es un editor mas tecnico que no necesitas para esto. | Mostrar el modulo Preguntas filtro, distinguiéndolo de la pestaña Filtros. |
| 0:25-1:10 | Cada pregunta ofrece opciones numeradas; el lead puede responder con el numero o con sus propias palabras, y el asistente reconoce la intencion en ambos casos. Puedes encadenar preguntas segun la respuesta anterior. | Mostrar una pregunta con opciones numeradas y su ramificacion. |
| 1:10-2:00 | La casilla Bloqueante decide que pasa si el lead no responde algo reconocible: bloqueante repite la pregunta hasta obtener una respuesta valida antes de continuar; no bloqueante sigue con el agendamiento sin insistir. | Mostrar la casilla y explicar ambos comportamientos. |
| 2:00-2:45 | Tambien defines cuantas preguntas hace el asistente como maximo, o si debe hacerlas todas. Si el tope se alcanza antes de llegar a una pregunta bloqueante, esa pregunta deja de bloquear: el agendamiento nunca se queda trabado esperando una pregunta que ya no se va a hacer. | Mostrar el control de tope de preguntas. |
| 2:45-3:30 | Si activas el catalogo de productos, sus nombres estan disponibles como opciones dentro del arbol, para preguntar por ejemplo que producto le interesa al lead usando tu propio catalogo. | Mostrar una pregunta enlazada al catalogo. |
| 3:30-4:00 | Este modulo es opcional para citas y para reuniones. Si lo dejas apagado, el asistente agenda directamente sin pasar por ninguna pregunta de calificacion. | Cerrar con el estado apagado como alternativa valida. |

**Dudas que cubre:** No saber por que el asistente insiste en una pregunta; confundir bloqueante con obligatoria en todos los casos; esperar que el arbol funcione sin haber activado ninguna pregunta.

**Nota para ajuste comercial:** Explicar el beneficio: leads que llegan a la cola de trabajo ya con la informacion que el equipo necesita.

### Video 26. Reparto de leads por producto y asesor

- **Seccion:** Seguimiento / Equipo
- **Estado:** Grabable ahora
- **Duracion objetivo:** 4 min
- **Audiencia:** Gerencia y responsables de equipo
- **Objetivo:** Explicar como se reparte automaticamente la cola de trabajo entre asesores segun el producto que atienden.
- **Descripcion:** Cubre la asignacion de productos por asesor en Equipo y su efecto en la cola de Seguimiento.
- **Pantalla o flujo:** Pagina Equipo, dialogo de productos por asesor, y cola de trabajo filtrada en Seguimiento.

#### Guion con timestamps

| Tiempo | Voz en off | Pantalla / accion |
| --- | --- | --- |
| 0:00-0:25 | Si tu equipo se divide por producto o especialidad, este reparto evita que un asesor vea leads que no le corresponden. | Mostrar la cola de Seguimiento antes de configurar el reparto. |
| 0:25-1:10 | En Equipo, cada asesor tiene un boton de Productos donde marcas que productos o categorias atiende. Los productos vienen del catalogo o de las respuestas de las preguntas filtro; no hay que escribirlos aparte. | Mostrar el dialogo de productos por asesor. |
| 1:10-1:55 | Cuando un lead entra a la cola de seguimiento humano, el sistema lo asigna al asesor elegible con menos leads abiertos en ese momento, para que la carga se reparta sola sin que nadie tenga que estar pendiente. | Mostrar la asignacion automatica en la cola. |
| 1:55-2:40 | Un lead sin producto identificado, o cuyo producto no lo cubre ningun asesor, aparece en Sin asignar para que un administrador lo revise. | Mostrar la seccion Sin asignar. |
| 2:40-3:25 | Cuando un asesor termina de atender un lead, debe cerrarlo desde la cola: eso libera su cupo para el siguiente reparto. Si nunca se cierra, ese asesor sigue contando como ocupado y deja de recibir leads nuevos. | Mostrar el boton para cerrar un lead atendido. |
| 3:25-4:00 | Si retiras a alguien del equipo con leads abiertos, el sistema te pide elegir a quien se traspasan antes de desactivarlo, para que ningun lead quede sin dueno. | Mostrar el traspaso al eliminar un miembro. |

**Dudas que cubre:** Pensar que el reparto hay que hacerlo a mano; no saber por que un asesor dejo de recibir leads; no cerrar leads atendidos y pensar que el sistema fallo.

**Nota para ajuste comercial:** Enfatizar equidad de carga y trazabilidad: cada lead tiene un responsable claro.


## 8. FAQs por categoria

Este banco contiene 24 preguntas candidatas. La base productiva tiene 23 FAQs publicadas, con cobertura minima cumplida en las 6 categorias exigidas (Empieza aqui, Dashboard, Datos en cero, SQL, Facturacion y Soporte).

### Acceso y navegacion

| Pregunta | Respuesta recomendada |
| --- | --- |
| Donde ingreso a SimpliaLeads? | Desde el enlace enviado por Simplia despues del registro y activacion correspondiente. |
| Por que cambian los numeros cuando cambio fechas? | Porque todas las metricas se recalculan segun el periodo seleccionado. |
| Que hago si no veo una seccion? | Revisa tu rol. Algunos perfiles ven solo las tabs necesarias para su trabajo. |

### Onboarding

| Pregunta | Respuesta recomendada |
| --- | --- |
| Por que debo completar fuentes y contexto? | Porque ese contexto ayuda a configurar el asistente y entender mejor el negocio. |
| Que pasa cuando termino la configuracion inicial? | Simplia recibe aviso para terminar la activacion tecnica y conectar Chatwoot desde el portal interno. |
| Puedo entrar al dashboard antes de terminar? | No. El dashboard se habilita cuando las integraciones y la activacion de Simplia estan listas. |

### Integraciones

| Pregunta | Respuesta recomendada |
| --- | --- |
| Que integraciones configura el cliente? | Meta Ads Insights, Meta CAPI y Google Calendar si aplica por objetivo de reuniones. |
| Debo configurar Chatwoot o WhatsApp? | No. Chatwoot y la conexion operativa de WhatsApp los gestiona Simplia. |
| Debo poner una API key de OpenAI? | No en el flujo actual. Simplia asume esa configuracion globalmente. |

### Dashboard y datos

| Pregunta | Respuesta recomendada |
| --- | --- |
| Por que veo datos en cero? | Puede ser por fechas, canal, integracion pendiente, falta de leads o una etapa sin movimientos. |
| Que es un SQL? | Un lead calificado que cumple criterios comerciales definidos para seguimiento o conversion. |
| Cada cuanto debo revisar el dashboard? | Seguimiento y Conversaciones a diario; Estrategia, Embudo y Operacion semanalmente; Tendencias y Reportes al cierre de periodo. |

### Reportes

| Pregunta | Respuesta recomendada |
| --- | --- |
| Que reporte usa Gerencia? | El reporte gerencial o ejecutivo, con periodo y filtros validados. |
| Puedo exportar informacion? | Si, desde los modulos donde existe exportacion y segun permisos del usuario. |
| Que pasa si falta data en un reporte? | El reporte debe indicarlo; no debe inventar informacion. |

### Facturacion

| Pregunta | Respuesta recomendada |
| --- | --- |
| Donde reviso mi plan y consumo? | En Facturacion: plan contratado, SQLs y WhatsApp incluidos/usados/disponibles, alertas y proximo pago. |
| Cambiar mis datos fiscales modifica facturas emitidas? | No. Los documentos ya emitidos conservan los datos con los que fueron generados. |
| Como envio un comprobante? | Abre el periodo pendiente, selecciona Pagar por transferencia, adjunta una imagen o PDF legible y envialo a revision. |

### Equipo y ajustes

| Pregunta | Respuesta recomendada |
| --- | --- |
| Quien puede invitar usuarios? | Propietario, administrador o perfiles administrativos permitidos. |
| Que rol debo asignar? | El menor permiso suficiente: administrador de proyecto para configurar sin ver facturacion/equipo, marketing para analisis de campanas, operador para gestion diaria, solo lectura para consulta. |
| Donde cambio ajustes de cuenta? | En Ajustes → Cuenta: nombre del negocio y contraseña. Notificaciones, Facturación, Equipo o Elegir plan aparecen allí según tu rol y estado; el comportamiento se configura en Asistente de Ventas. |

### Soporte

| Pregunta | Respuesta recomendada |
| --- | --- |
| Cual es el primer paso si tengo una duda? | Revisar Ayuda: videos, FAQs y la seccion del modulo correspondiente. |
| Puedo escribir por WhatsApp? | Si tu empresa tiene un grupo activo, veras el boton de WhatsApp en Contactarnos; cualquier caso reportado ahi tambien queda registrado como solicitud. |
| Como le doy seguimiento a mi solicitud? | En Mis solicitudes puedes ver el estado, leer la respuesta del equipo, responder y reabrir el caso si sigue sin resolverse. |

## 9. Soporte y escalamiento

Flujo vigente: Ayuda -> video o FAQ -> WhatsApp del grupo de la empresa o formulario de Contactarnos -> Mis solicitudes. El ticket es el registro unico: se crea al enviar el formulario o cuando un agente registra un caso reportado por WhatsApp, y el cliente puede seguir su estado, leer la respuesta y reabrirlo desde Mis solicitudes.

| Elemento | Definicion interna |
| --- | --- |
| Ticket | Numeracion SUP-000001; prioridades P0-P3; estados, responsable, notas y cierre. |
| WhatsApp | Un grupo por empresa, cargado en la activacion de Chatwoot; puerta de entrada, no un registro paralelo. |
| Correo | Notificacion por Resend al destino configurado en support_channels. |
| Destino vigente | justin.gomezcoello@simpliaconsulting.com; nunca visible para el cliente. |
| SLA | Lunes a viernes, 09:00-18:00, America/Guayaquil; matriz completa en `OPERACION_SOPORTE_SLA_Y_CANALES.md`. |
| Privacidad | Los eventos no guardan texto libre; el problema vive en el ticket protegido. |
| Mejora continua | Tres dudas repetidas convierten el tema en candidato a FAQ, video o mejora. |

## 10. Contenido futuro contemplado

Los items que aparecian aqui en la version 2.1 (Ajustes/bot, Campanas y conexion de canales) ya se implementaron y ahora tienen video propio: 19, 21, 22, 23, 24, 25 y 26. Lo que sigue genuinamente pendiente:

- Facturacion fuera del alcance actual: cambio de plan, downgrade, cancelacion y cambio de metodo de cobro.
- Campanas puntuales (envios salientes puntuales, distintos del seguimiento automatico): anunciadas dentro de la pagina como Proximamente, sin pantalla final todavia.
- Canales asistidos self-service: si Facebook, Instagram o TikTok alguna vez dejan de requerir intervencion de Simplia, su video cambiaria de guion.
- Canal adicional o chatbot de soporte: pendiente de volumen, conocimiento y reglas operativas.
- Auditoria de acciones del negocio (`/ajustes/actividad`): se evalua como seccion dentro de un video existente en vez de video propio, por su bajo uso esperado.

## 11. Criterios de aprobacion y produccion

1. Aprobar el sidebar sin Onboarding.
2. Aprobar las tres pestanas cliente y las categorias internas.
3. Aprobar catalogo, dependencias y orden de los 20 videos.
4. Revisar exactitud tecnica y convertir cada guion a tono comercial.
5. Grabar en Loom privado, maximo cinco minutos y sin datos sensibles.
6. Publicar al menos 12 videos antes de activar el interruptor global de videos (las FAQs ya estan publicadas).
7. Validar el formulario de soporte y el boton de WhatsApp de inicio a fin.
8. Confirmar que la UI cliente no revele informacion interna.

## 12. Checklist final para grabacion

| Item | Criterio |
| --- | --- |
| Guion | Aprobado tecnica y comercialmente. |
| Pantalla | Datos demo o controlados; sin informacion sensible. |
| Duracion | Entre uno y cinco minutos. |
| Narracion | Clara, directa y consistente con marca. |
| Cursor | Lento y centrado en lo explicado. |
| Privacidad | Ocultar tokens, IDs, correos, telefonos y datos reales. |
| Publicacion | Loom privado y URL registrada desde /admin. |
| QA | Audio, imagen, enlace, permisos y responsive verificados. |

## 13. Control de cambios y siguiente hito

La infraestructura esta terminada y desplegada, incluido el soporte hibrido con tickets y WhatsApp. El siguiente hito es editorial: revision tecnica, ajuste comercial, aprobacion de jefatura, grabacion, carga de Loom, QA y publicacion controlada de los 12 videos de lanzamiento.

**Version 3.1 (7 de septiembre de 2026) — verificacion en vivo contra el producto real.** Los guiones de los Videos 3-26 llevaban semanas sin tocarse mientras el producto seguia cambiando; esta revision navego la aplicacion desplegada autenticada como el dueño de Test 3 Leads SaaS (Coriesgos, plan Scale, pagado) y comparo cada pantalla contra su ficha. Cuatro derivas reales encontradas y corregidas:

- **Video 2**: el guion nombraba 6 tabs del dashboard; el producto tiene 9 (`DASHBOARD_TABS` en `src/components/DashboardLayout.tsx`). Corregido en la version 3.0 de este documento, antes de compilar el video.
- **Video 18**: `/ajustes/facturacion` dejo de ser una ruta de primer nivel — vive dentro del hub `/ajustes`, con submenu propio (Cuenta, Actividad, Notificaciones, Facturación, Equipo). El guion tampoco mencionaba dos secciones reales: "Detalle de SQLs calificados" (evidencia por lead, 25-ago-2026) ni "Facturas" (comprobante/factura descargable en PDF, 06-ago-2026). Guion reescrito.
- **Video 19**: no mencionaba "Actividad" (`/ajustes/actividad`), el historial de auditoria de autoservicio que ahora vive como item propio del menu de Ajustes. Añadida una mencion breve, consistente con la decision de §10 de no darle video propio.
- **Video 21**: el formulario de Campañas gano un selector "¿A que leads?" (recien llegados / preguntando / interesados / no interesados / ya agendaron / pidieron hablar con una persona) que no existia cuando se aprobo el guion. Sin este dato, un negocio no entiende por que ciertos leads nunca reciben recordatorios. Guion reescrito para cubrirlo.

Los Videos 1, 3-17, 20 y 22-26 se compararon tambien contra el producto en vivo (incluidas capturas de las nueve tabs del dashboard, Integraciones en sus dos pestañas, Asistente de Ventas y Equipo) y no mostraron drift material — sus guiones describen correctamente lo que hoy se ve en pantalla. El detalle de cada pantalla capturada vive en el proceso de produccion de cada video (`scripts/video/shots/video-NN.json`), no se duplica aqui.

La operacion detallada de soporte vive en [OPERACION_SOPORTE_SLA_Y_CANALES.md](./OPERACION_SOPORTE_SLA_Y_CANALES.md), el flujo editorial en [OPERACION_APROBACION_PUBLICACION_CONTENIDO.md](./OPERACION_APROBACION_PUBLICACION_CONTENIDO.md) y el avance actualizado en [ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md](./ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md).
