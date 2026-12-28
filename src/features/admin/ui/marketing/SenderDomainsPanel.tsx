import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import {
    createSenderDomain,
    listSenderDomains,
    overrideSenderDomainVerification,
    provisionSenderDns,
    refreshSenderDomainStatus,
    type SenderDomainRow,
} from "@/infrastructure/supabase/MarketingClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";

// Migrado 2026-10-07 (Resend -> Amazon SES, ver docs/email/MIGRACION_RESEND_A_SES.md):
// ya no existe ninguna API de dominios ni de DNS que consultar — el alta de un
// dominio de remitente nuevo se verifica A MANO en la consola de AWS SES
// (procedimiento completo en ese doc) antes de registrarlo aquí. Este panel
// antes mostraba una tabla de registros DNS devueltos por Resend y un botón
// para crearlos solos en Cloudflare; ambos se quitaron porque el backend ya
// no devuelve esos datos (create_sender_domain/provision_sender_dns solo
// prueban el remitente por SMTP contra SES, ver marketing-api/index.ts).

const PROVIDER_STATUS_LABEL: Record<SenderDomainRow["provider_status"], string> = {
    unchecked: "Sin comprobar",
    pending_dns: "Pendiente de verificar en AWS",
    verified: "Verificado",
    failed: "No verificado",
};
const PROVIDER_STATUS_VARIANT: Record<SenderDomainRow["provider_status"], "default" | "secondary" | "destructive" | "outline"> = {
    unchecked: "outline",
    pending_dns: "secondary",
    verified: "default",
    failed: "destructive",
};

const CreateSenderDialog = ({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void }) => {
    const [fromAddress, setFromAddress] = useState("");
    const [displayName, setDisplayName] = useState("");

    const mutation = useMutation({
        mutationFn: () => createSenderDomain(fromAddress.trim().toLowerCase(), displayName.trim()),
        onSuccess: (r) => {
            if (r.providerStatus === "verified") {
                toast.success("Remitente listo — el dominio ya estaba verificado en Amazon SES, no hizo falta nada más.");
            } else {
                toast.warning(
                    "Remitente creado como \"Pendiente\". El dominio de este correo todavía no está verificado en Amazon SES — verifícalo a mano en la consola de AWS (ver docs/email/MIGRACION_RESEND_A_SES.md) y después usa \"Comprobar\" en esta lista.",
                );
            }
            onOpenChange(false);
            setFromAddress("");
            setDisplayName("");
            onCreated();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear el remitente."),
    });

    const close = () => { onOpenChange(false); setFromAddress(""); setDisplayName(""); };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) { if (!next) close(); else onOpenChange(next); } }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Nuevo remitente</DialogTitle>
                    <DialogDescription>
                        Si el dominio de este correo ya está verificado en Amazon SES, queda listo al instante. Si es nuevo, primero verifícalo a mano en la consola de AWS SES (procedimiento en docs/email/MIGRACION_RESEND_A_SES.md) — este remitente queda "Pendiente" hasta entonces.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label htmlFor="sender-address">Correo remitente</Label>
                        <Input id="sender-address" type="email" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} placeholder="marketing@simplialeads.com" disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="sender-display">Nombre visible</Label>
                        <Input id="sender-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="SimpliaLeads" disabled={mutation.isPending} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={close}>Cancelar</Button>
                    <Button disabled={!fromAddress.trim() || !displayName.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Crear
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const SenderDomainsPanel = () => {
    const { internalRoles } = useAuth();
    const canOverride = hasInternalCapability(internalRoles, "approve_critical_action");
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "sender-domains"];
    const query = useQuery({ queryKey, queryFn: listSenderDomains });
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const [createOpen, setCreateOpen] = useState(false);
    const [awaitingProvisionStepUp, setAwaitingProvisionStepUp] = useState<SenderDomainRow | null>(null);
    const [awaitingOverrideStepUp, setAwaitingOverrideStepUp] = useState<{ sender: SenderDomainRow; nextValue: boolean } | null>(null);

    const refreshMutation = useMutation({
        mutationFn: (senderDomainId: string) => refreshSenderDomainStatus(senderDomainId),
        onSuccess: (r) => { toast.success(r.isVerified ? "Verificado — ya se puede usar para enviar." : "Todavía no está verificado en Amazon SES."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo comprobar el estado."),
    });

    const provisionMutation = useMutation({
        mutationFn: ({ senderDomainId, challengeId }: { senderDomainId: string; challengeId: string }) => provisionSenderDns(senderDomainId, challengeId),
        onSuccess: (r) => {
            toast.success(r.isVerified ? "Confirmado — el remitente quedó verificado en Amazon SES." : "Se volvió a comprobar, pero sigue sin estar verificado en AWS. Revisa el alta manual del dominio en la consola de SES.");
            refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo volver a comprobar el remitente."),
    });

    const overrideMutation = useMutation({
        mutationFn: ({ senderDomainId, isVerified, challengeId }: { senderDomainId: string; isVerified: boolean; challengeId: string }) => overrideSenderDomainVerification(senderDomainId, isVerified, challengeId),
        onSuccess: () => { toast.success("Estado forzado manualmente — recuerda que esto NO comprueba nada en Amazon SES."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo forzar el estado."),
    });

    return (
        <div className="space-y-4">
            <Card>
                <CardContent className="space-y-1 pt-6 text-sm text-muted-foreground">
                    <p>
                        Un remitente en un dominio que Simplia ya usa para enviar correo queda <strong>listo al instante</strong>, sin ningún paso más.
                        Un dominio nuevo primero debe verificarse <strong>a mano en la consola de Amazon SES</strong> (DKIM + MAIL FROM, y agregarlo a la política IAM del usuario SMTP — procedimiento completo en <code>docs/email/MIGRACION_RESEND_A_SES.md</code>); hasta entonces el remitente queda "Pendiente de verificar en AWS" y el botón <strong>&quot;Comprobar&quot;</strong> vuelve a probarlo cuando ya esté listo.
                    </p>
                </CardContent>
            </Card>
            <div className="flex justify-end">
                <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Nuevo remitente</Button>
            </div>
            <Card>
                <CardContent className="overflow-x-auto pt-6">
                    {query.isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando...</div>
                    ) : (query.data?.length ?? 0) === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            Todavía no hay remitentes. Crea el primero para poder mandar una plantilla — sin un remitente listo, ninguna campaña puede enviarse.
                        </p>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Correo</TableHead>
                                    <TableHead>Nombre visible</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Última comprobación</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {query.data?.map((sender) => (
                                    <TableRow key={sender.id}>
                                        <TableCell className="font-mono text-xs">{sender.from_address}</TableCell>
                                        <TableCell>{sender.display_name}</TableCell>
                                        <TableCell><Badge variant={PROVIDER_STATUS_VARIANT[sender.provider_status]}>{PROVIDER_STATUS_LABEL[sender.provider_status]}</Badge></TableCell>
                                        <TableCell className="text-xs text-muted-foreground">{sender.last_checked_at ? new Date(sender.last_checked_at).toLocaleString("es-EC") : "Nunca"}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-1">
                                                {sender.provider_status !== "verified" && (
                                                    <Button size="sm" variant="outline" disabled={refreshMutation.isPending} onClick={() => refreshMutation.mutate(sender.id)}>
                                                        <RefreshCw className="mr-1 h-3.5 w-3.5" />Comprobar
                                                    </Button>
                                                )}
                                                {sender.provider_status === "pending_dns" && (
                                                    <Button size="sm" onClick={() => setAwaitingProvisionStepUp(sender)}>
                                                        <ShieldAlert className="mr-1 h-3.5 w-3.5" />Confirmar alta manual en AWS
                                                    </Button>
                                                )}
                                                {sender.provider_status === "verified" && <CheckCircle2 className="h-4 w-4 self-center text-emerald-600" />}
                                                {canOverride && (
                                                    <Button
                                                        size="sm" variant="ghost" className="text-muted-foreground"
                                                        title="Forzar manualmente (anulación de emergencia, no comprueba nada)"
                                                        onClick={() => setAwaitingOverrideStepUp({ sender, nextValue: !sender.is_verified })}
                                                    >
                                                        <ShieldAlert className="mr-1 h-3.5 w-3.5" />{sender.is_verified ? "Forzar no verificado" : "Forzar verificado"}
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>

            <CreateSenderDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={refresh} />

            {awaitingProvisionStepUp && (
                <StepUpDialog
                    open={Boolean(awaitingProvisionStepUp)}
                    onOpenChange={(open) => { if (!open) setAwaitingProvisionStepUp(null); }}
                    title="Confirmar alta manual en AWS SES"
                    description={`Ingresa tu código 2FA para volver a comprobar ${awaitingProvisionStepUp.from_address} contra Amazon SES, después de verificar su dominio a mano en la consola de AWS.`}
                    target={{ actionType: "provision_sender_dns", resourceType: "mkt_sender_domain", resourceId: awaitingProvisionStepUp.id, payload: {} }}
                    onVerified={(challengeId) => { provisionMutation.mutate({ senderDomainId: awaitingProvisionStepUp.id, challengeId }); setAwaitingProvisionStepUp(null); }}
                />
            )}
            {awaitingOverrideStepUp && (
                <StepUpDialog
                    open={Boolean(awaitingOverrideStepUp)}
                    onOpenChange={(open) => { if (!open) setAwaitingOverrideStepUp(null); }}
                    title="Confirmar anulación manual"
                    description="Esto NO comprueba nada contra Amazon SES — es solo para una emergencia. Ingresa tu código 2FA."
                    target={{ actionType: "override_sender_domain_verification", resourceType: "mkt_sender_domain", resourceId: awaitingOverrideStepUp.sender.id, payload: { isVerified: awaitingOverrideStepUp.nextValue } }}
                    onVerified={(challengeId) => { overrideMutation.mutate({ senderDomainId: awaitingOverrideStepUp.sender.id, isVerified: awaitingOverrideStepUp.nextValue, challengeId }); setAwaitingOverrideStepUp(null); }}
                />
            )}
        </div>
    );
};

export default SenderDomainsPanel;
