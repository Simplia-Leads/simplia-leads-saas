/**
 * El módulo abierto de una sección vive en la dirección (`?modulo=`): recargar o compartir el enlace abre el mismo.
 * Lógica pura, sin React ni el router, para que se pruebe sola; el hook es `useModuleParam`.
 */
export const MODULE_PARAM = 'modulo';

/**
 * El módulo de `?modulo=` si es uno de `moduleIds`; si no, `preferred` (cuando también lo es) o el primero. Un valor
 * viejo o inventado nunca rompe la pantalla.
 */
export const resolveModuleId = (
    moduleIds: readonly string[],
    value: string | null | undefined,
    preferred?: string | null,
): string => {
    if (value && moduleIds.includes(value)) return value;
    if (preferred && moduleIds.includes(preferred)) return preferred;
    return moduleIds[0] ?? '';
};
