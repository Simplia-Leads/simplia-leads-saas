// Qué le pasó a un enlace de correo de Supabase (invitación o cambio de contraseña) que no abrió sesión.
//
// Incidente del 2026-12-23 (Metrovalores): una invitada abrió el enlace al día siguiente; en producción los enlaces
// duran 1 hora (`mailer_otp_exp`). Supabase la devolvió a /reset-password con `#error=access_denied&
// error_code=otp_expired`, y la página se quedaba para siempre en «Validando enlace...», sin explicar nada ni ofrecer
// salida. Ahora la página lee el error que devuelve `supabase.auth.initialize()` y lo clasifica aquí.
//
// No se escribe la duración del enlace en el texto: es un ajuste del proyecto (`mailer_otp_exp`) y cambiaría sin
// que nadie tocara este archivo.

export type AuthLinkProblem = "expired" | "invalid" | "missing";

export interface AuthLinkError {
    code: string;
    error: string;
    description: string;
}

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord => typeof value === "object" && value !== null;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Lee el error que devuelve `supabase.auth.initialize()` al procesar la URL del enlace
 * (`AuthImplicitGrantRedirectError`: `message` = `error_description`, `details` = `{ error, code }`).
 * Sin error, `null`.
 */
export const readAuthLinkError = (error: unknown): AuthLinkError | null => {
    if (!isRecord(error)) return null;
    const details = isRecord(error.details) ? error.details : {};
    const result = {
        code: text(details.code),
        error: text(details.error),
        description: text(error.message),
    };
    return result.code || result.error || result.description ? result : null;
};

/**
 * `otp_expired` es lo que Supabase responde tanto a un enlace vencido como a uno que ya se usó
 * («Email link is invalid or has expired»): para la persona es lo mismo, necesita uno nuevo.
 * Sin error y sin sesión, la página se abrió sin enlace (o el enlace no traía nada que validar).
 */
export const classifyAuthLinkError = (error: AuthLinkError | null): AuthLinkProblem => {
    if (!error) return "missing";
    if (error.code === "otp_expired" || /expired/i.test(error.description)) return "expired";
    return "invalid";
};

export interface AuthLinkProblemCopy {
    title: string;
    body: string;
}

export const AUTH_LINK_PROBLEM_COPY: Record<AuthLinkProblem, AuthLinkProblemCopy> = {
    expired: {
        title: "Este enlace ya venció",
        body: "Por seguridad, los enlaces que enviamos por correo vencen al poco tiempo y sirven una sola vez. Escribe tu correo y te enviamos uno nuevo al instante.",
    },
    invalid: {
        title: "No pudimos validar el enlace",
        body: "El enlace no es válido o está incompleto. Escribe tu correo y te enviamos uno nuevo al instante.",
    },
    missing: {
        title: "Abre el enlace que te llegó por correo",
        body: "Esta página se abre desde el enlace del correo de invitación o de cambio de contraseña. Si ya no lo tienes o venció, escribe tu correo y te enviamos uno nuevo.",
    },
};
