// Traduccion de un rechazo de la Graph API de Meta a algo que el dueno del negocio pueda leer.
//
// REGLA PRINCIPAL (2026-12-14): **el texto de Meta manda**. Meta manda en `error_user_title` y
// `error_user_msg` un motivo ya redactado para el usuario final, y hasta esta fecha el repositorio
// no los leia en ningun punto: `sendPayloadToMeta` descartaba el cuerpo entero y guardaba
// `response_payload = {}`. Por eso una prueba fallida solo decia «Meta rechazó un campo del evento
// (subcódigo 2804087)» y el motivo real era imposible de averiguar, ni desde la pantalla ni desde
// los registros. Nuestro texto es una ayuda; el de Meta es el diagnostico.

export interface MetaCapiErrorDetail {
    /** Lo que se le muestra al negocio: el titulo y el mensaje de Meta primero, luego nuestra ayuda. */
    message: string;
    /** `error_user_title` tal cual lo manda Meta, si viene. */
    metaTitle: string;
    /** `error_user_msg` tal cual lo manda Meta, si viene. */
    metaMessage: string;
    /** `error.message` crudo de Meta (tecnico; util en los registros). */
    rawMessage: string;
    code: number;
    subcode: number;
    fbtraceId: string;
    status: number;
    /** El cuerpo saneado, para guardarlo en `cw.meta_capi_events.response_payload`. */
    body: Record<string, unknown>;
}

const clean = (value: unknown) => String(value ?? "").trim();

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

// Nunca se guarda ni se muestra un token: Meta devuelve el pedido en algunos errores.
const TOKEN_KEYS = /access_token|token|secret|password|authorization/i;

export const sanitizeMetaErrorBody = (value: unknown): Record<string, unknown> => {
    const walk = (input: unknown, depth: number): unknown => {
        if (depth > 6) return "[…]";
        if (Array.isArray(input)) return input.slice(0, 20).map((item) => walk(item, depth + 1));
        if (input && typeof input === "object") {
            const output: Record<string, unknown> = {};
            for (const [key, item] of Object.entries(input as Record<string, unknown>)) {
                output[key] = TOKEN_KEYS.test(key) ? "[oculto]" : walk(item, depth + 1);
            }
            return output;
        }
        if (typeof input === "string") return input.slice(0, 2000);
        return input;
    };
    return asRecord(walk(asRecord(value), 0));
};

/**
 * Nuestra ayuda por subcodigo. Siempre va DESPUES del texto de Meta: es orientativa, porque los
 * subcodigos de mensajeria no estan documentados y Meta los reutiliza.
 */
const ourHint = (code: number, subcode: number, rawMessage: string): string => {
    if (subcode === 2804069) {
        return "Meta no pudo identificar el origen del evento de WhatsApp. Comprueba que "
            + "la conversación llegó desde un anuncio, conserva el identificador del clic real "
            + "y usa el conjunto vinculado a esa cuenta de WhatsApp.";
    }
    if (subcode === 2804071) {
        return "Meta rechazó el identificador del clic de WhatsApp. Debe venir de la "
            + "conversación iniciada desde un anuncio; no sirve un valor de ejemplo.";
    }
    // 2804087 no esta en la documentacion de Meta. Lo unico publico que lo reporta es un caso con
    // un `ctwa_clid` inventado, y es el vecino de 2804071 («Missing CTWA clid»).
    if (subcode === 2804087) {
        return "Lo más probable es que Meta no reconozca ese clic de anuncio: el ctwa_clid tiene "
            + "que ser real, reciente y de una conversación que entró a TU número de WhatsApp desde "
            + "un anuncio. Un clic copiado de otra cuenta, inventado o ya vencido se rechaza así. "
            + "Comprueba también que el conjunto de WhatsApp sea el de esa misma cuenta.";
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
    if (code === 190 || /bad signature/i.test(rawMessage)) {
        return "Meta rechazó el token de acceso. Revisa que sea el token de Conversions API "
            + "para este conjunto de datos, pégalo de nuevo en Token de acceso, guarda y repite la prueba. "
            + "El código de evento de prueba no causa este error.";
    }
    if ((code === 200 || code === 10) && /permission|not authorized/i.test(rawMessage)) {
        return "Meta rechazó el acceso al conjunto de datos. Verifica que el token tenga permisos "
            + "para enviar eventos a este conjunto de datos y vuelve a probar.";
    }
    if (code === 100) {
        return "Meta rechazó un campo del evento. Revisa la configuración y los datos de la "
            + "conversación; no indica necesariamente un fallo del token.";
    }
    return "";
};

export const describeMetaCapiErrorDetail = (status: number, responseText: string): MetaCapiErrorDetail => {
    let parsed: unknown = null;
    try {
        parsed = responseText ? JSON.parse(responseText) : null;
    } catch {
        parsed = null;
    }

    const body = sanitizeMetaErrorBody(parsed);
    const error = asRecord(body.error);
    const code = Number(error.code) || 0;
    const subcode = Number(error.error_subcode) || 0;
    const rawMessage = clean(error.message);
    const metaTitle = clean(error.error_user_title);
    const metaMessage = clean(error.error_user_msg);
    const fbtraceId = clean(error.fbtrace_id);

    const hint = ourHint(code, subcode, rawMessage);
    const reference = [
        subcode > 0 ? `subcódigo ${subcode}` : code > 0 ? `código ${code}` : "",
        fbtraceId ? `referencia ${fbtraceId}` : "",
    ].filter(Boolean).join(", ");

    // El orden importa: primero lo que dice Meta, despues nuestra ayuda, y al final la referencia
    // tecnica para pegarla en un ticket. Si Meta no dice nada legible, queda nuestro texto.
    const metaSays = metaTitle && metaMessage
        ? `${metaTitle}: ${metaMessage}`
        : metaTitle || metaMessage;
    const lines = [
        metaSays,
        !metaSays && rawMessage ? `Meta respondió: ${rawMessage}` : "",
        hint,
        !metaSays && !hint && !rawMessage
            ? `Meta no aceptó el evento (HTTP ${status}). Revisa el token y el ID del conjunto de datos.`
            : "",
        reference ? `(${reference})` : "",
    ].filter(Boolean);

    return {
        message: lines.join("\n"),
        metaTitle,
        metaMessage,
        rawMessage,
        code,
        subcode,
        fbtraceId,
        status,
        body,
    };
};

/** Compatibilidad: el texto suelto, para los llamadores que solo quieren el mensaje. */
export const describeMetaCapiError = (status: number, responseText: string): string =>
    describeMetaCapiErrorDetail(status, responseText).message;

/**
 * Error con todo el detalle de Meta adjunto. `message` es lo que ve el negocio; `detail` es lo que
 * se guarda en `response_payload` y lo que se registra en los logs de la funcion.
 */
export class MetaCapiError extends Error {
    readonly detail: MetaCapiErrorDetail;

    constructor(detail: MetaCapiErrorDetail) {
        super(detail.message);
        this.name = "MetaCapiError";
        this.detail = detail;
    }
}

export const metaCapiErrorDetail = (error: unknown): MetaCapiErrorDetail | null =>
    error instanceof MetaCapiError ? error.detail : null;
