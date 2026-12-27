import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActingForMemberSelect } from "@/components/ActingForMemberSelect";
import { useAuth } from "@/context/useAuth";
import { exitAdminView, setOnboardingAdminScope } from "@/lib/adminViewContext";

/**
 * La barra de Simplia en la configuración inicial (pedido del dueño, 2026-12-27). Sale siempre que quien mira es de
 * Simplia: con «Entrar como administrador» y también con «Ver onboarding», que abre el proyecto sin armar la vista y
 * antes no dejaba volver al portal.
 *
 * - «Mis cambios quedan a nombre de»: lo que Simplia guarde en el onboarding queda en Actividad como «Simplia, en
 *   nombre de X» (auditoría de `onboarding-bre-api`). Solo administradores, con el Propietario ya elegido.
 * - «Volver al portal»: suelta la vista si estaba armada y vuelve a /admin.
 *
 * `organizationId`: el negocio del proyecto. Sin la vista, fija ese negocio como el de «a nombre de» mientras la barra
 * está montada, para que el encabezado vaya solo a ese negocio.
 */
export const OnboardingAdminBar = ({ organizationId }: { organizationId: string | null }) => {
    const { role } = useAuth();
    const navigate = useNavigate();
    const isSimplia = role === "platform_admin";

    useEffect(() => {
        if (!isSimplia) return;
        setOnboardingAdminScope(organizationId);
        return () => setOnboardingAdminScope(null);
    }, [isSimplia, organizationId]);

    if (!isSimplia) return null;

    const backToPortal = () => {
        exitAdminView();
        // `replace`: Atrás no debe devolver al onboarding de un negocio que ya no se está viendo.
        navigate("/admin", { replace: true });
    };

    return (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            <span className="flex items-center gap-2 font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Simplia
            </span>
            {organizationId ? <ActingForMemberSelect organizationId={organizationId} /> : null}
            <Button size="sm" variant="outline" onClick={backToPortal}>
                Volver al portal
            </Button>
        </div>
    );
};
