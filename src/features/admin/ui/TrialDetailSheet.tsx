import { Link } from "react-router-dom";
import { ExternalLink, LayoutDashboard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { onboardingProjectPath } from "@/shared/navigation/routes";
import type { AdminTrialRow } from "@/domain/admin/types";
import { OrganizationConnectionsSection } from "@/features/admin/ui/OrganizationConnectionsSection";
import { OrganizationDiscountSection } from "@/features/admin/ui/OrganizationDiscountSection";

interface TrialDetailSheetProps {
    row: AdminTrialRow | null;
    statusLabel: string;
    onOpenChange: (open: boolean) => void;
    onChanged: () => void;
}

/**
 * Ficha de un negocio en prueba (2026-10-27): mismas secciones que la de
 * Suscripciones para que Simplia pueda entrar y cambiar lo que haga falta. Al
 * entrar como administrador no aplican las restricciones de la prueba.
 */
export const TrialDetailSheet = ({ row, statusLabel, onOpenChange, onChanged }: TrialDetailSheetProps) => (
    <Sheet open={row !== null} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
            {row && (
                <>
                    <SheetHeader>
                        <SheetTitle>{row.organizationName}</SheetTitle>
                        <SheetDescription>
                            {row.adminEmail} · <Badge variant="secondary">{statusLabel}</Badge>
                        </SheetDescription>
                    </SheetHeader>
                    <div className="mt-6 space-y-6">
                        <section className="space-y-2">
                            <div className="grid gap-2">
                                <Button variant="outline" className="justify-start" disabled={!row.chatwootConfigured} asChild={row.chatwootConfigured}
                                    title={row.chatwootConfigured ? undefined : "Activa Chatwoot primero para poder entrar como administrador"}>
                                    {row.chatwootConfigured ? (
                                        <Link to={`/admin/organizations/${row.organizationId}/dashboard`} state={{ organizationName: row.organizationName }}>
                                            <LayoutDashboard className="mr-2 h-4 w-4" /> Entrar como administrador
                                        </Link>
                                    ) : (
                                        <span className="flex items-center"><LayoutDashboard className="mr-2 h-4 w-4" /> Entrar como administrador</span>
                                    )}
                                </Button>
                                <Button variant="outline" className="justify-start" disabled={!row.projectId} asChild={Boolean(row.projectId)}>
                                    {row.projectId ? (
                                        <Link to={onboardingProjectPath(row.projectId)}>
                                            <ExternalLink className="mr-2 h-4 w-4" /> Ver onboarding
                                        </Link>
                                    ) : (
                                        <span className="flex items-center"><ExternalLink className="mr-2 h-4 w-4" /> Ver onboarding</span>
                                    )}
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Al entrar como administrador no tienes las restricciones de la prueba; el negocio sí.
                            </p>
                        </section>
                        <Separator />
                        <OrganizationDiscountSection organizationId={row.organizationId} organizationName={row.organizationName} />
                        <Separator />
                        <OrganizationConnectionsSection organizationId={row.organizationId} organizationName={row.organizationName} onChanged={onChanged} />
                    </div>
                </>
            )}
        </SheetContent>
    </Sheet>
);

export default TrialDetailSheet;
