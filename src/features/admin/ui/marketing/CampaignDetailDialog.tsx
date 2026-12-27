import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import {
    cancelCampaign,
    decideMarketingApprovalRequest,
    getCampaignDetail,
    previewSegment,
    requestCampaignSend,
    sendTestCampaign,
    type CampaignStatus,
} from "@/infrastructure/supabase/MarketingClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";

const STATUS_LABELS: Record<CampaignStatus, string> = {
    draft: "Borrador", pending_approval: "Pendiente de aprobación", approved: "Aprobada",
    scheduled: "Programada", sending: "Enviando", sent: "Enviada", paused: "Pausada", canceled: "Cancelada", failed: "Falló",
};
const STATUS_VARIANT: Record<CampaignStatus, "default" | "secondary" | "destructive" | "outline"> = {
    draft: "outline", pending_approval: "secondary", approved: "secondary", scheduled: "secondary",
    sending: "default", sent: "default", paused: "outline", canceled: "outline", failed: "destructive",
};
const MESSAGE_STATUS_LABELS: Record<string, string> = { queued: "En cola", sent: "Enviado", delivered: "Entregado", bounced: "Rebotado", failed: "Falló", suppressed: "Suprimido" };

export const CampaignDetailDialog = ({ campaignId, onOpenChange }: { campaignId: string; onOpenChange: (open: boolean) => void }) => {
    const { internalRoles } = useAuth();
    const canApprove = hasInternalCapability(internalRoles, "approve_marketing_campaign");
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "campaign", campaignId];
    const query = useQuery({ queryKey, queryFn: () => getCampaignDetail(campaignId) });
    const refresh = () => queryClient.invalidateQueries({ queryKey: ["marketing"] });

    // Cuánto va a costar el envío ANTES de solicitarlo — antes solo se
    // sabía después de pulsar "Solicitar envío" (el resultado llegaba en el
    // toast de la mutación). Se recalcula si la audiencia del segmento
    // cambió desde que se creó la campaña.
    const segmentRules = query.data?.campaign.mkt_segments?.rules;
    const massPreviewQuery = useQuery({
        queryKey: ["marketing", "campaign", campaignId, "mass-preview", segmentRules],
        queryFn: () => previewSegment(segmentRules as NonNullable<typeof segmentRules>),
        enabled: query.data?.campaign.status === "draft" && Boolean(segmentRules),
    });

    const [testEmail, setTestEmail] = useState("");
    const [reason, setReason] = useState("");
    const [scheduledAt, setScheduledAt] = useState("");
    const [awaitingSendStepUp, setAwaitingSendStepUp] = useState(false);
    const [pendingDecision, setPendingDecision] = useState<"approved" | "rejected" | null>(null);

    const testMutation = useMutation({
        mutationFn: () => sendTestCampaign(campaignId, testEmail.trim()),
        onSuccess: () => { toast.success("Correo de prueba enviado."); setTestEmail(""); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la prueba."),
    });

    const sendMutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => requestCampaignSend(campaignId, stepUpChallengeId, reason.trim(), scheduledAt || null),
        onSuccess: (result) => {
            if (result.pending) toast.success(`Campaña masiva (${result.recipients} destinatarios) — pendiente de aprobación de otra persona.`);
            else if (result.scheduled) toast.success("Campaña programada.");
            else toast.success(`Campaña enviada — ${result.sent} de ${result.recipients} mensajes.`);
            refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar el envío."),
    });

    const cancelMutation = useMutation({
        mutationFn: () => cancelCampaign(campaignId),
        onSuccess: () => { toast.success("Campaña cancelada."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cancelar."),
    });

    const decideMutation = useMutation({
        mutationFn: ({ decision, stepUpChallengeId }: { decision: "approved" | "rejected"; stepUpChallengeId: string }) =>
            decideMarketingApprovalRequest((query.data?.campaign.approval_request_id as string), decision, stepUpChallengeId),
        onSuccess: (_, variables) => {
            toast.success(variables.decision === "approved" ? "Campaña aprobada — se envió de inmediato." : "Solicitud rechazada.");
            refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo decidir la solicitud."),
    });

    const campaign = query.data?.campaign;
    const status = campaign?.status;
    const canRequestSend = status === "draft";
    const canCancel = status === "scheduled" || status === "pending_approval";

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{campaign?.name ?? "Campaña"}</DialogTitle>
                    <DialogDescription>
                        Plantilla: {campaign?.mkt_email_templates?.name} · Segmento: {campaign?.mkt_segments?.name}
                    </DialogDescription>
                </DialogHeader>

                {query.isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando...</div>
                ) : campaign ? (
                    <div className="space-y-5">
                        <div className="flex items-center gap-2">
                            <Badge variant={STATUS_VARIANT[status as CampaignStatus]}>{STATUS_LABELS[status as CampaignStatus]}</Badge>
                            {campaign.is_mass && <Badge variant="outline">Masiva</Badge>}
                            {campaign.scheduled_at && <span className="text-xs text-muted-foreground">Programada: {new Date(campaign.scheduled_at).toLocaleString("es-EC")}</span>}
                        </div>

                        {Object.keys(query.data.eventSummary).length > 0 && (
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                                {Object.entries(query.data.eventSummary).map(([type, count]) => (
                                    <div key={type} className="rounded-lg border p-2 text-center">
                                        <p className="text-lg font-semibold">{count}</p>
                                        <p className="text-[10px] uppercase text-muted-foreground">{type}</p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {status === "draft" && (
                            <div className="space-y-2 rounded-lg border p-3">
                                <Label htmlFor="test-email">Enviar prueba a</Label>
                                <div className="flex gap-2">
                                    <Input id="test-email" type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="tu@correo.com" disabled={testMutation.isPending} />
                                    <Button variant="outline" disabled={!testEmail.trim() || testMutation.isPending} onClick={() => testMutation.mutate()}>
                                        {testMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Probar"}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {canRequestSend && (
                            <div className="space-y-2 rounded-lg border p-3">
                                {massPreviewQuery.data && (
                                    <p className={`rounded-md p-2 text-xs ${massPreviewQuery.data.isMass ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "bg-muted text-muted-foreground"}`}>
                                        {massPreviewQuery.data.count} destinatario(s) activo(s) hoy.{" "}
                                        {massPreviewQuery.data.isMass
                                            ? "Esto se considera una campaña MASIVA (≥5.000 destinatarios o ≥50% de la base activa) — necesitará aprobación de OTRA persona antes de enviarse."
                                            : "No se considera masiva — se enviaría de inmediato al confirmar."}
                                    </p>
                                )}
                                <Label htmlFor="send-reason">Motivo del envío</Label>
                                <Textarea id="send-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Por qué se envía esta campaña (obligatorio si resulta masiva)" disabled={sendMutation.isPending} />
                                <Label htmlFor="send-schedule">Programar para (opcional, vacío = ahora)</Label>
                                <Input id="send-schedule" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} disabled={sendMutation.isPending} />
                                <Button className="w-full" disabled={sendMutation.isPending} onClick={() => setAwaitingSendStepUp(true)}>
                                    {sendMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                    Solicitar envío
                                </Button>
                            </div>
                        )}

                        {status === "pending_approval" && canApprove && campaign.approval_request_id && (
                            <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                                <p className="flex-1 text-sm text-amber-900">Esta campaña es masiva y espera tu aprobación (no puedes aprobar tu propia solicitud).</p>
                                <Button size="sm" variant="destructive" onClick={() => setPendingDecision("rejected")}><XCircle className="mr-1 h-3.5 w-3.5" />Rechazar</Button>
                                <Button size="sm" onClick={() => setPendingDecision("approved")}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Aprobar</Button>
                            </div>
                        )}

                        {canCancel && (
                            <Button variant="outline" className="w-full text-destructive" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate()}>
                                Cancelar campaña
                            </Button>
                        )}

                        {query.data.messages.length > 0 && (
                            <div>
                                <p className="mb-2 text-sm font-medium">Mensajes ({query.data.messages.length})</p>
                                <Table>
                                    <TableHeader>
                                        <TableRow><TableHead>Correo</TableHead><TableHead>Estado</TableHead><TableHead>Error</TableHead></TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {query.data.messages.slice(0, 50).map((message) => (
                                            <TableRow key={message.id}>
                                                <TableCell className="text-sm">{message.mkt_contacts?.email ?? "—"}</TableCell>
                                                <TableCell><Badge variant="outline" className="text-[10px]">{MESSAGE_STATUS_LABELS[message.status] ?? message.status}</Badge></TableCell>
                                                <TableCell className="text-xs text-destructive">{message.error_message || ""}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </div>
                ) : null}

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
                </DialogFooter>
            </DialogContent>

            {awaitingSendStepUp && (
                <StepUpDialog
                    open={awaitingSendStepUp}
                    onOpenChange={setAwaitingSendStepUp}
                    title="Confirmar solicitud de envío"
                    description="Ingresa tu código 2FA para solicitar este envío."
                    target={{ actionType: "request_campaign_send", resourceType: "mkt_campaign", resourceId: campaignId, payload: { scheduledAt: scheduledAt || null } }}
                    onVerified={(challengeId) => { sendMutation.mutate(challengeId); setAwaitingSendStepUp(false); }}
                />
            )}
            {pendingDecision && campaign?.approval_request_id && (
                <StepUpDialog
                    open={Boolean(pendingDecision)}
                    onOpenChange={(open) => { if (!open) setPendingDecision(null); }}
                    title={pendingDecision === "approved" ? "Confirmar aprobación" : "Confirmar rechazo"}
                    description="Ingresa tu código 2FA para registrar tu decisión."
                    target={{ actionType: "decide_approval_request", resourceType: "approval_request", resourceId: campaign.approval_request_id, payload: { decision: pendingDecision } }}
                    onVerified={(challengeId) => { decideMutation.mutate({ decision: pendingDecision, stepUpChallengeId: challengeId }); setPendingDecision(null); }}
                />
            )}
        </Dialog>
    );
};

export default CampaignDetailDialog;
