export const describeMetaCapiError = (status: number, responseText: string): string => {
    try {
        const parsed: unknown = JSON.parse(responseText);
        const error = parsed && typeof parsed === "object" && "error" in parsed
            ? (parsed as { error?: unknown }).error
            : null;
        if (error && typeof error === "object") {
            const meta = error as { code?: unknown; error_subcode?: unknown; message?: unknown; type?: unknown };
            const message = String(meta.message ?? "");
            const subcode = Number(meta.error_subcode);
            if (subcode === 2804069) {
                return "Meta no pudo identificar el origen del evento de WhatsApp. Comprueba que "
                    + "la conversación llegó desde un anuncio, conserva el identificador del clic real "
                    + "y usa el conjunto vinculado a esa cuenta de WhatsApp.";
            }
            if (subcode === 2804071) {
                return "Meta rechazó el identificador del clic de WhatsApp. Debe venir de la "
                    + "conversación iniciada desde un anuncio; no sirve un valor de ejemplo.";
            }
            if (subcode === 2804110) {
                return "Meta rechazó este evento de WhatsApp por una restricción regional del usuario "
                    + "o del activo asociado. Revisa la elegibilidad de esa cuenta y conversación en Meta; "
                    + "el token y el código de prueba no corrigen esta restricción.";
            }
            if (subcode === 2804131) {
                return "Meta no reconoce la relación entre el conjunto de datos y la cuenta que recibió "
                    + "la conversación. Revisa el conjunto de WhatsApp y sus activos asociados en Meta.";
            }
            if (Number(meta.code) === 190 || /bad signature/i.test(message)) {
                return "Meta rechazó el token de acceso. Revisa que sea el token de Conversions API "
                    + "para este conjunto de datos, pégalo de nuevo en Token de acceso, guarda y repite la prueba. "
                    + "El código de evento de prueba no causa este error.";
            }
            if ((Number(meta.code) === 200 || Number(meta.code) === 10)
                && /permission|not authorized/i.test(message)) {
                return "Meta rechazó el acceso al conjunto de datos. Verifica que el token tenga permisos "
                    + "para enviar eventos a este conjunto de datos y vuelve a probar.";
            }
            if (Number(meta.code) === 100) {
                return `Meta rechazó un campo del evento${Number.isFinite(subcode) && subcode > 0 ? ` (subcódigo ${subcode})` : ""}. `
                    + "Revisa la configuración y los datos de la conversación; no indica necesariamente un fallo del token.";
            }
        }
    } catch {
        // Respuestas ajenas a JSON mantienen el diagnóstico genérico.
    }
    return `Meta no aceptó el evento (HTTP ${status}). Revisa el token y el ID del conjunto de datos.`;
};
