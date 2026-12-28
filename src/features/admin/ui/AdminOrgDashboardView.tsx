import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/useAuth";
import { preloadCustomerApp } from "@/app/lazyRoutes";
import { leaveOnDialogClose } from "@/features/admin/model/viewAsEntry";
import { getOrganizationStatus } from "@/infrastructure/supabase/AdminPortalClient";
import { logViewAsAccess } from "@/infrastructure/supabase/InternalAdminClient";
import { setAdminViewTarget } from "@/lib/adminViewContext";
import { setChatwootAccountId, setChatwootBaseUrl } from "@/lib/chatwootRuntimeConfig";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";

// "Entrar como administrador" desde /admin: resuelve el negocio, arma el
// contexto de "Ver dashboard" (view-as — ver adminViewContext.ts + migración
// 20260707150000, RLS scoping por header) y redirige a la app real ("/") en
// vez de montar una vista propia — CustomerAppShell + ProtectedRoute ya saben
// mostrar el sidebar/rutas completas para un platform_admin en view-as, así
// que cualquier feature nueva del sidebar del cliente aparece acá gratis, sin
// mantenimiento aparte.
//
// Candado ligero desde 2026-08-28 (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md
// §15): antes de armar el contexto, exige step-up (2FA fresco) y registra el
// acceso en audit_events vía log_view_as_access. Deliberadamente SIN
// maker/checker — es un flujo que se usa muchas veces al día para soporte/
// onboarding, y una aprobación asíncrona (hasta 24h) lo haría inoperable.
//
// Rápido y sin pasar por el portal (2026-12-27, pedido del dueño): solo un cierre de la ventana 2FA SIN verificar
// vuelve a /admin (`leaveOnDialogClose`); el reto se confirma dentro de `log_view_as_access` (una petición menos) y la
// app del negocio se descarga mientras se escribe el código (`preloadCustomerApp`).

export const AdminOrgDashboardView = () => {
    const { organizationId } = useParams<{ organizationId: string }>();
    const location = useLocation();
    const navigate = useNavigate();
    const { role } = useAuth();
    const organizationName = (location.state as { organizationName?: string } | null)?.organizationName || "este negocio";
    const [errorMessage, setErrorMessage] = useState("");
    const [readyToArm, setReadyToArm] = useState<{ chatwootAccountId: number; chatwootBaseUrl: string | null } | null>(null);
    const [arming, setArming] = useState(false);
    const verifiedRef = useRef(false);

    useEffect(() => {
        if (role !== "platform_admin" || !organizationId) return;
        let active = true;

        getOrganizationStatus(organizationId)
            .then((orgStatus) => {
                if (!active) return;
                if (!orgStatus.chatwootAccountId) {
                    setErrorMessage("Este negocio todavía no tiene una cuenta de Chatwoot conectada — actívalo primero desde Activaciones pendientes.");
                    return;
                }
                setReadyToArm({ chatwootAccountId: orgStatus.chatwootAccountId, chatwootBaseUrl: orgStatus.chatwootBaseUrl });
                // Mientras Simplia escribe el código, la app del negocio ya se va descargando.
                preloadCustomerApp();
            })
            .catch((err) => {
                if (!active) return;
                setErrorMessage(err instanceof Error ? err.message : "No se pudo cargar el negocio.");
            });

        return () => {
            active = false;
        };
    }, [organizationId, role]);

    if (role !== "platform_admin") return <Navigate to="/" replace />;
    if (!organizationId) return <Navigate to="/admin" replace />;

    if (errorMessage) {
        return (
            <div className="mx-auto max-w-xl space-y-4 py-16">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo abrir la app del negocio</AlertTitle>
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
                <Button asChild variant="outline">
                    <Link to="/admin"><ArrowLeft className="mr-2 h-4 w-4" />Volver al portal</Link>
                </Button>
            </div>
        );
    }

    return (
        <>
            <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground" role="status" aria-live="polite">
                {arming ? (
                    <>
                        <Loader2 className="h-5 w-5 animate-spin" /> Abriendo {organizationName}…
                    </>
                ) : (
                    <>
                        <Loader2 className="h-5 w-5 animate-spin" /> Cargando el negocio...
                    </>
                )}
            </div>
            {readyToArm && !arming && (
                <StepUpDialog
                    open
                    onOpenChange={(open) => { if (leaveOnDialogClose(open, verifiedRef.current)) navigate("/admin", { replace: true }); }}
                    title={`Confirmar acceso a ${organizationName}`}
                    description="Ingresa tu código 2FA para entrar como administrador de este negocio. Queda registrado en la auditoría."
                    target={{ actionType: "view_as_organization", resourceType: "organization", resourceId: organizationId, payload: {} }}
                    deferConfirmation
                    onVerified={(challengeId) => {
                        verifiedRef.current = true;
                        setArming(true);
                        logViewAsAccess(organizationId, challengeId, { confirmStepUp: true })
                            .then(() => {
                                setAdminViewTarget({
                                    organizationId,
                                    organizationName,
                                    chatwootAccountId: readyToArm.chatwootAccountId,
                                    chatwootBaseUrl: readyToArm.chatwootBaseUrl,
                                });
                                setChatwootAccountId(readyToArm.chatwootAccountId);
                                setChatwootBaseUrl(readyToArm.chatwootBaseUrl);
                                navigate("/", { replace: true });
                            })
                            .catch((err) => {
                                verifiedRef.current = false;
                                setArming(false);
                                setErrorMessage(err instanceof Error ? err.message : "No se pudo registrar el acceso.");
                            });
                    }}
                />
            )}
        </>
    );
};

export default AdminOrgDashboardView;
