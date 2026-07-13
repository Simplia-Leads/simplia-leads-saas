-- Professionalize the public Terms & Conditions document used by the P0 checkout.
-- Keep the previous version for auditability and activate a new versioned document.

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'simplialeads-mvp'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, metadata)
values (
    'simplialeads-mvp',
    '2026-07-p1',
    'Terminos y Condiciones SimpliaLeads MVP',
    $terms$
# TERMINOS Y CONDICIONES SIMPLIALEADS MVP

## 1. Identificacion del proveedor

Simplia Servicios S.A.S., identificada con RUC 1793224254001, en adelante "Simplia", ofrece SimpliaLeads como una solucion Software as a Service orientada a la gestion comercial, seguimiento de leads, analitica operativa, onboarding de negocio, integraciones conversacionales y herramientas de control para equipos comerciales.

El presente documento regula el proceso de contratacion inicial, aceptacion legal, pago, activacion, uso preliminar del servicio y condiciones operativas aplicables al MVP de SimpliaLeads.

## 2. Aceptacion de los terminos

El cliente declara que ha leido, comprendido y aceptado estos Terminos y Condiciones antes de continuar con el proceso de pago inicial. La aceptacion se registra con version del documento, fecha, hora, datos del checkout y evidencia tecnica disponible.

La aceptacion de estos terminos no habilita por si sola el acceso operativo a SimpliaLeads. El acceso queda condicionado a la validacion del pago inicial, aprobacion interna de Simplia y cumplimiento de los requisitos de activacion.

## 3. Datos del cliente y facturacion

El cliente declara que la informacion ingresada durante el checkout es veraz, completa y actualizada, incluyendo RUC, razon social, nombre comercial, direccion fiscal, telefono, correo administrativo y correo de facturacion.

El cliente es responsable por errores, omisiones o inconsistencias en los datos entregados para facturacion electronica, conciliacion de pagos, activacion de cuenta o comunicaciones administrativas.

## 4. Plan contratado y valores

El cliente selecciona un plan, ciclo de facturacion mensual o anual, opcion de onboarding y cualquier descuento interno autorizado por Simplia. Los valores visibles durante el checkout constituyen la referencia comercial para el pago inicial.

Los descuentos manuales, anualidades, promociones o condiciones especiales solo seran validos cuando esten registrados o autorizados por Simplia. Los valores pueden incluir impuestos, cargos de onboarding, mensualidad inicial, anualidad, consumos adicionales u otros rubros informados durante el proceso.

## 5. Pago inicial por transferencia bancaria

Para la fase MVP, el metodo activo de pago es transferencia bancaria con carga de comprobante. El cliente debe transferir el monto correspondiente a la cuenta bancaria indicada por Simplia y subir un comprobante legible desde el checkout.

La carga de un comprobante no equivale a pago aprobado. El pago se considera aprobado unicamente cuando Simplia verifique la recepcion real de fondos, coincidencia de monto, referencia, titularidad razonable y ausencia de inconsistencias.

Simplia podra rechazar comprobantes ilegibles, incompletos, duplicados, alterados, no conciliados o que no correspondan al pago esperado.

## 6. Pagos con proveedor externo

Simplia podra habilitar proveedores de pago externos, incluyendo PayPhone u otros medios disponibles en el futuro. Mientras un proveedor no este activado formalmente, el metodo de pago disponible seguira siendo transferencia bancaria.

Cuando un proveedor externo este habilitado, SimpliaLeads podra recibir notificaciones automaticas de pago, registrar eventos de conciliacion y actualizar estados internos. La fuente de verdad operativa seguira siendo la base de datos de SimpliaLeads.

## 7. Revision, aprobacion y rechazo

El equipo de Simplia revisara los pagos recibidos y podra aprobar, rechazar o solicitar informacion adicional. En caso de rechazo o solicitud de informacion, el cliente podra cargar un nuevo comprobante o corregir los datos requeridos.

Mientras el pago permanezca pendiente, rechazado o en revision, el cliente no tendra acceso operativo a onboarding BRE, dashboard, integraciones, reportes ni otros modulos internos.

## 8. Registro y activacion de cuenta

Una vez aprobado el pago inicial, el cliente podra crear su cuenta administrativa mediante el enlace autorizado por SimpliaLeads. La creacion de cuenta fuera de este flujo no habilita la operacion del servicio.

La activacion tecnica puede requerir configuracion de integraciones, validacion de datos de negocio, revision de canales, parametros comerciales, configuracion de Chatwoot, Meta, OpenAI u otras herramientas necesarias para el funcionamiento contratado.

## 9. Alcance del servicio MVP

SimpliaLeads MVP puede incluir funcionalidades en evolucion, ajustes operativos y procesos manuales controlados. Algunas capacidades podran estar parcialmente automatizadas, en validacion o sujetas a aprobacion interna antes de uso productivo.

El cliente comprende que el MVP prioriza el control del proceso comercial, trazabilidad del pago, activacion ordenada y operacion inicial del servicio, sin garantizar que todas las capacidades futuras esten disponibles desde el primer dia.

## 10. Facturacion electronica

Simplia registrara la obligacion de facturacion correspondiente al pago aprobado y usara los datos fiscales proporcionados por el cliente. La emision electronica podra realizarse mediante SRI, proveedor contable o herramienta externa autorizada.

El estado de la factura, comprobante electronico, PDF, XML, RIDE, clave de acceso o enlaces relacionados podran registrarse en SimpliaLeads para control administrativo y trazabilidad.

## 11. Uso responsable y restricciones

El cliente se compromete a usar SimpliaLeads de forma licita, responsable y conforme a la finalidad contratada. No podra utilizar la plataforma para actividades fraudulentas, envio de informacion falsa, manipulacion de comprobantes, vulneracion de sistemas o uso no autorizado de datos de terceros.

Simplia podra suspender, bloquear o limitar el acceso cuando existan indicios razonables de incumplimiento, fraude, riesgo operativo, falta de pago, abuso del servicio o requerimiento legal.

## 12. Integraciones y servicios de terceros

SimpliaLeads puede operar con servicios de terceros como Supabase, Chatwoot, n8n, Meta, OpenAI, PayPhone, proveedores de correo, almacenamiento, facturacion u otros componentes tecnicos.

El cliente reconoce que la disponibilidad, costos, politicas, tiempos de respuesta y cambios de estos terceros pueden afectar la operacion del servicio. Simplia gestionara dichos componentes conforme a sus procesos internos y a las condiciones contratadas.

## 13. Seguridad, trazabilidad y auditoria

SimpliaLeads registra eventos relevantes del proceso de checkout, aceptacion de terminos, carga de comprobantes, revision administrativa, pagos, facturacion y activacion. Estos registros se usan para soporte, auditoria, control operativo, seguridad y cumplimiento interno.

Los comprobantes de pago se almacenan en espacios privados y su revision queda limitada al personal autorizado de Simplia.

## 14. Comunicaciones

Las comunicaciones administrativas, avisos de pago, solicitudes de informacion, aprobaciones, rechazos, facturacion y activaciones podran enviarse al correo administrativo o correo de facturacion indicado por el cliente.

El cliente es responsable de mantener dichos correos disponibles y actualizados.

## 15. Cambios del documento

Simplia podra actualizar estos Terminos y Condiciones cuando existan cambios relevantes de precio, alcance, integraciones, operacion, proveedores, facturacion o requisitos legales. Cada version sera identificada y registrada.

La version aceptada por el cliente durante el checkout sera conservada como referencia para el proceso de contratacion correspondiente.

## 16. Contacto

Para consultas administrativas, facturacion, soporte inicial o aclaraciones sobre el proceso de contratacion, el cliente podra comunicarse con Simplia mediante los canales corporativos informados durante el proceso comercial.
$terms$,
    'active',
    '{"source": "INI-01 checkout UX update", "editable": true, "document_code": "SL-LEGAL-001"}'::jsonb
)
on conflict (code, version) do update set
    title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    metadata = excluded.metadata,
    updated_at = now();

