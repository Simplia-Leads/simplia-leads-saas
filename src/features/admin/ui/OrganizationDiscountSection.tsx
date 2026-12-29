import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import {
    adminSetOrganizationDiscount,
    getOrganizationDiscount,
    listDiscounts,
} from "@/infrastructure/supabase/AdminPortalClient";

interface OrganizationDiscountSectionProps {
    organizationId: string;
    organizationName: string;
}

/** Lo que se pidió, congelado al hacer clic: el step-up y el envío leen esto, nunca el formulario en vivo. */
interface FrozenRequest {
    code: string | null;
    reason: string;
}

const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric" }) : "";

/**
 * Código de descuento del negocio (2026-10-26, docs/admin/CODIGOS_DESCUENTO_INTERNOS.md).
 * Asignar o quitar pasa por maker/checker: lo aprueba otra persona en
 * Seguridad → Aprobaciones. Aplica desde el próximo cierre de periodo.
 */
export const OrganizationDiscountSection = ({ organizationId, organizationName }: OrganizationDiscountSectionProps) => {
    const queryClient = useQueryClient();
    const stateKey = ["admin", "organization-discount", organizationId];
    const stateQuery = useQuery({ queryKey: stateKey, queryFn: () => getOrganizationDiscount(organizationId) });
    const discountsQuery = useQuery({ queryKey: ["admin", "discounts"], queryFn: listDiscounts });

    const [dialogMode, setDialogMode] = useState<"assign" | "remove" | null>(null);
    const [selectedCode, setSelectedCode] = useState("");
    const [reason, setReason] = useState("");
    const [frozen, setFrozen] = useState<FrozenRequest | null>(null);

    const recurringCodes = useMemo(
        () => (discountsQuery.data ?? []).filter((row) => row.isActive && row.recurringPlanDiscountPercent > 0),
        [discountsQuery.data],
    );

    const closeDialog = () => {
        setDialogMode(null);
        setSelectedCode("");
        setReason("");
    };

    const mutation = useMutation({
        mutationFn: ({ request, stepUpChallengeId }: { request: FrozenRequest; stepUpChallengeId: string }) =>
            adminSetOrganizationDiscount(organizationId, request.code, stepUpChallengeId, request.reason),
        onSuccess: () => {
            toast.success("Solicitud enviada: queda pendiente hasta que otra persona la apruebe.");
            setFrozen(null);
            closeDialog();
            void queryClient.invalidateQueries({ queryKey: stateKey });
        },
        onError: (error) => {
            setFrozen(null);
            toast.error(error instanceof Error ? error.message : "No se pudo solicitar el cambio.");
        },
    });

    const state = stateQuery.data;
    const assigned = state?.assigned ?? null;
    const pending = state?.pending ?? null;
    const canSubmit = reason.trim().length >= 4 && (dialogMode === "remove" || Boolean(selectedCode)) && !mutation.isPending;

    return (
        <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <BadgePercent className="h-4 w-4" /> Código de descuento
            </h3>

            {stateQuery.isLoading && <p className="text-xs text-muted-foreground">Cargando...</p>}
            {stateQuery.error && (
                <p className="text-xs text-destructive">
                    {stateQuery.error instanceof Error ? stateQuery.error.message : "No se pudo cargar el código."}
                </p>
            )}

            {state && (
                <div className="space-y-2 text-sm">
                    {assigned ? (
                        <div className="rounded-md border p-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge>{assigned.code}</Badge>
                                <span className="font-medium">{assigned.percent}% {assigned.scope === "total" ? "del total (plan + extras)" : "del plan"}</span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {assigned.endsAt
                                    ? `Aplica a los periodos que empiezan antes del ${formatDate(assigned.endsAt)}.`
                                    : "Sin fecha de fin."}{" "}
                                Asignado el {formatDate(assigned.assignedAt)}.
                            </p>
                            {assigned.note && <p className="mt-1 text-xs text-muted-foreground">Motivo: {assigned.note}</p>}
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground">
                            Sin código asignado: paga el precio real de su plan.
                        </p>
                    )}

                    {pending && (
                        <p className="flex items-center gap-1 text-xs text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Pendiente de aprobación: {pending.code ? `asignar ${pending.code}` : "quitar el código"}.
                        </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={Boolean(pending)} onClick={() => setDialogMode("assign")}>
                            {assigned ? "Cambiar código" : "Asignar código"}
                        </Button>
                        {assigned && (
                            <Button size="sm" variant="ghost" disabled={Boolean(pending)} onClick={() => setDialogMode("remove")}>
                                Quitar código
                            </Button>
                        )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        El cambio aplica desde el próximo cierre de periodo; lo ya facturado no cambia. Lo aprueba otra persona en Seguridad → Aprobaciones.
                    </p>
                </div>
            )}

            <Dialog open={dialogMode !== null} onOpenChange={(open) => (!open ? closeDialog() : undefined)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{dialogMode === "remove" ? "Quitar código" : "Asignar código"}</DialogTitle>
                        <DialogDescription>
                            {dialogMode === "remove"
                                ? `${organizationName} volverá a pagar el precio real desde su próximo periodo.`
                                : `Elige el código que aplica cada mes a ${organizationName}.`}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        {dialogMode === "assign" && (
                            <div className="space-y-2">
                                <Label>Código</Label>
                                <Select value={selectedCode} onValueChange={setSelectedCode}>
                                    <SelectTrigger>
                                        <SelectValue placeholder={discountsQuery.isLoading ? "Cargando códigos..." : "Elige un código"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {recurringCodes.map((row) => (
                                            <SelectItem key={row.id} value={row.code}>
                                                {row.code} · {row.recurringPlanDiscountPercent}% · {row.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {!discountsQuery.isLoading && recurringCodes.length === 0 && (
                                    <p className="text-xs text-muted-foreground">
                                        No hay códigos activos con descuento mensual. Créalo en Finanzas → Planes → Descuentos.
                                    </p>
                                )}
                            </div>
                        )}
                        <div className="space-y-2">
                            <Label htmlFor={`discount-reason-${organizationId}`}>Motivo de la solicitud</Label>
                            <Textarea
                                id={`discount-reason-${organizationId}`}
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Ej.: negocio de prueba interno, no debe pagar."
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={mutation.isPending} onClick={closeDialog}>
                            Cancelar
                        </Button>
                        <Button
                            disabled={!canSubmit}
                            onClick={() => setFrozen({ code: dialogMode === "remove" ? null : selectedCode.toUpperCase(), reason: reason.trim() })}
                        >
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Solicitar cambio
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {frozen && !mutation.isPending && (
                <StepUpDialog
                    open
                    onOpenChange={(open) => (!open ? setFrozen(null) : undefined)}
                    title="Confirmar solicitud"
                    description="Ingresa tu código 2FA para solicitar este cambio."
                    target={{
                        actionType: "set_organization_discount",
                        resourceType: "organization",
                        resourceId: organizationId,
                        payload: { code: frozen.code },
                    }}
                    onVerified={(challengeId) => mutation.mutate({ request: frozen, stepUpChallengeId: challengeId })}
                />
            )}
        </section>
    );
};

export default OrganizationDiscountSection;
