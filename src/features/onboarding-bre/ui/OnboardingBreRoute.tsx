import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { onboardingProjectPath } from "@/shared/navigation/routes";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { AppShell } from "@/features/onboarding-bre/ui/AppShell";
import { ProjectList } from "@/features/onboarding-bre/ui/ProjectList";
import { ProjectWizard } from "@/features/onboarding-bre/ui/ProjectWizard";

// Un negocio = un proyecto de onboarding, por ahora: la base de datos ya
// soporta varios proyectos por organización (bre.projects.organization_id),
// pero esa gestión multi-proyecto solo se expone hoy a platform_admin
// (Simplia gestionando varios negocios). Para el resto de roles, login entra
// directo al onboarding del negocio, sin lista ni formulario de creación.
export const SingleProjectRedirect = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [projectName, setProjectName] = useState("");
    const [createError, setCreateError] = useState("");
    const projectsQuery = useQuery({
        queryKey: ["onboarding-bre", "projects"],
        queryFn: () => onboardingBreApiClient.listProjects(),
    });
    const createMutation = useMutation({
        mutationFn: (name: string) => onboardingBreApiClient.createProject({ name, assignedUserIds: [] }),
        onSuccess: ({ projectId }) => navigate(onboardingProjectPath(projectId), { replace: true }),
        onError: (error) => setCreateError(toSpanishError(error.message)),
    });

    useEffect(() => {
        if (!projectsQuery.data) return;
        const [firstProject] = projectsQuery.data.projects;
        if (firstProject) {
            // Conserva `?paso=activate.openai` del gate posterior al trial.
            // Perder el query aquí hacía que ProtectedRoute devolviera otra vez
            // a la ruta sin projectId y se formara un rebote infinito.
            navigate(`${onboardingProjectPath(firstProject.id)}${location.search}${location.hash}`, { replace: true });
        }
    }, [projectsQuery.data, location.hash, location.search, navigate]);

    if (projectsQuery.error) {
        return (
            <AppShell>
                <div className="mx-auto max-w-xl py-16">
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>No se pudo iniciar el onboarding</AlertTitle>
                        <AlertDescription>{toSpanishError(projectsQuery.error?.message || "")}</AlertDescription>
                    </Alert>
                </div>
            </AppShell>
        );
    }

    if (projectsQuery.data && projectsQuery.data.projects.length === 0) {
        return (
            <AppShell>
                <div className="mx-auto max-w-md space-y-6 py-24">
                    <div>
                        <h2 className="text-2xl font-bold">Nombra tu proyecto</h2>
                        <p className="mt-1 text-muted-foreground">Este nombre identifica tu negocio dentro de la plataforma — por ejemplo, el nombre de tu empresa.</p>
                    </div>
                    {createError && (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>No se pudo crear el proyecto</AlertTitle>
                            <AlertDescription>{createError}</AlertDescription>
                        </Alert>
                    )}
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (projectName.trim()) createMutation.mutate(projectName.trim());
                        }}
                        className="space-y-4"
                    >
                        <div className="space-y-2">
                            <Label htmlFor="projectName">Nombre del proyecto o Dashboard</Label>
                            <Input
                                id="projectName"
                                value={projectName}
                                onChange={(event) => setProjectName(event.target.value)}
                                placeholder="Ej. Simplia"
                                disabled={createMutation.isPending}
                                required
                            />
                        </div>
                        <Button type="submit" disabled={!projectName.trim() || createMutation.isPending}>
                            {createMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Continuar
                        </Button>
                    </form>
                </div>
            </AppShell>
        );
    }

    return (
        <AppShell>
            <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Preparando tu onboarding...
            </div>
        </AppShell>
    );
};

export const OnboardingBreRoute = () => {
    const { projectId } = useParams();
    const { role } = useAuth();
    if (role === "operator" || role === "viewer" || role === "marketing") return (
        <AppShell>
            <div className="mx-auto max-w-xl py-16"><Alert variant="destructive"><ShieldCheck className="h-4 w-4" /><AlertTitle>Acceso restringido</AlertTitle><AlertDescription>Este rol no puede acceder a la configuración inicial.</AlertDescription></Alert></div>
        </AppShell>
    );
    if (projectId) return <ProjectWizard projectId={projectId} />;
    return role === "platform_admin" ? <ProjectList /> : <SingleProjectRedirect />;
};
