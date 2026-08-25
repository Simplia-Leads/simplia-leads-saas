/**
 * Política de contraseñas. Fuente única para TODA la app.
 *
 * Existe porque el frontend validaba 8 caracteres y el proyecto de Supabase
 * exige 12 (`password_min_length`). El formulario daba por buena una contraseña
 * de 10, la mandaba, y GoTrue la rechazaba — pero el mensaje que veía la persona
 * era "el enlace pudo haber expirado", porque el `catch` tragaba el error real y
 * lo sustituía por una suposición. Se pasaba media hora pidiendo invitaciones
 * nuevas para un enlace que estaba perfectamente bien.
 *
 * Si algún día se cambia `password_min_length` en Supabase, hay que cambiarlo
 * AQUÍ también: no hay forma de leerlo desde el cliente sin exponer la API de
 * gestión, así que la duplicación es deliberada y este comentario es el aviso.
 */

/** Debe coincidir con `password_min_length` del proyecto de Supabase. */
export const PASSWORD_MIN_LENGTH = 12;

export const PASSWORD_HINT = `Mínimo ${PASSWORD_MIN_LENGTH} caracteres`;

/**
 * Valida en cliente lo mismo que valida el servidor.
 *
 * Devuelve el mensaje de error, o `null` si la contraseña sirve. Validar aquí no
 * sustituye al servidor: solo evita el viaje de ida y vuelta y el mensaje
 * genérico que llega cuando GoTrue la rechaza.
 */
export const validatePassword = (password: string, confirmation?: string): string | null => {
    if (password.length < PASSWORD_MIN_LENGTH) {
        return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    }
    if (confirmation !== undefined && password !== confirmation) {
        return "Las contraseñas no coinciden.";
    }
    return null;
};
