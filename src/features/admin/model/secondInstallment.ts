export interface SecondInstallmentSendResult {
    created: boolean;
    alreadyIssued: boolean;
    emailStatus: string | null;
    recipientEmail?: string | null;
}

/** Qué le dice /admin a Simplia después de «Enviar a cobrar»: el cobro quedó creado aunque el correo falle. */
export const secondInstallmentEmailNotice = (result: SecondInstallmentSendResult): { ok: boolean; text: string } => {
    if (result.alreadyIssued && !result.created) {
        return { ok: true, text: 'Esta segunda cuota ya estaba enviada; no se creó un cobro nuevo.' };
    }
    switch (result.emailStatus) {
        case 'no_recipient':
            return { ok: false, text: 'Cobro creado, pero el negocio no tiene correo de facturación: no recibió el aviso. Lo verá en Facturación.' };
        case 'failed':
            return { ok: false, text: 'Cobro creado, pero el correo no salió. El negocio lo verá en Facturación; puedes reenviar el aviso más tarde.' };
        default:
            return { ok: true, text: `Cobro enviado${result.recipientEmail ? ` a ${result.recipientEmail}` : ''}. El negocio ya puede pagarlo en Facturación.` };
    }
};
