import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Loader2, Plus, RefreshCw, ShieldAlert, Wrench } from "lucide-react";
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
    type ResendDnsRecord,
    type SenderDomainRow,
} from "@/infrastructure/supabase/MarketingClient";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";

const PROVIDER_STATUS_LABEL: Record<SenderDomainRow["provider_status"], string> = {
    unchecked: "Sin comprobar",
    pending_dns: "Faltan registros DNS",
    verified: "Verificado",
    failed: "No verificado",
};
const PROVIDER_STATUS_VARIANT: Record<SenderDomainRow["provider_status"], "default" | "secondary" | "destructive" | "outline"> = {
    unchecked: "outline",
    pending_dns: "secondary",
    verified: "default",
    failed: "destructive",
};

/**
 * Tabla de los registros DNS que Resend exige, con botón de copiar por
 * fila — el único paso manual que queda cuando el dominio no está en la
 * zona de Cloudflare que administra esta cuenta.
 */
const DnsRecordsTable = ({ records }: { records: ResendDnsRecord[] }) => {
    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            toast.success("Copiado.");
        } catch {
            toast.error("No se pudo copiar automáticamente — selecciona el texto y copia a mano.");
        }
    };
    if (!records.length) return <p className="text-sm text-muted-foreground">Resend todavía no devolvió los registros DNS para este dominio.</p>;
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Nombre</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="w-10" />
                </TableRow>
            </TableHeader>
            <TableBody>
                {records.map((record, index) => (
                    <TableRow key={`${record.type}-${record.name}-${index}`}>
                        <TableCell className="font-mono text-xs">{record.type}{record.priority !== undefined ? ` (prioridad ${record.priority})` : ""}</TableCell>
                        <TableCell className="font-mono text-xs">{record.name}</TableCell>
                        <TableCell className="max-w-[260px] truncate font-mono text-xs" title={record.value}>{record.value}</TableCell>
                        <TableCell><Badge variant={record.status === "verified" ? "default" : "outline"} className="text-[10px]">{record.status}</Badge></TableCell>
                        <TableCell>
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => copy(record.value)} title="Copiar valor">
                                <Copy className="h-3.5 w-3.5" />
                            </Button>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

const CreateSenderDialog = ({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void }) => {
    const [fromAddress, setFromAddress] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [result, setResult] = useState<{ providerStatus: SenderDomainRow["provider_status"]; dnsRecords: ResendDnsRecord[] } | null>(null);

    const mutation = useMutation({
        mutationFn: () => createSenderDomain(fromAddress.trim().toLowerCase(), displayName.trim()),
        onSuccess: (r) => {
            if (r.providerStatus === "verified") {
                toast.success("Remitente listo — el dominio ya estaba verificado en Resend, no hizo falta nada más.");
                onOpenChange(false);
                setFromAddress("");
                setDisplayName("");
                onCreated();
            } else {
                // Dominio nuevo: no se cierra el diálogo todavía — se
                // muestran los registros DNS aquí mismo para que el
                // siguiente paso (aprovisionar o copiar) sea inmediato.
                setResult({ providerStatus: r.providerStatus, dnsRecords: r.dnsRecords });
                onCreated();
            }
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear el remitente."),
    });

    const close = () => { onOpenChange(false); setFromAddress(""); setDisplayName(""); setResult(null); };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) { if (!next) close(); else onOpenChange(next); } }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Nuevo remitente</DialogTitle>
                    <DialogDescription>
                        {result
                            ? "Este dominio es nuevo en Resend. Faltan estos 3 registros en el DNS para poder enviar desde él."
                            : "Si el dominio de este correo ya se usa para enviar desde Simplia, queda listo al instante — sin tocar nada más."}
                    </DialogDescription>
                </DialogHeader>
                {!result ? (
                    <>
                        <div className="space-y-3">
                            <div className="space-y-2">
                                <Label htmlFor="sender-address">Correo remitente</Label>
                                <Input id="sender-address" type="email" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} placeholder="marketing@simpliaconsulting.com" disabled={mutation.isPending} />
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
                    </>
                ) : (
                    <>
                        <DnsRecordsTable records={result.dnsRecords} />
                        <p className="text-xs text-muted-foreground">
                            Ya está creado como "Sin comprobar". Ciérralo — desde la lista puedes pedir que se creen estos registros solos (si el dominio está en el Cloudflare de esta cuenta) o comprobar la verificación una vez los hayas puesto tú.
                        </p>
                        <DialogFooter>
                            <Button onClick={close}>Entendido</Button>
                        </DialogFooter>
                    </>
                )}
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
    const [dnsDialogSender, setDnsDialogSender] = useState<SenderDomainRow | null>(null);
    const [awaitingProvisionStepUp, setAwaitingProvisionStepUp] = useState<SenderDomainRow | null>(null);
    const [awaitingOverrideStepUp, setAwaitingOverrideStepUp] = useState<{ sender: SenderDomainRow; nextValue: boolean } | null>(null);

    const refreshMutation = useMutation({
        mutationFn: (senderDomainId: string) => refreshSenderDomainStatus(senderDomainId),
        onSuccess: (r) => { toast.success(r.isVerified ? "Verificado — ya se puede usar para enviar." : "Todavía no está verificado en Resend."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo comprobar el estado."),
    });

    const provisionMutation = useMutation({
        mutationFn: ({ senderDomainId, challengeId }: { senderDomainId: string; challengeId: string }) => provisionSenderDns(senderDomainId, challengeId),
        onSuccess: (r) => {
            const created = r.provisioned.filter((p) => p.created).length;
            const failed = r.provisioned.filter((p) => p.error).length;
            if (failed) toast.error(`${created} registro(s) creados, ${failed} fallaron — revisa el detalle en Cloudflare.`);
            else toast.success(r.isVerified ? "Registros creados y dominio verificado." : `${created} registro(s) creados. Resend puede tardar en confirmar — usa "Comprobar verificación" en unos minutos.`);
            refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudieron crear los registros DNS."),
    });

    const overrideMutation = useMutation({
        mutationFn: ({ senderDomainId, isVerified, challengeId }: { senderDomainId: string; isVerified: boolean; challengeId: string }) => overrideSenderDomainVerification(senderDomainId, isVerified, challengeId),
        onSuccess: () => { toast.success("Estado forzado manualmente — recuerda que esto NO comprueba nada en Resend."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo forzar el estado."),
    });

    return (
        <div className="space-y-4">
            <Card>
                <CardContent className="space-y-1 pt-6 text-sm text-muted-foreground">
                    <p>
                        Un remitente en un dominio que Simplia ya usa para enviar correo queda <strong>listo al instante</strong>, sin ningún paso más.
                        Un dominio nuevo pide 3 registros en su DNS — si está en el Cloudflare de esta cuenta, el botón <strong>&quot;Crear registros en Cloudflare&quot;</strong> los pone solos.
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
                                                {sender.dns_records.length > 0 && (
                                                    <Button size="sm" variant="ghost" onClick={() => setDnsDialogSender(sender)}>Ver DNS</Button>
                                                )}
                                                {sender.provider_status === "pending_dns" && (
                                                    <Button size="sm" onClick={() => setAwaitingProvisionStepUp(sender)}>
                                                        <Wrench className="mr-1 h-3.5 w-3.5" />Crear registros en Cloudflare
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

            {dnsDialogSender && (
                <Dialog open onOpenChange={(open) => { if (!open) setDnsDialogSender(null); }}>
                    <DialogContent className="sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Registros DNS — {dnsDialogSender.from_address}</DialogTitle>
                            <DialogDescription>Estos son los registros que Resend exige para verificar {dnsDialogSender.domain}.</DialogDescription>
                        </DialogHeader>
                        <DnsRecordsTable records={dnsDialogSender.dns_records} />
                        <DialogFooter><Button onClick={() => setDnsDialogSender(null)}>Cerrar</Button></DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            {awaitingProvisionStepUp && (
                <StepUpDialog
                    open={Boolean(awaitingProvisionStepUp)}
                    onOpenChange={(open) => { if (!open) setAwaitingProvisionStepUp(null); }}
                    title="Confirmar creación de registros DNS"
                    description={`Ingresa tu código 2FA para crear los 3 registros de ${awaitingProvisionStepUp.domain} en Cloudflare.`}
                    target={{ actionType: "provision_sender_dns", resourceType: "mkt_sender_domain", resourceId: awaitingProvisionStepUp.id, payload: {} }}
                    onVerified={(challengeId) => { provisionMutation.mutate({ senderDomainId: awaitingProvisionStepUp.id, challengeId }); setAwaitingProvisionStepUp(null); }}
                />
            )}
            {awaitingOverrideStepUp && (
                <StepUpDialog
                    open={Boolean(awaitingOverrideStepUp)}
                    onOpenChange={(open) => { if (!open) setAwaitingOverrideStepUp(null); }}
                    title="Confirmar anulación manual"
                    description="Esto NO comprueba nada contra Resend — es solo para una emergencia. Ingresa tu código 2FA."
                    target={{ actionType: "override_sender_domain_verification", resourceType: "mkt_sender_domain", resourceId: awaitingOverrideStepUp.sender.id, payload: { isVerified: awaitingOverrideStepUp.nextValue } }}
                    onVerified={(challengeId) => { overrideMutation.mutate({ senderDomainId: awaitingOverrideStepUp.sender.id, isVerified: awaitingOverrideStepUp.nextValue, challengeId }); setAwaitingOverrideStepUp(null); }}
                />
            )}
        </div>
    );
};

export default SenderDomainsPanel;
