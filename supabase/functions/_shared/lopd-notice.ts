/**
 * Aviso de protección de datos (LOPDP) que el asistente le manda al cliente (2026-12-15).
 *
 * Regla del dueño: el aviso sale UNA vez por lead, apenas el cliente comparte su primer dato (nombre, teléfono,
 * correo o cualquier campo de «Datos del lead»), no al final. El texto es `PLANTILLA_LOPDP` del prompt publicado:
 * lo genera el compilador de `onboarding-bre-api` (el guardado en `bre.lopdp_config`, o el de la normativa del
 * país, o el estándar de aquí) y n8n solo lo pega. La pantalla del negocio ya no lo edita.
 *
 * Copia exacta de `DEFAULT_LOPDP_TEXT` en `src/domain/bre/lopdNotice.ts` (paridad: tests/features/lopdNotice.test.mjs).
 * Puro, sin red.
 */

/** Marca en `lead_request_values`: el aviso ya salió en esta solicitud (y viaja a las siguientes del mismo lead). */
export const LOPD_NOTIFIED_KEY = "_lopd_notified";

/** Texto estándar cuando el negocio no tiene uno guardado ni hay una norma conocida para su país. */
export const DEFAULT_LOPDP_TEXT = "Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales aplicable. Puede solicitar su acceso, corrección o eliminación en cualquier momento.";

/** Marcas internas y el nombre a medias no son datos del lead; lo demás, sí. */
const isInternalKey = (key: string): boolean => key.startsWith("_");

/**
 * ¿Ya compartió al menos un dato? Cuenta también el nombre dado a medias (`full_name_partial`): «jaime» ya es un dato
 * personal y el aviso debe salir antes de pedirle el apellido.
 */
export const sharesLeadData = (fieldKeys: readonly string[]): boolean =>
    fieldKeys.some((key) => !isInternalKey(key) || key === "full_name_partial");

/** ¿Toca mandar el aviso en esta respuesta? Una vez por lead, con el primer dato. */
export const lopdNoticeDue = (input: { alreadyNotified: boolean; fieldKeys: readonly string[] }): boolean =>
    !input.alreadyNotified && sharesLeadData(input.fieldKeys);
