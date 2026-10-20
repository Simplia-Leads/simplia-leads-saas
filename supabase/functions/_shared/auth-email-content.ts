// GENERADO POR scripts/build-auth-email-content.mjs — NO EDITAR A MANO.
// Fuente: supabase/templates/email/auth-email-templates.mjs
// Paridad verificada por tests/features/authEmailContentParity.test.mjs.
export interface AuthEmailTemplateContent {
    templateId: string;
    subjectKey: string;
    contentKey: string;
    subject: string;
    title: string;
    preheader: string;
    paragraphs: string[];
    cta: { label: string; url: string } | null;
    operationalNote: string;
}

export const AUTH_EMAIL_TEMPLATES: AuthEmailTemplateContent[] = [
    {
        "templateId": "AUTH-CONFIRMATION",
        "subjectKey": "mailer_subjects_confirmation",
        "contentKey": "mailer_templates_confirmation_content",
        "subject": "Confirma tu correo para activar la cuenta",
        "title": "Confirma tu correo electrónico",
        "preheader": "Completa la verificación para continuar con SimpliaLeads.",
        "paragraphs": [
            "Recibimos una solicitud para crear una cuenta con <strong>{{ .Email }}</strong>.",
            "Confirma el correo para continuar con el acceso a SimpliaLeads."
        ],
        "cta": {
            "label": "Confirmar correo",
            "url": "{{ .ConfirmationURL }}"
        },
        "operationalNote": "Si no creaste esta cuenta, ignora el mensaje. El enlace es personal y vence automáticamente."
    },
    {
        "templateId": "AUTH-INVITE",
        "subjectKey": "mailer_subjects_invite",
        "contentKey": "mailer_templates_invite_content",
        "subject": "Te invitaron al equipo de SimpliaLeads",
        "title": "Acepta la invitación a tu equipo",
        "preheader": "Configura tu acceso para colaborar con el negocio.",
        "paragraphs": [
            "Te invitaron a formar parte de un equipo en SimpliaLeads con el correo <strong>{{ .Email }}</strong>.",
            "Acepta la invitación y define tu contraseña para comenzar."
        ],
        "cta": {
            "label": "Aceptar invitación",
            "url": "{{ .ConfirmationURL }}"
        },
        "operationalNote": "Si no reconoces al equipo que te invitó, no abras el enlace y comunícate con soporte."
    },
    {
        "templateId": "AUTH-MAGIC-LINK",
        "subjectKey": "mailer_subjects_magic_link",
        "contentKey": "mailer_templates_magic_link_content",
        "subject": "Tu enlace seguro para iniciar sesión",
        "title": "Inicia sesión de forma segura",
        "preheader": "Usa el enlace o el código temporal para entrar.",
        "paragraphs": [
            "Solicitaste acceso para <strong>{{ .Email }}</strong>.",
            "También puedes usar este código temporal: <strong style=\"font-size:20px;letter-spacing:3px;color:#071D4F;\">{{ .Token }}</strong>."
        ],
        "cta": {
            "label": "Iniciar sesión",
            "url": "{{ .ConfirmationURL }}"
        },
        "operationalNote": "El enlace y el código son personales, de un solo uso y vencen automáticamente."
    },
    {
        "templateId": "AUTH-RECOVERY",
        "subjectKey": "mailer_subjects_recovery",
        "contentKey": "mailer_templates_recovery_content",
        "subject": "Restablece tu contraseña",
        "title": "Crea una nueva contraseña",
        "preheader": "Usa el enlace seguro para recuperar el acceso.",
        "paragraphs": [
            "Recibimos una solicitud para restablecer la contraseña de <strong>{{ .Email }}</strong>.",
            "Abre el enlace para crear una contraseña nueva."
        ],
        "cta": {
            "label": "Restablecer contraseña",
            "url": "{{ .ConfirmationURL }}"
        },
        "operationalNote": "Si no solicitaste este cambio, ignora el mensaje. Tu contraseña actual seguirá funcionando."
    },
    {
        "templateId": "AUTH-EMAIL-CHANGE",
        "subjectKey": "mailer_subjects_email_change",
        "contentKey": "mailer_templates_email_change_content",
        "subject": "Confirma tu nuevo correo electrónico",
        "title": "Confirma el cambio de correo",
        "preheader": "Autoriza el nuevo correo antes de actualizar tu acceso.",
        "paragraphs": [
            "Solicitaste cambiar el correo de acceso a <strong>{{ .NewEmail }}</strong>.",
            "Confirma el cambio para que el nuevo correo quede activo."
        ],
        "cta": {
            "label": "Confirmar nuevo correo",
            "url": "{{ .ConfirmationURL }}"
        },
        "operationalNote": "Si no solicitaste este cambio, no abras el enlace y contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-REAUTHENTICATION",
        "subjectKey": "mailer_subjects_reauthentication",
        "contentKey": "mailer_templates_reauthentication_content",
        "subject": "{{ .Token }} es tu código de verificación",
        "title": "Verifica que eres tú",
        "preheader": "Usa el código temporal para completar la acción sensible.",
        "paragraphs": [
            "SimpliaLeads necesita confirmar tu identidad antes de completar una acción sensible.",
            "Tu código es <strong style=\"font-size:24px;letter-spacing:4px;color:#071D4F;\">{{ .Token }}</strong>."
        ],
        "cta": null,
        "operationalNote": "No compartas este código. Si no iniciaste la acción, cambia tu contraseña y contacta a soporte."
    },
    {
        "templateId": "AUTH-SEC-PASSWORD-CHANGED",
        "subjectKey": "mailer_subjects_password_changed_notification",
        "contentKey": "mailer_templates_password_changed_notification_content",
        "subject": "Tu contraseña fue actualizada",
        "title": "La contraseña cambió correctamente",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "La contraseña de <strong>{{ .Email }}</strong> se actualizó correctamente."
        ],
        "cta": null,
        "operationalNote": "Si no realizaste este cambio, restablece tu contraseña y contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-EMAIL-CHANGED",
        "subjectKey": "mailer_subjects_email_changed_notification",
        "contentKey": "mailer_templates_email_changed_notification_content",
        "subject": "Tu correo de acceso fue actualizado",
        "title": "El correo de acceso cambió",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "El correo de acceso cambió de <strong>{{ .OldEmail }}</strong> a <strong>{{ .Email }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no realizaste este cambio, contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-PHONE-CHANGED",
        "subjectKey": "mailer_subjects_phone_changed_notification",
        "contentKey": "mailer_templates_phone_changed_notification_content",
        "subject": "Tu número de teléfono fue actualizado",
        "title": "El teléfono de seguridad cambió",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "El número asociado cambió de <strong>{{ .OldPhone }}</strong> a <strong>{{ .Phone }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no realizaste este cambio, contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-IDENTITY-LINKED",
        "subjectKey": "mailer_subjects_identity_linked_notification",
        "contentKey": "mailer_templates_identity_linked_notification_content",
        "subject": "Se vinculó un nuevo método de acceso",
        "title": "Nuevo método de acceso vinculado",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "Se vinculó <strong>{{ .Provider }}</strong> como método de acceso para <strong>{{ .Email }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no reconoces este cambio, contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-IDENTITY-UNLINKED",
        "subjectKey": "mailer_subjects_identity_unlinked_notification",
        "contentKey": "mailer_templates_identity_unlinked_notification_content",
        "subject": "Se eliminó un método de acceso",
        "title": "Método de acceso eliminado",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "Se eliminó <strong>{{ .Provider }}</strong> como método de acceso para <strong>{{ .Email }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no reconoces este cambio, contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-MFA-ENROLLED",
        "subjectKey": "mailer_subjects_mfa_factor_enrolled_notification",
        "contentKey": "mailer_templates_mfa_factor_enrolled_notification_content",
        "subject": "Se añadió un método de verificación",
        "title": "Nuevo método de verificación añadido",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "Se añadió <strong>{{ .FactorType }}</strong> como método de verificación para <strong>{{ .Email }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no reconoces este cambio, contacta a soporte de inmediato."
    },
    {
        "templateId": "AUTH-SEC-MFA-UNENROLLED",
        "subjectKey": "mailer_subjects_mfa_factor_unenrolled_notification",
        "contentKey": "mailer_templates_mfa_factor_unenrolled_notification_content",
        "subject": "Se eliminó un método de verificación",
        "title": "Método de verificación eliminado",
        "preheader": "Aviso de seguridad sobre tu cuenta.",
        "paragraphs": [
            "Se eliminó <strong>{{ .FactorType }}</strong> como método de verificación para <strong>{{ .Email }}</strong>."
        ],
        "cta": null,
        "operationalNote": "Si no reconoces este cambio, contacta a soporte de inmediato."
    }
];

export const authTemplateById = (templateId: string): AuthEmailTemplateContent | undefined =>
    AUTH_EMAIL_TEMPLATES.find((template) => template.templateId === templateId);
