# Manual Integral de Correos SimpliaLeads — Brand V2

**Versión:** 2.0 · **Fecha de corte:** 2026-12-29 · **Estado:** fuente viva

> Este manual documenta las comunicaciones de producto, Auth, facturación, soporte, reportes, operación y asistente. Todos los ejemplos usan datos sintéticos de “Empresa Aurora”. No contiene tokens, enlaces firmados vigentes, RUC, conversaciones privadas ni correos reales.

## 1. Arquitectura general de comunicaciones

- **Resend / Edge Functions:** renderizador canónico `renderSimpliaEmailV2` produce HTML compatible y texto plano. `sendResendEmail` normaliza remitentes y añade etiquetas no sensibles.
- **Supabase Auth/GoTrue:** plantillas versionadas en el repositorio y aplicadas con un PATCH limitado a claves `mailer_subjects_*` y `mailer_templates_*`.
- **n8n/Gmail:** los workflows conservan credenciales, conexiones, `binaryMode`, `errorWorkflow`, Calendar y estado activo. Las comunicaciones al lead usan co-branding del negocio y el pie “Gestionado con SimpliaLeads”.
- **Evidencia:** 68/69 variantes tienen entrega QA confirmada por el proveedor. Las capturas son del payload exacto enviado, con datos sintéticos; el manifiesto conserva solo hashes y fechas.

### Contrato visual Brand V2

Fondo `#F5F5F8`, superficie `#FFFFFF`, navy `#071D4F`, violeta `#773AFB/#8F64F4`, borde `#DFDDED` y texto secundario `#5F6F8C`. El HTML usa tablas de presentación, CSS inline, fuentes Arial/Helvetica, ancho máximo de 600 px, preheader oculto y CTA táctil de al menos 44 px.

## 2. Matriz maestra de correos

| ID | Familia | Audiencia | Momento | Asunto | Estado | Fuente |
|---|---|---|---|---|---|---|
| ACT-DASHBOARD-ACTIVE | activation | customer | Cuando Simplia guarda la conexión final del negocio | Tu dashboard ya está activo — {{organizationName}} | active | supabase/functions/organization-integrations-api/index.ts |
| ACT-INTERNAL-READY | activation | internal | Cuando el negocio completa las integraciones de onboarding y solicita activación | [SimpliaLeads][Activación][Pendiente] {{organizationName}} | active | supabase/functions/organization-integrations-api/index.ts |
| AUTH-CONFIRMATION | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | Confirma tu correo para activar la cuenta | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-EMAIL-CHANGE | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | Confirma tu nuevo correo electrónico | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-INVITE | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | Te invitaron al equipo de SimpliaLeads | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-MAGIC-LINK | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | Tu enlace seguro para iniciar sesión | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-REAUTHENTICATION | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | {{ .Token }} es tu código de verificación | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-RECOVERY | auth | customer | Cuando Supabase Auth dispara el flujo correspondiente | Restablece tu contraseña | active | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-EMAIL-CHANGED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Tu correo de acceso fue actualizado | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-IDENTITY-LINKED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Se vinculó un nuevo método de acceso | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-IDENTITY-UNLINKED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Se eliminó un método de acceso | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-MFA-ENROLLED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Se añadió un método de verificación | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-MFA-UNENROLLED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Se eliminó un método de verificación | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-PASSWORD-CHANGED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Tu contraseña fue actualizada | conditional | supabase/templates/email/auth-email-templates.mjs |
| AUTH-SEC-PHONE-CHANGED | auth | customer | Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio | Tu número de teléfono fue actualizado | conditional | supabase/templates/email/auth-email-templates.mjs |
| COB-01 | billing | customer | 7 días antes del cierre del mes (primer día de recurring_dunning.preventive_days_before) | Faltan 7 días para el cierre de tu mes | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-02 | billing | customer | 3 días antes del cierre del mes (segundo día de preventive_days_before) | Faltan 3 días para el cierre de tu mes | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-03 | billing | customer | 1 día antes del cierre del mes (tercer día de preventive_days_before) | Tu mes termina mañana: valor aproximado de tu mensualidad | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-04 | billing | customer | Primera corrida después del cierre del mes, una sola vez (hasta el día 2) | Tu mensualidad ya se puede pagar | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-05 | billing | customer | Ya no se programa desde el 2026-12-28 (su lugar lo ocupa COB-04); se conserva para mostrar y reintentar los envíos anteriores | Tu mensualidad sigue pendiente | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-06 | billing | customer | 3 días después del cierre | Tu pago lleva 3 días pendiente | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-07 | billing | customer | 5 días después del cierre | Acción requerida: evita la suspensión | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-08 | billing | customer | Cuando la suscripción queda suspendida: desde el día recurring_dunning.suspend_after_days después del cierre, nunca solo por la fecha | Servicio suspendido por pago pendiente | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-09 | billing | customer | Comprobante recurrente recibido | Recibimos tu comprobante | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-10 | billing | customer | Información requerida de un comprobante de transferencia (a un pago con tarjeta no se le pide información: se aprueba o se rechaza) | Necesitamos información de tu comprobante | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-11 | billing | customer | Rechazo de un comprobante o de un pago con tarjeta en revisión | No pudimos validar tu comprobante | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-12 | billing | customer | Pago confirmado (también el de un negocio suspendido que sigue suspendido por otra deuda) | Tu pago fue confirmado | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-13 | billing | customer | Reactivación: solo si el pago de verdad reactivó el servicio (paymentConfirmationTemplate) | Tu pago fue confirmado y el servicio está activo | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-14 | billing | customer | Documento generado | Comprobante de cobro {{invoiceNumber}} disponible | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| COB-15 | billing | customer | Segunda cuota del onboarding (emisión y mora) | Segunda cuota de tu onboarding, por entrega de MVP | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| CON-01 | consumption | customer | 90% SQL | Estás cerca de tu cupo de SQLs calificados | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| CON-02 | consumption | customer | 100% SQL | Superaste tu cupo de SQLs calificados | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| CON-03 | consumption | customer | 90% WhatsApp | Estás cerca de tu cupo de mensajes de WhatsApp | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| CON-04 | consumption | customer | 100% WhatsApp | Superaste tu cupo de mensajes de WhatsApp | active | supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts |
| N8N-CANCELLATION-INTERNAL | n8n | internal | Cuando el lead cancela una reunión | [SimpliaLeads][Citas][Cancelada] {{leadName}} | active | n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md |
| N8N-DOUBT-INTERNAL | n8n | internal | Cuando el asistente clasifica una consulta fuera de alcance | [SimpliaLeads][Asistente][Revisión] Duda de {{leadName}} | active | n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md |
| N8N-MEETING-BUSINESS | n8n | internal | Al crear correctamente el evento de Calendar | [SimpliaLeads][Citas][Confirmada] {{leadName}} | active | n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md |
| N8N-MEETING-ERROR-INTERNAL | n8n | internal | Cuando falla Calendar/Gmail en el flujo de reuniones | [SimpliaLeads][Citas][Error] {{leadName}} | active | n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md |
| N8N-MEETING-LEAD | n8n | lead | Al crear correctamente el evento de Calendar | Confirmación de tu reunión con {{businessName}} | active | n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md |
| N8N-WORKFLOW-ERROR | n8n | internal | Cuando n8n invoca el Error Workflow configurado | [SimpliaLeads][n8n][Error] {{workflowName}} | active | scripts/n8n_technical_support_workflow.mjs |
| ONB-REMINDER | onboarding | customer | Antes de vencer el plazo de onboarding (umbrales configurables, por defecto 72 h y 24 h) | Completa la configuración inicial de tu negocio | active | supabase/functions/organization-integrations-api/index.ts |
| OPS-INCIDENT-ACTIVE | operations | internal | Incidente activo detectado al inicializar | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-INCIDENT-NEW | operations | internal | Nuevo incidente del proveedor | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-INCIDENT-RESOLVED | operations | internal | Incidente marcado como resuelto | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-INCIDENT-UPDATE | operations | internal | Actualización material de un incidente | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-MONITOR-FAILURE | operations | internal | Tercer fallo consecutivo del monitor | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-MONITOR-RECOVERED | operations | internal | Primera verificación correcta después de un fallo abierto | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| OPS-MONITOR-TEST | operations | internal | Prueba manual autorizada | [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}} | active | supabase/functions/provider-status-api/index.ts |
| PAY-INITIAL-APPROVED | payments | customer | Al aprobar el pago inicial | Tu pago fue aprobado | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-INITIAL-INFORMATION | payments | customer | Al solicitar información adicional | Necesitamos información para validar tu pago | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-INITIAL-INTERNAL-REVIEW | payments | internal | Al recibir un comprobante inicial, o cuando una tarjeta del primer pago necesita a Simplia (en verificación, monto distinto, posible pago doble, checkout cerrado, sin respuesta de PayPhone, rechazada después de verificar o aviso tardío) | [SimpliaLeads][Pagos][Revisión pendiente] {{businessName}} | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-INITIAL-PROOF-RECEIVED | payments | customer | Al enviar el comprobante inicial | Recibimos tu comprobante | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-INITIAL-REJECTED | payments | customer | Al rechazar el comprobante o un pago con tarjeta en verificación | No pudimos validar tu comprobante | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-RECURRING-INTERNAL-REVIEW | payments | internal | Al cargar un comprobante recurrente | [SimpliaLeads][Facturación][Revisión pendiente] {{organizationName}} | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-STATUS-LINK | payments | customer | Al solicitar un nuevo enlace seguro desde /checkout/status | Consulta el estado de tu pago | active | supabase/functions/payments-onboarding-api/index.ts |
| PAY-TRIAL-CONVERSION-ACTIVE | payments | customer | Al aprobar el primer pago de una conversión | Tu plan está activo | active | supabase/functions/payments-onboarding-api/index.ts |
| RPT-SCHEDULED | reports | customer | Al completar una ejecución programada normal | {{reportName}} · {{rangeLabel}} | active | supabase/functions/send-scheduled-reports/index.ts |
| RPT-SCHEDULED-AI | reports | customer | Cuando terminan todos los trabajos IA de la corrida | {{reportName}} · {{rangeLabel}} | active | supabase/functions/send-scheduled-reports/index.ts |
| SUP-CUSTOMER-AUTO-CLOSED | support | customer | Tras 5 días hábiles sin respuesta | [{{ticketNumber}}] Cerramos tu solicitud por falta de respuesta | active | supabase/functions/support-api/index.ts |
| SUP-CUSTOMER-CREATED | support | customer | Cuando Simplia registra un caso reportado por otro canal | [{{ticketNumber}}] Registramos tu solicitud de soporte | active | supabase/functions/support-api/index.ts |
| SUP-CUSTOMER-REMINDER | support | customer | Tras 2 días hábiles esperando al cliente | [{{ticketNumber}}] Seguimos esperando tu respuesta | active | supabase/functions/support-api/index.ts |
| SUP-CUSTOMER-RESOLVED | support | customer | Cuando el equipo marca la solicitud como resuelta | [{{ticketNumber}}] Tu solicitud fue marcada como resuelta | active | supabase/functions/support-api/index.ts |
| SUP-CUSTOMER-TEAM-REPLY | support | customer | Cuando un agente responde desde /admin | [{{ticketNumber}}] Respuesta a tu solicitud de soporte | active | supabase/functions/support-api/index.ts |
| SUP-INTERNAL-CUSTOMER-REPLY | support | internal | Al responder un ticket abierto | [SimpliaLeads][Soporte][Respuesta] {{ticketNumber}} · {{organizationName}} | active | supabase/functions/support-api/index.ts |
| SUP-INTERNAL-NEW | support | internal | Al crear un ticket desde Centro de Ayuda | [SimpliaLeads][Soporte][Nuevo] {{ticketNumber}} · {{organizationName}} | active | supabase/functions/support-api/index.ts |
| SUP-INTERNAL-REOPENED | support | internal | Al responder un ticket resuelto/cerrado | [SimpliaLeads][Soporte][Reabierto] {{ticketNumber}} · {{organizationName}} | active | supabase/functions/support-api/index.ts |
| TRL-ENDING | trial | customer | Antes de finalizar la prueba (umbrales configurables, por defecto 48 h y 24 h) | Tu prueba está por finalizar | active | supabase/functions/cleanup-expired-trials/index.ts |
| TRL-PAYMENT-DUE | trial | customer | Durante la gracia de pago, antes de borrar/proteger la información (por defecto 6 h) | Activa tu plan para conservar la información | active | supabase/functions/cleanup-expired-trials/index.ts |
| TRL-STARTED | activation | customer | Al finalizar correctamente la sincronización inicial y comenzar la prueba | Tu prueba ya comenzó — {{organizationName}} | active | supabase/functions/organization-integrations-api/index.ts |

## 3. Auth y acceso

### AUTH-CONFIRMATION — Confirma tu correo electrónico

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_confirmation.

**Motivo.** Completa la verificación para continuar con SimpliaLeads.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Confirma tu correo para activar la cuenta

**Preheader.** Completa la verificación para continuar con SimpliaLeads.

**Título.** Confirma tu correo electrónico

**Contenido completo.** Recibimos una solicitud para crear una cuenta con <strong>{{ .Email }}</strong>.

Confirma el correo para continuar con el acceso a SimpliaLeads.

Si no creaste esta cuenta, ignora el mensaje. El enlace es personal y vence automáticamente.

**Variables.** `{{ .Email }}`, `{{ .ConfirmationURL }}`

**CTA.** Confirmar correo → `{{ .ConfirmationURL }}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-CONFIRMATION-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-EMAIL-CHANGE — Confirma el cambio de correo

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_email_change.

**Motivo.** Autoriza el nuevo correo antes de actualizar tu acceso.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Confirma tu nuevo correo electrónico

**Preheader.** Autoriza el nuevo correo antes de actualizar tu acceso.

**Título.** Confirma el cambio de correo

**Contenido completo.** Solicitaste cambiar el correo de acceso a <strong>{{ .NewEmail }}</strong>.

Confirma el cambio para que el nuevo correo quede activo.

Si no solicitaste este cambio, no abras el enlace y contacta a soporte de inmediato.

**Variables.** `{{ .NewEmail }}`, `{{ .ConfirmationURL }}`

**CTA.** Confirmar nuevo correo → `{{ .ConfirmationURL }}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-EMAIL-CHANGE-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-INVITE — Acepta la invitación a tu equipo

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_invite.

**Motivo.** Configura tu acceso para colaborar con el negocio.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Te invitaron al equipo de SimpliaLeads

**Preheader.** Configura tu acceso para colaborar con el negocio.

**Título.** Acepta la invitación a tu equipo

**Contenido completo.** Te invitaron a formar parte de un equipo en SimpliaLeads con el correo <strong>{{ .Email }}</strong>.

Acepta la invitación y define tu contraseña para comenzar.

Si no reconoces al equipo que te invitó, no abras el enlace y comunícate con soporte.

**Variables.** `{{ .Email }}`, `{{ .ConfirmationURL }}`

**CTA.** Aceptar invitación → `{{ .ConfirmationURL }}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-INVITE-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-MAGIC-LINK — Inicia sesión de forma segura

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_magic_link.

**Motivo.** Usa el enlace o el código temporal para entrar.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu enlace seguro para iniciar sesión

**Preheader.** Usa el enlace o el código temporal para entrar.

**Título.** Inicia sesión de forma segura

**Contenido completo.** Solicitaste acceso para <strong>{{ .Email }}</strong>.

También puedes usar este código temporal: <strong style="font-size:20px;letter-spacing:3px;color:#071D4F;">{{ .Token }}</strong>.

El enlace y el código son personales, de un solo uso y vencen automáticamente.

**Variables.** `{{ .Email }}`, `{{ .Token }}`, `{{ .ConfirmationURL }}`

**CTA.** Iniciar sesión → `{{ .ConfirmationURL }}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-MAGIC-LINK-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-REAUTHENTICATION — Verifica que eres tú

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_reauthentication.

**Motivo.** Usa el código temporal para completar la acción sensible.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** {{ .Token }} es tu código de verificación

**Preheader.** Usa el código temporal para completar la acción sensible.

**Título.** Verifica que eres tú

**Contenido completo.** SimpliaLeads necesita confirmar tu identidad antes de completar una acción sensible.

Tu código es <strong style="font-size:24px;letter-spacing:4px;color:#071D4F;">{{ .Token }}</strong>.

No compartas este código. Si no iniciaste la acción, cambia tu contraseña y contacta a soporte.

**Variables.** `{{ .Token }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-REAUTHENTICATION-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-RECOVERY — Crea una nueva contraseña

**Proceso y momento.** Autenticación y seguridad. Cuando Supabase Auth dispara el flujo correspondiente.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_recovery.

**Motivo.** Usa el enlace seguro para recuperar el acceso.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Restablece tu contraseña

**Preheader.** Usa el enlace seguro para recuperar el acceso.

**Título.** Crea una nueva contraseña

**Contenido completo.** Recibimos una solicitud para restablecer la contraseña de <strong>{{ .Email }}</strong>.

Abre el enlace para crear una contraseña nueva.

Si no solicitaste este cambio, ignora el mensaje. Tu contraseña actual seguirá funcionando.

**Variables.** `{{ .Email }}`, `{{ .ConfirmationURL }}`

**CTA.** Restablecer contraseña → `{{ .ConfirmationURL }}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-RECOVERY-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-EMAIL-CHANGED — El correo de acceso cambió

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_email_changed_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu correo de acceso fue actualizado

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** El correo de acceso cambió

**Contenido completo.** El correo de acceso cambió de <strong>{{ .OldEmail }}</strong> a <strong>{{ .Email }}</strong>.

Si no realizaste este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .OldEmail }}`, `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-EMAIL-CHANGED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-IDENTITY-LINKED — Nuevo método de acceso vinculado

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_identity_linked_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Se vinculó un nuevo método de acceso

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** Nuevo método de acceso vinculado

**Contenido completo.** Se vinculó <strong>{{ .Provider }}</strong> como método de acceso para <strong>{{ .Email }}</strong>.

Si no reconoces este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .Provider }}`, `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-IDENTITY-LINKED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-IDENTITY-UNLINKED — Método de acceso eliminado

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_identity_unlinked_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Se eliminó un método de acceso

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** Método de acceso eliminado

**Contenido completo.** Se eliminó <strong>{{ .Provider }}</strong> como método de acceso para <strong>{{ .Email }}</strong>.

Si no reconoces este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .Provider }}`, `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-IDENTITY-UNLINKED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-MFA-ENROLLED — Nuevo método de verificación añadido

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_mfa_factor_enrolled_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Se añadió un método de verificación

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** Nuevo método de verificación añadido

**Contenido completo.** Se añadió <strong>{{ .FactorType }}</strong> como método de verificación para <strong>{{ .Email }}</strong>.

Si no reconoces este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .FactorType }}`, `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-MFA-ENROLLED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-MFA-UNENROLLED — Método de verificación eliminado

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_mfa_factor_unenrolled_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Se eliminó un método de verificación

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** Método de verificación eliminado

**Contenido completo.** Se eliminó <strong>{{ .FactorType }}</strong> como método de verificación para <strong>{{ .Email }}</strong>.

Si no reconoces este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .FactorType }}`, `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-MFA-UNENROLLED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-PASSWORD-CHANGED — La contraseña cambió correctamente

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_password_changed_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu contraseña fue actualizada

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** La contraseña cambió correctamente

**Contenido completo.** La contraseña de <strong>{{ .Email }}</strong> se actualizó correctamente.

Si no realizaste este cambio, restablece tu contraseña y contacta a soporte de inmediato.

**Variables.** `{{ .Email }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-PASSWORD-CHANGED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

### AUTH-SEC-PHONE-CHANGED — El teléfono de seguridad cambió

**Proceso y momento.** Autenticación y seguridad. Cuando la notificación de seguridad correspondiente está habilitada y ocurre el cambio.

**Disparador.** Supabase Auth/GoTrue · mailer_subjects_phone_changed_notification.

**Motivo.** Aviso de seguridad sobre tu cuenta.

**Audiencia y destinatario.** customer; Usuario de Auth afectado. Fallback: Sin fallback; Auth usa el correo del usuario.

**Remitente y reply-to.** SimpliaLeads <remitente SMTP de Auth vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu número de teléfono fue actualizado

**Preheader.** Aviso de seguridad sobre tu cuenta.

**Título.** El teléfono de seguridad cambió

**Contenido completo.** El número asociado cambió de <strong>{{ .OldPhone }}</strong> a <strong>{{ .Phone }}</strong>.

Si no realizaste este cambio, contacta a soporte de inmediato.

**Variables.** `{{ .OldPhone }}`, `{{ .Phone }}`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Gestionados por Supabase Auth y el proveedor SMTP. Controlada por el token/acción Auth; los enlaces son personales y expiran.

**Fallo.** Auth informa el error al flujo solicitante; no se registran tokens en el repositorio.

**Fuente y estado.** `supabase/templates/email/auth-email-templates.mjs`; conditional.

**Evidencia.** Escritorio: `docs/email/evidence/AUTH-SEC-PHONE-CHANGED-desktop.png`. Móvil familiar: `docs/email/evidence/auth-mobile.png`. Estado: provider_delivered_payload_captured.

## 4. Onboarding

### ONB-REMINDER — Continúa la configuración inicial

**Proceso y momento.** Configuración inicial. Antes de vencer el plazo de onboarding (umbrales configurables, por defecto 72 h y 24 h).

**Disparador.** cleanup-expired-trials · barrido de lifecycle.

**Motivo.** Continuar la configuración inicial

**Audiencia y destinatario.** customer; Correo operativo configurado para la organización. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Completa la configuración inicial de tu negocio

**Preheader.** Continúa la configuración inicial

**Título.** Continúa la configuración inicial

**Contenido completo.** Tu negocio todavía debe completar la configuración antes de la fecha límite.

**Variables.** `organizationName`, `dueAt/trialEndsAt`

**CTA.** Continuar en SimpliaLeads → `/configuracion-inicial`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/organization-integrations-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/ONB-REMINDER-desktop.png`. Móvil familiar: `docs/email/evidence/onboarding-mobile.png`. Estado: provider_delivered_payload_captured.

## 5. Prueba gratuita

### TRL-ENDING — Elige un plan para continuar

**Proceso y momento.** Prueba gratuita. Antes de finalizar la prueba (umbrales configurables, por defecto 48 h y 24 h).

**Disparador.** cleanup-expired-trials · barrido de lifecycle.

**Motivo.** Elegir un plan para continuar

**Audiencia y destinatario.** customer; Correo operativo configurado para la organización. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu prueba está por finalizar

**Preheader.** Elige un plan para continuar

**Título.** Elige un plan para continuar

**Contenido completo.** Queda poco tiempo de prueba. Elige el plan que mantendrá activo el servicio.

**Variables.** `organizationName`, `dueAt/trialEndsAt`

**CTA.** Continuar en SimpliaLeads → `/ajustes/elegir-plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/cleanup-expired-trials/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/TRL-ENDING-desktop.png`. Móvil familiar: `docs/email/evidence/trial-mobile.png`. Estado: provider_delivered_payload_captured.

### TRL-PAYMENT-DUE — Completa el pago dentro del plazo de protección

**Proceso y momento.** Conversión de prueba. Durante la gracia de pago, antes de borrar/proteger la información (por defecto 6 h).

**Disparador.** cleanup-expired-trials · barrido de lifecycle.

**Motivo.** Completar el pago dentro de la protección

**Audiencia y destinatario.** customer; Correo operativo configurado para la organización. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Activa tu plan para conservar la información

**Preheader.** Completa el pago dentro del plazo de protección

**Título.** Completa el pago dentro del plazo de protección

**Contenido completo.** La ventana de protección está por terminar. Completa el pago y conserva la información del negocio.

**Variables.** `organizationName`, `dueAt/trialEndsAt`

**CTA.** Continuar en SimpliaLeads → `/ajustes/elegir-plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/cleanup-expired-trials/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/TRL-PAYMENT-DUE-desktop.png`. Móvil familiar: `docs/email/evidence/trial-mobile.png`. Estado: provider_delivered_payload_captured.

## 6. Alta y activación

### ACT-DASHBOARD-ACTIVE — Tu dashboard está activo

**Proceso y momento.** Activación de dashboard. Cuando Simplia guarda la conexión final del negocio.

**Disparador.** organization-integrations-api · admin_configure_chatwoot.

**Motivo.** Confirmar que la plataforma ya está disponible

**Audiencia y destinatario.** customer; Correo operativo configurado para la organización. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu dashboard ya está activo — {{organizationName}}

**Preheader.** Tu dashboard está activo

**Título.** Tu dashboard está activo

**Contenido completo.** La configuración terminó correctamente. Ya puedes entrar con tu correo administrativo.

**Variables.** `organizationName`, `dueAt/trialEndsAt`

**CTA.** Continuar en SimpliaLeads → `/login`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/organization-integrations-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/ACT-DASHBOARD-ACTIVE-desktop.png`. Móvil familiar: `docs/email/evidence/activation-mobile.png`. Estado: provider_delivered_payload_captured.

### ACT-INTERNAL-READY — Completa la activación del negocio

**Proceso y momento.** Activación operativa. Cuando el negocio completa las integraciones de onboarding y solicita activación.

**Disparador.** organization-integrations-api · request_activation.

**Motivo.** Pedir al equipo de Simplia la configuración operativa final

**Audiencia y destinatario.** internal; Lista interna admin_notification_email. Fallback: soporte@simplialeads.com.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Activación][Pendiente] {{organizationName}}

**Preheader.** Completa la activación del negocio

**Título.** Completa la activación del negocio

**Contenido completo.** El negocio terminó las integraciones requeridas. Crea la conexión operativa final desde el portal interno y confirma la activación.

**Variables.** `organizationName`, `ownerEmail`

**CTA.** Abrir portal de activaciones → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/organization-integrations-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/ACT-INTERNAL-READY-desktop.png`. Móvil familiar: `docs/email/evidence/activation-mobile.png`. Estado: provider_delivered_payload_captured.

### TRL-STARTED — Tu dashboard está activo

**Proceso y momento.** Activación de prueba. Al finalizar correctamente la sincronización inicial y comenzar la prueba.

**Disparador.** organization-integrations-api · admin_retry_trial_activation.

**Motivo.** Informar que el dashboard y la prueba están activos

**Audiencia y destinatario.** customer; Correo operativo configurado para la organización. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu prueba ya comenzó — {{organizationName}}

**Preheader.** Tu dashboard está activo

**Título.** Tu dashboard está activo

**Contenido completo.** La sincronización inicial terminó. La fecha exacta de fin de prueba se incluye en el mensaje.

**Variables.** `organizationName`, `dueAt/trialEndsAt`

**CTA.** Continuar en SimpliaLeads → `/login`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/organization-integrations-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/TRL-STARTED-desktop.png`. Móvil familiar: `docs/email/evidence/activation-mobile.png`. Estado: provider_delivered_payload_captured.

## 7. Pagos iniciales y recurrentes

### PAY-INITIAL-APPROVED — Pago aprobado

**Proceso y momento.** Pago inicial. Al aprobar el pago inicial.

**Disparador.** payments-onboarding-api · approveCheckoutPayment.

**Motivo.** Validamos el pago inicial. Ya puedes crear la cuenta administrativa y continuar con el onboarding.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu pago fue aprobado

**Preheader.** Pago aprobado

**Título.** Pago aprobado

**Contenido completo.** Validamos el pago inicial. Ya puedes crear la cuenta administrativa y continuar con el onboarding.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Crear cuenta → `/register/{{token}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-INITIAL-APPROVED-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-INITIAL-INFORMATION — Necesitamos información adicional

**Proceso y momento.** Pago inicial. Al solicitar información adicional.

**Disparador.** payments-onboarding-api · reviewPayment(requires_information).

**Motivo.** Revisamos el comprobante. Completa la observación visible dentro del plazo informado.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Necesitamos información para validar tu pago

**Preheader.** Necesitamos información adicional

**Título.** Necesitamos información adicional

**Contenido completo.** Revisamos el comprobante. Completa la observación visible dentro del plazo informado.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Ver estado del pago → `/checkout/status/{{token}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-INITIAL-INFORMATION-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-INITIAL-INTERNAL-REVIEW — Nuevo comprobante por revisar

**Proceso y momento.** Pago inicial. Al recibir un comprobante inicial, o cuando una tarjeta del primer pago necesita a Simplia (en verificación, monto distinto, posible pago doble, checkout cerrado, sin respuesta de PayPhone, rechazada después de verificar o aviso tardío).

**Disparador.** payments-onboarding-api · submit_payment_proof / settleCheckoutCardPayment (cardAlert).

**Motivo.** El negocio envió un comprobante. Revisa la referencia y el monto esperado en el portal interno.

Los avisos de una tarjeta del primer pago usan esta plantilla con el asunto «[SimpliaLeads][Pago con tarjeta][…]» y dicen qué hacer en /admin → Pagos.

**Audiencia y destinatario.** internal; Correo interno admin_notification_email. Fallback: Sin envío si no existe configuración.

**Remitente y reply-to.** SimpliaLeads Facturación <dirección verificada vigente>; facturacion@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Pagos][Revisión pendiente] {{businessName}}

**Preheader.** Nuevo comprobante por revisar

**Título.** Nuevo comprobante por revisar

**Contenido completo.** El negocio envió un comprobante. Revisa la referencia y el monto esperado en el portal interno.

Los avisos de una tarjeta del primer pago usan esta plantilla con el asunto «[SimpliaLeads][Pago con tarjeta][…]» y dicen qué hacer en /admin → Pagos.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Revisar en /admin → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-INITIAL-INTERNAL-REVIEW-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-INITIAL-PROOF-RECEIVED — Comprobante recibido

**Proceso y momento.** Pago inicial. Al enviar el comprobante inicial.

**Disparador.** payments-onboarding-api · submit_payment_proof.

**Motivo.** El comprobante quedó pendiente de revisión. La recepción todavía no equivale a pago aprobado.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Recibimos tu comprobante

**Preheader.** Comprobante recibido

**Título.** Comprobante recibido

**Contenido completo.** El comprobante quedó pendiente de revisión. La recepción todavía no equivale a pago aprobado.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Ver estado del pago → `/checkout/status/{{token}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-INITIAL-PROOF-RECEIVED-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-INITIAL-REJECTED — No pudimos validar tu comprobante

**Proceso y momento.** Pago inicial. Al rechazar el comprobante o un pago con tarjeta en verificación.

**Disparador.** payments-onboarding-api · reviewPayment(rejected).

**Motivo.** Revisamos el comprobante. Corrige la observación visible y vuelve a cargar la información solicitada.

Si era un pago con tarjeta, el asunto y el título dicen «No pudimos aprobar tu pago con tarjeta»: no hay comprobante que corregir, así que puede volver a pagar con tarjeta o por transferencia.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** No pudimos validar tu comprobante

**Preheader.** No pudimos validar tu comprobante

**Título.** No pudimos validar tu comprobante

**Contenido completo.** Revisamos el comprobante. Corrige la observación visible y vuelve a cargar la información solicitada.

Si era un pago con tarjeta, el asunto y el título dicen «No pudimos aprobar tu pago con tarjeta»: no hay comprobante que corregir, así que puede volver a pagar con tarjeta o por transferencia.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Ver estado del pago → `/checkout/status/{{token}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-INITIAL-REJECTED-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-RECURRING-INTERNAL-REVIEW — Comprobante de mensualidad por revisar

**Proceso y momento.** Pago recurrente. Al cargar un comprobante recurrente.

**Disparador.** payments-onboarding-api · submit_recurring_payment_proof.

**Motivo.** El negocio subió el comprobante de un período recurrente. Revisa el monto en Facturas.

**Audiencia y destinatario.** internal; Correo interno admin_notification_email. Fallback: Sin envío si no existe configuración.

**Remitente y reply-to.** SimpliaLeads Facturación <dirección verificada vigente>; facturacion@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Facturación][Revisión pendiente] {{organizationName}}

**Preheader.** Comprobante de mensualidad por revisar

**Título.** Comprobante de mensualidad por revisar

**Contenido completo.** El negocio subió el comprobante de un período recurrente. Revisa el monto en Facturas.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Revisar en /admin → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-RECURRING-INTERNAL-REVIEW-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-STATUS-LINK — Consulta el estado de tu pago

**Proceso y momento.** Consulta de pago. Al solicitar un nuevo enlace seguro desde /checkout/status.

**Disparador.** payments-onboarding-api · request_checkout_status_link.

**Motivo.** Encontramos la solicitud del negocio. Usa el enlace seguro para ver el estado o corregir el comprobante.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Consulta el estado de tu pago

**Preheader.** Consulta el estado de tu pago

**Título.** Consulta el estado de tu pago

**Contenido completo.** Encontramos la solicitud del negocio. Usa el enlace seguro para ver el estado o corregir el comprobante.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Ver estado del pago → `/checkout/status/{{token}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-STATUS-LINK-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

### PAY-TRIAL-CONVERSION-ACTIVE — Pago aprobado y plan activado

**Proceso y momento.** Conversión de prueba. Al aprobar el primer pago de una conversión.

**Disparador.** payments-onboarding-api · approveCheckoutPayment.

**Motivo.** La prueba terminó y el período pagado comenzó en la fecha de aprobación.

**Audiencia y destinatario.** customer; Correo administrativo y correo de facturación del checkout. Fallback: Se deduplican ambos correos.

**Remitente y reply-to.** SimpliaLeads <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** Tu plan está activo

**Preheader.** Pago aprobado y plan activado

**Título.** Pago aprobado y plan activado

**Contenido completo.** La prueba terminó y el período pagado comenzó en la fecha de aprobación.

**Variables.** `businessName/organizationName`, `token`, `amount/comment`

**CTA.** Ir al dashboard → `/`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort salvo outboxes de facturación/operación; revisar la fuente indicada. Definida por el evento o por el outbox; no reenviar manualmente sin comprobar auditoría.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/payments-onboarding-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/PAY-TRIAL-CONVERSION-ACTIVE-desktop.png`. Móvil familiar: `docs/email/evidence/payments-mobile.png`. Estado: provider_delivered_payload_captured.

## 8. Cobranza y facturación

### COB-01 — El valor aproximado de tu próxima mensualidad

**Proceso y momento.** Cobranza recurrente. 7 días antes del cierre del mes (primer día de recurring_dunning.preventive_days_before).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Faltan 7 días para el cierre de tu mes

**Preheader.** El valor aproximado de tu próxima mensualidad

**Título.** El valor aproximado de tu próxima mensualidad

**Contenido completo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-01-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-02 — El valor aproximado de tu próxima mensualidad

**Proceso y momento.** Cobranza recurrente. 3 días antes del cierre del mes (segundo día de preventive_days_before).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Faltan 3 días para el cierre de tu mes

**Preheader.** El valor aproximado de tu próxima mensualidad

**Título.** El valor aproximado de tu próxima mensualidad

**Contenido completo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-02-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-03 — El valor aproximado de tu próxima mensualidad

**Proceso y momento.** Cobranza recurrente. 1 día antes del cierre del mes (tercer día de preventive_days_before).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu mes termina mañana: valor aproximado de tu mensualidad

**Preheader.** El valor aproximado de tu próxima mensualidad

**Título.** El valor aproximado de tu próxima mensualidad

**Contenido completo.** Tu mes termina el {{cycleEnd}}. El valor aproximado a hoy es {{amount}}.

Es aproximado: el monto final se calcula al cierre. Desde el {{payableFrom}} podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el {{lastPayDate}}.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-03-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-04 — Ya puedes pagar tu mensualidad

**Proceso y momento.** Cobranza recurrente. Primera corrida después del cierre del mes, una sola vez (hasta el día 2).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mes cerró y el monto final es {{amount}}. Puedes pagarlo con tarjeta o por transferencia hasta el {{lastPayDate}}.

Si pagas por transferencia, sube el comprobante en Facturación: mientras lo revisamos, el servicio no se suspende.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu mensualidad ya se puede pagar

**Preheader.** Ya puedes pagar tu mensualidad

**Título.** Ya puedes pagar tu mensualidad

**Contenido completo.** Tu mes cerró y el monto final es {{amount}}. Puedes pagarlo con tarjeta o por transferencia hasta el {{lastPayDate}}.

Si pagas por transferencia, sube el comprobante en Facturación: mientras lo revisamos, el servicio no se suspende.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-04-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-05 — Regulariza tu mensualidad

**Proceso y momento.** Cobranza recurrente. Ya no se programa desde el 2026-12-28 (su lugar lo ocupa COB-04); se conserva para mostrar y reintentar los envíos anteriores.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mensualidad sigue pendiente. El saldo total es {{amount}} y puedes pagarlo hasta el {{lastPayDate}}.

Si ya transferiste, sube el comprobante en Facturación: mientras lo revisamos, la cobranza se pausa.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu mensualidad sigue pendiente

**Preheader.** Regulariza tu mensualidad

**Título.** Regulariza tu mensualidad

**Contenido completo.** Tu mensualidad sigue pendiente. El saldo total es {{amount}} y puedes pagarlo hasta el {{lastPayDate}}.

Si ya transferiste, sube el comprobante en Facturación: mientras lo revisamos, la cobranza se pausa.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-05-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-06 — Tu mensualidad sigue pendiente

**Proceso y momento.** Cobranza recurrente. 3 días después del cierre.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mensualidad lleva 3 días pendiente. El saldo total es {{amount}}.

Tienes hasta el {{lastPayDate}} para pagar; mientras tanto, tu servicio sigue activo.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu pago lleva 3 días pendiente

**Preheader.** Tu mensualidad sigue pendiente

**Título.** Tu mensualidad sigue pendiente

**Contenido completo.** Tu mensualidad lleva 3 días pendiente. El saldo total es {{amount}}.

Tienes hasta el {{lastPayDate}} para pagar; mientras tanto, tu servicio sigue activo.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-06-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-07 — Último aviso antes de la suspensión

**Proceso y momento.** Cobranza recurrente. 5 días después del cierre.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu mensualidad lleva 5 días pendiente. El saldo total es {{amount}}. Tienes hasta el {{lastPayDate}} para pagar.

Si el {{suspensionDate}} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo no puede entrar a la app hasta que se confirme.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Acción requerida: evita la suspensión

**Preheader.** Último aviso antes de la suspensión

**Título.** Último aviso antes de la suspensión

**Contenido completo.** Tu mensualidad lleva 5 días pendiente. El saldo total es {{amount}}. Tienes hasta el {{lastPayDate}} para pagar.

Si el {{suspensionDate}} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo no puede entrar a la app hasta que se confirme.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-07-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-08 — Suscripción suspendida

**Proceso y momento.** Cobranza recurrente. Cuando la suscripción queda suspendida: desde el día recurring_dunning.suspend_after_days después del cierre, nunca solo por la fecha.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Tu servicio está suspendido desde el {{suspensionDate}} por un saldo pendiente de {{amount}}: tu asistente no responde a tus clientes y tu equipo no puede entrar a la app.

Facturación y Ayuda siguen disponibles. Apenas se confirme el pago de todo lo pendiente, todo vuelve a funcionar.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Servicio suspendido por pago pendiente

**Preheader.** Suscripción suspendida

**Título.** Suscripción suspendida

**Contenido completo.** Tu servicio está suspendido desde el {{suspensionDate}} por un saldo pendiente de {{amount}}: tu asistente no responde a tus clientes y tu equipo no puede entrar a la app.

Facturación y Ayuda siguen disponibles. Apenas se confirme el pago de todo lo pendiente, todo vuelve a funcionar.

**Variables.** `organizationName`, `amount`, `cycleEnd`, `payableFrom`, `lastPayDate`, `suspensionDate`, `bankAccount/openPeriods`, `cardEnabled`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-08-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-09 — Comprobante recibido

**Proceso y momento.** Cobranza recurrente. Comprobante recurrente recibido.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** La cobranza queda pausada mientras revisamos el archivo.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Recibimos tu comprobante

**Preheader.** Comprobante recibido

**Título.** Comprobante recibido

**Contenido completo.** La cobranza queda pausada mientras revisamos el archivo.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-09-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-10 — Información adicional requerida

**Proceso y momento.** Cobranza recurrente. Información requerida de un comprobante de transferencia (a un pago con tarjeta no se le pide información: se aprueba o se rechaza).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Carga en Facturación un nuevo comprobante con lo que falta, dentro de 48 horas.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Necesitamos información de tu comprobante

**Preheader.** Información adicional requerida

**Título.** Información adicional requerida

**Contenido completo.** Carga en Facturación un nuevo comprobante con lo que falta, dentro de 48 horas.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-10-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-11 — Comprobante rechazado

**Proceso y momento.** Cobranza recurrente. Rechazo de un comprobante o de un pago con tarjeta en revisión.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Carga en Facturación el comprobante correcto dentro de 24 horas, antes de retomar la cobranza.

Si era un pago con tarjeta: asunto «No pudimos aprobar tu pago con tarjeta», título «Pago con tarjeta no aprobado» y «Si ese valor sigue pendiente, puedes pagarlo en Facturación, con tarjeta o por transferencia. Tienes 24 horas antes de que se retome la cobranza.» El motivo va en el comentario visible.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** No pudimos validar tu comprobante

**Preheader.** Comprobante rechazado

**Título.** Comprobante rechazado

**Contenido completo.** Carga en Facturación el comprobante correcto dentro de 24 horas, antes de retomar la cobranza.

Si era un pago con tarjeta: asunto «No pudimos aprobar tu pago con tarjeta», título «Pago con tarjeta no aprobado» y «Si ese valor sigue pendiente, puedes pagarlo en Facturación, con tarjeta o por transferencia. Tienes 24 horas antes de que se retome la cobranza.» El motivo va en el comentario visible.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-11-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-12 — Pago confirmado

**Proceso y momento.** Cobranza recurrente. Pago confirmado (también el de un negocio suspendido que sigue suspendido por otra deuda).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** No quedan acciones pendientes para el período.

Si el negocio sigue suspendido por otro pago pendiente: «Tu servicio sigue suspendido porque todavía tienes otro pago pendiente. Revísalo en Facturación: cuando se confirme todo lo pendiente, el servicio se reactiva.»

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu pago fue confirmado

**Preheader.** Pago confirmado

**Título.** Pago confirmado

**Contenido completo.** No quedan acciones pendientes para el período.

Si el negocio sigue suspendido por otro pago pendiente: «Tu servicio sigue suspendido porque todavía tienes otro pago pendiente. Revísalo en Facturación: cuando se confirme todo lo pendiente, el servicio se reactiva.»

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-12-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-13 — Tu servicio está activo nuevamente

**Proceso y momento.** Cobranza recurrente. Reactivación: solo si el pago de verdad reactivó el servicio (paymentConfirmationTemplate).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** La suspensión por cobranza fue retirada.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Tu pago fue confirmado y el servicio está activo

**Preheader.** Tu servicio está activo nuevamente

**Título.** Tu servicio está activo nuevamente

**Contenido completo.** La suspensión por cobranza fue retirada.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-13-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-14 — Comprobante de cobro disponible

**Proceso y momento.** Cobranza recurrente. Documento generado.

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** El documento por {{amount}} ya se puede revisar y descargar.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Comprobante de cobro {{invoiceNumber}} disponible

**Preheader.** Comprobante de cobro disponible

**Título.** Comprobante de cobro disponible

**Contenido completo.** El documento por {{amount}} ya se puede revisar y descargar.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ver comprobante → `/ajustes/facturacion?modulo=facturas`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-14-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: provider_delivered_payload_captured.

### COB-15 — Segunda cuota de tu onboarding

**Proceso y momento.** Cobranza recurrente. Segunda cuota del onboarding (emisión y mora).

**Disparador.** Cadencia/outbox de facturación → send-billing-reminders o evento transaccional.

**Motivo.** Se cobra con la entrega del MVP: tienes 7 días para pagarla con tarjeta o por transferencia desde Facturación; si vence, se recuerda los días 1, 3 y 5.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Segunda cuota de tu onboarding, por entrega de MVP

**Preheader.** Segunda cuota de tu onboarding

**Título.** Segunda cuota de tu onboarding

**Contenido completo.** Se cobra con la entrega del MVP: tienes 7 días para pagarla con tarjeta o por transferencia desde Facturación; si vence, se recuerda los días 1, 3 y 5.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Pagar en Facturación → `/ajustes/facturacion?modulo=pagos`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/COB-15-desktop.png`. Móvil familiar: `docs/email/evidence/billing-mobile.png`. Estado: rendered_qa_pending_received_capture.

## 9. Consumo

### CON-01 — Aviso de consumo

**Proceso y momento.** Medición de consumo. 90% SQL.

**Disparador.** run_qualified_leads_metering/count_whatsapp_messages → send-billing-reminders.

**Motivo.** El consumo llegó al 90% del cupo incluido.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Estás cerca de tu cupo de SQLs calificados

**Preheader.** Aviso de consumo

**Título.** Aviso de consumo

**Contenido completo.** El consumo llegó al 90% del cupo incluido.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/CON-01-desktop.png`. Móvil familiar: `docs/email/evidence/consumption-mobile.png`. Estado: provider_delivered_payload_captured.

### CON-02 — Ya generaste excedentes

**Proceso y momento.** Medición de consumo. 100% SQL.

**Disparador.** run_qualified_leads_metering/count_whatsapp_messages → send-billing-reminders.

**Motivo.** Los SQLs adicionales se cobran a la tarifa vigente y se confirman al cierre.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Superaste tu cupo de SQLs calificados

**Preheader.** Ya generaste excedentes

**Título.** Ya generaste excedentes

**Contenido completo.** Los SQLs adicionales se cobran a la tarifa vigente y se confirman al cierre.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/CON-02-desktop.png`. Móvil familiar: `docs/email/evidence/consumption-mobile.png`. Estado: provider_delivered_payload_captured.

### CON-03 — Aviso de consumo

**Proceso y momento.** Medición de consumo. 90% WhatsApp.

**Disparador.** run_qualified_leads_metering/count_whatsapp_messages → send-billing-reminders.

**Motivo.** El consumo llegó al 90% del cupo incluido.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Estás cerca de tu cupo de mensajes de WhatsApp

**Preheader.** Aviso de consumo

**Título.** Aviso de consumo

**Contenido completo.** El consumo llegó al 90% del cupo incluido.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/CON-03-desktop.png`. Móvil familiar: `docs/email/evidence/consumption-mobile.png`. Estado: provider_delivered_payload_captured.

### CON-04 — Ya generaste excedentes

**Proceso y momento.** Medición de consumo. 100% WhatsApp.

**Disparador.** run_qualified_leads_metering/count_whatsapp_messages → send-billing-reminders.

**Motivo.** Los mensajes adicionales se cobran a la tarifa vigente y se confirman al cierre.

**Audiencia y destinatario.** customer; billing_email; fallback al company_owner activo. Fallback: Propietario activo; si no existe, el envío se suprime y queda auditado.

**Remitente y reply-to.** SimpliaLeads Facturación <facturacion@simplialeads.com>; Dirección tokenizada de recepción de comprobantes; fallback facturacion@simplialeads.com.

**Asunto exacto.** Superaste tu cupo de mensajes de WhatsApp

**Preheader.** Ya generaste excedentes

**Título.** Ya generaste excedentes

**Contenido completo.** Los mensajes adicionales se cobran a la tarifa vigente y se confirman al cierre.

**Variables.** `organizationName`, `amount`, `dueDate`, `bankAccount/openPeriods`

**CTA.** Ir a Facturación → `/ajustes/facturacion?modulo=plan`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox persistente; reintento con backoff y máximo configurado. billing_notification_deliveries.idempotency_key y evento único por período/destinatario.

**Fallo.** Queda failed con next_attempt_at y last_error; nunca duplica el evento.

**Fuente y estado.** `supabase/functions/_shared/billing-emails.ts; supabase/functions/send-billing-reminders/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/CON-04-desktop.png`. Móvil familiar: `docs/email/evidence/consumption-mobile.png`. Estado: provider_delivered_payload_captured.

## 10. Soporte

### SUP-CUSTOMER-AUTO-CLOSED — Cerramos {{ticketNumber}}

**Proceso y momento.** Cierre automático. Tras 5 días hábiles sin respuesta.

**Disparador.** support-api.

**Motivo.** Cerramos la solicitud; puedes responder desde el Centro de Ayuda para reabrirla.

**Audiencia y destinatario.** customer; contact_email; fallback al perfil del solicitante. Fallback: Sin envío si el ticket no puede resolver un correo.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [{{ticketNumber}}] Cerramos tu solicitud por falta de respuesta

**Preheader.** Cerramos {{ticketNumber}}

**Título.** Cerramos {{ticketNumber}}

**Contenido completo.** Cerramos la solicitud; puedes responder desde el Centro de Ayuda para reabrirla.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Ver solicitud → `/ayuda`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-CUSTOMER-AUTO-CLOSED-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-CUSTOMER-CREATED — Solicitud {{ticketNumber}} registrada

**Proceso y momento.** Registro por Simplia. Cuando Simplia registra un caso reportado por otro canal.

**Disparador.** support-api.

**Motivo.** El caso quedó registrado y puede seguirse desde Mis solicitudes.

**Audiencia y destinatario.** customer; contact_email; fallback al perfil del solicitante. Fallback: Sin envío si el ticket no puede resolver un correo.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [{{ticketNumber}}] Registramos tu solicitud de soporte

**Preheader.** Solicitud {{ticketNumber}} registrada

**Título.** Solicitud {{ticketNumber}} registrada

**Contenido completo.** El caso quedó registrado y puede seguirse desde Mis solicitudes.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Ver solicitud → `/ayuda`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-CUSTOMER-CREATED-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-CUSTOMER-REMINDER — Recordatorio de {{ticketNumber}}

**Proceso y momento.** Recordatorio. Tras 2 días hábiles esperando al cliente.

**Disparador.** support-api.

**Motivo.** Necesitamos tu respuesta para continuar.

**Audiencia y destinatario.** customer; contact_email; fallback al perfil del solicitante. Fallback: Sin envío si el ticket no puede resolver un correo.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [{{ticketNumber}}] Seguimos esperando tu respuesta

**Preheader.** Recordatorio de {{ticketNumber}}

**Título.** Recordatorio de {{ticketNumber}}

**Contenido completo.** Necesitamos tu respuesta para continuar.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Ver solicitud → `/ayuda`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-CUSTOMER-REMINDER-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-CUSTOMER-RESOLVED — Solicitud {{ticketNumber}} resuelta

**Proceso y momento.** Resolución. Cuando el equipo marca la solicitud como resuelta.

**Disparador.** support-api.

**Motivo.** El equipo registró la resolución visible del caso.

**Audiencia y destinatario.** customer; contact_email; fallback al perfil del solicitante. Fallback: Sin envío si el ticket no puede resolver un correo.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [{{ticketNumber}}] Tu solicitud fue marcada como resuelta

**Preheader.** Solicitud {{ticketNumber}} resuelta

**Título.** Solicitud {{ticketNumber}} resuelta

**Contenido completo.** El equipo registró la resolución visible del caso.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Ver solicitud → `/ayuda`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-CUSTOMER-RESOLVED-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-CUSTOMER-TEAM-REPLY — Respuesta a {{ticketNumber}}

**Proceso y momento.** Respuesta del equipo. Cuando un agente responde desde /admin.

**Disparador.** support-api.

**Motivo.** El equipo de Simplia respondió a tu solicitud.

**Audiencia y destinatario.** customer; contact_email; fallback al perfil del solicitante. Fallback: Sin envío si el ticket no puede resolver un correo.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [{{ticketNumber}}] Respuesta a tu solicitud de soporte

**Preheader.** Respuesta a {{ticketNumber}}

**Título.** Respuesta a {{ticketNumber}}

**Contenido completo.** El equipo de Simplia respondió a tu solicitud.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Ver solicitud → `/ayuda`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-CUSTOMER-TEAM-REPLY-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-INTERNAL-CUSTOMER-REPLY — Seguimiento de {{ticketNumber}}

**Proceso y momento.** Respuesta del cliente. Al responder un ticket abierto.

**Disparador.** support-api.

**Motivo.** El cliente respondió. Revisa el mensaje desde el portal interno.

**Audiencia y destinatario.** internal; Canal de soporte activo. Fallback: soporte@simplialeads.com.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Soporte][Respuesta] {{ticketNumber}} · {{organizationName}}

**Preheader.** Seguimiento de {{ticketNumber}}

**Título.** Seguimiento de {{ticketNumber}}

**Contenido completo.** El cliente respondió. Revisa el mensaje desde el portal interno.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Abrir soporte → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-INTERNAL-CUSTOMER-REPLY-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-INTERNAL-NEW — Nueva solicitud {{ticketNumber}}

**Proceso y momento.** Nueva solicitud. Al crear un ticket desde Centro de Ayuda.

**Disparador.** support-api.

**Motivo.** El negocio envió una solicitud con módulo, urgencia y descripción.

**Audiencia y destinatario.** internal; Canal de soporte activo. Fallback: soporte@simplialeads.com.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Soporte][Nuevo] {{ticketNumber}} · {{organizationName}}

**Preheader.** Nueva solicitud {{ticketNumber}}

**Título.** Nueva solicitud {{ticketNumber}}

**Contenido completo.** El negocio envió una solicitud con módulo, urgencia y descripción.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Abrir soporte → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-INTERNAL-NEW-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

### SUP-INTERNAL-REOPENED — Reapertura de {{ticketNumber}}

**Proceso y momento.** Reapertura. Al responder un ticket resuelto/cerrado.

**Disparador.** support-api.

**Motivo.** El cliente reabrió un caso cerrado. Revisa el mensaje desde el portal interno.

**Audiencia y destinatario.** internal; Canal de soporte activo. Fallback: soporte@simplialeads.com.

**Remitente y reply-to.** SimpliaLeads Soporte <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][Soporte][Reabierto] {{ticketNumber}} · {{organizationName}}

**Preheader.** Reapertura de {{ticketNumber}}

**Título.** Reapertura de {{ticketNumber}}

**Contenido completo.** El cliente reabrió un caso cerrado. Revisa el mensaje desde el portal interno.

**Variables.** `ticketNumber`, `organizationName`, `module`, `message`

**CTA.** Abrir soporte → `/admin`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Best-effort; el fallo se registra como nota interna del ticket. El evento del ticket identifica la notificación; no se reenvía fuera de la acción.

**Fallo.** El proceso de negocio continúa; el fallo se registra o queda reintentable según el módulo.

**Fuente y estado.** `supabase/functions/support-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/SUP-INTERNAL-REOPENED-desktop.png`. Móvil familiar: `docs/email/evidence/support-mobile.png`. Estado: provider_delivered_payload_captured.

## 11. Reportes

### RPT-SCHEDULED — {{reportName}}

**Proceso y momento.** Reporte programado. Al completar una ejecución programada normal.

**Disparador.** send-scheduled-reports · processReport.

**Motivo.** Entregar el reporte configurado

**Audiencia y destinatario.** customer; Lista de destinatarios del reporte. Fallback: Sin fallback; una lista vacía impide la ejecución.

**Remitente y reply-to.** SimpliaLeads Reportes <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** {{reportName}} · {{rangeLabel}}

**Preheader.** {{reportName}}

**Título.** {{reportName}}

**Contenido completo.** Tu reporte del período está listo y va adjunto. Incluye el número de conversaciones procesadas.

**Variables.** `reportName`, `rangeLabel`, `rows.length`

**CTA.** Sin CTA.

**Adjuntos.** CSV y/o XLS según configuración.

**Reintentos e idempotencia.** La corrida registra success/error; el scheduler vuelve a evaluar según su cadencia. automated_report_runs por ejecución programada.

**Fallo.** La corrida queda error con error_message.

**Fuente y estado.** `supabase/functions/send-scheduled-reports/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/RPT-SCHEDULED-desktop.png`. Móvil familiar: `docs/email/evidence/reports-mobile.png`. Estado: provider_delivered_payload_captured.

### RPT-SCHEDULED-AI — {{reportName}}

**Proceso y momento.** Reporte programado con IA. Cuando terminan todos los trabajos IA de la corrida.

**Disparador.** send-scheduled-reports · finalizeAiScheduledRun.

**Motivo.** Entregar el análisis generado con el contexto del negocio

**Audiencia y destinatario.** customer; Lista de destinatarios del reporte. Fallback: Sin fallback.

**Remitente y reply-to.** SimpliaLeads Reportes <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** {{reportName}} · {{rangeLabel}}

**Preheader.** {{reportName}}

**Título.** {{reportName}}

**Contenido completo.** Tu reporte con IA está listo y va adjunto. El análisis usa el contexto empresarial configurado.

**Variables.** `reportName`, `rangeLabel`

**CTA.** Sin CTA.

**Adjuntos.** Archivos del reporte IA configurados.

**Reintentos e idempotencia.** La corrida permanece running mientras existan trabajos pendientes y registra error si falla. automated_report_runs y ai_jobs persistidos.

**Fallo.** La corrida queda error; no se pierde el estado de los trabajos.

**Fuente y estado.** `supabase/functions/send-scheduled-reports/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/RPT-SCHEDULED-AI-desktop.png`. Móvil familiar: `docs/email/evidence/reports-mobile.png`. Estado: provider_delivered_payload_captured.

## 12. Operación y proveedores

### OPS-INCIDENT-ACTIVE — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Incidente activo detectado al inicializar.

**Disparador.** provider-status-api · bootstrap_active.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-INCIDENT-ACTIVE-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-INCIDENT-NEW — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Nuevo incidente del proveedor.

**Disparador.** provider-status-api · incident_new.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-INCIDENT-NEW-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-INCIDENT-RESOLVED — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Incidente marcado como resuelto.

**Disparador.** provider-status-api · incident_resolved.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-INCIDENT-RESOLVED-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-INCIDENT-UPDATE — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Actualización material de un incidente.

**Disparador.** provider-status-api · incident_update.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-INCIDENT-UPDATE-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-MONITOR-FAILURE — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Tercer fallo consecutivo del monitor.

**Disparador.** provider-status-api · monitor_failure.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-MONITOR-FAILURE-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-MONITOR-RECOVERED — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Primera verificación correcta después de un fallo abierto.

**Disparador.** provider-status-api · monitor_recovered.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-MONITOR-RECOVERED-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

### OPS-MONITOR-TEST — {{incidentTitle}}

**Proceso y momento.** Monitoreo de proveedores. Prueba manual autorizada.

**Disparador.** provider-status-api · test.

**Motivo.** Mantener al equipo informado sobre disponibilidad y fallos del monitor

**Audiencia y destinatario.** internal; provider_status_notification_recipients activos. Fallback: Sin fallback; el outbox se suprime si no existen destinatarios.

**Remitente y reply-to.** SimpliaLeads Operación <dirección verificada vigente>; soporte@simplialeads.com.

**Asunto exacto.** [SimpliaLeads][{{provider}}][{{state}}] {{incidentTitle}}

**Preheader.** {{incidentTitle}}

**Título.** {{incidentTitle}}

**Contenido completo.** Estado, servicios afectados, última actualización y enlace a la publicación oficial. Los fallos incluyen el error técnico.

**Variables.** `provider`, `state`, `incidentTitle`, `components`, `officialUrl`

**CTA.** Abrir publicación oficial → `{{officialUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Outbox hasta 3 intentos. event_key único y cabecera Idempotency-Key derivada por SHA-256.

**Fallo.** La entrega queda failed con last_error; el incidente y el run permanecen registrados.

**Fuente y estado.** `supabase/functions/provider-status-api/index.ts`; active.

**Evidencia.** Escritorio: `docs/email/evidence/OPS-MONITOR-TEST-desktop.png`. Móvil familiar: `docs/email/evidence/operations-mobile.png`. Estado: provider_delivered_payload_captured.

## 13. Asistente y n8n

### N8N-CANCELLATION-INTERNAL — Una reunión fue cancelada

**Proceso y momento.** Cancelación de cita. Cuando el lead cancela una reunión.

**Disparador.** Workflows vivos de citas/reuniones.

**Motivo.** Identifica la cita cancelada y la acción de seguimiento.

**Audiencia y destinatario.** internal; Destinatarios resueltos por n8n_alert_targets/configuración del negocio. Fallback: Fallback operativo definido en el workflow.

**Remitente y reply-to.** SimpliaLeads Operación <cuenta Gmail configurada>; Cuenta Gmail configurada.

**Asunto exacto.** [SimpliaLeads][Citas][Cancelada] {{leadName}}

**Preheader.** Una reunión fue cancelada

**Título.** Una reunión fue cancelada

**Contenido completo.** Identifica la cita cancelada y la acción de seguimiento.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-CANCELLATION-INTERNAL-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

### N8N-DOUBT-INTERNAL — Revisa una duda del lead

**Proceso y momento.** Duda que requiere revisión. Cuando el asistente clasifica una consulta fuera de alcance.

**Disparador.** Workflows vivos de citas/reuniones.

**Motivo.** Contexto mínimo necesario para que el negocio responda.

**Audiencia y destinatario.** internal; Destinatarios resueltos por n8n_alert_targets/configuración del negocio. Fallback: Fallback operativo definido en el workflow.

**Remitente y reply-to.** SimpliaLeads Operación <cuenta Gmail configurada>; Cuenta Gmail configurada.

**Asunto exacto.** [SimpliaLeads][Asistente][Revisión] Duda de {{leadName}}

**Preheader.** Revisa una duda del lead

**Título.** Revisa una duda del lead

**Contenido completo.** Contexto mínimo necesario para que el negocio responda.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-DOUBT-INTERNAL-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

### N8N-MEETING-BUSINESS — Nueva reunión confirmada

**Proceso y momento.** Aviso de reunión al negocio. Al crear correctamente el evento de Calendar.

**Disparador.** Workflows vivos de citas/reuniones.

**Motivo.** Datos operativos del lead y de la cita para el negocio.

**Audiencia y destinatario.** internal; Destinatarios resueltos por n8n_alert_targets/configuración del negocio. Fallback: Fallback operativo definido en el workflow.

**Remitente y reply-to.** SimpliaLeads Operación <cuenta Gmail configurada>; Cuenta Gmail configurada.

**Asunto exacto.** [SimpliaLeads][Citas][Confirmada] {{leadName}}

**Preheader.** Nueva reunión confirmada

**Título.** Nueva reunión confirmada

**Contenido completo.** Datos operativos del lead y de la cita para el negocio.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-MEETING-BUSINESS-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

### N8N-MEETING-ERROR-INTERNAL — No se pudo completar la reunión

**Proceso y momento.** Error de agenda. Cuando falla Calendar/Gmail en el flujo de reuniones.

**Disparador.** Workflows vivos de citas/reuniones.

**Motivo.** Explica la etapa que falló sin exponer credenciales.

**Audiencia y destinatario.** internal; Destinatarios resueltos por n8n_alert_targets/configuración del negocio. Fallback: Fallback operativo definido en el workflow.

**Remitente y reply-to.** SimpliaLeads Operación <cuenta Gmail configurada>; Cuenta Gmail configurada.

**Asunto exacto.** [SimpliaLeads][Citas][Error] {{leadName}}

**Preheader.** No se pudo completar la reunión

**Título.** No se pudo completar la reunión

**Contenido completo.** Explica la etapa que falló sin exponer credenciales.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-MEETING-ERROR-INTERNAL-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

### N8N-MEETING-LEAD — Tu reunión está confirmada

**Proceso y momento.** Confirmación de reunión. Al crear correctamente el evento de Calendar.

**Disparador.** Workflows vivos de citas/reuniones.

**Motivo.** Fecha, hora, zona horaria y enlace de reunión. El negocio aparece como identidad principal.

**Audiencia y destinatario.** lead; Correo del lead validado. Fallback: No enviar si falta correo.

**Remitente y reply-to.** {{businessName}} <cuenta Gmail configurada>; Correo del negocio.

**Asunto exacto.** Confirmación de tu reunión con {{businessName}}

**Preheader.** Tu reunión está confirmada

**Título.** Tu reunión está confirmada

**Contenido completo.** Fecha, hora, zona horaria y enlace de reunión. El negocio aparece como identidad principal.

Gestionado con SimpliaLeads.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Abrir reunión → `{{meetingUrl}}`.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `n8n workflows AxLLw9gXslVlv4Mn / wPpki2jnvFZNInw3; N8N_WORKFLOW.md`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-MEETING-LEAD-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

### N8N-WORKFLOW-ERROR — Revisa el flujo {{workflowName}}

**Proceso y momento.** Fallo técnico de workflow. Cuando n8n invoca el Error Workflow configurado.

**Disparador.** n8n Error Trigger · SimpliaLeads | Technical Support.

**Motivo.** Hora, nodo, tipo, severidad, mensaje y enlace a la ejecución.

**Audiencia y destinatario.** internal; Destinatarios resueltos por n8n_alert_targets/configuración del negocio. Fallback: Fallback operativo definido en el workflow.

**Remitente y reply-to.** SimpliaLeads Operación <cuenta Gmail configurada>; Cuenta Gmail configurada.

**Asunto exacto.** [SimpliaLeads][n8n][Error] {{workflowName}}

**Preheader.** Revisa el flujo {{workflowName}}

**Título.** Revisa el flujo {{workflowName}}

**Contenido completo.** Hora, nodo, tipo, severidad, mensaje y enlace a la ejecución.

**Variables.** `businessName`, `leadName`, `meetingDate/time`, `workflowName/error`

**CTA.** Sin CTA.

**Adjuntos.** Ninguno.

**Reintentos e idempotencia.** Definidos por la configuración de cada nodo y el errorWorkflow; no se alteran en Brand V2. Se conserva la lógica de Calendar/Gmail del workflow.

**Fallo.** El Error Workflow notifica y registra sin modificar la ejecución original.

**Fuente y estado.** `scripts/n8n_technical_support_workflow.mjs`; active.

**Evidencia.** Escritorio: `docs/email/evidence/N8N-WORKFLOW-ERROR-desktop.png`. Móvil familiar: `docs/email/evidence/n8n-mobile.png`. Estado: provider_delivered_payload_captured.

## 14. Evidencias, mantenimiento y rollback

### Evidencia reproducible

1. Ejecutar `node scripts/docs_generation/build_email_catalog.mjs`; el generador preserva estados terminales y hashes existentes.
2. Ejecutar el harness sin `send` para regenerar las capturas locales del payload real.
3. Para una nueva campaña QA, usar una única bandeja dedicada, secretos efímeros y confirmación explícita; verificar `delivered` por variante.
4. No guardar direcciones completas, ids de mensajes, tokens Auth, URLs firmadas activas ni encabezados completos.

### Cierre operativo del webhook (12 de agosto de 2026)

- El webhook Resend de `billing-email-webhook` está habilitado para los siete eventos que consume el código.
- `RESEND_WEBHOOK_SECRET` y `BILLING_REPLY_TOKEN_SECRET` están configurados en Supabase producción; no se registran sus valores.
- Una firma Svix válida fue aceptada, una petición sin firma fue rechazada con HTTP 400 y el envío QA restringido a `delivered@resend.dev` terminó en `delivered`.
- La recepción personalizada `recepcion.simpliaconsulting.com` no se activó: el plan Resend admite un solo dominio y el dominio disponible sostiene Google Workspace. Añadir el MX de Resend en la raíz pondría en riesgo el correo corporativo.
- Para habilitar respuestas entrantes sin conflicto debe configurarse el dominio administrado `*.resend.app` de la cuenta o ampliar el plan y registrar el subdominio aislado. Hasta entonces, la carga autenticada de comprobantes en la aplicación sigue siendo el canal operativo.

### Rollback

- Worker: `wrangler rollback <VERSION_ID>` usando la versión registrada antes del despliegue.
- Edge Functions: redesplegar desde el commit previo.
- Auth: `node scripts/deploy-auth-email-brand-v2.mjs rollback <snapshot.json>`.
- n8n: restaurar los JSON originales desde `scripts/.n8n_backups/` y ejecutar `npm run verify:n8n`.

### Criterio de publicación

La evidencia de esta edición queda cerrada con 68/69 variantes confirmadas como delivered y capturas del payload exacto. Un estado suppressed, bounced, complained o failed invalida la campaña y nunca cuenta como evidencia.

