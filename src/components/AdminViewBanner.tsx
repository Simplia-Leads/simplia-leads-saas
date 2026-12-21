import { useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActingForMemberSelect } from '@/components/ActingForMemberSelect';
import { useAuth } from '@/context/useAuth';
import { getAdminViewTarget, setAdminViewTarget } from '@/lib/adminViewContext';
import { setChatwootAccountId, setChatwootBaseUrl } from '@/lib/chatwootRuntimeConfig';

/**
 * Banda de «Entrar como administrador» (view-as): dice de qué negocio es la app
 * que Simplia está viendo y deja volver al portal. La comparten la app del
 * negocio (`CustomerAppShell`) y la configuración inicial (`ProjectWizard`),
 * que no vive dentro de ese shell. No pinta nada si no hay view-as.
 */
export const AdminViewBanner = () => {
    const navigate = useNavigate();
    const { isAdminViewingAs } = useAuth();
    if (!isAdminViewingAs) return null;

    const viewedOrganizationName = getAdminViewTarget()?.organizationName ?? 'este negocio';
    const handleExitAdminView = () => {
        setAdminViewTarget(null);
        setChatwootAccountId(null);
        setChatwootBaseUrl(null);
        // `replace`: salir de la vista no deja la página del negocio en el historial, así que Atrás
        // no devuelve a una ruta del cliente que ya no tiene negocio detrás.
        navigate('/admin', { replace: true });
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
            <span className="flex items-center gap-2 font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Viendo la app de <strong>{viewedOrganizationName}</strong> como administrador de Simplia
            </span>
            {/* Lo que Simplia haga sobre un lead cuenta para un miembro del negocio (2026-12-01). */}
            <ActingForMemberSelect />
            <Button size="sm" variant="outline" onClick={handleExitAdminView}>
                Volver al portal
            </Button>
        </div>
    );
};

export default AdminViewBanner;
