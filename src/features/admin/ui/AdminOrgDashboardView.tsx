import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/useAuth";
import { DashboardDataProvider } from "@/context/DashboardDataContext";
import DashboardLayout from "@/components/DashboardLayout";
import { getOrganizationStatus } from "@/infrastructure/supabase/AdminPortalClient";
import { setAdminViewTarget } from "@/lib/adminViewContext";
import { setChatwootAccountId, setChatwootBaseUrl } from "@/lib/chatwootRuntimeConfig";

// "Ver dashboard" desde /admin: monta el mismo DashboardDataProvider +
// DashboardLayout que usa cualquier negocio, pero con el acceso restringido
// a exactamente este negocio (ver adminViewContext.ts + migración
// 20260707150000 — RLS scoping por header, no un simple filtro de UI).
export const AdminOrgDashboardView = () => {
    const { organizationId } = useParams<{ organizationId: string }>();
    const location = useLocation();
    const { role } = useAuth();
    const organizationName = (location.state as { organizationName?: string } | null)?.organizationName || "este negocio";
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        if (role !== "platform_admin" || !organizationId) return;
        let active = true;

        getOrganizationStatus(organizationId)
            .then((orgStatus) => {
                if (!active) return;
                if (!orgStatus.chatwootAccountId) {
                    setErrorMessage("Este negocio todavía no tiene una cuenta de Chatwoot conectada — actívalo primero desde Activaciones pendientes.");
                    setStatus("error");
                    return;
                }
                setAdminViewTarget({ organizationId, organizationName, chatwootAccountId: orgStatus.chatwootAccountId });
                setChatwootAccountId(orgStatus.chatwootAccountId);
                setChatwootBaseUrl(orgStatus.chatwootBaseUrl);
                setStatus("ready");
            })
            .catch((err) => {
                if (!active) return;
                setErrorMessage(err instanceof Error ? err.message : "No se pudo cargar el negocio.");
                setStatus("error");
            });

        return () => {
            active = false;
            setAdminViewTarget(null);
            setChatwootAccountId(null);
            setChatwootBaseUrl(null);
        };
    }, [organizationId, organizationName, role]);

    if (role !== "platform_admin") return <Navigate to="/" replace />;
    if (!organizationId) return <Navigate to="/admin" replace />;

    if (status === "loading") {
        return (
            <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando el negocio...
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="mx-auto max-w-xl space-y-4 py-16">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo abrir el dashboard</AlertTitle>
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
                <Button asChild variant="outline">
                    <Link to="/admin"><ArrowLeft className="mr-2 h-4 w-4" />Volver al portal</Link>
                </Button>
            </div>
        );
    }

    return (
        <div className="flex min-h-screen flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">
                <span className="flex items-center gap-2 font-medium">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    Viendo el dashboard de <strong>{organizationName}</strong> como administrador
                </span>
                <Button asChild size="sm" variant="outline">
                    <Link to="/admin"><ArrowLeft className="mr-2 h-4 w-4" />Volver al portal</Link>
                </Button>
            </div>
            <div className="flex-1">
                <DashboardDataProvider>
                    <DashboardLayout />
                </DashboardDataProvider>
            </div>
        </div>
    );
};

export default AdminOrgDashboardView;
