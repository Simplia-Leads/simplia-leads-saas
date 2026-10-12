export const describeMetaCapiError = (status: number, responseText: string): string => {
    try {
        const parsed: unknown = JSON.parse(responseText);
        const error = parsed && typeof parsed === "object" && "error" in parsed
            ? (parsed as { error?: unknown }).error
            : null;
        if (error && typeof error === "object") {
            const meta = error as { code?: unknown; message?: unknown; type?: unknown };
            const message = String(meta.message ?? "");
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
        }
    } catch {
        // Respuestas ajenas a JSON mantienen el diagnóstico genérico.
    }
    return `Meta no aceptó el evento (HTTP ${status}). Revisa el token y el ID del conjunto de datos.`;
};
