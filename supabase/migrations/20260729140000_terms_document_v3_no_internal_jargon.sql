-- SL-LEGAL-001 v3 — Terminos y Condiciones sin jerga interna.
--
-- Motivo (SL-PMO-009, decisiones C09 y C11):
--   * C09: eliminar "BRE" de todo lo que el cliente lee. La version anterior
--     decia "onboarding BRE" en la clausula 7, dentro del documento que el
--     cliente acepta en /checkout.
--   * C11: la responsabilidad del costo de OpenAI debe declararse UNA sola vez
--     y mantenerse igual en pricing, onboarding, FAQs, contratos y arquitectura.
--     La version anterior listaba OpenAI entre las herramientas que el cliente
--     configura, cuando en realidad Simplia asume ese costo con una unica clave
--     global. Se corrige y se declara de forma explicita en la clausula 9.
--   * Se actualiza la clausula de contacto para nombrar los canales de soporte
--     reales (Centro de Ayuda, solicitudes con codigo de seguimiento y grupo de
--     WhatsApp) y el horario de cobertura.
--
-- Las versiones anteriores NO se modifican: quedan archivadas para auditoria
-- porque hay clientes que ya las aceptaron y esa aceptacion se conserva con la
-- version exacta que leyeron.

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'simplialeads-mvp'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, metadata)
values (
    'simplialeads-mvp',
    '2026-07-p2',
    'Terminos y Condiciones SimpliaLeads MVP',
    $terms$
# TERMINOS Y CONDICIONES SIMPLIALEADS MVP

## 1. Identificacion del proveedor

Simplia Servicios S.A.S., identificada con RUC 1793224254001, en adelante "Simplia", ofrece SimpliaLeads como una solucion Software as a Service orientada a la gestion comercial, seguimiento de leads, analitica operativa, configuracion inicial del negocio, integraciones conversacionales y herramientas de control para equipos comerciales.

El presente documento regula el proceso de contratacion inicial, aceptacion legal, pago, activacion, uso preliminar del servicio y condiciones operativas aplicables al MVP de SimpliaLeads.

## 2. Aceptacion de los terminos

El cliente declara que ha leido, comprendido y aceptado estos Terminos y Condiciones antes de continuar con el proceso de pago inicial. La aceptacion se registra con version del documento, fecha, hora, datos del checkout y evidencia tecnica disponible.

La aceptacion de estos terminos no habilita por si sola el acceso operativo a SimpliaLeads. El acceso queda condicionado a la validacion del pago inicial, aprobacion interna de Simplia y cumplimiento de los requisitos de activacion.

## 3. Datos del cliente y facturacion

El cliente declara que la informacion ingresada durante el checkout es veraz, completa y actualizada, incluyendo RUC, razon social, nombre comercial, direccion fiscal, telefono, correo administrativo y correo de facturacion.

El cliente es responsable por errores, omisiones o inconsistencias en los datos entregados para facturacion electronica, conciliacion de pagos, activacion de cuenta o comunicaciones administrativas.

## 4. Plan contratado y valores

El cliente selecciona un plan, ciclo de facturacion mensual o anual, opcion de configuracion inicial y cualquier descuento interno autorizado por Simplia. Los valores visibles durante el checkout constituyen la referencia comercial para el pago inicial.

Los descuentos manuales, anualidades, promociones o condiciones especiales solo seran validos cuando esten registrados o autorizados por Simplia. Los valores pueden incluir impuestos, cargos de configuracion inicial, mensualidad inicial, anualidad, consumos adicionales u otros rubros informados durante el proceso.

## 5. Consumos incluidos y excedentes

Cada plan incluye una cantidad determinada de leads calificados y de mensajes de WhatsApp por periodo de facturacion. Esas cantidades, sus tarifas por unidad adicional y el consumo acumulado del periodo en curso estan disponibles para el cliente en la seccion Facturacion de la plataforma.

Cuando el consumo supera la cantidad incluida, cada unidad adicional se calcula segun la tarifa vigente del plan contratado. El valor base del plan se cobra al inicio de cada periodo y los consumos adicionales se calculan y cobran al cierre del mismo. Los montos mostrados antes del cierre son estimaciones referenciales y se confirman cuando el periodo termina.

El consumo incluido se reinicia al comenzar cada nuevo periodo de facturacion y no es acumulable.

## 6. Pago inicial por transferencia bancaria

Para la fase MVP, el metodo activo de pago es transferencia bancaria con carga de comprobante. El cliente debe transferir el monto correspondiente a la cuenta bancaria indicada por Simplia y subir un comprobante legible desde el checkout.

La carga de un comprobante no equivale a pago aprobado. El pago se considera aprobado unicamente cuando Simplia verifique la recepcion real de fondos, coincidencia de monto, referencia, titularidad razonable y ausencia de inconsistencias.

Simplia podra rechazar comprobantes ilegibles, incompletos, duplicados, alterados, no conciliados o que no correspondan al pago esperado.

## 7. Pagos con proveedor externo

Simplia podra habilitar proveedores de pago externos, incluyendo PayPhone u otros medios disponibles en el futuro. Mientras un proveedor no este activado formalmente, el metodo de pago disponible seguira siendo transferencia bancaria.

Cuando un proveedor externo este habilitado, SimpliaLeads podra recibir notificaciones automaticas de pago, registrar eventos de conciliacion y actualizar estados internos. La fuente de verdad operativa seguira siendo la base de datos de SimpliaLeads.

## 8. Revision, aprobacion y rechazo

El equipo de Simplia revisara los pagos recibidos y podra aprobar, rechazar o solicitar informacion adicional. En caso de rechazo o solicitud de informacion, el cliente podra cargar un nuevo comprobante o corregir los datos requeridos.

Mientras el pago permanezca pendiente, rechazado o en revision, el cliente no tendra acceso operativo a la configuracion inicial, dashboard, integraciones, reportes ni otros modulos internos.

## 9. Registro, activacion y responsabilidad de costos de terceros

Una vez aprobado el pago inicial, el cliente podra crear su cuenta administrativa mediante el enlace autorizado por SimpliaLeads. La creacion de cuenta fuera de este flujo no habilita la operacion del servicio.

La activacion tecnica puede requerir configuracion de integraciones, validacion de datos de negocio, revision de canales, parametros comerciales y conexion de las herramientas necesarias para el funcionamiento contratado, entre ellas Chatwoot, Meta y la cuenta de Google del negocio para agenda y correo.

Simplia asume integramente el costo de los modelos de inteligencia artificial utilizados por SimpliaLeads. El cliente no debe contratar, conectar ni pagar una cuenta propia de proveedores de inteligencia artificial, y ese consumo no se factura como rubro separado.

## 10. Alcance del servicio MVP

SimpliaLeads MVP puede incluir funcionalidades en evolucion, ajustes operativos y procesos manuales controlados. Algunas capacidades podran estar parcialmente automatizadas, en validacion o sujetas a aprobacion interna antes de uso productivo.

El cliente comprende que el MVP prioriza el control del proceso comercial, trazabilidad del pago, activacion ordenada y operacion inicial del servicio, sin garantizar que todas las capacidades futuras esten disponibles desde el primer dia.

## 11. Facturacion electronica

Simplia registrara la obligacion de facturacion correspondiente al pago aprobado y usara los datos fiscales proporcionados por el cliente. La emision electronica podra realizarse mediante SRI, proveedor contable o herramienta externa autorizada.

El estado de la factura, comprobante electronico, PDF, XML, RIDE, clave de acceso o enlaces relacionados podran registrarse en SimpliaLeads para control administrativo y trazabilidad.

Los cambios de RUC o razon social aplican unicamente a documentos futuros y no modifican facturas ya emitidas.

## 12. Uso responsable y restricciones

El cliente se compromete a usar SimpliaLeads de forma licita, responsable y conforme a la finalidad contratada. No podra utilizar la plataforma para actividades fraudulentas, envio de informacion falsa, manipulacion de comprobantes, vulneracion de sistemas o uso no autorizado de datos de terceros.

Simplia podra suspender, bloquear o limitar el acceso cuando existan indicios razonables de incumplimiento, fraude, riesgo operativo, falta de pago, abuso del servicio o requerimiento legal.

## 13. Integraciones y servicios de terceros

SimpliaLeads puede operar con servicios de terceros como Supabase, Chatwoot, n8n, Meta, Google, proveedores de modelos de inteligencia artificial, PayPhone, proveedores de correo, almacenamiento, facturacion u otros componentes tecnicos.

El cliente reconoce que la disponibilidad, costos, politicas, tiempos de respuesta y cambios de estos terceros pueden afectar la operacion del servicio. Simplia gestionara dichos componentes conforme a sus procesos internos y a las condiciones contratadas.

Las credenciales y tokens de acceso que el cliente conecte se almacenan cifrados en el servidor, no se exponen en la interfaz ni en registros de diagnostico, quedan restringidos a la empresa correspondiente y pueden ser reemplazados o revocados por el cliente en cualquier momento.

## 14. Seguridad, trazabilidad y auditoria

SimpliaLeads registra eventos relevantes del proceso de checkout, aceptacion de terminos, carga de comprobantes, revision administrativa, pagos, facturacion y activacion. Estos registros se usan para soporte, auditoria, control operativo, seguridad y cumplimiento interno.

Los comprobantes de pago se almacenan en espacios privados y su revision queda limitada al personal autorizado de Simplia.

## 15. Comunicaciones

Las comunicaciones administrativas, avisos de pago, solicitudes de informacion, aprobaciones, rechazos, facturacion y activaciones podran enviarse al correo administrativo o correo de facturacion indicado por el cliente.

El cliente es responsable de mantener dichos correos disponibles y actualizados.

## 16. Cambios del documento

Simplia podra actualizar estos Terminos y Condiciones cuando existan cambios relevantes de precio, alcance, integraciones, operacion, proveedores, facturacion o requisitos legales. Cada version sera identificada y registrada.

La version aceptada por el cliente durante el checkout sera conservada como referencia para el proceso de contratacion correspondiente.

## 17. Soporte y contacto

El cliente cuenta con el Centro de Ayuda dentro de la plataforma, donde puede consultar la documentacion disponible, enviar una solicitud de soporte con codigo de seguimiento y revisar el estado y las respuestas de sus solicitudes.

Las empresas activas cuentan ademas con un canal de mensajeria directo con el equipo de Simplia. La cobertura de atencion es de lunes a viernes, de 09:00 a 18:00, hora de Ecuador (America/Guayaquil). Las solicitudes recibidas fuera de ese horario se atienden el siguiente dia habil.

Durante la fase MVP, los cambios de plan y las solicitudes de cancelacion se gestionan por estos mismos canales.
$terms$,
    'active',
    '{"source": "SL-PMO-009 C09 + C11", "editable": true, "document_code": "SL-LEGAL-001"}'::jsonb
)
on conflict (code, version) do update set
    title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    metadata = excluded.metadata,
    updated_at = now();
