import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { onboardingProjectPath } from "@/shared/navigation/routes";
import { AlertCircle, Building2, ChevronRight, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { POLISHED_CARD_CLASS, IconBadge, staggerDelay, STATUS_LABELS, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { AppShell } from "@/features/onboarding-bre/ui/AppShell";
import { SingleProjectRedirect } from "@/features/onboarding-bre/ui/OnboardingBreRoute";

// Solo lectura para platform_admin: los proyectos los crea cada negocio en su
// primer login (SingleProjectRedirect); la gestión comercial vive en /admin.
export const ProjectList = () => {
    const navigate = useNavigate();
    const projectsQuery = useQuery({
        queryKey: ["onboarding-bre", "projects"],
        queryFn: () => onboardingBreApiClient.listProjects(),
    });

    return (
        <AppShell>
            <div>
                <section>
                    <div className="mb-5">
                        <h1 className="text-2xl font-bold tracking-tight">Proyectos de configuración</h1>
                        <p className="mt-1 text-muted-foreground">Todos los onboardings de los negocios. La gestión de planes, activaciones y suscripciones está en el <Link to="/admin" className="font-medium text-primary hover:underline">portal interno</Link>.</p>
                    </div>
                    {projectsQuery.isLoading ? (
                        <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando proyectos...</div>
                    ) : projectsQuery.error ? (
                        <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>No se pudieron cargar</AlertTitle><AlertDescription>{toSpanishError(projectsQuery.error.message)}</AlertDescription></Alert>
                    ) : projectsQuery.data?.projects.length ? (
                        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                            {projectsQuery.data.projects.map((project, index) => (
                                <Card key={project.id} className={`cursor-pointer ${POLISHED_CARD_CLASS}`} style={staggerDelay(index)} onClick={() => navigate(onboardingProjectPath(project.id))}>
                                    <CardHeader>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <IconBadge icon={Building2} variant="primary" />
                                                <CardTitle className="text-lg">{project.name}</CardTitle>
                                            </div>
                                            <Badge variant={project.status === "base_context_complete" ? "default" : "secondary"}>{STATUS_LABELS[project.status]}</Badge>
                                        </div>
                                        <CardDescription>Actualizado {new Date(project.updatedAt).toLocaleString()}</CardDescription>
                                    </CardHeader>
                                    <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                                        <span>{project.assignedUserIds.length} miembro(s)</span>
                                        <ChevronRight className="h-4 w-4" />
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    ) : (
                        <Card className="animate-fade-in"><CardContent className="py-10 text-center text-muted-foreground">No hay proyectos todavía: aparecerán aquí cuando los negocios se registren y comiencen su onboarding.</CardContent></Card>
                    )}
                </section>
            </div>
        </AppShell>
    );
};
