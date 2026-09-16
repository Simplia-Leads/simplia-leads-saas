import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, ExternalLink, History, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import {
    decideLeadPaymentReview,
    fetchLeadPaymentIntents,
    getLeadPaymentProofSignedUrl,
} from "@/infrastructure/supabase/LeadPaymentIntentsClient";
import {
    groupLeadPaymentIntentsBySection,
    type LeadPaymentIntentRow,
    type LeadPaymentReviewDecision,
} from "@/domain/payments/leadPaymentIntent";
import type { LeadPaymentStatus } from "@/domain/payments/leadPayments";

const INTENTS_QUERY_KEY = ["cobros", "intents"];

const STATUS_LABELS: Record<LeadPaymentStatus, string> = {
    draft: "Borrador",
    awaiting_method: "Eligiendo método",
    awaiting_payment: "Esperando pago",
    proof_submitted: "Comprobante recibido",
    under_review: "En revisión",
    partially_paid: "Pago parcial",
    paid: "Pagado",
    rejected: "Rechazado",
    expired: "Vencido",
    canceled: "Cancelado",
    refunded: "Reembolsado",
};

const formatAmount = (cents: number, currency: string) => `${currency} ${(cents / 100).toFixed(2)}`;

const formatDate = (iso: string) =>
    new Date(iso).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" });

const StatusBadge = ({ status }: { status: LeadPaymentStatus }) => {
    const variant = status === "paid" ? "default" : status === "rejected" || status === "expired" || status === "canceled" ? "destructive" : "outline";
    return <Badge variant={variant}>{STATUS_LABELS[status]}</Badge>;
};

/**
 * Pestaña "Cobros" → Por revisar / Esperando pago / Historial. Lo único con
 * acción real es "Por revisar" (`admin_decide_review`, único camino humano a
 * `paid` desde un comprobante ambiguo — RN-02, la IA nunca aprueba). Las
 * otras dos son de solo lectura: el bot ya conduce esa parte de la
 * conversación solo.
 */
export const CobrosReviewSection = () => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();
    const [reviewTarget, setReviewTarget] = useState<LeadPaymentIntentRow | null>(null);

    const intentsQuery = useQuery({
        queryKey: [...INTENTS_QUERY_KEY, organizationId],
        queryFn: () => fetchLeadPaymentIntents(organizationId as string),
        enabled: Boolean(organizationId),
        refetchInterval: 30_000,
    });

    const groups = groupLeadPaymentIntentsBySection(intentsQuery.data ?? []);

    const invalidate = () => void queryClient.invalidateQueries({ queryKey: INTENTS_QUERY_KEY });

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Cobros — actividad</CardTitle>
            </CardHeader>
            <CardContent>
                {intentsQuery.isLoading ? (
                    <p className="text-sm text-muted-foreground">Cargando…</p>
                ) : intentsQuery.isError ? (
                    <Alert variant="destructive">
                        <AlertDescription>No se pudo cargar la actividad de Cobros.</AlertDescription>
                    </Alert>
                ) : (
                    <Tabs defaultValue="por_revisar">
                        <TabsList>
                            <TabsTrigger value="por_revisar" className="gap-1.5">
                                <Clock className="h-3.5 w-3.5" /> Por revisar
                                {groups.por_revisar.length > 0 ? (
                                    <Badge variant="destructive" className="ml-1 px-1.5">{groups.por_revisar.length}</Badge>
                                ) : null}
                            </TabsTrigger>
                            <TabsTrigger value="esperando_pago">Esperando pago ({groups.esperando_pago.length})</TabsTrigger>
                            <TabsTrigger value="historial" className="gap-1.5">
                                <History className="h-3.5 w-3.5" /> Historial
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="por_revisar" className="mt-4">
                            {groups.por_revisar.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay comprobantes pendientes de revisión.</p>
                            ) : (
                                <IntentTable
                                    intents={groups.por_revisar}
                                    onReview={(intent) => setReviewTarget(intent)}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="esperando_pago" className="mt-4">
                            {groups.esperando_pago.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay cobros esperando pago ahora mismo.</p>
                            ) : (
                                <IntentTable intents={groups.esperando_pago} />
                            )}
                        </TabsContent>

                        <TabsContent value="historial" className="mt-4">
                            {groups.historial.length === 0 ? (
                                <p className="text-sm text-muted-foreground">Todavía no hay cobros cerrados.</p>
                            ) : (
                                <IntentTable intents={groups.historial} />
                            )}
                        </TabsContent>
                    </Tabs>
                )}
            </CardContent>

            {reviewTarget ? (
                <ReviewDialog
                    intent={reviewTarget}
                    onClose={() => setReviewTarget(null)}
                    onDecided={() => {
                        setReviewTarget(null);
                        invalidate();
                    }}
                />
            ) : null}
        </Card>
    );
};

const IntentTable = ({
    intents,
    onReview,
}: {
    intents: LeadPaymentIntentRow[];
    onReview?: (intent: LeadPaymentIntentRow) => void;
}) => (
    <div className="overflow-x-auto">
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Referencia</TableHead>
                    <TableHead>Monto</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Actualizado</TableHead>
                    {onReview ? <TableHead className="text-right">Acción</TableHead> : null}
                </TableRow>
            </TableHeader>
            <TableBody>
                {intents.map((intent) => (
                    <TableRow key={intent.id}>
                        <TableCell className="font-mono text-xs">{intent.shortReference}</TableCell>
                        <TableCell>
                            {formatAmount(intent.amountConfirmedCents ?? intent.amountExpectedCents, intent.currency)}
                        </TableCell>
                        <TableCell><StatusBadge status={intent.status} /></TableCell>
                        <TableCell className="text-sm text-muted-foreground">{intent.provider ?? "—"}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{formatDate(intent.updatedAt)}</TableCell>
                        {onReview ? (
                            <TableCell className="text-right">
                                <Button size="sm" variant="outline" onClick={() => onReview(intent)}>Revisar</Button>
                            </TableCell>
                        ) : null}
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    </div>
);

const ReviewDialog = ({
    intent,
    onClose,
    onDecided,
}: {
    intent: LeadPaymentIntentRow;
    onClose: () => void;
    onDecided: () => void;
}) => {
    const [note, setNote] = useState("");
    const [amountConfirmed, setAmountConfirmed] = useState(String((intent.amountConfirmedCents ?? intent.amountExpectedCents) / 100));
    const [deciding, setDeciding] = useState<LeadPaymentReviewDecision | null>(null);
    const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
    const [loadingProof, setLoadingProof] = useState<string | null>(null);

    const latestProof = intent.proofs[0] ?? null;

    const openProof = async (proofId: string) => {
        if (proofUrls[proofId]) {
            window.open(proofUrls[proofId], "_blank", "noopener,noreferrer");
            return;
        }
        setLoadingProof(proofId);
        try {
            const url = await getLeadPaymentProofSignedUrl(proofId);
            setProofUrls((prev) => ({ ...prev, [proofId]: url }));
            window.open(url, "_blank", "noopener,noreferrer");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo abrir el comprobante.");
        } finally {
            setLoadingProof(null);
        }
    };

    const decide = async (decision: LeadPaymentReviewDecision) => {
        if (decision === "rejected" && !note.trim()) {
            toast.error("Explica por qué se rechaza — el lead va a leer este motivo.");
            return;
        }
        setDeciding(decision);
        try {
            await decideLeadPaymentReview({
                leadPaymentIntentId: intent.id,
                decision,
                note: note.trim() || undefined,
                amountConfirmedCents: decision === "rejected" ? undefined : Math.round(Number(amountConfirmed) * 100),
            });
            toast.success(
                decision === "paid" ? "Pago aprobado — el bot ya avisó al cliente." :
                decision === "partially_paid" ? "Marcado como pago parcial." :
                "Comprobante rechazado — el bot ya avisó al cliente.",
            );
            onDecided();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo registrar la decisión.");
        } finally {
            setDeciding(null);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Revisar comprobante — {intent.shortReference}</DialogTitle>
                    <DialogDescription>
                        Monto esperado: {formatAmount(intent.amountExpectedCents, intent.currency)}. Solo un humano puede aprobar un comprobante ambiguo — nunca la IA.
                    </DialogDescription>
                </DialogHeader>

                {latestProof ? (
                    <div className="space-y-2 rounded-lg border p-3 text-sm">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-2"
                            disabled={loadingProof === latestProof.id}
                            onClick={() => void openProof(latestProof.id)}
                        >
                            {loadingProof === latestProof.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                            Ver comprobante
                        </Button>
                        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                            <span>Monto detectado: {latestProof.extractedAmountCents != null ? formatAmount(latestProof.extractedAmountCents, latestProof.extractedCurrency ?? intent.currency) : "—"}</span>
                            <span>Nº documento: {latestProof.extractedDocumentNumber ?? "—"}</span>
                            <span className="flex items-center gap-1">{latestProof.checkAmountMatches ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />} Monto coincide</span>
                            <span className="flex items-center gap-1">{latestProof.checkAccountIsOurs ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />} Cuenta nuestra</span>
                            <span className="flex items-center gap-1">{latestProof.checkDocumentNumberUnused ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />} Nº sin usar</span>
                            <span className="flex items-center gap-1">{latestProof.checkCurrencyMatches ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />} Moneda coincide</span>
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">Este cobro todavía no tiene un comprobante adjunto.</p>
                )}

                <div className="grid gap-2">
                    <Label htmlFor="cobros-confirmed-amount">Monto a confirmar</Label>
                    <Input
                        id="cobros-confirmed-amount"
                        type="number"
                        step="0.01"
                        min="0"
                        value={amountConfirmed}
                        onChange={(event) => setAmountConfirmed(event.target.value)}
                        disabled={Boolean(deciding)}
                    />
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="cobros-review-note">Nota (obligatoria si rechazas)</Label>
                    <Textarea
                        id="cobros-review-note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="El lead verá este texto si rechazas el comprobante."
                        disabled={Boolean(deciding)}
                    />
                </div>

                <DialogFooter className="gap-2 sm:justify-between">
                    <Button type="button" variant="destructive" disabled={Boolean(deciding)} onClick={() => void decide("rejected")}>
                        {deciding === "rejected" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Rechazar
                    </Button>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" disabled={Boolean(deciding)} onClick={() => void decide("partially_paid")}>
                            {deciding === "partially_paid" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Pago parcial
                        </Button>
                        <Button type="button" disabled={Boolean(deciding)} onClick={() => void decide("paid")}>
                            {deciding === "paid" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Aprobar pago
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
