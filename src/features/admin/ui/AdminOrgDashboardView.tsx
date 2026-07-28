import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/useAuth";
import { getOrganizationStatus } from "@/infrastructure/supabase/AdminPortalClient";
import { setAdminViewTarget } from "@/lib/adminViewContext";
import { setChatwootAccountId, setChatwootBaseUrl } from "@/lib/chatwootRuntimeConfig";

// "Entrar como administrador" desde /admin: resuelve el negocio, arma el
// contexto de "Ver dashboard" (view-as — ver adminViewContext.ts + migración
// 20260707150000, RLS scoping por header) y redirige a la app real ("/") en
// vez de montar una vista propia — CustomerAppShell + ProtectedRoute ya saben
// mostrar el sidebar/rutas completas para un platform_admin en view-as, así
// que cualquier feature nueva del sidebar del cliente aparece acá gratis, sin
// mantenimiento aparte.
export const AdminOrgDashboardView = () => {
    const { organizationId } = useParams<{ organizationId: string }>();
    const location = useLocation();
    const navigate = useNavigate();
    const { role } = useAuth();
    const organizationName = (location.state as { organizationName?: string } | null)?.organizationName || "este negocio";
    const [errorMessage, setErrorMessage] = useState("");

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
                setAdminViewTarget({ organizationId, organizationName, chatwootAccountId: orgStatus.chatwootAccountId });
                setChatwootAccountId(orgStatus.chatwootAccountId);
                setChatwootBaseUrl(orgStatus.chatwootBaseUrl);
                navigate("/", { replace: true });
            })
            .catch((err) => {
                if (!active) return;
                setErrorMessage(err instanceof Error ? err.message : "No se pudo cargar el negocio.");
            });

        return () => {
            active = false;
        };
    }, [organizationId, organizationName, role, navigate]);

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
        <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Cargando el negocio...
        </div>
    );
};

export default AdminOrgDashboardView;
