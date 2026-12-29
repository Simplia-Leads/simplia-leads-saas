import { useSearchParams } from 'react-router-dom';
import { MODULE_PARAM, resolveModuleId } from './moduleParam';

/**
 * Lee y cambia `?modulo=` (la regla de qué módulo abre está en `moduleParam.ts`). Cambiar parte de la dirección real
 * del navegador y no de la del router: los regresos de PayPhone la limpian con `window.history.replaceState`, y partir
 * de la del router devolvería sus parámetros (y al recargar se intentaría confirmar el pago otra vez).
 */
export const useModuleParam = (
    moduleIds: readonly string[],
    preferred?: string | null,
): [string, (next: string) => void] => {
    const [searchParams, setSearchParams] = useSearchParams();
    const active = resolveModuleId(moduleIds, searchParams.get(MODULE_PARAM), preferred);
    const setActive = (next: string) => {
        const params = new URLSearchParams(window.location.search);
        params.set(MODULE_PARAM, resolveModuleId(moduleIds, next, preferred));
        setSearchParams(params, { replace: true });
    };
    return [active, setActive];
};
