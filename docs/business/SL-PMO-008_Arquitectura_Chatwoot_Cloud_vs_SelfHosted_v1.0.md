# SL-PMO-008 · Arquitectura Chatwoot: Cloud vs Self-Hosted

## 1. Resumen ejecutivo

Este documento resuelve un debate abierto en el equipo: **si SimpliaLeads debe seguir usando Chatwoot en su versión Cloud (servicio de pago administrado por el fabricante) o en versión self-hosted (instalada y operada por nosotros)**, y si la interfaz que ve el cliente debe seguir siendo nuestro dashboard o migrarse dentro de Chatwoot.

La recomendación, en una frase: **quedarnos en Chatwoot Cloud plan Startups a 19 USD por agente al mes, mantener a Chatwoot invisible para el cliente, e invertir el esfuerzo de ingeniería en completar la bandeja de conversaciones y un asistente de IA dentro de nuestro propio dashboard.**

Las tres conclusiones que sostienen esa recomendación:

| Conclusión | Por qué importa |
|---|---|
| **Chatwoot contiene aproximadamente el 15% de nuestro producto.** El resto (embudo, scoring, facturación, citas, Meta Ads, contexto del bot) vive en nuestra base de datos. | Migrar el dashboard dentro de Chatwoot obligaría a reescribir el 85% del producto en otro lenguaje, dentro de un fork que hay que mantener contra el fabricante en cada actualización. |
| **El ahorro de self-hosted es real pero pequeño frente a nuestros márgenes.** A 60 clientes, Chatwoot Cloud representa aproximadamente el 5% de nuestros ingresos. | Proyectado a tres años con la meta de 20 clientes nuevos por año, ambas opciones cuestan prácticamente lo mismo, pero self-hosted añade riesgo operativo y trabajo de mantenimiento. |
| **La lentitud que experimentamos en self-hosted fue principalmente un problema de recursos y de arquitectura, no del modelo de hosting.** | El camino de lectura del dashboard debe corregirse igual, elijamos lo que elijamos. Cambiar de hosting sin corregirlo no resuelve el síntoma. |

Este documento está escrito para dos audiencias a la vez. Las secciones 1 a 8 son de negocio y no requieren conocimiento técnico; la sección 2 incluye un glosario. Las secciones 9 a 14 entran en detalle técnico y de implementación.

> Nota de honestidad metodológica: una versión preliminar de este análisis recomendaba self-hosted. Dos hallazgos posteriores invirtieron la conclusión: la verificación en producción de que el aprovisionamiento automático funciona en el plan de 19 USD, y la evidencia medida de lentitud en nuestra instancia self-hosted. La sección 8.2 documenta ese cambio y su razonamiento.

---

## 2. Glosario para lectores no técnicos

Quien ya conozca estos términos puede saltar a la sección 3.

| Término | Qué significa en este documento |
|---|---|
| **Chatwoot** | Software de bandeja de conversaciones (como un Gmail para atención al cliente) que recibe mensajes de WhatsApp, Instagram, Facebook y web en un solo lugar. Es el motor sobre el que se apoya SimpliaLeads. |
| **Cloud** | La versión de Chatwoot alojada y mantenida por la empresa fabricante. Pagamos una suscripción mensual y ellos se encargan de todo. |
| **Self-hosted** | La versión que instalamos nosotros en nuestros propios servidores. El software es gratis, pero pagamos servidores y asumimos el mantenimiento. |
| **Agente (agent)** | Cada usuario con acceso a la bandeja de Chatwoot. Es la unidad por la que Chatwoot cobra. Importante: nuestro bot cuenta como un agente. |
| **Cuenta (account)** | El espacio de trabajo aislado de un negocio dentro de Chatwoot. Cada cliente nuestro tiene el suyo, con sus conversaciones separadas de las demás. |
| **API** | El "enchufe" por el que dos programas se hablan entre sí. Nuestro dashboard le pide datos a Chatwoot por API. |
| **Fork** | Una copia propia del código de un programa, que modificamos por nuestra cuenta. Implica mantenerla actualizada manualmente para siempre. |
| **Marca blanca (white label)** | Quitar la marca del fabricante para que el producto parezca 100% nuestro. |
| **Supabase** | Nuestra base de datos y backend propio, donde vive la lógica de SimpliaLeads. |
| **n8n** | La herramienta externa donde corre el bot conversacional que atiende a los clientes finales. |
| **Multi-tenant** | Que un mismo sistema atienda a varios clientes con sus datos aislados entre sí. |
| **Fair use** | "Uso justo": límites blandos que un proveedor aplica a un plan anunciado como ilimitado. |

---

## 3. Contexto: qué es SimpliaLeads y qué papel cumple Chatwoot

SimpliaLeads es un sistema de control comercial que vendemos a negocios. Lo que el cliente contrata es un bot que atiende sus conversaciones, agenda citas y califica prospectos, más un dashboard donde ve sus resultados comerciales.

La arquitectura actual, en lenguaje simple:

1. Un cliente final escribe por WhatsApp, Instagram o la web al negocio.
2. **Chatwoot** recibe ese mensaje y lo centraliza.
3. El **bot de n8n** lo lee, responde, agenda citas y etiqueta la conversación.
4. Nuestro **Supabase** copia y procesa esos datos, y les añade toda la inteligencia comercial: en qué etapa del embudo está el prospecto, qué puntaje tiene, cuánto se facturó, qué campaña de Meta lo trajo.
5. El **dashboard de SimpliaLeads** es lo único que el dueño del negocio ve y usa.

**Punto clave: hoy el cliente no sabe que Chatwoot existe.** Es una pieza de infraestructura interna, como el motor de un auto. El debate que resuelve este documento es si eso debe seguir así.

### 3.1 Qué queremos construir a continuación

Dos cosas motivaron el debate:

- **Completar la pestaña de Conversaciones** del dashboard, para que el usuario pueda no solo ver sino también responder mensajes, con todo el contexto y en tiempo real.
- **Agregar un asistente de IA** en el menú lateral que responda preguntas del negocio en lenguaje natural ("¿existe esta persona en el registro?", "¿cuánto vendí este mes?").

Ambas cosas obligaron a preguntarse: ¿construimos eso en nuestro dashboard, o mejor movemos todo dentro de Chatwoot?

---

## 4. Las preguntas del debate, respondidas

### 4.1 ¿Se puede personalizar Chatwoot Cloud? ¿Con qué plan?

**El código no se puede modificar en ningún plan de Cloud, ni siquiera pagando el plan Enterprise de 99 USD.** Cloud es un servicio cerrado.

Lo único que se puede insertar dentro de la interfaz de Chatwoot Cloud son las **Dashboard Apps**: una pestaña que muestra una página web nuestra dentro del panel de una conversación. Chatwoot le pasa a esa página los datos de la conversación, el contacto y el agente activo.

**Esa función ya está incluida en nuestro plan actual de 19 USD.** No hay que pagar más por ella.

Pero hay un malentendido que conviene aclarar: una Dashboard App **no** permite agregar una sección nueva al menú lateral de Chatwoot. Solo agrega una pestaña dentro del panel derecho de una conversación individual. No sirve para alojar un dashboard de indicadores. Para modificar el menú, el layout o crear pantallas nuevas hay que modificar el código fuente, lo cual solo es posible en self-hosted.

### 4.2 ¿Existe un plan "padre-hijo" donde Simplia sea la cuenta madre y cada cliente una subcuenta?

**No existe como producto comercial.** Chatwoot cobra siempre por agente, tanto en Cloud como en self-hosted. No tiene plan de agencia, revendedor ni MSP. Lo único parecido es un programa de **afiliados** (20% de comisión durante 12 meses por clientes referidos), que no aplica a nuestro modelo porque nosotros no referimos clientes a Chatwoot: los usamos como infraestructura.

**Sí existe el mecanismo técnico**, pero solo en self-hosted:

- Chatwoot es multi-tenant de forma nativa: una sola instalación puede alojar cuentas ilimitadas, una por cliente, con los datos aislados entre sí.
- La **Platform API** permite crear esas cuentas por código, automáticamente.
- **La Platform API no está disponible en Cloud.** Solo funciona en instalaciones self-hosted.

Traducido al negocio: self-hosted no nos ahorra licencias (no hay licencia que ahorrar, Community es gratis), pero sí nos ahorraría el trabajo manual de dar de alta cada cliente nuevo.

### 4.3 ¿Y lo de pagar 99 USD para quitar la marca de Chatwoot?

**La información que teníamos era incorrecta.** El detalle real:

| Escenario | Qué cuesta quitar la marca |
|---|---|
| Chatwoot Cloud | Solo en plan Enterprise: 99 USD por agente al mes |
| Self-hosted plan Premium | Incluido en 19 USD por agente al mes |
| Self-hosted Community (gratis) | Se puede personalizar modificando el código fuente. La documentación oficial del fabricante lo confirma explícitamente y la licencia MIT lo permite. |

**Con la arquitectura recomendada, este costo desaparece por completo.** Si el cliente nunca ve Chatwoot, no hay marca que ocultar. Es un problema que se evita en lugar de pagarse.

Advertencia para el acta: el fabricante declara que "desalienta" los casos de uso que compiten con su negocio, mencionando expresamente los "servicios de rebranding" y los clones de su producto Cloud. Nuestro caso no encaja ahí (usamos Chatwoot como componente de un producto distinto, que es justamente uno de los usos que la documentación alienta), pero convertir a Chatwoot en la cara visible de nuestro producto nos acercaría innecesariamente a esa zona gris.

---

## 5. El análisis central: ¿dónde vive el valor de nuestro producto?

Esta es la pregunta que decide todo lo demás. Si el valor estuviera en las conversaciones, tendría sentido vivir dentro de Chatwoot. Veamos el inventario real.

| Dato que hace valioso a SimpliaLeads | ¿Está en Chatwoot? | ¿Está en nuestro Supabase? |
|---|---|---|
| Conversaciones y mensajes | Sí | Sí (archivo histórico) |
| Contactos y etiquetas | Sí | Sí |
| Etapa del embudo y puntos de fuga | No | Sí |
| Lead scoring y perfiles de riesgo | No | Sí |
| Tiempos de respuesta y cumplimiento de SLA | Parcial | Sí |
| Prospectos calificados facturables (SQL) | No | Sí |
| Facturación, planes, períodos, cobranzas | No | Sí |
| Campañas de Meta Ads, gasto y conversiones | No | Sí |
| Citas agendadas y seguimientos del bot | No | Sí |
| Contexto de negocio y prompt del bot (BRE) | No | Sí |
| Gestión de equipo, roles y permisos del producto | No | Sí |
| Reportes con IA y envíos programados | No | Sí |

**Conclusión: Chatwoot aporta 2 de 12 categorías de datos.** Aproximadamente el 15% del producto.

### 5.1 Qué implicaría migrar el dashboard dentro de Chatwoot

Si tomáramos ese camino, esto es lo que realmente estaríamos firmando:

1. **Cambio de tecnología completo.** Nuestro equipo escribe React y TypeScript sobre Supabase. Chatwoot está escrito en Ruby on Rails con Vue. Habría que reescribir cada pantalla en un lenguaje y un framework que el equipo no usa hoy.
2. **Mantener un fork para siempre.** Cada actualización del fabricante obliga a reintegrar nuestros cambios y volver a probar todo. Ya tenemos evidencia de lo frágil que es esto: en la versión 4.5 del propio Chatwoot se rompió una función oficial de marca porque un dato dejó de exponerse internamente. Si eso le pasa a su propio código, un fork con veinte pantallas nuestras se rompe mucho antes.
3. **Perder diferenciación comercial.** El cliente vería que el producto es Chatwoot con nuestro logo. El costo de cambiarnos por otro proveedor bajaría para él, y nuestra propuesta de valor se diluiría.
4. **Pagarle al fabricante por alojar nuestro propio producto.** Cada agente que entre a esa interfaz es un cobro por agente.
5. **Quedar atados a un tercero en la capa más estratégica.** La cara del producto dependería del roadmap de otra empresa.

**Recomendación: no migrar. El dashboard es el producto; Chatwoot es infraestructura reemplazable.**

El único escenario donde la decisión contraria tendría sentido sería si nuestro cliente fuera un equipo de soporte que vive dentro de una bandeja de mensajes todo el día. No es el caso: nuestro cliente es el dueño de un negocio que quiere prospectos y citas, y el bot atiende las conversaciones por él. **La bandeja es una pantalla secundaria de nuestro producto, no el producto.**

---

## 6. Cloud vs Self-hosted: análisis a fondo

### 6.1 Precios oficiales vigentes (julio 2026)

**Chatwoot Cloud** (precios por agente al mes, facturación anual):

| Plan | Precio | Agentes | Conversaciones | Retención de datos |
|---|---|---|---|---|
| Hacker | 0 USD | Hasta 2 | 500 al mes | 30 días |
| **Startups (el nuestro)** | **19 USD** | Ilimitados | Ilimitadas con fair use | 1 año |
| Business | 39 USD | Ilimitados | Ilimitadas con fair use | 2 años |
| Enterprise | 99 USD | Ilimitados | Ilimitadas con fair use | 3 años |

**Chatwoot Self-hosted** (por agente al mes, facturación anual):

| Plan | Precio | Qué agrega |
|---|---|---|
| Community Edition | 0 USD | Todo el producto base, licencia MIT, sin soporte del fabricante |
| Premium Support | 19 USD | Marca personalizada, Captain AI, capacidad de agente, roles y permisos, soporte prioritario |
| Enterprise Edition | 99 USD | Lo anterior más SSO/SAML y políticas de SLA |

**Hallazgo relevante: pagar la licencia self-hosted casi nunca nos conviene.** Se cobra por agente igual que Cloud, así que 60 clientes con un agente cada uno costarían 1.140 USD al mes en cualquiera de los dos. Self-hosted solo tiene sentido económico en su versión **Community**, que es gratuita.

### 6.2 Qué funciones incluye cada plan (matriz verificada)

| Función | Hacker | **Startups 19** | Business 39 | Enterprise 99 | Self-hosted Community |
|---|---|---|---|---|---|
| Todos los canales (WhatsApp, IG, FB, email) | No | **Sí** | Sí | Sí | Sí |
| Acceso por API y webhooks | No | **Sí** | Sí | Sí | Sí |
| Dashboard Apps (pestañas embebidas) | No | **Sí** | Sí | Sí | Sí |
| Atributos personalizados (interfaz) | No | **No** | Sí | Sí | Sí |
| Atributos personalizados (por API) | No | **Sí (verificado)** | Sí | Sí | Sí |
| Reglas de automatización | No | No | Sí | Sí | Sí |
| Equipos | No | No | Sí | Sí | Sí |
| Campañas | No | No | Sí | Sí | Sí |
| Quitar la marca Chatwoot | No | No | No | Sí | Sí (por código) |
| Platform API (crear cuentas por código) | No | **No** | No | No | **Sí** |

**Hallazgo crítico verificado en producción el 28 de julio de 2026:** la matriz comercial de Chatwoot lista "atributos personalizados" como función del plan Business de 39 USD. Ese bloqueo aplica **solo a la interfaz gráfica**, no al API. Se comprobó contra la cuenta Cloud `160227` en plan Startups: nuestro aprovisionamiento automático creó correctamente las 10 etiquetas estándar, los 18 atributos de contacto y las 2 integraciones de webhook.

**Impacto en la decisión:** este era el argumento técnico más fuerte a favor de self-hosted y quedó descartado con evidencia. El plan de 19 USD nos alcanza.

### 6.3 Límites de uso justo del plan Startups

Estos límites no son contractuales duros, pero conviene tenerlos presentes:

| Límite | Valor en Startups | Nuestra situación |
|---|---|---|
| Mensajes por agente al mes | Aproximadamente 10.000 | **Punto de atención**: usamos 1 agente por cliente. Un bot de WhatsApp activo puede acercarse a ese techo. |
| Contactos por agente | 10.000 | Holgado para el perfil de cliente actual |
| Bandejas de entrada | 10 más 5 por agente | Holgado |
| Retención de datos | 1 año | **Mitigado**: archivamos el histórico en nuestro Supabase, no dependemos de la retención de Chatwoot |

**Acción recomendada:** monitorear mensajes por cuenta y activar una alerta al 70% del umbral. Si un cliente lo supera de forma sostenida, se le agrega un segundo agente (19 USD adicionales) o se negocia el límite con soporte, que la política permite expresamente.

### 6.4 Costo real de self-hosted en Railway

Nuestro proveedor actual cobra por consumo: 20 USD por vCPU al mes, 10 USD por GB de RAM al mes, 0,15 USD por GB de almacenamiento y 0,05 USD por GB de tráfico de salida, más 20 USD por asiento del plan Pro.

Dimensionamiento realista de **una sola instalación multi-tenant** capaz de atender entre 20 y 60 clientes:

| Componente | Recursos | Costo mensual |
|---|---|---|
| Aplicación Rails (Puma) | 2 vCPU / 4 GB RAM | 80 USD |
| Procesador de tareas (Sidekiq) | 1 vCPU / 2 GB RAM | 40 USD |
| PostgreSQL con pgvector | 2 vCPU / 4 GB RAM / 50 GB disco | 87 USD |
| Redis | 0,5 vCPU / 1 GB RAM | 20 USD |
| Tráfico de salida estimado | 20 GB | 1 USD |
| Plan Railway Pro | 1 asiento | 20 USD |
| **Total operación** | | **248 USD** |
| Ambiente de pruebas (recomendado, no opcional en la práctica) | Dimensión reducida | 60 USD |
| **Total realista** | | **~308 USD/mes** |

A esto hay que sumarle el costo del tiempo de ingeniería, que es el que suele subestimarse.

### 6.5 El incidente de lentitud: diagnóstico honesto

En nuestra experiencia con self-hosted, el dashboard tardaba en cargar las conversaciones. Es importante separar las dos causas, porque **solo una se resuelve cambiando de hosting**.

**Causa 1, atribuible a self-hosted: instancias sub-dimensionadas.** Tenemos una medición propia registrada: crear 28 etiquetas y atributos de forma secuencial tardó aproximadamente 64 segundos en una de nuestras instancias. Eso no es una API lenta por diseño, es un servidor sin CPU suficiente. Chatwoot ejecuta cuatro procesos que compiten entre sí (aplicación web, procesador de tareas, base de datos y caché); en contenedores pequeños, cualquiera de ellos ahoga a los demás.

**Causa 2, NO atribuible a self-hosted y que persistirá en Cloud: el camino de lectura.** Hoy el dashboard pide la lista de conversaciones **en vivo** a Chatwoot cada vez que se abre. Ese pedido atraviesa tres saltos de red (navegador, nuestra función intermedia en Supabase, y Chatwoot), posiblemente en tres regiones geográficas distintas. Además, el endpoint que lista conversaciones es de los más pesados de Chatwoot.

**Corrección arquitectónica requerida en ambos escenarios:**

- **Lectura** (lista de conversaciones, historial, búsqueda, filtros): servir desde **nuestro Supabase**, que ya tiene el archivo sincronizado. Respuesta prácticamente instantánea, sin depender de la latencia de Chatwoot ni consumir sus límites.
- **Escritura y tiempo real** (enviar un mensaje, recibir el que llega): sí contra Chatwoot en vivo, mediante su API de mensajes y su canal de WebSocket.

Nuestra propia documentación de arquitectura ya define este patrón de snapshot para el resto del dashboard. Simplemente no está aplicado todavía a la pestaña de Conversaciones.

**Conclusión: cambiar a Cloud mejorará la velocidad, pero sin esta corrección el dashboard seguirá siendo más lento de lo que debería.** La corrección es obligatoria en cualquier escenario.

### 6.6 Disponibilidad y riesgo operativo

| Dimensión | Cloud | Self-hosted consolidado |
|---|---|---|
| Quién responde ante una caída | El fabricante, con equipo dedicado | Nosotros, a cualquier hora |
| Radio de impacto de una caída | Compartido con todos sus clientes, pero es su negocio mantenerlo arriba | **Todos nuestros clientes caen a la vez** |
| Respaldos | Incluidos | A nuestro cargo, con verificación de restauración |
| Monitoreo | Incluido | A implementar y sostener |
| Actualizaciones de seguridad | Automáticas | Manuales, con ventana de exposición |

El riesgo de concentración es el argumento más serio contra self-hosted en nuestra etapa actual: **una sola instalación mal actualizada un domingo deja sin servicio a los 20 clientes al mismo tiempo**, con impacto contractual directo.

### 6.7 Actualizaciones y mantenimiento del software

En Cloud, las actualizaciones son invisibles y no requieren trabajo nuestro.

En self-hosted, la documentación oficial advierte que **no se pueden saltar versiones**: hay que actualizar iterativamente por versiones intermedias. Existe evidencia pública abundante de que estas migraciones fallan con frecuencia; entre los casos documentados por la propia comunidad del fabricante figuran fallos de migración de la versión 3 a la 4 por el cambio a la extensión pgvector, errores de tablas inexistentes durante la preparación de la base de datos, y fallos de arranque en contenedores nuevos.

Si en algún momento se opta por self-hosted, la disciplina mínima sería:

1. Un repositorio propio con el original del fabricante configurado como fuente remota.
2. Nuestros cambios en una rama separada, reintegrados por versión publicada, nunca mezclados en la rama principal.
3. Una automatización que **detecte** versiones nuevas y abra una propuesta de actualización, **sin desplegar automáticamente**.
4. Un ambiente de pruebas obligatorio antes de producción.
5. Regla de oro: **minimizar la cantidad de cambios propios**. Cada modificación es algo que hay que volver a probar en cada actualización, para siempre.

### 6.8 Consideración adicional sobre integraciones en self-hosted multi-tenant

Un detalle poco conocido y confirmado por el equipo del fabricante: en una instalación self-hosted, **las credenciales de integración con Facebook e Instagram se configuran a nivel de instalación, no por cliente**. Es decir, todos nuestros clientes compartirían una única aplicación de Meta registrada por Simplia.

- **A favor:** menos fricción en el onboarding, el cliente no tendría que crear su propia app.
- **En contra:** un único punto de falla regulatorio. Si Meta suspende esa aplicación por el comportamiento de un cliente, **se caen los canales de todos**.

En Cloud este riesgo no existe de la misma forma, porque la infraestructura de canales es del fabricante.

---

## 7. Proyección financiera a tres años

### 7.1 Supuestos

| Supuesto | Valor | Origen |
|---|---|---|
| Meta de captación | 20 clientes nuevos por año | Objetivo comercial definido |
| Clientes promedio activos año 1 | 10 | Alta progresiva a lo largo del año |
| Clientes promedio activos año 2 | 30 | Acumulado con nueva captación |
| Clientes promedio activos año 3 | 50 | Acumulado con nueva captación |
| Agentes por cliente | 1 | El bot; el cliente no entra a Chatwoot |
| Mezcla de planes SimpliaLeads | 60% Starter, 30% Growth, 10% Scale | Estimación comercial conservadora |
| Costo interno de ingeniería | 35 USD por hora | Parámetro ajustable |
| Mantenimiento self-hosted | 4 horas al mes | Estimación conservadora sin incidentes graves |
| Proyecto inicial de consolidación self-hosted | 120 horas | Migración, multi-tenant, Platform API, monitoreo |

### 7.2 Escenario A: Chatwoot Cloud (recomendado)

| Concepto | Año 1 | Año 2 | Año 3 | Total |
|---|---|---|---|---|
| Clientes promedio activos | 10 | 30 | 50 | — |
| Suscripción Chatwoot (19 USD × 12 meses) | 2.280 USD | 6.840 USD | 11.400 USD | 20.520 USD |
| Infraestructura propia | 0 USD | 0 USD | 0 USD | 0 USD |
| Ingeniería de mantenimiento | 0 USD | 0 USD | 0 USD | 0 USD |
| **Total** | **2.280 USD** | **6.840 USD** | **11.400 USD** | **20.520 USD** |

### 7.3 Escenario B: Self-hosted Community consolidado

| Concepto | Año 1 | Año 2 | Año 3 | Total |
|---|---|---|---|---|
| Licencias Chatwoot | 0 USD | 0 USD | 0 USD | 0 USD |
| Infraestructura Railway | 3.100 USD | 3.700 USD | 4.300 USD | 11.100 USD |
| Proyecto inicial (120 h × 35 USD) | 4.200 USD | 0 USD | 0 USD | 4.200 USD |
| Mantenimiento (48 h/año × 35 USD) | 1.680 USD | 1.680 USD | 1.680 USD | 5.040 USD |
| **Total** | **8.980 USD** | **5.380 USD** | **5.980 USD** | **20.340 USD** |

### 7.4 Comparación y lectura

| | Año 1 | Año 2 | Año 3 | **Total 3 años** |
|---|---|---|---|---|
| Cloud | 2.280 USD | 6.840 USD | 11.400 USD | **20.520 USD** |
| Self-hosted | 8.980 USD | 5.380 USD | 5.980 USD | **20.340 USD** |
| Diferencia a favor de self-hosted | −6.700 USD | +1.460 USD | +5.420 USD | **+180 USD** |

**A tres años, con la meta de 20 clientes por año, las dos opciones cuestan esencialmente lo mismo: la diferencia es de 180 dólares sobre veinte mil.** Está dentro del margen de error de cualquiera de los supuestos.

Pero los perfiles de riesgo son radicalmente distintos:

- **Cloud** cuesta menos en el año 1 (que es cuando el flujo de caja más aprieta), no requiere trabajo de ingeniería, y el riesgo de caída es del proveedor.
- **Self-hosted** exige 6.700 dólares adicionales el primer año, desvía 120 horas de ingeniería que podrían usarse en el producto, y concentra el riesgo de caída en nosotros.
- El punto donde self-hosted realmente gana es **a partir del año 4**, cuando el volumen supere los 70-80 clientes y la diferencia anual pase de 8.000 USD.

### 7.5 Contexto de márgenes

Nuestros planes comerciales: Starter 149 USD, Growth 549 USD, Scale 1.099 USD mensuales.

Con la mezcla proyectada de 60/30/10, en el año 3 con 50 clientes activos:

| Concepto | Monto anual |
|---|---|
| Ingresos estimados | 218.400 USD |
| Costo Chatwoot Cloud | 11.400 USD |
| **Chatwoot como porcentaje de ingresos** | **5,2%** |

Como referencia por cliente individual:

| Plan del cliente | Cobramos al mes | Chatwoot cuesta | Porcentaje |
|---|---|---|---|
| Starter | 149 USD | 19 USD | 12,8% |
| Growth | 549 USD | 19 USD | 3,5% |
| Scale | 1.099 USD | 19 USD | 1,7% |

**Lectura de negocio: el costo de Chatwoot no es una palanca relevante de rentabilidad a nuestra escala.** Optimizarlo a costa de riesgo operativo y horas de ingeniería es optimizar la variable equivocada. La palanca real está en subir la mezcla hacia Growth y Scale.

---

## 8. Decisión recomendada

### 8.1 La recomendación

**Permanecer en Chatwoot Cloud, plan Startups de 19 USD por agente al mes**, con estas cinco decisiones asociadas:

1. **Chatwoot permanece invisible para el cliente.** No se construye interfaz de cliente dentro de Chatwoot.
2. **Dejar de desplegar una instancia self-hosted por negocio.** Esa configuración combina los costos de self-hosted con ninguna de sus ventajas.
3. **Corregir el camino de lectura del dashboard** (lectura desde Supabase, escritura y tiempo real contra Chatwoot). Es obligatorio en cualquier escenario.
4. **Completar la bandeja de conversaciones** dentro de nuestro dashboard.
5. **Construir el asistente de IA** en nuestro dashboard, no dentro de Chatwoot.

### 8.2 Por qué cambió la recomendación preliminar

Un análisis previo recomendaba self-hosted. La conclusión se invirtió por evidencia nueva, no por cambio de criterio. Se documenta para trazabilidad de la decisión:

| Argumento original a favor de self-hosted | Estado tras la verificación |
|---|---|
| "Los atributos personalizados cuestan 39 USD en Cloud" | **Descartado.** Verificado en la cuenta 160227: el aprovisionamiento funciona en el plan de 19 USD. El bloqueo es solo de interfaz. |
| "Se ahorra mucho dinero" | **Relativizado.** A tres años la diferencia es de 180 USD, y el ahorro solo aparece después del año 4. |
| "Quitar la marca cuesta 99 USD" | **Irrelevante.** Con Chatwoot invisible, no hay marca que quitar. |
| "La API es más rápida y sin límites" | **Invertido.** Nuestra experiencia medida fue exactamente la contraria. |
| "La Platform API automatiza el alta de clientes" | **Sigue siendo válido.** Es el único argumento que se sostiene, y no es urgente: dar de alta un cliente manualmente toma unos 10 minutos, lo que a 20 clientes por año equivale a poco más de 3 horas anuales. |

### 8.3 Disparadores para revisar esta decisión

Esta decisión no es permanente. Se revisa cuando se cumpla **cualquiera** de estos cuatro criterios, y no antes:

| # | Disparador | Umbral concreto |
|---|---|---|
| 1 | Volumen de clientes | Superar 60 clientes activos (Chatwoot supera los 1.140 USD mensuales) |
| 2 | Presión de límites de uso | Dos o más clientes superando de forma sostenida los 10.000 mensajes por agente al mes |
| 3 | Carga operativa del alta manual | El alta de clientes consume más de 8 horas al mes |
| 4 | Necesidad funcional | Se requiere una funcionalidad que solo exista en self-hosted |

### 8.4 Por qué esta decisión no nos encierra

La migración futura a self-hosted es barata porque la arquitectura ya está preparada:

- Guardamos la dirección de la instancia de Chatwoot **por organización** en la base de datos, no como configuración global.
- Todas las llamadas pasan por una función intermedia única, no dispersas por el código.
- El aprovisionamiento de etiquetas, atributos y webhooks ya es automático e idempotente.

**Migrar un cliente a self-hosted el día de mañana consiste en cambiarle una dirección y un token.** El costo de equivocarnos hoy es bajo, lo cual refuerza la decisión de tomar el camino de menor riesgo ahora.

---

## 9. El asistente de IA en el dashboard

### 9.1 Corrección de un supuesto importante

La idea original planteaba que, teniendo el token de acceso de Chatwoot, el asistente podría interpretar todos los datos del negocio. **Eso no es correcto.**

| Pregunta de ejemplo | ¿Chatwoot puede responderla? |
|---|---|
| "¿Existe esta persona en el registro?" | Sí |
| "¿Cuántas conversaciones entraron hoy?" | Sí |
| "¿Cuánto vendí este mes?" | **No.** Ese dato está en nuestro Supabase. |
| "¿Cuántos prospectos calificados llevo?" | **No** |
| "¿Qué campaña me trajo más citas?" | **No** |
| "¿Cuándo se me renueva el plan?" | **No** |

Un asistente alojado dentro de Chatwoot sería ciego a la mayoría de las preguntas que el cliente realmente quiere hacer. **Este es, de hecho, el argumento más contundente a favor de mantener el dashboard como producto principal.**

### 9.2 Arquitectura propuesta

El asistente vive en el menú lateral del dashboard, respaldado por una función de servidor que expone al modelo de lenguaje un conjunto **cerrado** de herramientas de solo lectura:

```
Asistente (menú lateral del dashboard)
  |
  +-- Función servidor "assistant" (Supabase Edge Function)
        |
        +-- buscar_contacto(nombre | telefono | email)     -> Chatwoot
        +-- conversaciones_del_dia(fecha)                  -> Chatwoot
        +-- metricas_funnel(desde, hasta)                  -> Supabase
        +-- resumen_facturacion(mes)                       -> Supabase
        +-- citas_agendadas(rango)                         -> Supabase
        +-- rendimiento_ads(campana, rango)                -> Supabase
        +-- estado_suscripcion()                           -> Supabase
```

Ya contamos con la infraestructura base: la clave global de OpenAI y el precedente de los reportes generados con IA.

### 9.3 Cómo se evita que el asistente invente respuestas

Esta fue una preocupación explícita del equipo y es la correcta. La solución no está en el prompt, está en el diseño:

1. **Sin consultas libres a la base de datos.** El modelo únicamente puede invocar las funciones de la lista. No redacta consultas propias, por lo que no puede inventar datos ni acceder a tablas no previstas.
2. **La identidad del negocio la fija el servidor.** El identificador de organización se toma de la sesión autenticada, jamás de un parámetro que el modelo pueda elegir. Este punto es de seguridad crítica: ya tuvimos un incidente de acceso entre organizaciones por una función sin esa validación, corregido en julio de 2026. Un asistente con acceso libre sería ese mismo error, pero automatizado y a escala.
3. **Todas las herramientas son de solo lectura.** El asistente informa; no modifica, no envía mensajes, no cambia configuraciones.
4. **Si ninguna herramienta devuelve el dato, la respuesta obligatoria es "no tengo ese dato".** Prohibido deducir, estimar o extrapolar. Esta sola regla elimina la mayor parte de las alucinaciones posibles.
5. **Cada cifra se acompaña de su fuente y su período.** Por ejemplo: "43 prospectos calificados entre el 1 y el 28 de julio, según el módulo de facturación". Esto convierte la respuesta en algo verificable por el usuario.
6. **Alcance restringido al negocio.** Fuera del dominio comercial del cliente, el asistente declina responder.

### 9.4 Costo estimado del asistente

Con el modelo GPT-5.4 Mini (0,75 USD por millón de tokens de entrada y 4,50 USD por millón de salida) y un consumo típico de 10.000 tokens de entrada y 600 de salida por consulta:

| Escenario | Consultas al mes | Costo mensual | Costo anual |
|---|---|---|---|
| Año 1 (10 clientes, 150 consultas c/u) | 1.500 | 15 USD | 180 USD |
| Año 2 (30 clientes) | 4.500 | 45 USD | 540 USD |
| Año 3 (50 clientes) | 7.500 | 75 USD | 900 USD |
| Año 3 con modelo superior (GPT-5.4) | 7.500 | 255 USD | 3.060 USD |

**El asistente es económicamente irrelevante frente a su valor percibido.** Incluso con el modelo más caro, representa menos del 1,5% de los ingresos proyectados. Es una de las inversiones de mayor retorno disponibles.

### 9.5 Diferencia con Captain AI de Chatwoot

Conviene no confundirlos, porque son productos distintos:

| | Captain AI (Chatwoot) | Asistente SimpliaLeads |
|---|---|---|
| A quién responde | Al cliente final del negocio | Al dueño del negocio |
| Qué responde | Preguntas de soporte desde un centro de ayuda | Métricas comerciales y operativas propias |
| Qué datos ve | Conversaciones y artículos de ayuda | Todo el ecosistema SimpliaLeads |
| Cómo se cobra | Créditos, 20 USD por cada 1.000 | Consumo directo de tokens |
| Incluido en nuestro plan | 300 créditos mensuales | No aplica |

No compiten. Captain AI podría incluso usarse más adelante para atención de primer nivel, pero no resuelve el caso de uso planteado.

---

## 10. Hoja de ruta recomendada

| Fase | Qué se hace | Por qué ahora | Dependencia |
|---|---|---|---|
| **0. Decisión** | Formalizar: Cloud, Chatwoot invisible, sin instancia por negocio | Desbloquea todo lo demás | Aprobación de dirección |
| **1. Corregir lectura** | Lista e historial de conversaciones desde Supabase; escritura y tiempo real contra Chatwoot | Resuelve la lentitud que motivó el debate | Ninguna |
| **2. Bandeja completa** | Responder mensajes, tiempo real, adjuntos, notas privadas, asignar, resolver | Es la funcionalidad que el cliente pide | Fase 1 |
| **3. Asistente de IA** | Menú lateral, herramientas cerradas de solo lectura | Diferenciación competitiva alta, costo bajo | Fase 1 |
| **4. Monitoreo de límites** | Alerta al 70% del umbral de mensajes por cuenta | Evita sorpresas con el fair use | Ninguna |
| **5. Revisión** | Evaluar disparadores de la sección 8.3 | Decisión informada, no por intuición | Trimestral |

### 10.1 Qué NO se hace

Explicitar lo descartado evita que el debate se reabra sin información nueva:

- No se migra el dashboard dentro de Chatwoot.
- No se construyen Dashboard Apps de cara al cliente (sí podrían usarse para uso interno del equipo de soporte de Simplia).
- No se hace un fork del código de Chatwoot.
- No se paga plan Enterprise para quitar la marca.
- No se despliegan instancias self-hosted por negocio.

---

## 11. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Chatwoot sube precios | Media | Medio | La arquitectura permite migrar a self-hosted cambiando una dirección y un token por cliente. Se revisa contra los disparadores de 8.3. |
| Un cliente supera el fair use | Media | Bajo | Monitoreo con alerta al 70%. Solución: agregar un agente (19 USD) o negociar el límite, que la política permite. |
| Chatwoot cambia su licencia o modelo comercial | Baja | Alto | La versión Community bajo licencia MIT ya publicada no puede revocarse retroactivamente. Es nuestra red de seguridad permanente. |
| Caída prolongada de Chatwoot Cloud | Baja | Alto | Es responsabilidad contractual del proveedor. Nuestro archivo en Supabase mantiene el dashboard funcionando en modo lectura. |
| Dependencia de un proveedor único | Media | Medio | Chatwoot se mantiene como componente reemplazable, nunca como cara del producto. Esta es precisamente la razón de la sección 5. |
| El asistente de IA entrega datos de otro cliente | Baja | **Crítico** | Identificador de organización fijado en el servidor desde la sesión. Herramientas cerradas y de solo lectura. Pruebas explícitas de aislamiento entre organizaciones antes de publicar. |
| El asistente inventa cifras | Media | Alto | Regla obligatoria de "no tengo ese dato". Toda cifra citada con fuente y período. |
| Costo de Cloud crece más rápido que los ingresos | Baja | Medio | Solo ocurriría con una mezcla muy sesgada a Starter. Se mitiga comercialmente, empujando hacia Growth y Scale. |

---

## 12. Preguntas adicionales que abrió el análisis

Preguntas que no formaban parte del debate original pero que conviene dejar respondidas.

**¿De quién son los datos de conversación de nuestros clientes?**
Del negocio cliente. Nosotros somos el encargado del tratamiento. En Cloud, los datos residen en la infraestructura del fabricante; en self-hosted, en la nuestra. Si un cliente exige que sus datos residan en un territorio específico, self-hosted es la única opción que lo garantiza. Ningún cliente lo ha exigido hasta hoy, pero conviene anticiparlo en el contrato.

**¿Qué pasa cuando un cliente se va?**
Debemos poder entregarle su información y eliminarla de forma verificable. Ya contamos con un procedimiento de borrado completo de un negocio. Recomendación: agregar la exportación de conversaciones al procedimiento de baja, hoy inexistente.

**¿Podríamos cambiar Chatwoot por otro motor en el futuro?**
Sí, y esa es exactamente la razón de mantenerlo invisible. Como todas las llamadas pasan por una única función intermedia y el cliente no conoce Chatwoot, sustituirlo sería un proyecto técnico acotado y **totalmente transparente para el cliente**. Si el dashboard viviera dentro de Chatwoot, sería imposible sin rehacer el producto.

**¿Cuánto costaría migrar de Cloud a self-hosted más adelante?**
El proyecto de consolidación se estima en 120 horas (aproximadamente 4.200 USD), más la migración de datos por cliente. La estructura actual ya lo contempla, por lo que el costo no crece con el número de clientes de forma proporcional.

**¿El costo de WhatsApp está incluido?**
No. Los precios de este documento cubren únicamente Chatwoot. Los costos de la API de WhatsApp Business de Meta se facturan aparte y son independientes de la decisión Cloud versus self-hosted.

**¿Necesitaremos más de un agente por cliente?**
Solo si el negocio cliente quiere que sus propios empleados respondan **y** necesitamos saber quién respondió qué. Con nuestro modelo actual (el bot atiende, y quien responde manualmente lo hace desde nuestro dashboard con una identidad compartida), un agente por cliente es suficiente. Si más adelante ofrecemos atribución por persona, cada empleado del cliente sumaría 19 USD mensuales, un costo que debe trasladarse al precio del plan.

**¿Qué pasa si Meta suspende la aplicación de integración?**
En Cloud, la infraestructura de canales es del fabricante y el riesgo está distribuido. En self-hosted multi-tenant, todos nuestros clientes compartirían una única aplicación de Meta registrada por Simplia, y una suspensión los afectaría a todos simultáneamente. Es un riesgo adicional de self-hosted que no suele considerarse en las comparaciones de costo.

**¿La retención de 1 año del plan Startups nos limita?**
No, porque archivamos el histórico en nuestro Supabase de forma independiente. Es importante mantener ese archivado funcionando: es lo que nos desacopla de la política de retención del proveedor.

**¿Conviene usar Dashboard Apps para algo?**
Sí, pero para **uso interno de Simplia**: que nuestro equipo de soporte vea el contexto comercial de un lead (puntaje, etapa, estado de facturación) sin salir de Chatwoot. De cara al cliente, no, porque el cliente no entra a Chatwoot.

**¿Y si el fabricante desaparece o es adquirido?**
La versión Community bajo licencia MIT ya publicada no puede revocarse. En el peor escenario, desplegamos esa versión y continuamos. Es la ventaja estructural de haber elegido una base de código abierta, y se conserva íntegra con la decisión recomendada.

---

## 13. Conclusión

El debate se planteó como una elección de infraestructura, pero en el fondo era una pregunta de estrategia de producto: **¿quién es dueño de la relación con el cliente y de la experiencia?**

La respuesta es que **el dashboard de SimpliaLeads es el producto y debe seguir siéndolo**. Chatwoot es un componente de infraestructura excelente, económico y reemplazable, y su mayor valor estratégico consiste precisamente en permanecer invisible y reemplazable.

Sobre el hosting, los números son inusualmente claros: a tres años y con la meta de 20 clientes anuales, **ambas opciones cuestan prácticamente lo mismo**, pero Cloud cuesta menos cuando más importa (el primer año), no consume horas de ingeniería y no concentra el riesgo de caída en nosotros. Self-hosted vuelve a ser la respuesta correcta cuando superemos los 60 clientes, y para entonces la arquitectura actual ya permite migrar cambiando una dirección y un token por cliente.

El esfuerzo de ingeniería que se estaba considerando destinar a operar infraestructura rinde mucho más invertido en lo que el cliente sí ve: una bandeja de conversaciones rápida y completa, y un asistente de IA que responde sobre su negocio. Ninguna de las dos cosas requiere cambiar de hosting, y ambas son diferenciación competitiva real.

---

## 14. Anexo: fuentes consultadas

Toda la información de precios, planes y limitaciones fue verificada contra fuentes primarias en julio de 2026.

| Tema | Fuente |
|---|---|
| Precios y matriz de planes Cloud | Página oficial de precios de Chatwoot |
| Precios y matriz self-hosted | Página oficial de precios self-hosted de Chatwoot |
| Límites de uso justo | Política de Fair Use de Chatwoot Cloud |
| Restricciones de uso, reventa y marca | Preguntas frecuentes de la documentación oficial para desarrolladores |
| Licencia del código abierto y del directorio enterprise | Archivos de licencia del repositorio oficial en GitHub |
| Disponibilidad de la Platform API | Documentación oficial de APIs y wiki del repositorio |
| Funciones premium y banderas de funcionalidad | Archivo de configuración de funcionalidades del repositorio oficial |
| Dashboard Apps | Guía de usuario oficial |
| Conexión en tiempo real por WebSocket | Guía de usuario oficial |
| Proceso y problemas de actualización | Documentación de despliegue y reportes públicos de la comunidad |
| Integraciones a nivel de instalación | Respuesta de mantenedor oficial en el foro del repositorio |
| Precios de infraestructura | Tarifas publicadas de Railway, julio de 2026 |
| Precios de modelos de IA | Tarifas publicadas de la API de OpenAI, julio de 2026 |
| Verificación de aprovisionamiento en plan Startups | Prueba propia en la cuenta Cloud 160227, 28 de julio de 2026 |
| Medición de lentitud en self-hosted | Registro propio de aprovisionamiento secuencial, documentación interna del repositorio |
| Estado global e incidentes de Chatwoot | Página oficial `https://status.chatwoot.com/` |
| Contrato del endpoint `/index.json` | Documentación oficial de Better Stack, “JSON API status” |

---

## 15. Control operativo del proveedor

La decisión de mantener Chatwoot Cloud exige un control operativo explícito: una caída o
degradación del proveedor puede afectar a varios negocios al mismo tiempo, aunque
SimpliaLeads, Supabase y el dashboard sigan disponibles.

Desde el 29 de julio de 2026 el repositorio incluye el módulo **Operación → Estado de
servicios** en `/admin` y un indicador permanente en la cabecera. El monitor consulta cada
cinco minutos el endpoint JSON público oficial de Better Stack
(`https://status.chatwoot.com/index.json`); no interpreta colores ni raspa HTML. Conserva
estado global, componentes, incidentes, versiones de sus actualizaciones y evidencia de cada
ejecución durante 90 días.

Reglas operativas:

- `degraded` se muestra como **Degradación parcial**: algunas operaciones pueden fallar sin
  que el proveedor completo esté caído.
- El estado vigente se toma del campo `status`; `availability` es únicamente histórico.
- Si no existe una verificación exitosa en los últimos 15 minutos se muestra **Sin
  verificar**, aunque el último valor almacenado haya sido operativo.
- El primer backfill no envía correos históricos. Si hay un incidente activo, se envía solo
  un resumen del estado vigente.
- Incidente nuevo, actualización, resolución, tercer fallo consecutivo y recuperación se
  entregan por Resend a una lista técnica propia, inicialmente
  `justin.gomezcoello@simpliaconsulting.com`.
- El texto original del proveedor se conserva sin traducción automática. Ningún contenido se
  publica automáticamente a clientes.
- Simplia puede acusar y asignar un incidente, escribir una nota interna y publicar un aviso
  manual en español para todos los negocios o una selección. El cierre del incidente no
  cierra silenciosamente ese aviso.
- Los avisos clientes no revelan el nombre del proveedor ni detalles internos salvo que el
  autor lo escriba deliberadamente.

La fuente oficial refleja el estado global de Chatwoot. No sustituye el diagnóstico por
organización de credenciales, webhooks, sincronización o configuración de canales.

El diseño técnico, el modelo de datos, la seguridad, el flujo de incidentes, el runbook y la
evidencia productiva se mantienen en el manual específico
`docs/provider-status/MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md`.
