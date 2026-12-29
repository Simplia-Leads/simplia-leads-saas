import { AUTH_EMAIL_TEMPLATES } from "../../supabase/templates/email/auth-email-templates.mjs";

const qaRecipient = "qa+{{templateId}}@example.invalid";
const baseEntry = (input) => ({
  id: input.id,
  family: input.family,
  process: input.process,
  moment: input.moment,
  trigger: input.trigger,
  reason: input.reason,
  audience: input.audience || "customer",
  recipient: input.recipient || "Correo operativo configurado para la organización",
  fallback: input.fallback || "Propietario activo; si no existe, el envío se suprime y queda auditado",
  qaRecipient: qaRecipient.replace("{{templateId}}", input.id.toLowerCase()),
  sender: input.sender || "SimpliaLeads <dirección verificada vigente>",
  replyTo: input.replyTo || "soporte@simplialeads.com",
  subject: input.subject,
  preheader: input.preheader || input.title,
  title: input.title,
  body: input.body,
  variables: input.variables || [],
  cta: input.cta || null,
  attachments: input.attachments || [],
  links: input.links || (input.cta ? [input.cta.url] : []),
  retries: input.retries || "Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada",
  idempotency: input.idempotency || "Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría",
  failure: input.failure || "El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo",
  source: input.source,
  operationalStatus: input.operationalStatus || "active",
  brandMode: input.brandMode || (input.audience === "internal" ? "internal" : "customer"),
  evidence: {
    desktop: `docs/email/evidence/${input.id}-desktop.png`,
    mobile: `docs/email/evidence/${input.family}-mobile.png`,
    deliveryReference: null,
    state: "rendered_qa_pending_received_capture",
  },
});

const authEntries = AUTH_EMAIL_TEMPLATES.map((template) => baseEntry({
  id: template.templateId,
  family: "auth",
  process: "Autenticación y seguridad",
  moment: template.status === "conditional" ? "Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio" : "Cuando Supabase Auth dispara el flujo correspondiente",
  trigger: `Supabase Auth/GoTrue · ${template.subjectKey}`,
  reason: template.preheader,
  recipient: "Usuario de Auth afectado",
  fallback: "Sin fallback; Auth usa el correo del usuario",
  sender: "SimpliaLeads <remitente SMTP de Auth vigente>",
  subject: template.subject,
  preheader: template.preheader,
  title: template.title,
  body: [...template.paragraphs, template.operationalNote].join("\n\n"),
  variables: Array.from(new Set(JSON.stringify(template).match(/{{\s*\.[A-Za-z]+\s*}}/g) || [])),
  cta: template.cta || null,
  retries: "Gestionados por Supabase Auth y el proveedor SMTP",
  idempotency: "Controlada por el token/acción Auth; los enlaces son personales y expiran",
  failure: "Auth informa el error al flujo solicitante; no se registran tokens en el repositorio",
  source: "supabase/templates/email/auth-email-templates.mjs",
  operationalStatus: template.status,
  brandMode: "security",
}));

const lifecycleEntries = [
  ["ONB-REMINDER", "onboarding", "Configuración inicial", "Antes de vencer el plazo de onboarding (umbrales configurables, por defecto 72 h y 24 h)", "cleanup-expired-trials · barrido de lifecycle", "Continuar la configuración inicial", "Completa la configuración inicial de tu negocio", "Continúa la configuración inicial", "Tu negocio todavía debe completar la configuración antes de la fecha límite.", "/configuracion-inicial"],
  ["TRL-ENDING", "trial", "Prueba gratuita", "Antes de finalizar la prueba (umbrales configurables, por defecto 48 h y 24 h)", "cleanup-expired-trials · barrido de lifecycle", "Elegir un plan para continuar", "Tu prueba está por finalizar", "Elige un plan para continuar", "Queda poco tiempo de prueba. Elige el plan que mantendrá activo el servicio.", "/ajustes/elegir-plan"],
  ["TRL-PAYMENT-DUE", "trial", "Conversión de prueba", "Durante la gracia de pago, antes de borrar/proteger la información (por defecto 6 h)", "cleanup-expired-trials · barrido de lifecycle", "Completar el pago dentro de la protección", "Activa tu plan para conservar la información", "Completa el pago dentro del plazo de protección", "La ventana de protección está por terminar. Completa el pago y conserva la información del negocio.", "/ajustes/elegir-plan"],
  ["TRL-STARTED", "activation", "Activación de prueba", "Al finalizar correctamente la sincronización inicial y comenzar la prueba", "organization-integrations-api · admin_retry_trial_activation", "Informar que el dashboard y la prueba están activos", "Tu prueba ya comenzó — {{organizationName}}", "Tu dashboard está activo", "La sincronización inicial terminó. La fecha exacta de fin de prueba se incluye en el mensaje.", "/login"],
  ["ACT-DASHBOARD-ACTIVE", "activation", "Activación de dashboard", "Cuando Simplia guarda la conexión final del negocio", "organization-integrations-api · admin_configure_chatwoot", "Confirmar que la plataforma ya está disponible", "Tu dashboard ya está activo — {{organizationName}}", "Tu dashboard está activo", "La configuración terminó correctamente. Ya puedes entrar con tu correo administrativo.", "/login"],
].map(([id, family, process, moment, trigger, reason, subject, title, body, url]) => baseEntry({ id, family, process, moment, trigger, reason, subject, title, body, variables: ["organizationName", "dueAt/trialEndsAt"], cta: { label: "Continuar en SimpliaLeads", url }, source: id.startsWith("TRL-") && id !== "TRL-STARTED" ? "supabase/functions/cleanup-expired-trials/index.ts" : "supabase/functions/organization-integrations-api/index.ts" }));

lifecycleEntries.push(baseEntry({
  id: "ACT-INTERNAL-READY", family: "activation", process: "Activación operativa", moment: "Cuando el negocio completa las integraciones de onboarding y solicita activación", trigger: "organization-integrations-api · request_activation", reason: "Pedir al equipo de Simplia la configuración operativa final", audience: "internal", recipient: "Lista interna admin_notification_email", fallback: "soporte@simplialeads.com", sender: "SimpliaLeads Operación <dirección verificada vigente>", subject: "[SimpliaLeads][Activación][Pendiente] {{organizationName}}", title: "Completa la activación del negocio", body: "El negocio terminó las integraciones requeridas. Crea la conexión operativa final desde el portal interno y confirma la activación.", variables: ["organizationName", "ownerEmail"], cta: { label: "Abrir portal de activaciones", url: "/admin" }, source: "supabase/functions/organization-integrations-api/index.ts", brandMode: "internal",
}));

const paymentEntries = [
  ["PAY-STATUS-LINK", "Consulta de pago", "Al solicitar un nuevo enlace seguro desde /checkout/status", "payments-onboarding-api · request_checkout_status_link", "Consulta el estado de tu pago", "Consulta el estado de tu pago", "Encontramos la solicitud del negocio. Usa el enlace seguro para ver el estado o corregir el comprobante.", "Ver estado del pago", "/checkout/status/{{token}}", "customer"],
  ["PAY-INITIAL-PROOF-RECEIVED", "Pago inicial", "Al enviar el comprobante inicial", "payments-onboarding-api · submit_payment_proof", "Recibimos tu comprobante", "Comprobante recibido", "El comprobante quedó pendiente de revisión. La recepción todavía no equivale a pago aprobado.", "Ver estado del pago", "/checkout/status/{{token}}", "customer"],
  ["PAY-TRIAL-CONVERSION-ACTIVE", "Conversión de prueba", "Al aprobar el primer pago de una conversión", "payments-onboarding-api · approveCheckoutPayment", "Tu plan está activo", "Pago aprobado y plan activado", "La prueba terminó y el período pagado comenzó en la fecha de aprobación.", "Ir al dashboard", "/", "customer"],
  ["PAY-INITIAL-APPROVED", "Pago inicial", "Al aprobar el pago inicial", "payments-onboarding-api · approveCheckoutPayment", "Tu pago fue aprobado", "Pago aprobado", "Validamos el pago inicial. Ya puedes crear la cuenta administrativa y continuar con el onboarding.", "Crear cuenta", "/register/{{token}}", "customer"],
  ["PAY-INITIAL-REJECTED", "Pago inicial", "Al rechazar el comprobante o un pago con tarjeta en verificación", "payments-onboarding-api · reviewPayment(rejected)", "No pudimos validar tu comprobante", "No pudimos validar tu comprobante", "Revisamos el comprobante. Corrige la observación visible y vuelve a cargar la información solicitada.\n\nSi era un pago con tarjeta, el asunto y el título dicen «No pudimos aprobar tu pago con tarjeta»: no hay comprobante que corregir, así que puede volver a pagar con tarjeta o por transferencia.", "Ver estado del pago", "/checkout/status/{{token}}", "customer"],
  ["PAY-INITIAL-INFORMATION", "Pago inicial", "Al solicitar información adicional", "payments-onboarding-api · reviewPayment(requires_information)", "Necesitamos información para validar tu pago", "Necesitamos información adicional", "Revisamos el comprobante. Completa la observación visible dentro del plazo informado.", "Ver estado del pago", "/checkout/status/{{token}}", "customer"],
  ["PAY-INITIAL-INTERNAL-REVIEW", "Pago inicial", "Al recibir un comprobante inicial, o cuando una tarjeta del primer pago necesita a Simplia (en verificación, monto distinto, posible pago doble, checkout cerrado, sin respuesta de PayPhone, rechazada después de verificar o aviso tardío)", "payments-onboarding-api · submit_payment_proof / settleCheckoutCardPayment (cardAlert)", "[SimpliaLeads][Pagos][Revisión pendiente] {{businessName}}", "Nuevo comprobante por revisar", "El negocio envió un comprobante. Revisa la referencia y el monto esperado en el portal interno.\n\nLos avisos de una tarjeta del primer pago usan esta plantilla con el asunto «[SimpliaLeads][Pago con tarjeta][…]» y dicen qué hacer en /admin → Pagos.", "Revisar en /admin", "/admin", "internal"],
  ["PAY-RECURRING-INTERNAL-REVIEW", "Pago recurrente", "Al cargar un comprobante recurrente", "payments-onboarding-api · submit_recurring_payment_proof", "[SimpliaLeads][Facturación][Revisión pendiente] {{organizationName}}", "Comprobante de mensualidad por revisar", "El negocio subió el comprobante de un período recurrente. Revisa el monto en Facturas.", "Revisar en /admin", "/admin", "internal"],
].map(([id, process, moment, trigger, subject, title, body, label, url, audience]) => baseEntry({ id, family: "payments", process, moment, trigger, reason: body, audience, recipient: audience === "internal" ? "Correo interno admin_notification_email" : "Correo administrativo y correo de facturación del checkout", fallback: audience === "internal" ? "Sin envío si no existe configuración" : "Se deduplican ambos correos", sender: audience === "internal" ? "SimpliaLeads Facturación <dirección verificada vigente>" : "SimpliaLeads <dirección verificada vigente>", replyTo: audience === "internal" ? "facturacion@simplialeads.com" : "soporte@simplialeads.com", subject, title, body, variables: ["businessName/organizationName", "token", "amount/comment"], cta: { label, url }, source: "supabase/functions/payments-onboarding-api/index.ts", brandMode: audience === "internal" ? "internal" : "customer" }));

const billingCopy = [
  ["COB-01", "7 días antes del cierre del mes (primer día de recurring_dunning.preventive_days_before)", "Faltan 7 días para el cierre de tu mes", "El valor aproximado de tu próxima mensualidad", "Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.\n\nEs aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}."],
  ["COB-02", "3 días antes del cierre del mes (segundo día de preventive_days_before)", "Faltan 3 días para el cierre de tu mes", "El valor aproximado de tu próxima mensualidad", "Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.\n\nEs aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}."],
  ["COB-03", "1 día antes del cierre del mes (tercer día de preventive_days_before)", "Tu mes termina mañana: valor aproximado de tu mensualidad", "El valor aproximado de tu próxima mensualidad", "Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.\n\nEs aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}."],
  ["COB-04", "Primera corrida después del cierre del mes, una sola vez (hasta el día 2)", "Tu mensualidad ya se puede pagar", "Ya puedes pagar tu mensualidad", "Tu mes cerró y el monto final es {{amount}}. Puedes pagarlo con tarjeta o por transferencia hasta el {{lastPayDate}}.\n\nSi pagas por transferencia, sube el comprobante en Facturación: mientras lo revisamos, el servicio no se suspende."],
  ["COB-05", "Ya no se programa desde el 2026-12-28 (su lugar lo ocupa COB-04); se conserva para mostrar y reintentar los envíos anteriores", "Tu mensualidad sigue pendiente", "Regulariza tu mensualidad", "Tu mensualidad sigue pendiente. El saldo total es {{amount}} y puedes pagarlo hasta el {{lastPayDate}}.\n\nSi ya transferiste, sube el comprobante en Facturación: mientras lo revisamos, la cobranza se pausa."],
  ["COB-06", "3 días después del cierre", "Tu pago lleva 3 días pendiente", "Tu mensualidad sigue pendiente", "Tu mensualidad lleva 3 días pendiente. El saldo total es {{amount}}.\n\nTienes hasta el {{lastPayDate}} para pagar; mientras tanto, tu servicio sigue activo."],
  ["COB-07", "5 días después del cierre", "Acción requerida: evita la suspensión", "Último aviso antes de la suspensión", "Tu mensualidad lleva 5 días pendiente. El saldo total es {{amount}}. Tienes hasta el {{lastPayDate}} para pagar.\n\nSi el {{suspensionDate}} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo no puede entrar a la app hasta que se confirme."],
  ["COB-08", "Cuando la suscripción queda suspendida: desde el día recurring_dunning.suspend_after_days después del cierre, nunca solo por la fecha", "Servicio suspendido por pago pendiente", "Suscripción suspendida", "Tu servicio está suspendido desde el {{suspensionDate}} por un saldo pendiente de {{amount}}: tu asistente no responde a tus clientes y tu equipo no puede entrar a la app.\n\nFacturación y Ayuda siguen disponibles. Apenas se confirme el pago de todo lo pendiente, todo vuelve a funcionar."],
  ["COB-09", "Comprobante recurrente recibido", "Recibimos tu comprobante", "Comprobante recibido", "La cobranza queda pausada mientras revisamos el archivo."],
  ["COB-10", "Información requerida de un comprobante de transferencia (a un pago con tarjeta no se le pide información: se aprueba o se rechaza)", "Necesitamos información de tu comprobante", "Información adicional requerida", "Carga en Facturación un nuevo comprobante con lo que falta, dentro de 48 horas."],
  ["COB-11", "Rechazo de un comprobante o de un pago con tarjeta en revisión", "No pudimos validar tu comprobante", "Comprobante rechazado", "Carga en Facturación el comprobante correcto dentro de 24 horas, antes de retomar la cobranza.\n\nSi era un pago con tarjeta: asunto «No pudimos aprobar tu pago con tarjeta», título «Pago con tarjeta no aprobado» y «Si ese valor sigue pendiente, puedes pagarlo en Facturación, con tarjeta o por transferencia. Tienes 24 horas antes de que se retome la cobranza.» El motivo va en el comentario visible."],
  ["COB-12", "Pago confirmado (también el de un negocio suspendido que sigue suspendido por otra deuda)", "Tu pago fue confirmado", "Pago confirmado", "No quedan acciones pendientes para el período.\n\nSi el negocio sigue suspendido por otro pago pendiente: «Tu servicio sigue suspendido porque todavía tienes otro pago pendiente. Revísalo en Facturación: cuando se confirme todo lo pendiente, el servicio se reactiva.»"],
  ["COB-13", "Reactivación: solo si el pago de verdad reactivó el servicio (paymentConfirmationTemplate)", "Tu pago fue confirmado y el servicio está activo", "Tu servicio está activo nuevamente", "La suspensión por cobranza fue retirada."],
  ["COB-14", "Documento generado", "Comprobante de cobro {{invoiceNumber}} disponible", "Comprobante de cobro disponible", "El documento por {{amount}} ya se puede revisar y descargar."],
  ["COB-15", "Segunda cuota del onboarding (emisión y mora)", "Segunda cuota de tu onboarding, por entrega de MVP", "Segunda cuota de tu onboarding", "Se cobra con la entrega del MVP: tienes 7 días para pagarla con tarjeta o por transferencia desde Facturación; si vence, se recuerda los días 1, 3 y 5."],
  ["CON-01", "90% SQL", "Estás cerca de tu cupo de SQLs calificados", "Aviso de consumo", "El consumo llegó al 90% del cupo incluido."],
  ["CON-02", "100% SQL", "Superaste tu cupo de SQLs calificados", "Ya generaste excedentes", "Los SQLs adicionales se cobran a la tarifa vigente y se confirman al cierre."],
  ["CON-03", "90% WhatsApp", "Estás cerca de tu cupo de mensajes de WhatsApp", "Aviso de consumo", "El consumo llegó al 90% del cupo incluido."],
  ["CON-04", "100% WhatsApp", "Superaste tu cupo de mensajes de WhatsApp", "Ya generaste excedentes", "Los mensajes adicionales se cobran a la tarifa vigente y se confirman al cierre."],
].map(([id, moment, subject, title, body]) => baseEntry({ id, family: id.startsWith("CON") ? "consumption" : "billing", process: id.startsWith("CON") ? "Medición de consumo" : "Cobranza recurrente", moment, trigger: id.startsWith("CON") ? "run_qualified_leads_metering/count_whatsapp_messages → send-billing-reminders" : "Cadencia/outbox de facturación → send-billing-reminders o evento transaccional", reason: body, recipient: "billing_email; fallback al company_owner activo", sender: "SimpliaLeads Facturación <facturacion@simplialeads.com>", replyTo: "Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com", subject, title, body, variables: id.startsWith("COB-0") && Number(id.slice(4)) <= 8 ? ["organizationName", "amount", "cycleEnd", "payableFrom", "lastPayDate", "suspensionDate", "bankAccount/openPeriods", "cardEnabled"] : ["organizationName", "amount", "dueDate", "bankAccount/openPeriods"], cta: { label: id === "COB-14" ? "Ver comprobante" : id === "COB-15" ? "Pagar en Facturación" : "Ir a Facturación", url: id.startsWith("CON") ? "/ajustes/facturacion?modulo=plan" : id === "COB-14" ? "/ajustes/facturacion?modulo=facturas" : "/ajustes/facturacion?modulo=pagos" }, attachments: [], retries: "Outbox persistente; reintento con backoff y máximo configurado", idempotency: "billing_notification_deliveries.idempotency_key y evento único por período/destinatario", failure: "Queda failed con next_attempt_at y last_error; nunca duplica el evento", source: "supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts", brandMode: "billing" }));

const supportEntries = [
  ["SUP-INTERNAL-NEW", "internal", "Nueva solicitud", "Al crear un ticket desde Centro de Ayuda", "[SimpliaLeads][Soporte][Nuevo] {{ticketNumber}} · {{organizationName}}", "Nueva solicitud {{ticketNumber}}", "El negocio envió una solicitud con módulo, urgencia y descripción."],
  ["SUP-INTERNAL-CUSTOMER-REPLY", "internal", "Respuesta del cliente", "Al responder un ticket abierto", "[SimpliaLeads][Soporte][Respuesta] {{ticketNumber}} · {{organizationName}}", "Seguimiento de {{ticketNumber}}", "El cliente respondió. Revisa el mensaje desde el portal interno."],
  ["SUP-INTERNAL-REOPENED", "internal", "Reapertura", "Al responder un ticket resuelto/cerrado", "[SimpliaLeads][Soporte][Reabierto] {{ticketNumber}} · {{organizationName}}", "Reapertura de {{ticketNumber}}", "El cliente reabrió un caso cerrado. Revisa el mensaje desde el portal interno."],
  ["SUP-CUSTOMER-TEAM-REPLY", "customer", "Respuesta del equipo", "Cuando un agente responde desde /admin", "[{{ticketNumber}}] Respuesta a tu solicitud de soporte", "Respuesta a {{ticketNumber}}", "El equipo de Simplia respondió a tu solicitud."],
  ["SUP-CUSTOMER-REMINDER", "customer", "Recordatorio", "Tras 2 días hábiles esperando al cliente", "[{{ticketNumber}}] Seguimos esperando tu respuesta", "Recordatorio de {{ticketNumber}}", "Necesitamos tu respuesta para continuar."],
  ["SUP-CUSTOMER-AUTO-CLOSED", "customer", "Cierre automático", "Tras 5 días hábiles sin respuesta", "[{{ticketNumber}}] Cerramos tu solicitud por falta de respuesta", "Cerramos {{ticketNumber}}", "Cerramos la solicitud; puedes responder desde el Centro de Ayuda para reabrirla."],
  ["SUP-CUSTOMER-CREATED", "customer", "Registro por Simplia", "Cuando Simplia registra un caso reportado por otro canal", "[{{ticketNumber}}] Registramos tu solicitud de soporte", "Solicitud {{ticketNumber}} registrada", "El caso quedó registrado y puede seguirse desde Mis solicitudes."],
  ["SUP-CUSTOMER-RESOLVED", "customer", "Resolución", "Cuando el equipo marca la solicitud como resuelta", "[{{ticketNumber}}] Tu solicitud fue marcada como resuelta", "Solicitud {{ticketNumber}} resuelta", "El equipo registró la resolución visible del caso."],
].map(([id, audience, process, moment, subject, title, body]) => baseEntry({ id, family: "support", process, moment, trigger: "support-api", reason: body, audience, recipient: audience === "internal" ? "Canal de soporte activo" : "contact_email; fallback al perfil del solicitante", fallback: audience === "internal" ? "soporte@simplialeads.com" : "Sin envío si el ticket no puede resolver un correo", sender: "SimpliaLeads Soporte <dirección verificada vigente>", subject, title, body, variables: ["ticketNumber", "organizationName", "module", "message"], cta: audience === "customer" ? { label: "Ver solicitud", url: "/ayuda" } : { label: "Abrir soporte", url: "/admin" }, retries: "Best-effort; el fallo se registra como nota interna del ticket", idempotency: "El evento del ticket identifica la notificación; no se reenvía fuera de la acción", source: "supabase/functions/support-api/index.ts", brandMode: audience === "internal" ? "internal" : "support" }));

const reportEntries = [
  baseEntry({ id: "RPT-SCHEDULED", family: "reports", process: "Reporte programado", moment: "Al completar una ejecución programada normal", trigger: "send-scheduled-reports · processReport", reason: "Entregar el reporte configurado", recipient: "Lista de destinatarios del reporte", fallback: "Sin fallback; una lista vacía impide la ejecución", sender: "SimpliaLeads Reportes <dirección verificada vigente>", subject: "{{reportName}} · {{rangeLabel}}", title: "{{reportName}}", body: "Tu reporte del período está listo y va adjunto. Incluye el número de conversaciones procesadas.", variables: ["reportName", "rangeLabel", "rows.length"], attachments: ["CSV y/o XLS según configuración"], retries: "La corrida registra success/error; el scheduler vuelve a evaluar según su cadencia", idempotency: "automated_report_runs por ejecución programada", failure: "La corrida queda error con error_message", source: "supabase/functions/send-scheduled-reports/index.ts", brandMode: "report" }),
  baseEntry({ id: "RPT-SCHEDULED-AI", family: "reports", process: "Reporte programado con IA", moment: "Cuando terminan todos los trabajos IA de la corrida", trigger: "send-scheduled-reports · finalizeAiScheduledRun", reason: "Entregar el análisis generado con el contexto del negocio", recipient: "Lista de destinatarios del reporte", fallback: "Sin fallback", sender: "SimpliaLeads Reportes <dirección verificada vigente>", subject: "{{reportName}} · {{rangeLabel}}", title: "{{reportName}}", body: "Tu reporte con IA está listo y va adjunto. El análisis usa el contexto empresarial configurado.", variables: ["reportName", "rangeLabel"], attachments: ["Archivos del reporte IA configurados"], retries: "La corrida permanece running mientras existan trabajos pendientes y registra error si falla", idempotency: "automated_report_runs y ai_jobs persistidos", failure: "La corrida queda error; no se pierde el estado de los trabajos", source: "supabase/functions/send-scheduled-reports/index.ts", brandMode: "report" }),
];

const opsEntries = [
  ["OPS-INCIDENT-ACTIVE", "bootstrap_active", "Incidente activo detectado al inicializar"],
  ["OPS-INCIDENT-NEW", "incident_new", "Nuevo incidente del proveedor"],
  ["OPS-INCIDENT-UPDATE", "incident_update", "Actualización material de un incidente"],
  ["OPS-INCIDENT-RESOLVED", "incident_resolved", "Incidente marcado como resuelto"],
  ["OPS-MONITOR-FAILURE", "monitor_failure", "Tercer fallo consecutivo del monitor"],
  ["OPS-MONITOR-RECOVERED", "monitor_recovered", "Primera verificación correcta después de un fallo abierto"],
  ["OPS-MONITOR-TEST", "test", "Prueba manual autorizada"],
].map(([id, event, moment]) => baseEntry({ id, family: "operations", process: "Monitoreo de proveedores", moment, trigger: `provider-status-api · ${event}`, reason: "Mantener al equipo informado sobre disponibilidad y fallos del monitor", audience: "internal", recipient: "provider_status_notification_recipients activos", fallback: "Sin fallback; el outbox se suprime si no existen destinatarios", sender: "SimpliaLeads Operación <dirección verificada vigente>", subject: "[SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}", title: "{{incidentTitle}}", body: "Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.", variables: ["provider", "state", "incidentTitle", "components", "officialUrl"], cta: { label: "Abrir publicación oficial", url: "{{officialUrl}}" }, retries: "Outbox hasta 3 intentos", idempotency: "event_key único y cabecera Idempotency-Key derivada por SHA-256", failure: "La entrega queda failed con last_error; el incidente y el run permanecen registrados", source: "supabase/functions/provider-status-api/index.ts", brandMode: "internal" }));

const n8nEntries = [
  ["N8N-MEETING-LEAD", "lead", "Confirmación de reunión", "Al crear correctamente el evento de Calendar", "Confirmación de tu reunión con {{businessName}}", "Tu reunión está confirmada", "Fecha, hora, zona horaria y enlace de reunión. El negocio aparece como identidad principal.", "active"],
  ["N8N-MEETING-BUSINESS", "internal", "Aviso de reunión al negocio", "Al crear correctamente el evento de Calendar", "[SimpliaLeads][Citas][Confirmada] {{leadName}}", "Nueva reunión confirmada", "Datos operativos del lead y de la cita para el negocio.", "active"],
  ["N8N-DOUBT-INTERNAL", "internal", "Duda que requiere revisión", "Cuando el asistente clasifica una consulta fuera de alcance", "[SimpliaLeads][Asistente][Revisión] Duda de {{leadName}}", "Revisa una duda del lead", "Contexto mínimo necesario para que el negocio responda.", "active"],
  ["N8N-CANCELLATION-INTERNAL", "internal", "Cancelación de cita", "Cuando el lead cancela una reunión", "[SimpliaLeads][Citas][Cancelada] {{leadName}}", "Una reunión fue cancelada", "Identifica la cita cancelada y la acción de seguimiento.", "active"],
  ["N8N-MEETING-ERROR-INTERNAL", "internal", "Error de agenda", "Cuando falla Calendar/Gmail en el flujo de reuniones", "[SimpliaLeads][Citas][Error] {{leadName}}", "No se pudo completar la reunión", "Explica la etapa que falló sin exponer credenciales.", "active"],
  ["N8N-WORKFLOW-ERROR", "internal", "Fallo técnico de workflow", "Cuando n8n invoca el Error Workflow configurado", "[SimpliaLeads][n8n][Error] {{workflowName}}", "Revisa el flujo {{workflowName}}", "Hora, nodo, tipo, severidad, mensaje y enlace a la ejecución.", "active"],
].map(([id, audience, process, moment, subject, title, body, status]) => baseEntry({ id, family: "n8n", process, moment, trigger: id === "N8N-WORKFLOW-ERROR" ? "n8n Error Trigger · SimpliaLeads | Technical Support" : "Workflows vivos de citas/reuniones", reason: body, audience, recipient: audience === "lead" ? "Correo del lead validado" : "Destinatarios resueltos por n8n_alert_targets/configuración del negocio", fallback: audience === "lead" ? "No enviar si falta correo" : "Fallback operativo definido en el workflow", sender: audience === "lead" ? "{{businessName}} <cuenta Gmail configurada>" : "SimpliaLeads Operación <cuenta Gmail configurada>", replyTo: audience === "lead" ? "Correo del negocio" : "Cuenta Gmail configurada", subject, title, body: `${body}${audience === "lead" ? "\n\nGestionado con SimpliaLeads." : ""}`, variables: ["businessName", "leadName", "meetingDate/time", "workflowName/error"], cta: id.includes("MEETING-LEAD") ? { label: "Abrir reunión", url: "{{meetingUrl}}" } : null, retries: "Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2", idempotency: "Se conserva la lógica de Calendar/Gmail del workflow", failure: "El Error Workflow notifica y registra sin modificar la ejecución original", source: id === "N8N-WORKFLOW-ERROR" ? "scripts/n8n_technical_support_workflow.mjs" : "n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md", operationalStatus: status, brandMode: audience === "lead" ? "cobrand" : "internal" }));

export const EMAIL_CATALOG_ENTRIES = [
  ...authEntries,
  ...lifecycleEntries,
  ...paymentEntries,
  ...billingCopy,
  ...supportEntries,
  ...reportEntries,
  ...opsEntries,
  ...n8nEntries,
].sort((a, b) => a.id.localeCompare(b.id));
