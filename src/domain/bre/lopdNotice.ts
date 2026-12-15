/**
 * Aviso de protección de datos (LOPDP) que ve el cliente (2026-12-15).
 *
 * Sale una vez por lead, apenas comparte su primer dato. El texto real es `PLANTILLA_LOPDP` del asistente publicado
 * (el guardado del negocio, o el de la normativa de su país, o este estándar) y ya no se edita desde Ajustes.
 * Aquí vive solo el estándar, para la vista previa de la conversación.
 *
 * Copia exacta de `DEFAULT_LOPDP_TEXT` en `supabase/functions/_shared/lopd-notice.ts`
 * (paridad: tests/features/lopdNotice.test.mjs). Puro, sin React ni red.
 */
export const DEFAULT_LOPDP_TEXT = "Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales aplicable. Puede solicitar su acceso, corrección o eliminación en cualquier momento.";
