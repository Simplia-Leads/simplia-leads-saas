import { Navigate, useLocation, useParams } from 'react-router-dom';
import { ONBOARDING_PATH, onboardingProjectPath } from '@/shared/navigation/routes';

/**
 * Redirige la ruta antigua `/onboarding-bre[/:projectId]` a `/configuracion-inicial`.
 *
 * Se monta FUERA de `ProtectedRoute` a propósito: si un cliente sin sesión abre
 * un enlace viejo desde su correo, primero se traduce la ruta y después
 * `ProtectedRoute` de la ruta nueva guarda el destino correcto en
 * `state.from` para volver ahí tras iniciar sesión.
 *
 * `search` y `hash` se conservan: el callback de Google vuelve con
 * `?gcal=connected`, y perderlo dejaría al negocio sin el aviso de éxito
 * aunque la conexión sí se haya guardado.
 */
export const LegacyOnboardingRedirect = () => {
    const { projectId } = useParams();
    const { search, hash } = useLocation();

    return (
        <Navigate
            replace
            to={{
                pathname: projectId ? onboardingProjectPath(projectId) : ONBOARDING_PATH,
                search,
                hash,
            }}
        />
    );
};

export default LegacyOnboardingRedirect;
