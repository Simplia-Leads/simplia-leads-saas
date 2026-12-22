-- SL-LEGAL-001 v1.4 (Programa FUNDADOR100) — Términos y Condiciones de Uso y
-- Contratación de SimpliaLeads, variante específica para el código de descuento
-- FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md).
--
-- Reemplaza (archiva) la v1.3 del MISMO code ('simplialeads-fundador100'): trae el
-- mismo cambio de la sección 13 que la v1.2 del contrato general (SL-LEGAL-002 prevalece
-- sobre esa sección, y un SQL calificado puede contar sin datos de contacto cuando la
-- configuración del Cliente pasa al equipo sin pedirlos). El resto del documento no
-- cambió.
--
-- ⚠️ PENDIENTE DE REVISIÓN LEGAL antes de producción, igual que la v1.2 del general.
--
-- La corrección que trajo la v1.3 sigue vigente: el onboarding del Programa FUNDADOR100
-- se paga SIEMPRE en 2 cuotas, sin mencionar la opción de un solo pago.
--
-- ⚠️ Conocido y aceptado a propósito (decisión del dueño, 2026-11-26): el checkout
-- SIGUE ofreciendo ambas modalidades de onboarding para FUNDADOR100 (billing_discounts
-- .onboarding_fee_overrides = {"single": 300, "two_payments": 150}, sin cambios) — el
-- contrato ya no menciona la de pago único, pero el checkout no se restringió a
-- propósito. No "corrijas" esto sin que el dueño lo pida: ya se preguntó explícitamente
-- y se eligió dejar el checkout como estaba.
--
-- Documento independiente de 'simplialeads-mvp': no reemplaza ni archiva el contrato
-- general. FUNDADOR15 y el resto de clientes siguen bajo SL-LEGAL-001 v1.1 con su
-- permanencia mínima de 3 meses. payments-onboarding-api elige cuál mostrar y cuál
-- validar en getCheckoutCatalog/acceptTerms según el código de descuento resuelto para
-- ese checkout (resolveCheckoutTermsCode).
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con `node scripts/legal/build-terms-migration.mjs`.

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'simplialeads-fundador100'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    'simplialeads-fundador100',
    '1.4',
    'Términos y Condiciones de Uso y Contratación de SimpliaLeads — Programa FUNDADOR100',
    $terms$
**Versión:** 1.4 (Programa FUNDADOR100)

**Última actualización:** 21 de diciembre de 2026

**Proveedor:** SIMPLIA SERVICIOS S.A.S.

**RUC:** 1793224254001

**Domicilio:** Av. 10 de Agosto N19-86 y Río de Janeiro (esquina), Quito, Ecuador

**Producto:** SimpliaLeads

**Correo de contacto:** gerencia@simpliaconsulting.com

**Canal de soporte:** gerencia@simpliaconsulting.com

Estos Términos y Condiciones de Uso y Contratación regulan el acceso, registro, contratación, onboarding, activación, uso, facturación, soporte, tratamiento de datos personales, uso de inteligencia artificial, integraciones, suspensión, cancelación y terminación del servicio SimpliaLeads.

El Cliente acepta expresa e íntegramente estos Términos al marcar la casilla de aceptación y hacer clic en el botón "Acepto los Términos y Condiciones" dentro del onboarding de SimpliaLeads. El pago, la carga de comprobantes, el acceso o el uso de la plataforma no sustituyen este mecanismo de aceptación.

Estos Términos están diseñados para relaciones comerciales de naturaleza empresarial o B2B. Si una persona natural contrata SimpliaLeads para fines ajenos a una actividad empresarial, profesional o comercial, podrán aplicar adicionalmente las normas de protección al consumidor que correspondan.

# Condiciones específicas del Programa FUNDADOR100

Estos Términos aplican exclusivamente a los Clientes que contraten SimpliaLeads utilizando el código FUNDADOR100 (el "Programa FUNDADOR100"). Las condiciones de esta sección son específicas y prevalecen sobre cualquier disposición general de estos Términos que las contradiga, incluidas las secciones 10, 14, 15, 16 y 21.

El Cliente del Programa FUNDADOR100 tiene derecho a lo siguiente:

- 100 SQLs incluidos por ciclo de facturación, que se renuevan cada mes. Los SQLs no utilizados en un ciclo no se acumulan para el siguiente.

- Si el Cliente supera los 100 SQLs en un ciclo, los SQLs adicionales se pagan como cargo extra al valor unitario indicado en la propuesta o factura, conforme a las secciones 13 y 14.

- Leads ilimitados: no existe un tope de leads atendidos, capturados o gestionados. La cantidad que se mide y factura es la de SQLs.

- Registro manual de ventas ilimitado: el Cliente puede usar la función "Registrar Venta Manual" del dashboard sin límite de registros y sin cargo adicional.

- Usuarios ilimitados para acceder al dashboard, sin cargo por usuario adicional.

- Soporte incluido durante toda la vigencia del servicio, sin costo adicional, por los canales y conforme a las condiciones de la sección 21.

- Asesoría de un bootcamp con el equipo de Simplia para ayudar a armar el embudo comercial (funnel), y acompañamiento y asesoría durante todo el onboarding. El cronograma y las sesiones se acuerdan entre Simplia y el Cliente.

- Mensualidad: USD 126,65, IVA incluido.

- Valor de cada SQL adicional: USD 2,50, IVA incluido.

Sin permanencia mínima. El servicio del Programa FUNDADOR100 se contrata mes a mes y el Cliente puede cancelarlo conforme a la sección 16, sin pagar ciclos futuros ni penalidades por cancelación.

Pago del onboarding en dos pagos. El valor del onboarding es de USD 300,00 más IVA (USD 345,00 con IVA del 15%) y se paga en dos cuotas iguales: 50% y 50% (USD 150,00 más IVA cada una, es decir USD 172,50 con IVA). Solo el onboarding se divide en dos pagos; la mensualidad de SimpliaLeads (USD 126,65, IVA incluido) se paga completa en cada ciclo de facturación, desde el primero. El total inicial estimado, que suma la primera mensualidad y el onboarding, es de USD 471,65 con IVA. Las reglas de pago, comprobantes, validación y activación de la sección 7 aplican a cada pago. Si el segundo pago del onboarding no se realiza en el plazo indicado por Simplia, aplica la sección 12 (mora, suspensión y reactivación).

Esta sección no modifica el alcance de las secciones 2 y 17: Simplia no garantiza ventas ni resultados comerciales. El Cliente sigue siendo responsable de los costos de Servicios Externos (por ejemplo WhatsApp y OpenAI), salvo que la propuesta o factura indique expresamente lo contrario.

## 1. Definiciones

Para efectos de estos Términos, los siguientes términos tendrán el significado que se indica a continuación:

**Simplia:** SIMPLIA SERVICIOS S.A.S., proveedor de SimpliaLeads.

**SimpliaLeads:** Plataforma SaaS desarrollada u operada por Simplia para apoyar procesos comerciales mediante captura, atención, clasificación, calificación, seguimiento, reportería y gestión de leads, incluyendo funcionalidades de dashboard, agentes de inteligencia artificial, automatizaciones, integraciones, facturación, soporte y análisis comercial.

**Cliente:** Persona natural o jurídica que contrata, registra, paga, activa o utiliza SimpliaLeads para su actividad empresarial, comercial, profesional o institucional.

**Empresa:** Organización, negocio, marca, sociedad o unidad comercial registrada por el Cliente dentro de SimpliaLeads.

**Usuario:** Persona autorizada por el Cliente para acceder a SimpliaLeads, incluyendo perfiles de gerencia, operación, comercial, marketing, administración u otros roles habilitados.

**Lead:** Persona, prospecto, contacto o potencial cliente que interactúa con los canales comerciales del Cliente o cuyos datos son cargados, capturados, tratados o gestionados a través de SimpliaLeads.

**SQL, Lead Calificado o Sales Qualified Lead:** Lead que cumple criterios mínimos de calificación comercial definidos en el onboarding, plan contratado, configuración del embudo o reglas acordadas entre Simplia y el Cliente.

**Cita válida:** Reunión, llamada, visita, demostración, contacto comercial o evento de seguimiento agendado y confirmado conforme a las reglas del plan contratado o la configuración comercial del Cliente.

**Dashboard:** Panel o conjunto de vistas dentro de SimpliaLeads que permite visualizar datos, métricas, leads, conversaciones, seguimiento, reportes, facturación, consumo de SQLs, soporte, tutoriales, FAQs u otros módulos.

**Onboarding:** Proceso inicial de alta, registro, configuración, validación, entrega de información, aceptación de documentos, carga de comprobantes, activación y preparación operativa de la cuenta del Cliente.

**Plan:** Paquete comercial contratado por el Cliente, incluyendo precio, funcionalidades, límites, SQLs incluidos, soporte, usuarios, integraciones, módulos, cargos variables y demás condiciones comerciales.

**Ciclo de facturación:** Periodo mensual, anual o el periodo definido en el plan contratado durante el cual se calculan cargos fijos, variables, consumo de SQLs, excedentes y demás valores aplicables.

**Servicios Externos:** Herramientas, proveedores, APIs, infraestructura, aplicaciones o servicios de terceros utilizados para operar SimpliaLeads, incluyendo, entre otros, WhatsApp Business, Meta, Chatwoot, Supabase, OpenAI, proveedores cloud, email, voz, CRM, calendarios, pasarelas de pago, herramientas de analítica, herramientas de automatización y herramientas internas de soporte.

**Contenido del Cliente:** Información, bases de datos, textos, FAQs, documentos, materiales comerciales, listas de leads, mensajes, productos, servicios, precios, políticas, imágenes, marcas, campañas, reportes, conversaciones o cualquier otro contenido entregado, cargado o conectado por el Cliente a SimpliaLeads.

**Datos Personales:** Cualquier información que identifique o haga identificable a una persona natural, conforme a la normativa aplicable de protección de datos personales.

**Datos Sensibles:** Datos personales que revelen información especialmente protegida por la normativa aplicable, incluyendo, entre otros, salud, ideología, religión, filiación política, orientación sexual, datos biométricos, datos genéticos, origen étnico, discapacidad, datos de menores de edad u otros datos sujetos a protección reforzada.

**IA o Inteligencia Artificial:** Sistemas, modelos, agentes, herramientas o procesos automatizados que apoyan tareas de atención, clasificación, calificación, respuesta, análisis, priorización, reportería, resumen o automatización dentro de SimpliaLeads.

## 2. Naturaleza del servicio

SimpliaLeads es una plataforma SaaS de apoyo comercial. Su objetivo es ayudar al Cliente a mejorar la gestión de leads mediante procesos de atención inicial, clasificación, calificación, seguimiento, visualización de métricas, reportería y control operativo.

SimpliaLeads no es una agencia de ventas, no es una agencia de marketing, no es un CRM universal, no es una pasarela de pago, no es un servicio de telecomunicaciones, no es asesoría legal, no es asesoría financiera, no es un servicio contable, no es un proveedor oficial de WhatsApp, Meta u otros servicios externos, y no reemplaza al equipo comercial, administrativo, operativo o gerencial del Cliente.

SimpliaLeads no garantiza ventas cerradas, ingresos, rentabilidad, recuperación de inversión, número determinado de compradores, aprobación de créditos, asistencia efectiva a citas, cierre de contratos, decisiones favorables de consumidores, ni cumplimiento de metas comerciales del Cliente. Los resultados dependen de factores externos a Simplia, incluyendo la oferta del Cliente, precio, reputación, presupuesto de pauta, calidad de datos, tiempos de respuesta humana, equipo comercial, disponibilidad, ubicación, mercado, competencia, canales, campañas y decisiones de los leads.

## 3. Alcance del servicio

El alcance específico del servicio será el definido en el plan contratado, propuesta comercial, orden de servicio, factura, cotización, anexo comercial o configuración habilitada dentro de la plataforma.

Según el plan contratado, SimpliaLeads podrá incluir total o parcialmente:

- Registro de empresa.

- Onboarding comercial y operativo.

- Pago inicial o setup.

- Carga y validación manual de comprobantes.

- Configuración de empresa, usuarios y permisos.

- Configuración de embudo comercial.

- Definición de SQL estándar o personalizado.

- Conexión de canales comerciales.

- Integración con WhatsApp, formularios, CRM, Meta, web chat, calendarios, email u otros canales.

- Configuración de agentes de inteligencia artificial.

- Carga de FAQs, contexto empresarial, productos, servicios, horarios, sedes, restricciones y reglas comerciales.

- Automatización de atención inicial.

- Clasificación y calificación de leads.

- Seguimiento comercial automatizado.

- Reporterías gerenciales y operativas.

- Dashboard de leads, conversaciones, seguimiento, embudo, calidad, tendencias, rendimiento humano y reportes.

- Módulo de facturación, consumo de SQLs, plan actual, historial de pagos y solicitudes de cambio de plan.

- Módulo de tutoriales, FAQs y centro de ayuda.

- Soporte por WhatsApp, tickets internos u otros canales habilitados.

- Revisión de valor, renovación, riesgos de churn y oportunidades de upgrade.

- Funcionalidades administrativas internas para operación, soporte, finanzas y administración de plataforma.

Todo servicio, funcionalidad, integración, ajuste, desarrollo, reporte, personalización, capacitación, migración, limpieza de datos, automatización, módulo o acompañamiento no incluido expresamente en el plan contratado podrá cotizarse por separado.

## 4. Aceptación electrónica de estos Términos

La aceptación de estos Términos se realizará exclusivamente mediante una casilla de aceptación y el botón correspondiente dentro del onboarding de SimpliaLeads. La casilla no podrá estar premarcada y el Cliente deberá tener acceso al texto vigente antes de aceptarlo.

El Cliente reconoce que la aceptación electrónica de estos Términos tiene validez contractual y que Simplia podrá conservar evidencia técnica de dicha aceptación.

Simplia podrá registrar, entre otros, los siguientes datos de aceptación:

- Identificación de la empresa.

- RUC o identificación de la empresa.

- Nombre del usuario que acepta.

- Correo electrónico del usuario que acepta.

- Cargo o rol del usuario.

- Fecha y hora de aceptación.

- Dirección IP.

- User agent, navegador o dispositivo.

- Versión de los Términos aceptados.

- Versión de la Política de Privacidad o anexo de tratamiento de datos, cuando aplique.

- URL o archivo PDF aceptado.

- Hash, identificador o registro técnico del documento aceptado.

- Fuente de aceptación: onboarding de SimpliaLeads.

- Texto exacto de la casilla o botón aceptado.

- Estado de aceptación.

La cuenta del Cliente no podrá ser activada operativamente si estos Términos no han sido aceptados por una persona autorizada.

## 5. Declaración de autoridad del usuario que acepta

El usuario que acepta estos Términos declara que:

- Tiene capacidad legal suficiente para aceptar estos Términos.

- Tiene autorización suficiente para actuar en nombre del Cliente o la Empresa registrada.

- La información proporcionada durante el registro y onboarding es veraz, completa y actualizada.

- La aceptación de estos Términos obliga al Cliente frente a Simplia.

- No está usando SimpliaLeads para fines personales ajenos a la actividad comercial declarada, salvo que se indique expresamente lo contrario.

- No está registrando una empresa, marca, base de datos o canal sobre el cual no tenga autorización.

Si el usuario que acepta estos Términos no tiene autorización suficiente, responderá personalmente frente a Simplia por los daños, costos, reclamos o perjuicios que dicha aceptación no autorizada pueda generar, sin perjuicio de las acciones que correspondan contra el Cliente o la Empresa beneficiaria del uso de la plataforma.

## 6. Registro de cuenta y onboarding

El Cliente deberá completar el proceso de onboarding definido por Simplia. Dicho proceso podrá incluir:

- Registro de datos de empresa.

- Registro de datos de facturación.

- Registro de usuarios autorizados.

- Selección de plan.

- Aceptación de Términos y Condiciones.

- Aceptación de documentos de privacidad o tratamiento de datos, cuando aplique.

- Pago inicial, setup o primera mensualidad.

- Carga de comprobante de pago.

- Validación manual del pago por parte de Simplia.

- Entrega de información comercial.

- Entrega de accesos necesarios.

- Conexión de canales.

- Definición de embudo.

- Definición de SQL.

- Carga de FAQs, contexto y reglas comerciales.

- Reunión de alta o explicación grabada equivalente.

- Publicación o activación del dashboard.

- Habilitación de soporte.

- Acceso al centro de ayuda, tutoriales y FAQs.

Simplia podrá rechazar, suspender o pausar el onboarding si la información entregada por el Cliente es incompleta, inexacta, contradictoria, riesgosa, ilegal, insuficiente o no permite implementar la plataforma correctamente.

## 7. Pago inicial, comprobantes y activación

La creación de una cuenta en SimpliaLeads no implica activación automática del servicio.

La activación operativa de la cuenta, creación de proyectos, acceso al dashboard, conexión de canales, uso de agentes, visualización de reportes, habilitación de soporte y uso de funcionalidades principales estarán condicionados a:

- Aceptación de estos Términos.

- Entrega de información mínima requerida.

- Selección o confirmación de plan.

- Pago inicial, setup, primera mensualidad o valor acordado.

- Carga de comprobante de pago, cuando aplique.

- Validación manual del pago por parte de Simplia.

- Aprobación interna de la cuenta.

- Cumplimiento de requisitos técnicos mínimos.

Los pagos podrán realizarse por transferencia bancaria, pasarela de pago u otros medios indicados por Simplia. El Cliente podrá cargar comprobantes cuando corresponda, pero su carga no constituye aceptación automática del pago.

Simplia podrá aprobar, rechazar o solicitar aclaración sobre un comprobante. Mientras el pago se encuentre pendiente, en revisión, rechazado, incompleto o no conciliado, Simplia podrá bloquear o limitar el acceso a creación de proyectos, dashboard, integraciones, agentes, reportes, soporte, facturación, consumo de SQLs o cualquier funcionalidad operativa.

El Cliente reconoce que los tiempos de validación manual dependen de la disponibilidad del equipo de Simplia, bancos, calidad del comprobante, identificación del pago y conciliación interna.

## 8. Información requerida para implementación

El Cliente deberá entregar de manera completa, veraz, actualizada y oportuna toda la información necesaria para configurar SimpliaLeads.

Esta información podrá incluir:

- Nombre comercial y razón social.

- RUC o identificación.

- Datos de facturación.

- Industria o sector.

- Productos y servicios ofrecidos.

- Ubicaciones, sedes, horarios y zonas de cobertura.

- Precios, condiciones comerciales y restricciones.

- FAQs.

- Mensajes aprobados.

- Políticas comerciales.

- Criterios de calificación.

- Definición de SQL.

- Embudo comercial.

- Estados comerciales.

- Canales de atención.

- Usuarios y permisos.

- Credenciales, tokens, accesos o autorizaciones necesarias.

- Bases de datos, cuando aplique.

- Materiales de marketing.

- Información de campañas.

- Datos históricos, cuando aplique.

El Cliente será responsable de la calidad, legalidad, exactitud y actualización de la información entregada. Simplia no será responsable por errores, resultados incorrectos, respuestas inadecuadas, métricas imprecisas o fallas operativas derivadas de información incompleta, desactualizada, falsa, ambigua, ilegal o mal estructurada entregada por el Cliente.

## 9. Reunión de alta, tutoriales y centro de ayuda

Como parte del onboarding, Simplia podrá realizar una reunión de alta, entrenamiento inicial o explicación grabada equivalente. El objetivo de esta etapa es explicar al Cliente cómo usar el dashboard, interpretar datos, revisar leads, entender facturación, revisar SQLs, usar reportes, acceder a tutoriales, consultar FAQs y contactar soporte.

El Cliente reconoce que el uso adecuado de SimpliaLeads requiere revisión de los materiales de entrenamiento, tutoriales, FAQs y guías proporcionadas por Simplia.

El centro de ayuda podrá incluir videos, documentación, FAQs, guías por módulo, instrucciones de soporte y rutas recomendadas de aprendizaje. Estos materiales podrán ser estáticos y no necesariamente interactivos.

El Cliente deberá procurar que sus usuarios revisen los videos y FAQs antes de escalar dudas básicas a soporte. Simplia podrá derivar al Cliente a tutoriales o FAQs cuando la consulta ya se encuentre cubierta por dichos materiales.

## 10. Planes, precios y condiciones comerciales

Los planes, precios, funcionalidades incluidas, SQLs incluidos, usuarios, módulos, integraciones, soporte, límites, cargos variables y demás condiciones comerciales serán los indicados en la propuesta, cotización, factura, contrato, dashboard, anexo comercial o plan vigente aceptado por el Cliente.

La estructura comercial podrá incluir:

- Setup o pago inicial.

- Mensualidad fija.

- Pago anual.

- SQLs incluidos.

- Cargos por SQL adicional.

- Cargos por cita válida.

- Cargos por conversación.

- Cargos por mensaje.

- Cargos por email.

- Cargos por llamada o minuto de voz.

- Cargos por usuario adicional.

- Cargos por integración adicional.

- Cargos por módulos adicionales.

- Cargos por soporte adicional.

- Cargos por desarrollo, personalización o servicios profesionales.

- Costos de terceros.

- Impuestos aplicables.

Salvo que se indique expresamente lo contrario, los precios no incluyen impuestos, tasas, retenciones, costos bancarios, comisiones de pasarela, costos de herramientas externas, cargos de Meta, WhatsApp, proveedores de email, voz, hosting, IA, CRM, bases de datos, almacenamiento u otros terceros.

Simplia podrá actualizar sus precios, planes, límites y condiciones comerciales. Los cambios aplicarán conforme a la comunicación que Simplia realice al Cliente, respetando condiciones previamente pactadas por escrito para ciclos vigentes, cuando corresponda.

## 11. Facturación, ciclos y pagos recurrentes

El Cliente deberá pagar los valores correspondientes al plan contratado dentro de los plazos indicados por Simplia.

Salvo pacto distinto, la facturación será mensual y se calculará por ciclos de facturación definidos por empresa. Los SQLs incluidos se reiniciarán al inicio de cada ciclo. Los SQLs adicionales, cargos variables y excedentes se calcularán dentro del ciclo correspondiente y podrán confirmarse al cierre del periodo.

El módulo de facturación podrá mostrar:

- Plan actual.

- Precio mensual.

- Estado de cuenta.

- Próxima fecha de pago.

- Ciclo de facturación vigente.

- SQLs incluidos.

- SQLs usados.

- SQLs restantes.

- SQLs excedentes.

- Cargos adicionales estimados.

- Historial de pagos.

- Facturas o comprobantes.

- Solicitudes de cambio de plan.

- Solicitudes de cancelación.

Los valores mostrados como estimados en el dashboard son referenciales y podrán ajustarse al cierre del ciclo por validaciones internas, objeciones aceptadas, correcciones, impuestos, descuentos, promociones, notas de crédito, errores técnicos o condiciones comerciales específicas.

## 12. Mora, suspensión y reactivación

Si el Cliente no paga oportunamente cualquier valor adeudado, Simplia podrá suspender total o parcialmente el servicio, incluyendo acceso al dashboard, agentes, integraciones, automatizaciones, reportes, soporte, facturación, exportaciones, creación de proyectos o cualquier funcionalidad de SimpliaLeads.

La suspensión por falta de pago no libera al Cliente de pagar valores vencidos, cargos variables generados, costos de terceros, impuestos, intereses, gastos administrativos, servicios ya prestados o compromisos comerciales vigentes.

Simplia podrá cobrar cargos de reactivación, reconexión, actualización, soporte o recuperación cuando la suspensión genere trabajo operativo, técnico o administrativo adicional.

Simplia podrá mantener la cuenta en estado limitado hasta que todos los valores pendientes sean pagados y validados.

## 13. SQLs, leads calificados y eventos facturables

Cuando el plan contratado incluya SQLs, leads calificados, citas válidas u otros eventos facturables, dichos eventos se calcularán conforme a las reglas definidas en el plan, onboarding, propuesta, dashboard, configuración comercial o anexo correspondiente.

Salvo pacto distinto, se entenderá como SQL o lead calificado aquel contacto que cumpla criterios mínimos configurados para el Cliente, incluyendo, según corresponda:

- Datos mínimos de contacto.

- Nombre o identificación razonable.

- Teléfono, email u otro medio de contacto válido.

- Interés declarado.

- Necesidad identificada.

- Producto o servicio de interés.

- Zona de cobertura.

- Presupuesto o capacidad aproximada, cuando aplique.

- Disponibilidad o intención de continuar.

- Cumplimiento de preguntas filtro.

- Etapa mínima del embudo.

- Criterios comerciales definidos en el onboarding.

- Confirmación mediante conversación, formulario, campaña, interacción o clasificación interna.

Cuando el Cliente haya aceptado el documento «Términos y Condiciones de SQL calificado» (SL-LEGAL-002), ese documento prevalece sobre esta sección en todo lo relativo a qué cuenta como SQL calificado, desde cuándo cuenta, cuándo un mismo lead vuelve a contar y cómo se objeta. En particular, y por expresa disposición de dicho documento, **un SQL calificado puede contar sin que el lead haya compartido dato alguno de contacto** cuando la propia configuración del Cliente envía esa respuesta a su equipo humano sin solicitar datos: en ese caso la calificación ya ocurrió y el evento es facturable. Las reglas de los numerales anteriores se aplican de forma supletoria, en lo que no contradiga a SL-LEGAL-002.

Salvo pacto distinto, no serán considerados SQLs facturables aquellos registros que sean claramente duplicados, spam, bromas, contactos inexistentes, datos manifiestamente falsos o leads fuera de zona de cobertura previamente configurada. La ausencia de datos mínimos de contacto solo excluye la facturación cuando la configuración del Cliente exigía esos datos para calificar.

El Cliente tendrá un plazo de cinco días hábiles desde la visualización, notificación, reporte o cierre del ciclo correspondiente para objetar la calificación de un SQL. La objeción deberá incluir motivo específico y evidencia razonable. Si el Cliente no objeta dentro de dicho plazo, el SQL se entenderá aceptado para fines operativos y de facturación.

Simplia revisará las objeciones razonables y podrá aprobarlas, rechazarlas o solicitar información adicional. La decisión se basará en registros del sistema, conversaciones, criterios configurados, evidencia disponible y condiciones del plan contratado.

## 14. SQLs adicionales y cargos por excedente

Cuando el Cliente supere la cantidad de SQLs incluidos en su plan mensual, los SQLs adicionales podrán generar cargos extra conforme al precio unitario indicado en el plan contratado, propuesta comercial, dashboard, factura o anexo comercial.

El Cliente reconoce que el consumo de SQLs puede variar según campañas, pauta, tráfico, comportamiento de leads, calidad de los datos, volumen de conversaciones, criterios de calificación, configuración del embudo, temporada, canales conectados y gestión comercial del Cliente.

El dashboard podrá mostrar cargos estimados por SQLs adicionales durante el ciclo. El valor final facturable será determinado al cierre del periodo, considerando ajustes, objeciones aceptadas, impuestos aplicables y condiciones comerciales vigentes.

## 15. Cambios de plan

El Cliente podrá solicitar upgrade, downgrade o modificación de plan a través del dashboard, correo electrónico, WhatsApp, ticket, propuesta comercial o cualquier canal habilitado por Simplia.

Las solicitudes de cambio de plan serán registradas y podrán ser revisadas por Simplia antes de su ejecución.

Los upgrades podrán aplicarse durante el ciclo vigente o desde el siguiente ciclo, según aprobación de Simplia, condiciones comerciales, pago proporcional, consumo actual, configuración técnica y disponibilidad operativa.

Los downgrades, salvo aprobación expresa de Simplia, se aplicarán desde el siguiente ciclo de facturación. Simplia podrá rechazar, diferir o condicionar un downgrade cuando existan saldos pendientes, consumo excedente, cargos variables devengados, descuentos condicionados, promociones, compromisos comerciales o uso de funcionalidades no incluidas en el plan inferior.

Los cambios de plan podrán implicar modificación de precio, SQLs incluidos, soporte, módulos, integraciones, usuarios, límites, funcionalidades, SLA, cargos variables y condiciones de uso.

## 16. Cancelación de suscripción

La suscripción de SimpliaLeads contratada bajo el Programa FUNDADOR100 es de mes a mes y no tiene permanencia mínima.

El Cliente podrá solicitar la cancelación de su suscripción en cualquier momento mediante el dashboard, correo electrónico, ticket o canal indicado por Simplia. La solicitud de cancelación será registrada y podrá ser revisada por Simplia antes de su ejecución.

La cancelación se hará efectiva al cierre del ciclo de facturación vigente, sin penalidad y sin obligación de pagar ciclos posteriores.

Los valores pendientes, cargos variables devengados, SQLs adicionales, costos de terceros, impuestos, las cuotas pendientes del onboarding y demás obligaciones generadas hasta la fecha efectiva de la cancelación seguirán siendo exigibles después de la cancelación.

La cancelación iniciará el proceso de exportación, conservación y eliminación de datos previsto en la sección 32 de estos Términos.

La cancelación no dará derecho a devolución de valores ya pagados. Las promociones o garantías comerciales que establezcan expresamente un reembolso constituirán una excepción y se regirán exclusivamente por sus condiciones particulares.

## 17. Pilotos, promociones y garantías comerciales

Simplia podrá ofrecer pilotos, promociones, descuentos, planes de lanzamiento, pruebas comerciales o garantías específicas. Tales condiciones solo serán vinculantes si constan expresamente por escrito en una propuesta, factura, contrato, correo, anexo o documento comercial aceptado por Simplia.

Cuando Simplia ofrezca una garantía de resultados medibles, se entenderá como resultado medible cualquier evidencia concreta de actividad, mejora, trazabilidad o información comercial generada por SimpliaLeads, incluyendo:

- Leads atendidos automáticamente.

- Reducción de tiempo de respuesta.

- Leads clasificados.

- Leads calificados.

- Conversaciones registradas.

- Reportes generados.

- Mayor trazabilidad del embudo.

- Identificación de oportunidades comerciales.

- Identificación de puntos de fuga.

- Información gerencial para toma de decisiones.

- Mayor orden operativo.

- Primeras métricas de comportamiento de leads.

Ninguna garantía comercial implica promesa de ventas cerradas, ingresos, utilidad, recuperación de inversión, cierre de negocios, asistencia efectiva a citas o decisión final de compra.

Cualquier garantía estará condicionada a que el Cliente entregue información completa, accesos, aprobaciones, canales activos, base legal para tratamiento de datos, colaboración operativa, disponibilidad comercial, equipo humano de seguimiento y condiciones mínimas para que SimpliaLeads opere correctamente.

No aplicará garantía o reembolso cuando la falta de resultados se deba total o parcialmente a causas atribuibles al Cliente, incluyendo falta de información, falta de accesos, datos de mala calidad, falta de pauta, canales inactivos, demoras de aprobación, falta de respuesta del equipo comercial, oferta no competitiva, precios, reputación, cobertura, falta de stock, cambios internos, incumplimiento de estos Términos o falta de colaboración.

## 18. Uso de inteligencia artificial

SimpliaLeads utiliza o podrá utilizar sistemas de inteligencia artificial para apoyar procesos de atención, clasificación, calificación, seguimiento, generación de respuestas, reportería, resumen, análisis de conversaciones, priorización comercial, detección de patrones y automatización operativa.

El Cliente reconoce que los sistemas de inteligencia artificial pueden generar errores, respuestas incompletas, interpretaciones imperfectas, inconsistencias, clasificaciones equivocadas, información desactualizada o recomendaciones no definitivas.

Los agentes de inteligencia artificial de SimpliaLeads son herramientas de apoyo operativo y no sustituyen la revisión, criterio, responsabilidad, decisión comercial ni supervisión humana del Cliente.

El Cliente será responsable de revisar, validar y supervisar el uso de la plataforma, especialmente cuando se traten casos sensibles, reclamos, precios, condiciones contractuales, consumidores, decisiones comerciales relevantes, información regulada, datos personales, datos sensibles o situaciones que puedan afectar derechos de terceros.

SimpliaLeads no deberá utilizarse para tomar decisiones exclusivamente automatizadas que produzcan efectos jurídicos o afecten significativamente derechos de personas sin una base legal válida, información previa suficiente, mecanismos de revisión humana y cumplimiento de la normativa aplicable.

Simplia podrá modificar prompts, flujos, reglas, modelos, proveedores, configuraciones y mecanismos de IA para mejorar seguridad, precisión, estabilidad, cumplimiento normativo, eficiencia o calidad del servicio.

Cuando SimpliaLeads trate datos personales mediante inteligencia artificial, las partes cumplirán, según su rol y en la medida legalmente aplicable, las obligaciones de transparencia, gestión de riesgos, evaluación de impacto, registro de actividades de tratamiento, seguridad, auditoría y garantía de los derechos de los titulares previstas en la normativa ecuatoriana. El Cliente deberá proporcionar a los titulares la información que le corresponda como responsable del tratamiento y Simplia colaborará como encargado dentro del alcance del servicio contratado.

## 19. Responsabilidades de Simplia

Simplia será responsable de:

- Prestar el servicio conforme al plan contratado.

- Ejecutar el onboarding conforme a la información entregada por el Cliente.

- Configurar funcionalidades incluidas en el plan.

- Solicitar información necesaria para la implementación.

- Realizar pruebas razonables de funcionamiento.

- Brindar soporte conforme al plan contratado.

- Mantener una operación razonable de la plataforma.

- Aplicar medidas técnicas y organizativas razonables de seguridad.

- Mantener separación lógica u operativa de información entre clientes.

- Registrar eventos críticos, aceptaciones, pagos, tickets y cambios relevantes, cuando sea técnicamente posible.

- Corregir errores técnicos atribuibles a Simplia dentro de tiempos razonables.

- Gestionar solicitudes de cambio de plan, cancelación y soporte conforme a sus procesos internos.

- Tratar datos personales conforme a estos Términos, la normativa aplicable y las instrucciones documentadas del Cliente cuando actúe como encargado.

Simplia no será responsable por errores, fallas, indisponibilidad, costos, cambios, suspensiones, restricciones, bloqueos, rechazos, límites, decisiones o incidentes atribuibles a Servicios Externos, al Cliente, a usuarios del Cliente, a datos entregados por el Cliente, a canales de terceros, a cuentas del Cliente, a internet, a dispositivos del Cliente o a causas fuera del control razonable de Simplia.

## 20. Responsabilidades del Cliente

El Cliente será responsable de:

- Entregar información veraz, completa, actualizada y legalmente obtenida.

- Mantener actualizada su información comercial.

- Proveer accesos, permisos, tokens, credenciales y autorizaciones necesarias.

- Mantener activas y pagadas sus cuentas externas cuando estén bajo su responsabilidad.

- Revisar y aprobar mensajes, flujos, criterios de calificación, FAQs, reglas, configuración y materiales.

- Supervisar las respuestas de agentes IA.

- Atender oportunamente los leads derivados por SimpliaLeads.

- Capacitar a sus usuarios internos.

- Revisar tutoriales, FAQs y materiales de ayuda.

- Cumplir la normativa aplicable en materia comercial, publicitaria, de consumidores, telecomunicaciones y protección de datos.

- Obtener consentimientos, autorizaciones o bases legales necesarias para tratar y contactar datos personales.

- No cargar datos ilegales, no autorizados, sensibles, excesivos o innecesarios.

- No usar SimpliaLeads para spam, fraude, acoso, engaño, discriminación, suplantación, manipulación o actividades ilegales.

- Revisar facturación, consumo de SQLs y cargos estimados.

- Objetar SQLs dentro del plazo establecido si corresponde.

- Pagar oportunamente los valores adeudados.

- Proteger sus accesos, usuarios, contraseñas, dispositivos y cuentas externas.

- Informar oportunamente errores, incidentes o accesos no autorizados.

- No compartir credenciales con personas no autorizadas.

- No intentar copiar, replicar, extraer o desarrollar una solución competidora utilizando información confidencial o propietaria de Simplia.

El Cliente reconoce que la calidad de los resultados depende de su colaboración, datos, oferta, equipo comercial, presupuesto, canales, aprobaciones, reputación, capacidad de respuesta y gestión interna.

## 21. Soporte, tickets, WhatsApp, tutoriales y FAQs

Simplia podrá brindar soporte mediante:

- Centro de ayuda.

- Tutoriales.

- FAQs.

- WhatsApp por empresa.

- WhatsApp general.

- Tickets internos.

- Correo electrónico.

- Reuniones puntuales.

- Otros canales que Simplia determine.

WhatsApp podrá utilizarse como canal operativo de comunicación, pero no necesariamente como fuente oficial de trazabilidad, priorización, tiempos de respuesta o cierre de casos. La fuente oficial de gestión será el sistema interno de tickets, tablero operativo, registro administrativo o mecanismo que Simplia determine.

Simplia podrá registrar tickets internos para casos técnicos, dudas recurrentes, facturación, cambios de plan, cancelaciones, errores, solicitudes de configuración, problemas de acceso, integraciones, reportes o mejoras.

Un ticket podrá clasificarse según prioridad, impacto, urgencia, tipo de caso, cliente, responsable interno y estado. Los tiempos de respuesta publicados o comunicados serán referenciales, salvo que exista un SLA contractual específico firmado o aceptado por ambas partes.

Simplia no ofrece soporte 24/7 salvo pacto expreso. El soporte no incluye necesariamente nuevos desarrollos, integraciones adicionales, rediseños completos, migraciones, carga o limpieza masiva de datos, capacitación ilimitada, atención fuera de horario, cambios sustanciales de flujo, personalizaciones no contratadas o incidencias causadas por terceros.

Simplia podrá cerrar tickets cuando exista una solución registrada, una explicación razonable, una derivación a tutorial o FAQ, una confirmación de que el problema proviene de terceros o una imposibilidad técnica justificada.

## 22. Disponibilidad, mantenimiento y cambios en plataforma

Simplia procurará mantener SimpliaLeads disponible de forma razonable. Sin embargo, el Cliente reconoce que pueden existir interrupciones, degradaciones, errores o limitaciones por mantenimiento, actualizaciones, fallas técnicas, incidentes de seguridad, proveedores externos, cambios de APIs, alta demanda, internet, energía, errores humanos, fuerza mayor o causas fuera del control razonable de Simplia.

Simplia podrá modificar, actualizar, suspender, limitar, reemplazar, retirar o mejorar funcionalidades de la plataforma cuando sea necesario para seguridad, rendimiento, estabilidad, escalabilidad, cumplimiento normativo, operación, viabilidad comercial o mejora del producto.

Cuando un cambio afecte materialmente el uso del Cliente, Simplia procurará comunicarlo con anticipación razonable, salvo casos urgentes, incidentes, seguridad, cambios de terceros o fuerza mayor.

## 23. Servicios externos, integraciones y terceros

SimpliaLeads puede depender de Servicios Externos para operar adecuadamente. Dichos servicios están sujetos a sus propios términos, políticas, precios, límites, disponibilidad, aprobaciones, revisiones, restricciones y cambios.

El Cliente reconoce que Simplia no controla los términos, decisiones, precios, disponibilidad, límites o políticas de dichos terceros.

Simplia no será responsable por:

- Cambios de precios de terceros.

- Caídas o interrupciones de terceros.

- Cambios de APIs.

- Límites de WhatsApp, Meta u otros canales.

- Rechazo de plantillas de mensajes.

- Suspensión de cuentas externas del Cliente.

- Bloqueos de proveedores.

- Errores de configuración causados por terceros o por el Cliente.

- Costos adicionales por consumo, tráfico, mensajes, llamadas, almacenamiento, tokens, usuarios o integraciones.

- Cambios regulatorios o comerciales de terceros.

- Pérdida de funcionalidades por decisiones de terceros.

- Retrasos en aprobaciones externas.

Cuando el Cliente administre directamente sus cuentas externas, será responsable de mantenerlas activas, pagadas, verificadas y en cumplimiento con sus políticas aplicables.

## 24. Comunicaciones comerciales, WhatsApp, email y llamadas

El Cliente será responsable de asegurar que toda base de datos, contacto, lead o prospecto utilizado en SimpliaLeads haya sido obtenido lícitamente y pueda ser contactado conforme a la normativa aplicable.

El Cliente no deberá utilizar SimpliaLeads para enviar spam, mensajes no solicitados, comunicaciones engañosas, comunicaciones abusivas, comunicaciones fraudulentas, acoso comercial, campañas prohibidas, suplantación, mensajes discriminatorios o comunicaciones que vulneren derechos de titulares, consumidores o usuarios.

Cuando se realicen comunicaciones comerciales, campañas outbound, seguimiento por WhatsApp, email, llamadas, voz u otros canales, el Cliente deberá contar con consentimiento, relación contractual, interés legítimo válido u otra base de legitimación aplicable, así como mecanismos razonables de exclusión, baja, oposición o actualización de preferencias cuando corresponda.

El Cliente será responsable del contenido de sus ofertas, promociones, condiciones comerciales, precios, disponibilidad, promesas, garantías, publicidad y cumplimiento frente a sus leads, prospectos, clientes y consumidores finales.

## 25. Protección de datos personales

Las partes se comprometen a cumplir la normativa aplicable en materia de protección de datos personales, incluyendo la Ley Orgánica de Protección de Datos Personales de Ecuador, su Reglamento, resoluciones de la autoridad competente y demás normativa aplicable.

Respecto de los datos personales de leads, prospectos, clientes finales o usuarios finales cargados, capturados, integrados, generados o tratados a través de SimpliaLeads por cuenta del Cliente, el Cliente actuará como responsable del tratamiento y Simplia actuará como encargado del tratamiento, salvo que las partes acuerden expresamente otra calificación jurídica por escrito.

El Cliente declara que cuenta con una base de legitimación válida para recolectar, cargar, almacenar, contactar, transferir, perfilar, clasificar, calificar y tratar dichos datos personales a través de SimpliaLeads.

El Cliente será responsable de informar a los titulares sobre el uso de canales automatizados, herramientas de inteligencia artificial, comunicaciones comerciales, tratamiento de datos, finalidades, derechos y demás información exigida por la normativa aplicable.

Simplia tratará dichos datos únicamente para prestar, operar, mantener, asegurar, mejorar y soportar SimpliaLeads, conforme a las instrucciones documentadas del Cliente, estos Términos, la normativa aplicable y las finalidades necesarias para la prestación del servicio.

## 26. Datos de cuenta, facturación y métricas internas

Sin perjuicio de su rol como encargado respecto de datos tratados por cuenta del Cliente, Simplia podrá actuar como responsable independiente respecto de datos personales o información necesaria para:

- Crear y administrar cuentas.

- Gestionar usuarios.

- Validar pagos.

- Emitir facturas.

- Cobrar valores adeudados.

- Prevenir fraude.

- Mantener seguridad.

- Auditar accesos.

- Gestionar soporte.

- Cumplir obligaciones legales.

- Administrar relaciones comerciales.

- Analizar uso de la plataforma.

- Mejorar SimpliaLeads.

- Generar métricas internas agregadas o anonimizadas.

- Gestionar rentabilidad, operación, churn, renovación, soporte y administración interna.

Simplia podrá utilizar información agregada, anonimizada o estadística para mejorar su producto, medir desempeño, crear benchmarks internos, analizar uso, calcular métricas SaaS, evaluar rentabilidad, mejorar soporte, priorizar roadmap, entrenar procesos internos y reportar resultados, siempre que dicha información no identifique directamente al Cliente ni a titulares de datos personales, salvo autorización o base legal aplicable.

## 27. Datos sensibles y restricciones especiales

Queda prohibido cargar, solicitar, procesar o tratar mediante SimpliaLeads datos sensibles, datos de menores de edad, información de salud, información biométrica, información financiera sensible, información penal u otras categorías especiales de datos personales. La contratación del servicio o la entrega de información a Simplia no constituye autorización para tratar estas categorías de datos.

Simplia podrá bloquear, eliminar, suspender, limitar o rechazar tratamientos que involucren datos sensibles, datos excesivos, datos no necesarios, datos obtenidos ilegalmente o datos que generen riesgos legales, técnicos, reputacionales o de seguridad.

## 28. Derechos de titulares

Cuando Simplia actúe como encargado del tratamiento, el Cliente será responsable de atender las solicitudes de ejercicio de derechos de los titulares, incluyendo acceso, rectificación, actualización, eliminación, oposición, portabilidad, suspensión u otros derechos reconocidos por la normativa aplicable.

Simplia colaborará razonablemente con el Cliente, en la medida técnicamente posible y conforme al plan contratado, para atender solicitudes de titulares relacionadas con datos tratados a través de SimpliaLeads.

Si un titular contacta directamente a Simplia respecto de datos tratados por cuenta del Cliente, Simplia podrá remitir la solicitud al Cliente o solicitar información adicional para identificar al responsable del tratamiento.

## 29. Subencargados y proveedores tecnológicos

El Cliente autoriza a Simplia a utilizar subencargados, proveedores tecnológicos y Servicios Externos necesarios para prestar SimpliaLeads, incluyendo proveedores de infraestructura cloud, bases de datos, mensajería, WhatsApp, Meta, inteligencia artificial, email, voz, CRM, calendarios, analítica, soporte, almacenamiento, autenticación, automatización, facturación y seguridad.

Simplia procurará que dichos proveedores ofrezcan medidas razonables de confidencialidad, seguridad y tratamiento adecuado de datos personales conforme a la naturaleza del servicio.

El Cliente reconoce que algunos Servicios Externos pueden implicar transferencias, comunicaciones o accesos internacionales a datos, conforme a sus propias arquitecturas, ubicaciones, políticas y términos.

## 30. Seguridad de la información

Simplia aplicará medidas técnicas, organizativas y administrativas razonables para proteger la plataforma y la información procesada, considerando la naturaleza del servicio, el estado de la técnica, los riesgos, el volumen de datos y las capacidades de la fase correspondiente del producto.

Dichas medidas podrán incluir, según disponibilidad técnica y plan contratado:

- Separación lógica de datos por cliente.

- Roles y permisos.

- Control de accesos.

- Registro de eventos críticos.

- Gestión segura de credenciales.

- Restricción de acceso interno.

- Backups.

- Monitoreo de incidentes.

- Buenas prácticas de desarrollo.

- Protección de claves, tokens y secretos.

- Auditoría de cambios relevantes.

- Limitación de acceso a información sensible.

- Procesos internos de soporte y escalamiento.

- Revisión de vulnerabilidades cuando corresponda.

Ningún sistema es completamente infalible. Simplia no garantiza seguridad absoluta, disponibilidad ininterrumpida, ausencia total de vulnerabilidades, ausencia de errores o imposibilidad absoluta de accesos no autorizados.

El Cliente deberá proteger sus accesos, usuarios, contraseñas, dispositivos, cuentas externas, tokens, credenciales y permisos. Cualquier uso realizado desde cuentas autorizadas del Cliente se presumirá realizado por el Cliente o bajo su autorización.

## 31. Incidentes de seguridad

En caso de identificar un incidente de seguridad que pueda afectar datos, cuentas, integraciones o funcionamiento de SimpliaLeads, Simplia adoptará medidas razonables para contener, investigar, mitigar y documentar el incidente.

Cuando el incidente involucre datos personales tratados por cuenta del Cliente y sea legalmente necesario, Simplia informará al Cliente dentro de un plazo razonable para que este pueda cumplir sus obligaciones como responsable del tratamiento.

El Cliente deberá informar inmediatamente a Simplia si detecta accesos no autorizados, pérdida de credenciales, uso indebido, errores de seguridad, exposición de datos o cualquier evento que pueda afectar la seguridad de SimpliaLeads.

## 32. Conservación, exportación y eliminación de datos

Durante la vigencia del servicio, Simplia conservará los datos necesarios para prestar SimpliaLeads, operar la plataforma, cumplir obligaciones contractuales, brindar soporte, generar reportes, auditar eventos, gestionar facturación y cumplir obligaciones legales.

Desde la fecha efectiva de terminación, el Cliente dispondrá de treinta días calendario para solicitar o realizar la exportación de sus datos en el formato técnicamente disponible. Vencido ese plazo, Simplia procederá a eliminar o anonimizar de forma irreversible los datos operativos del Cliente, sin obligación de mantenerlos disponibles para recuperación.

Simplia podrá conservar únicamente la información mínima exigida o permitida para fines legales, contables, tributarios, de auditoría, seguridad, prevención de fraude, cumplimiento contractual, defensa ante reclamos o cumplimiento normativo. Las copias de respaldo se eliminarán conforme a sus ciclos ordinarios de rotación y permanecerán protegidas y sin uso operativo mientras subsistan.

Simplia podrá anonimizar o agregar datos para fines estadísticos, mejora de producto, métricas internas o análisis, siempre que no permitan identificar directamente a titulares de datos personales o al Cliente, salvo autorización o base legal aplicable.

## 33. Confidencialidad

Toda información técnica, comercial, estratégica, financiera, operativa, legal, de producto, clientes, leads, arquitectura, integraciones, prompts, workflows, dashboards, reportes, métricas, roadmap, pricing, unit economics, procesos internos, know-how, credenciales, documentación, propuestas o materiales compartidos por Simplia tendrá carácter confidencial.

El Cliente no podrá divulgar, copiar, reproducir, distribuir, transferir, publicar, explotar, adaptar, sublicenciar, vender o utilizar la información confidencial de Simplia para fines distintos al uso autorizado de SimpliaLeads.

Simplia también mantendrá confidencialidad sobre información confidencial del Cliente, incluyendo datos comerciales, leads, bases, procesos, reportes, campañas, métricas, usuarios, conversaciones y configuraciones, salvo cuando su uso sea necesario para prestar el servicio, cumplir obligaciones legales, atender soporte, operar integraciones, prevenir fraude, proteger seguridad, defender derechos o cumplir estos Términos.

Las obligaciones de confidencialidad se mantendrán durante la vigencia de la relación comercial y por cinco años posteriores a su terminación. Cuando la información constituya secreto empresarial, la obligación de confidencialidad se mantendrá mientras dicha información conserve tal carácter.

## 34. Propiedad intelectual

Simplia conserva todos los derechos de propiedad intelectual, industrial, comercial y tecnológica sobre SimpliaLeads, incluyendo software, código, arquitectura, diseño, flujos, agentes IA, prompts, automatizaciones, metodologías, dashboards, interfaces, documentación, know-how, procesos, marcas, reportes, integraciones, configuraciones, mejoras, modelos de datos, templates y materiales.

El Cliente recibe únicamente un derecho limitado, no exclusivo, no transferible, no sublicenciable, revocable y condicionado al pago para usar SimpliaLeads durante la vigencia del servicio contratado.

Nada en estos Términos transfiere al Cliente propiedad sobre SimpliaLeads, su tecnología, marca, arquitectura, metodología, software, prompts, workflows, documentación o materiales.

El Cliente conserva la propiedad sobre sus datos, marcas, bases, leads, contenidos, materiales comerciales e información entregada a Simplia, sin perjuicio del derecho de Simplia a procesarlos para prestar el servicio contratado.

## 35. Feedback y mejoras

Cualquier sugerencia, comentario, idea, solicitud de mejora, recomendación, retroalimentación, propuesta o insight que el Cliente entregue a Simplia podrá ser utilizado libremente por Simplia para mejorar, modificar, desarrollar, comercializar o escalar SimpliaLeads, sin que ello genere obligación de pago, regalía, licencia, participación, reconocimiento o compensación a favor del Cliente.

## 36. Restricciones de uso

El Cliente no podrá:

- Copiar, reproducir, revender, sublicenciar o explotar SimpliaLeads sin autorización.

- Realizar ingeniería inversa, descompilar, mapear o intentar extraer código, lógica, prompts, flujos, arquitectura o know-how.

- Acceder o intentar acceder a información de otros clientes.

- Compartir credenciales con personas no autorizadas.

- Eludir límites del plan.

- Manipular eventos facturables.

- Ocultar consumo real.

- Usar la plataforma para spam o comunicaciones no autorizadas.

- Cargar datos obtenidos ilegalmente.

- Usar SimpliaLeads para fraude, acoso, discriminación, engaño, suplantación o actividades ilegales.

- Interferir con la seguridad, estabilidad o disponibilidad de la plataforma.

- Introducir malware, scripts maliciosos, automatizaciones abusivas o cargas no autorizadas.

- Usar SimpliaLeads para desarrollar, entrenar, copiar o mejorar una solución competidora basada en información confidencial o propietaria de Simplia.

- Usar la plataforma de forma que genere riesgo legal, reputacional, técnico o comercial para Simplia.

El incumplimiento de estas restricciones podrá dar lugar a suspensión inmediata, terminación del servicio, bloqueo de cuenta, retención de acceso, eliminación de integraciones y ejercicio de acciones legales.

## 37. Suspensión del servicio

Simplia podrá suspender total o parcialmente el servicio si:

- El Cliente no paga oportunamente.

- El Cliente incumple estos Términos.

- Existe riesgo de seguridad.

- Existe uso ilegal, abusivo o fraudulento.

- Existen datos obtenidos sin autorización.

- Existen comunicaciones comerciales no autorizadas.

- El Cliente vulnera derechos de terceros.

- El Cliente pone en riesgo la plataforma o a otros clientes.

- Un proveedor externo suspende, bloquea o limita servicios necesarios.

- Existe requerimiento legal o regulatorio.

- El Cliente utiliza la plataforma para actividades prohibidas.

- La información entregada por el Cliente es falsa, incompleta o riesgosa.

- Existen saldos pendientes, cargos variables no pagados o disputa de pago no resuelta.

La suspensión no genera derecho automático a reembolso ni libera al Cliente de sus obligaciones de pago.

## 38. Terminación

Simplia podrá terminar el servicio de forma inmediata o al cierre del ciclo, según la gravedad del caso, si el Cliente:

- Incumple obligaciones de pago.

- Incumple estos Términos.

- Usa la plataforma de forma ilegal o abusiva.

- Incumple obligaciones de confidencialidad.

- Vulnera derechos de terceros.

- Pone en riesgo la seguridad, reputación o estabilidad de SimpliaLeads.

- Incumple normativa de protección de datos, comunicaciones comerciales o consumidores.

- Entrega información falsa, incompleta o ilegal.

- Intenta copiar, replicar o explotar indebidamente la tecnología de Simplia.

- Mantiene conductas que hacen inviable la prestación del servicio.

Al terminar el servicio, Simplia podrá desactivar accesos, suspender automatizaciones, desconectar integraciones, cerrar operación asociada, bloquear usuarios, detener soporte y conservar o eliminar datos conforme a estos Términos y la normativa aplicable.

## 39. Limitación de responsabilidad

En la máxima medida permitida por la ley, Simplia no será responsable por daños indirectos, lucro cesante, pérdida de ventas, pérdida de clientes, pérdida de oportunidad, daño reputacional, pérdida de datos causada por terceros, interrupciones externas, fallas de proveedores, errores de IA, resultados comerciales no alcanzados, decisiones comerciales del Cliente, falta de respuesta humana, falta de cierre de ventas, cambios de mercado, costos de terceros o cualquier daño que no sea consecuencia directa y comprobada de un incumplimiento imputable a Simplia.

La responsabilidad total acumulada de Simplia frente al Cliente por cualquier reclamo relacionado con SimpliaLeads estará limitada al monto efectivamente pagado por el Cliente a Simplia durante los tres meses anteriores al evento que originó el reclamo.

Esta limitación no aplicará en los casos en que la ley aplicable prohíba expresamente dicha limitación.

## 40. Indemnidad

El Cliente mantendrá indemne a Simplia, sus socios, directores, administradores, empleados, contratistas, proveedores y representantes frente a reclamos, sanciones, daños, pérdidas, costos, gastos, multas o responsabilidades derivados de:

- Uso indebido de SimpliaLeads.

- Datos entregados sin autorización o sin base legal.

- Comunicaciones comerciales enviadas sin habilitación legal.

- Incumplimiento de normativa aplicable por parte del Cliente.

- Ofertas, productos, servicios, precios, garantías o publicidad del Cliente.

- Reclamaciones de consumidores, leads, prospectos o terceros relacionadas con la operación comercial del Cliente.

- Incumplimiento de estos Términos.

- Vulneración de derechos de terceros.

- Uso de cuentas externas del Cliente.

- Errores o decisiones del equipo humano del Cliente.

- Contenido, mensajes, bases de datos o materiales entregados por el Cliente.

## 41. Fuerza mayor

Ninguna de las partes será responsable por incumplimientos causados por hechos fuera de su control razonable, incluyendo desastres naturales, fallas masivas de internet, interrupciones de energía, conflictos, actos gubernamentales, cambios regulatorios, ataques cibernéticos, fallas de proveedores críticos, pandemias, huelgas, eventos bancarios, restricciones de plataformas, suspensiones de terceros o cualquier otro evento de fuerza mayor o caso fortuito.

## 42. Modificaciones de estos Términos

Simplia podrá actualizar estos Términos para reflejar cambios legales, regulatorios, técnicos, comerciales, operativos, de seguridad, de producto, de proveedores o de modelo de negocio.

Las modificaciones podrán comunicarse por correo electrónico, dashboard, onboarding, aviso dentro de la plataforma, WhatsApp, publicación web o cualquier medio razonable.

Las modificaciones materiales requerirán una nueva aceptación mediante clickwrap antes de continuar utilizando o renovar el servicio. Si el Cliente no acepta una modificación material, podrá solicitar la cancelación conforme a las condiciones aplicables. Los cambios no materiales podrán entrar en vigor desde su comunicación o desde la fecha indicada en el aviso.

Simplia conservará registro de versiones anteriores cuando sea razonablemente posible.

## 43. Comunicaciones y notificaciones

Las comunicaciones entre Simplia y el Cliente podrán realizarse mediante correo electrónico, dashboard, WhatsApp, tickets, llamadas, mensajes dentro de la plataforma, facturas, propuestas, documentos electrónicos u otros canales habilitados.

El Cliente será responsable de mantener actualizados sus datos de contacto, correos, usuarios autorizados y contactos de facturación.

Toda comunicación enviada a los correos, usuarios o canales registrados por el Cliente se considerará válidamente enviada, salvo prueba en contrario.

## 44. Cesión

El Cliente no podrá ceder, transferir o sublicenciar sus derechos u obligaciones bajo estos Términos sin autorización previa y escrita de Simplia.

Simplia podrá ceder, transferir o reorganizar sus derechos y obligaciones en caso de reestructuración, venta de activos, fusión, adquisición, cambio societario, transferencia de unidad de negocio o reorganización empresarial, siempre que ello no afecte sustancialmente los derechos del Cliente bajo estos Términos.

## 45. Independencia de las partes

Nada en estos Términos crea una sociedad, joint venture, relación laboral, agencia, mandato, representación, franquicia o relación fiduciaria entre Simplia y el Cliente.

Cada parte actúa como contratista independiente.

## 46. Nulidad parcial

Si una disposición de estos Términos fuera declarada inválida, ilegal o inaplicable por autoridad competente, dicha disposición se interpretará o modificará en la medida mínima necesaria para hacerla válida y aplicable. Las demás disposiciones permanecerán vigentes.

## 47. Ley aplicable y jurisdicción

Estos Términos se regirán por las leyes de la República del Ecuador.

Cualquier controversia derivada de la interpretación, ejecución, cumplimiento, incumplimiento, terminación o validez de estos Términos será sometida a los jueces competentes de la ciudad de Quito, salvo que las partes acuerden por escrito un mecanismo alternativo de solución de controversias, mediación o arbitraje.

Antes de iniciar acciones judiciales, las partes procurarán resolver la controversia de buena fe mediante una instancia de negociación directa durante un plazo de quince días calendario, salvo casos urgentes, medidas cautelares, incumplimientos graves, protección de confidencialidad, propiedad intelectual, datos personales, seguridad o cobro de valores vencidos.

## 48. Texto de aceptación para onboarding

Antes de activar la cuenta, el Cliente deberá aceptar estos Términos mediante una casilla y botón de aceptación dentro del onboarding.

Texto recomendado de la casilla:

"Confirmo que he leído y acepto los Términos y Condiciones de SimpliaLeads. Declaro que tengo autorización suficiente para aceptar estos documentos en nombre de la empresa registrada, y entiendo que la activación del servicio puede depender de la validación de pago, entrega de información, configuración técnica y aprobación interna de Simplia."

Texto recomendado del botón:

"ACEPTO LOS TÉRMINOS Y CONDICIONES"

Al hacer clic en dicho botón, el Cliente acepta quedar obligado por estos Términos.

## 49. Registro mínimo de aceptación

Simplia deberá conservar, cuando sea técnicamente posible, un registro de aceptación que incluya:

- Empresa.

- RUC.

- Usuario que aceptó.

- Nombre.

- Correo.

- Cargo o rol.

- Fecha y hora.

- IP.

- User agent.

- Versión del documento.

- URL o identificador del documento aceptado.

- Fuente de aceptación.

- Texto de aceptación.

- Estado de aceptación.

Este registro podrá utilizarse como evidencia contractual, operativa, administrativa, contable, técnica o legal.

*Documento controlado SL-LEGAL-001 · Simplia Servicios S.A.S. · Quito, Ecuador.*

*La versión aceptada se conserva como evidencia dentro del checkout.*
$terms$,
    'active',
    now(),
    '{"document_code":"SL-LEGAL-001","requires_legal_approval":false,"approved_by":"owner","approved_at":"2026-12-22","supersedes":"1.3","source_file":"docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.4.md","change_reason":"Seccion 13: SL-LEGAL-002 prevalece sobre esta seccion y un SQL calificado puede contar sin datos de contacto cuando la configuracion del Cliente pasa al equipo sin pedirlos"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
