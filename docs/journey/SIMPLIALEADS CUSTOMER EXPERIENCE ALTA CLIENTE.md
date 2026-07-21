**SIMPLIALEADS**

**Customer Journey Experience MVP**

Alta de cliente, uso del dashboard, tutoriales y FAQs

|<p>**Version MVP no interactiva**</p><p>El modulo de ayuda se implementa como una biblioteca estatica de videos y FAQs. La adopcion inicial depende de una reunion de alta estructurada y videos que cubran aproximadamente el 90% del uso operativo de la plataforma.</p>|
| :- |



|**Documento**|Customer Journey Experience MVP - SimpliaLeads|
| :- | :- |
|**Producto**|SimpliaLeads|
|**Alcance**|Alta de cliente, primer uso, uso recurrente del dashboard, tutoriales y FAQs|
|**Tipo**|Documento tecnico funcional|
|**Version**|1\.0 MVP|
|**Fecha**|Julio 2026|
|**Estado**|Borrador formal para validacion interna|




# <a name="_a2pb5f63yslt"></a>**1. Proposito del documento**
Este documento define el Customer Journey Experience MVP para la alta de clientes en SimpliaLeads y el uso inicial del dashboard. El objetivo es estandarizar la experiencia de activacion, reducir friccion operativa y asegurar que el cliente pueda operar la plataforma con autonomia basica despues de una reunion de alta y una biblioteca de videos de ayuda.

·   	Definir el recorrido del cliente desde cuenta configurada hasta uso recurrente.

·   	Establecer la estructura minima de reunion de alta.

·   	Definir los videos minimos necesarios para explicar el 90% del uso de la plataforma.

·   	Documentar el rol del modulo de Tutoriales y FAQs dentro del MVP.

·   	Alinear a producto, implementacion, soporte y comercial sobre una experiencia unica de alta.
# <a name="_uwgddgtzcx5r"></a>**2. Alcance del MVP**
El MVP no contempla tutoriales interactivos, tooltips dinamicos, checklists automáticos dentro de la interfaz ni validaciones de progreso por usuario. La experiencia se resuelve con assets estaticos, procesos humanos y una biblioteca de ayuda clara.

|**Incluye**|Reunion de alta, guia de uso del dashboard, videos por modulo, FAQs basicas, soporte puntual y criterios de exito de adopcion.|
| :- | :- |
|**No incluye**|Tours interactivos, gamificacion, tracking granular de progreso, certificaciones internas, chat de soporte dentro del modulo o personalizacion automatica por rol.|
|**Principio MVP**|Primero documentar y explicar bien. Luego medir dudas repetidas para decidir que se automatiza.|


# <a name="_c6vn24hxo049"></a>**3. Principios de experiencia**
·   	**Alta guiada:** ningun cliente debe recibir acceso sin una reunion inicial o explicacion grabada equivalente.

·   	**Videos primero:** ante una duda de uso, el primer recurso debe ser el video del modulo correspondiente.

·   	**Soporte como excepcion:** el soporte humano debe enfocarse en errores, casos especificos o cambios de configuracion, no en repetir explicaciones basicas.

·   	**Lenguaje operativo:** cada modulo debe explicarse desde la pregunta de negocio que responde, no solo desde sus componentes visuales.

·   	**Ritual de uso:** el cliente debe salir sabiendo que revisar diario, semanal y mensualmente.
# <a name="_qiebdh57cfqa"></a>**4. Actores involucrados**

|**Actor**|**Responsabilidad**|**Momento critico**|
| :- | :- | :- |
|**Implementacion Simplia**|Configurar cuenta, validar datos, preparar reunion de alta y grabacion.|Antes y durante la alta|
|**Account Manager / Comercial**|Alinear expectativas, explicar valor, coordinar dudas y seguimiento.|Alta y primera semana|
|**Soporte Simplia**|Resolver problemas tecnicos o dudas que no se resuelven con videos/FAQs.|Post-alta|
|**Gerencia cliente**|<p>Interpretar resultados, revisar estrategia, embudo, calidad, tendencias y reportes.</p><p>Gestionar seguimiento, revisar conversaciones, cambiar estados y registrar ventas.</p><p>Analizar calidad, origen de leads, campanas y motivos de descalificacion.</p>|Semanal / mensual|


# <a name="_8xz8h4o0n10c"></a>**5. Journey Map MVP**
El journey se estructura como un flujo de adopcion asistida. La plataforma no intenta ensenar todo por si sola en esta fase; Simplia acompana la alta y deja videos como referencia permanente.

|<p>**Flujo macro**</p><p>Cuenta configurada -> invitacion a reunion de alta -> reunion de alta -> primer login -> videos de ayuda -> primer uso operativo -> soporte puntual -> uso recurrente.</p>|
| :- |



|**Etapa**|**Momento**|**Experiencia del cliente**|**Responsabilidad Simplia**|**Entregable MVP**|
| :- | :- | :- | :- | :- |
|**1. Cuenta configurada**|Pre-alta|El cliente aun no opera, pero su workspace queda listo.|Configurar empresa, usuarios, canales, embudo, reportes y contexto.|Checklist interno de cuenta lista|
|**2. Invitacion**|Antes del uso|Recibe fecha, link de reunion y objetivo de la sesion.|Agendar reunion y pedir asistencia de gerencia/operacion.|Mensaje de invitacion|
|**3. Reunion de alta**|Dia 0|Recibe explicacion completa del dashboard.|Guiar recorrido por modulos y grabar sesion.|Grabacion + acceso|
|**4. Primer login**|Dia 0-1|Entra a la plataforma con instrucciones claras.|Verificar acceso y redirigir a videos basicos.|<p>Link plataforma + pagina de ayuda</p><p>Cuando termine los pagos y todo onbarding, se abre un calendario para reunirse con nosotros (solo en fase MVP) en donde el cliente agenda la reunion. Esto lleva al punto 2. Despues la plataforma aparece en un estado de “en construcción” hasta que se habilita MANUALMENTE por operador plataforma.</p>|
|**5. Videos de ayuda**|Dia 0-3|Aprende el 90% del uso en videos por modulo.|Publicar biblioteca ordenada de videos y FAQs.|Modulo Tutoriales + FAQs|
|**6. Primer uso operativo**|Semana 1|Empieza a revisar datos reales y hacer acciones basicas.|Responder dudas puntuales y registrar fricciones.|Soporte basico|
|**7. Uso recurrente**|Semana 2+|El cliente adopta rutinas diaria, semanal y mensual.|Monitorear dudas repetidas y mejorar material.|Rutina de uso|


# <a name="_fefvqo2lm1zj"></a>**6. Checklist tecnico previo a la alta**
La reunion de alta debe ocurrir solo cuando la cuenta se encuentre operativamente lista. La experiencia se deteriora si el cliente entra a una plataforma incompleta o sin datos base.

·       Workspace/empresa creado correctamente.

·   	Usuarios creado y permisos asignados.

·   	Canales conectados (ESTO SE HACE EN ESTA REUNIÓN) (VIDEO CON ANTICIPACION PIDIENDO QUE PREPAREN ESTO) o estado de integracion documentado.

·   	Embudo y estados comerciales configurados.

·   	Definicion de SQL ESTANDAR.

·       Contexto empresarial configurado.

·   	Reportes criticos activos: gerencial, operacion comercial, rendimiento equipo y calidad leads.

·   	Prueba de filtros por canal y rango de fechas.

·   	Prueba de exportacion de reportes.

·       Modulo Tutoriales + FAQs publicado.

·   	Link de acceso validado antes de enviarlo al cliente.



CHECKLIST POR REALIZAR POR OPERADOR (JUSTIN)
# <a name="_7ag20tvmoc69"></a>**7. Reunion de alta MVP**

|**Duracion recomendada**|45 a 60 minutos.|
| :- | :- |
|**Formato**|Videollamada grabada con pantalla compartida.|
|**Objetivo**|Que el cliente entienda como leer el dashboard, que revisar por perfil y donde encontrar videos/FAQs.|
|**Participantes cliente**|Gerencia, responsable comercial, usuario operativo y marketing si aplica.|
|**Participantes Simplia**|Implementacion \*JUSTIN  y Account Manager \*LUKAS O JOSÉ.|



|**Bloque**|**Tiempo**|**Contenido**|**Resultado esperado**|
| :- | :- | :- | :- |
|**1. Contexto general**|5 min|Que es SimpliaLeads y que problema resuelve.|Cliente entiende el proposito del sistema.|
|**2. Navegacion general**|5 min|Barra superior, modulos, filtros, fechas, actualizar, exportar.|Cliente sabe moverse y filtrar.|
|**3. Vista gerencial**|10 min|Estrategia, Embudo, Tendencias y Calidad.|Gerencia entiende salud comercial.|
|**4. Vista operativa**|10 min|<p>Operacion, Seguimiento, Conversaciones y Rendimiento Humano.</p><p>AÑADIR CAPI (VIDEO EXPLICATIVO CON ANTELACIÓN)</p>|Equipo sabe que hacer todos los dias.|
|**5. Reportes**|5 min|Reportes criticos, formatos y perfiles de uso.|Cliente sabe que reporte descargar.|
|**6. Tutoriales + FAQs**|5 min|Ubicacion de videos, FAQs y soporte.|Cliente sabe autogestionarse.|
|**7. Cierre y proximos pasos**|5 min|Rutina de primeros 3 dias y canal de soporte.|Cliente tiene plan inmediato.|


# <a name="_2ybwbtmj84kv"></a>**8. Journey de uso del dashboard**
Cada modulo debe explicarse desde la pregunta que responde. Esta estructura debe usarse tanto en la reunion de alta como en los videos.

|**Modulo**|**Pregunta de negocio**|**Debe explicar**|**Frecuencia**|
| :- | :- | :- | :- |
|**Estrategia**|Como esta funcionando mi negocio comercialmente?|Leads, calificados, citas, cierres/ventas, conversion a cita, ganancia mensual y total.|Semanal|
|**Embudo**|Donde se estan quedando mis leads?|Tasa de calificacion, conversion a cita, conversion a venta y cuellos de botella.|Semanal|
|**Operacion**|Mi equipo esta respondiendo y gestionando bien?|Tiempo promedio de respuesta, leads sin respuesta, leads con responsable y desempeno por responsable.|Diario / semanal|
|**Seguimiento**|Que leads necesitan accion humana hoy?|Cola diaria, cambio de estados, historial y registro de venta manual.|Diario|
|**Rendimiento Humano**|Que tan bien convierte mi equipo humano?|Citas por humano, ventas exitosas, total vendido, ticket promedio y conversion.|Semanal|
|**Tendencias**|Que patrones se repiten en leads y ventas?|Origen de leads, picos de ingreso, campanas y motivos de descalificacion.|Semanal / mensual|
|**Calidad**|Que tan buenos son mis leads?|Puntaje promedio, leads calientes, leads frios, calidad por campana/estado/responsable.|Semanal|
|**Conversaciones**|Que paso con cada lead?|Historial, busqueda, estado, canal, producto, URL, fecha y auditoria.|Diario|
|**Reportes**|Que informacion descargo o envio a mi equipo?|Reportes por perfil, formatos, exportacion y programacion si aplica.|Semanal / mensual|


# <a name="_ocezhngpr9w8"></a>**9. Modulo Tutoriales + FAQs MVP**
Para el MVP, el modulo de ayuda sera una pagina estatica dentro de la plataforma. No requiere estados de progreso, busqueda avanzada ni componentes interactivos. Debe estar ordenado por perfil de usuario y por modulo del dashboard.

·   	Header: Tutoriales y FAQs - Aprende a usar SimpliaLeads con videos cortos por modulo.

·   	Bloque Empieza aqui: bienvenida, navegacion general y ruta recomendada por perfil.

·   	Bloque Para gerencia: Estrategia, Embudo, Tendencias, Calidad y Reportes.

·   	Bloque Para operacion: Seguimiento, Conversaciones, Operacion y Rendimiento Humano.

·   	Bloque FAQs: preguntas frecuentes agrupadas por modulo.

·   	Bloque soporte: instrucciones para contactar soporte con modulo, descripcion y captura de pantalla.
# <a name="_n80s77d4yo3b"></a>**10. Videos minimos requeridos**
El MVP debe incluir 10 videos base. En conjunto, estos videos deben cubrir aproximadamente el 90% del uso normal de la plataforma. La duracion total sugerida es de 40 a 50 minutos.



VIDEOS A MANDAR ANTES EN EL MAIL O POR EL GRPO DE WPP CONECTAR CUENTAS (que tener listo) y CAPI (token listo)

|**#**|**Video**|**Duracion**|**Perfil**|**Prioridad**|**Objetivo**|
| :- | :- | :- | :- | :- | :- |
|1|**Bienvenida a SimpliaLeads**|2-3 min|Todos|Critica|Valor, alcance y perfiles de uso.|
|2|**Navegacion, filtros y fechas**|3-4 min|Todos|Critica|Moverse, filtrar, actualizar y exportar.|
|3|**Como leer Estrategia**|4-5 min|Gerencia|Alta|Leer KPIs ejecutivos del negocio.|
|4|**Como leer Embudo**|4-5 min|Gerencia / marketing|Alta|Detectar perdida por etapa.|
|5|**Como usar Operacion**|4-5 min|Operacion|Alta|Controlar tiempos y responsables.|
|6|**Como usar Seguimiento**|5-6 min|Comercial|Critica|Gestionar cola y estados.|
|7|**Como usar Conversaciones**|5-6 min|Comercial / operacion|Critica|Buscar, auditar y registrar venta.|
|8|**Como leer Rendimiento Humano**|4-5 min|Gerencia / comercial|Media|Medir citas, ventas y conversion.|
|9|**Como leer Tendencias y Calidad**|5-6 min|Marketing / gerencia|Alta|Analizar origen, calidad y perdida.|
|10|**Como descargar y usar Reportes**|4-5 min|Todos|Alta|Exportar reportes por perfil.|


# <a name="_lxl79znh2cw2"></a>**11. Especificacion tecnica de cada video**
## <a name="_9css8y4eahvu"></a>**1. Bienvenida a SimpliaLeads**
**Objetivo:** Explicar el valor general del sistema y alinear expectativas.

·   	Que es SimpliaLeads: tablero de control comercial para leads, conversaciones, seguimiento, calidad y reportes.

·   	Que no es: no reemplaza totalmente la gestion humana ni garantiza ventas por si solo.

·   	Que perfiles lo usan: gerencia, operacion, comercial y marketing.

·   	Como se debe usar: diario para operacion, semanal para gerencia y mensual para decisiones comerciales.
## <a name="_20pfmqo4z3kn"></a>**2. Navegacion, filtros y fechas**
**Objetivo:** Evitar interpretaciones incorrectas de datos por filtros mal aplicados.

·   	Barra superior, logo, estado de datos, salir.

·   	Menu de modulos: Estrategia, Embudo, Operacion, Seguimiento, Rendimiento Humano, Tendencias, Calidad, Conversaciones y Reportes.

·   	Filtro de canal: todos los canales versus canales especificos.

·   	Rango de fechas: como afecta todas las metricas.

·   	Boton actualizar, exportar y etiqueta Datos en vivo + historial.
## <a name="_1dt7wasxplle"></a>**3. Como leer Estrategia**
**Objetivo:** Ensenar la lectura ejecutiva del negocio.

·   	Total leads, leads calificados, citas agendadas, cierres/ventas.

·   	Conversion a cita, ganancia mensual y ganancia total.

·       Como interpretar cero datos.

·   	Que preguntas debe responder gerencia con este modulo.
## <a name="_v4e8bkurtx7v"></a>**4. Como leer Embudo**
**Objetivo:** Explicar la conversion por etapas y los cuellos de botella.

·   	Embudo organico de conversion historico.

·       Tasa organica de calificacion.

·       Conversion pura a cita.

·       Conversion organica a venta.

·   	Como detectar si el problema es captacion, calificacion, seguimiento o cierre.
## <a name="_ryrpqc6kskzz"></a>**5. Como usar Operacion**
**Objetivo:** Explicar control operativo diario/semanal.

·       Tiempo promedio de respuesta.

·       Leads sin respuesta.

·       Leads con responsable.

·       Desempeno por responsable.

·   	Como usar este modulo para corregir pendientes operativos.
## <a name="_dt7apc3s10fd"></a>**6. Como usar Seguimiento**
**Objetivo:** Ensenar el modulo mas critico para accion diaria.

·   	Que es la cola de trabajo diaria.

·   	Como buscar leads dentro de la cola.

·   	Como revisar historial de mensajes.

·   	Como cambiar estado del lead.

·   	Cuando pasar a cita agendada.

·   	Cuando registrar una venta manual.

·   	Como limpiar pendientes del dia.
## <a name="_289ucy53e6n4"></a>**7. Como usar Conversaciones**
**Objetivo:** Mostrar como auditar casos y revisar historial completo.

·       Listado de conversaciones.

·   	Busqueda por ID, nombre, numero u otro dato disponible.

·   	Columnas clave: lead, canal, numero, producto, estado, historial, URL, fecha de ingreso.

·   	Cuando usar Conversaciones versus Seguimiento.

·   	Uso de Registrar Venta Manual desde el contexto de conversacion.
## <a name="_fwtjqvx464n"></a>**8. Como leer Rendimiento Humano**
**Objetivo:** Medir la gestion comercial ejecutada por personas.

·       Citas agendadas por humano.

·   	Ventas exitosas y monto registrado.

·   	Total vendido y ticket promedio.

·       Conversion desde seguimiento humano.

·   	Como usarlo para evaluar equipo y proceso.
## <a name="_tjjuteutvm6k"></a>**9. Como leer Tendencias y Calidad**
**Objetivo:** Unificar lectura de patrones, origen y calidad de leads.

·   	Origen de leads y comparacion por canal.

·       Picos de ingresos.

·   	Campanas y motivos de descalificacion.

·   	Puntaje promedio, leads calientes y leads frios.

·   	Filtros de calidad por campana, estado, responsable y nivel.

·   	Como traducir estos datos a decisiones de marketing.
## <a name="_5dckof3n1gm4"></a>**10. Como descargar y usar Reportes**
**Objetivo:** Estandarizar el uso de reportes por perfil.

·   	Reporte Gerencial: KPIs, embudo y tendencia comercial.

·   	Reporte Operacion Comercial: seguimiento, calidad y conversaciones.

·   	Reporte Rendimiento Equipo: desempeno humano y conversion.

·   	Reporte Calidad Leads: calidad, origen y estrategia de campanas.

·   	Formatos PDF, Excel y CSV.

·   	Como descargar, compartir y archivar reportes.
# <a name="_9ntfk3drx0it"></a>**12. FAQs minimas del MVP**
Las FAQs deben ser simples, accionables y conectadas con los videos. El objetivo no es reemplazar el soporte, sino reducir dudas repetidas de uso basico.
## <a name="_vwbizdjpyp79"></a>**Acceso y navegacion**
**Donde ingreso a SimpliaLeads?** Desde el link enviado por el equipo de Simplia durante la alta.

**Que hago si no puedo entrar?** Verifica correo, contrasena y conexion. Si persiste, contacta soporte con captura de pantalla.
## <a name="_8g1byyop8gwl"></a>**Filtros y fechas**
**Por que cambian los numeros cuando cambio la fecha?** Porque las metricas se calculan segun el rango seleccionado.

**Que significa Todos los canales?** Que el dashboard consolida la informacion de todos los canales conectados.
## <a name="_uw5tiflu517p"></a>**Datos vacios**
**Por que veo todo en cero?** Puede deberse a filtros, falta de datos en el periodo, canal no conectado o leads todavia no sincronizados.

**Que hago si no veo informacion?** Revisa fecha, canal, boton actualizar y luego contacta soporte si el problema persiste.
## <a name="_3fasyftwgk2n"></a>**Seguimiento y conversaciones**
**Que es la cola de trabajo diaria?** Es la lista de leads que requieren accion humana.

**Cuando uso Conversaciones?** Cuando necesitas revisar historial, auditar un caso o buscar un lead especifico.
## <a name="_xxrwifdw3z"></a>**Ventas y reportes**
**Cuando registro una venta manual?** Cuando la venta ocurrio fuera del flujo automatico y debe reflejarse en el dashboard.

**Que reporte debe ver gerencia?** El Reporte Gerencial.

**Que reporte debe ver marketing?** El Reporte Calidad Leads.
# <a name="_prs78t2se5ag"></a>**13. Rutinas de uso recomendadas**

|**Perfil**|**Frecuencia**|**Ruta ideal**|**Resultado esperado**|
| :- | :- | :- | :- |
|**Equipo comercial**|Diario|Seguimiento -> Conversaciones -> Registro de estado/venta|Sabe que leads atender y actualiza el sistema.|
|**Responsable operativo**|Diario / semanal|Operacion -> Seguimiento -> Rendimiento Humano|Detecta pendientes, tiempos de respuesta y desempeno.|
|**Gerencia**|Semanal|Estrategia -> Embudo -> Calidad -> Reportes|Entiende salud comercial y conversion.|
|**Marketing**|Semanal / mensual|Calidad -> Tendencias -> Embudo -> Reporte Calidad Leads|Optimiza campanas y fuentes de leads.|
|**Direccion**|Mensual|Estrategia -> Tendencias -> Reporte Gerencial|Toma decisiones de inversion, equipo y proceso.|


# <a name="_929vh1pa0pao"></a>**14. Flujo de soporte MVP**
·   	**Paso 1:** cliente identifica una duda o problema.

·   	**Paso 2:** cliente revisa el video del modulo correspondiente.

·   	**Paso 3:** cliente revisa la FAQ relacionada.

·   	**Paso 4:** si no se resuelve, contacta soporte con modulo, descripcion y captura.

|**Uso basico**|Debe resolverse con video o FAQ.|
| :- | :- |
|**Interpretacion de metrica**|Primero video/FAQ; si persiste, soporte o Account Manager.|
|**Error tecnico**|Soporte directo con prioridad.|
|**Cambio de configuracion**|Account Manager o implementacion segun alcance contratado.|
|**Duda comercial**|Account Manager.|


# <a name="_rq4rb1dyjsb5"></a>**15. Metricas de exito del MVP**

|**Metrica**|**Objetivo sugerido**|**Interpretacion**|
| :- | :- | :- |
|**Clientes con reunion de alta completada**|100%|Ningun cliente debe iniciar sin explicacion.|
|**Clientes que reciben grabacion y videos**|100%|Material disponible para consulta posterior.|
|**Videos basicos vistos por usuario principal**|80%+|Indicador inicial de autoservicio.|
|**Primer uso de Seguimiento**|Semana 1|Adopcion operativa real.|
|**Primer reporte descargado**|Semana 1|Valor visible para gerencia.|
|**Tickets por dudas basicas repetidas**|Baja semana a semana|Indica calidad de videos y FAQs.|
|**Cliente usando dashboard sin ayuda**|Semana 2|Senal de adopcion MVP.|


# <a name="_8oe71sniaw0h"></a>**16. Definicion de MVP terminado**
·   	Existe un guion estandarizado de reunion de alta de 45 a 60 minutos.

·   	La cuenta no se entrega al cliente sin checklist interno completado.

·   	La pagina Tutoriales + FAQs esta publicada dentro de la plataforma.

·   	Existen 10 videos base grabados, editados y cargados.

·   	Cada modulo del dashboard tiene al menos una explicacion en video o FAQ.

·   	El cliente recibe link a la grabacion de alta y a los tutoriales.

·   	El canal de soporte esta definido y documentado.

·   	El equipo Simplia registra dudas repetidas para mejorar videos y FAQs.

|<p>**Resumen ejecutivo**</p><p>El MVP de experiencia de alta no busca automatizar el aprendizaje. Busca estandarizarlo. Simplia debe explicar el sistema en una reunion inicial, dejar videos que cubran el 90% del uso y reservar el soporte humano para dudas especificas, errores o cambios de configuracion.</p>|
| :- |

