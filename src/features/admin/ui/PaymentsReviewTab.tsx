import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Eye, FileText, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { AdminPaymentDetail, AdminPaymentListItem } from "@/features/payments-onboarding/model/types";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const statusLabel: Record<string, string> = {
    proof_uploaded: "Comprobante cargado",
    pending_review: "Pendiente revisión",
    requires_information: "Falta info",
    rejected: "Rechazado",
    approved: "Aprobado",
};

const statusVariant = (status: string) => {
    if (status === "pending_review" || status === "proof_uploaded") return "secondary" as const;
    if (status === "approved") return "default" as const;
    return "destructive" as const;
};

const valueText = (row: Record<string, unknown> | undefined, key: string) => String(row?.[key] ?? "");
const valueNumber = (row: Record<string, unknown> | undefined, key: string) => Number(row?.[key] ?? 0);

const PaymentReviewDialog = ({
    payment,
    detail,
    open,
    onOpenChange,
}: {
    payment: AdminPaymentListItem;
    detail: AdminPaymentDetail | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const queryClient = useQueryClient();
    const [visibleComment, setVisibleComment] = useState("");
    const [internalComment, setInternalComment] = useState("");
    const checkout = detail?.payment.checkout_intents as Record<string, unknown> | undefined;

    const mutation = useMutation({
        mutationFn: async (action: "approve" | "reject" | "info") => {
            if (action === "approve") return paymentsOnboardingClient.adminApprovePayment(payment.id, internalComment);
            if (action === "reject") return paymentsOnboardingClient.adminRejectPayment(payment.id, visibleComment, internalComment);
            return paymentsOnboardingClient.adminRequestInformation(payment.id, visibleComment, internalComment);
        },
        onSuccess: () => {
            toast.success("Pago actualizado");
            setVisibleComment("");
            setInternalComment("");
            onOpenChange(false);
            void queryClient.invalidateQueries({ queryKey: ["admin", "payments-review"] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el pago."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Revisión de pago inicial</DialogTitle>
                    <DialogDescription>
                        Valida el comprobante contra banco real antes de aprobar. La carga de comprobante no equivale a pago recibido.
                    </DialogDescription>
                </DialogHeader>

                {!detail ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin" /> Cargando detalle...
                    </div>
                ) : (
                    <div className="space-y-5">
                        <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-2">
                            <div><span className="text-muted-foreground">Negocio</span><p className="font-semibold">{valueText(checkout, "business_name")}</p></div>
                            <div><span className="text-muted-foreground">RUC</span><p className="font-semibold">{valueText(checkout, "ruc")}</p></div>
                            <div><span className="text-muted-foreground">Razón social</span><p className="font-semibold">{valueText(checkout, "razon_social")}</p></div>
                            <div><span className="text-muted-foreground">Correo</span><p className="font-semibold">{valueText(checkout, "admin_email")}</p></div>
                            <div><span className="text-muted-foreground">Plan</span><p className="font-semibold">{valueText(checkout, "plan_name_snapshot")} · {valueText(checkout, "billing_cycle")}</p></div>
                            <div><span className="text-muted-foreground">Total</span><p className="font-semibold">{money.format(valueNumber(detail.payment, "total_amount_usd"))}</p></div>
                            <div><span className="text-muted-foreground">Referencia</span><p className="font-semibold">{valueText(detail.payment, "provider_reference")}</p></div>
                            <div><span className="text-muted-foreground">Estado</span><p><Badge variant={statusVariant(valueText(detail.payment, "status"))}>{statusLabel[valueText(detail.payment, "status")] ?? valueText(detail.payment, "status")}</Badge></p></div>
                        </div>

                        <div>
                            <h3 className="mb-2 font-semibold">Comprobantes</h3>
                            {detail.proofs.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay comprobantes.</p>
                            ) : (
                                <div className="space-y-2">
                                    {detail.proofs.map((proof) => (
                                        <div key={String(proof.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                                            <div>
                                                <p className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4" /> {valueText(proof, "original_file_name")}</p>
                                                <p className="text-muted-foreground">
                                                    Monto declarado: {valueNumber(proof, "amount_declared_usd") ? money.format(valueNumber(proof, "amount_declared_usd")) : "—"} · Banco: {valueText(proof, "source_bank") || "—"} · Ref: {valueText(proof, "transfer_reference") || "—"}
                                                </p>
                                            </div>
                                            {proof.signedUrl && (
                                                <Button size="sm" variant="outline" asChild>
                                                    <a href={proof.signedUrl} target="_blank" rel="noreferrer">
                                                        <Eye className="mr-2 h-4 w-4" /> Ver archivo
                                                    </a>
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div>
                            <h3 className="mb-2 font-semibold">T&C aceptados</h3>
                            {detail.terms.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay aceptación registrada.</p>
                            ) : (
                                <div className="space-y-2">
                                    {detail.terms.map((term) => {
                                        const document = term.terms_documents as Record<string, unknown> | undefined;
                                        return (
                                            <div key={String(term.id)} className="rounded-lg border p-3 text-sm">
                                                <p className="font-medium">{valueText(document, "title")}</p>
                                                <p className="text-muted-foreground">
                                                    Versión {valueText(document, "version")} · aceptado {valueText(term, "accepted_at")}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {detail.taxDocuments.length > 0 && (
                            <div>
                                <h3 className="mb-2 font-semibold">Facturación SRI</h3>
                                <div className="space-y-2">
                                    {detail.taxDocuments.map((document) => (
                                        <div key={String(document.id)} className="rounded-lg border p-3 text-sm">
                                            <p className="font-medium">{valueText(document, "concept")}</p>
                                            <p className="text-muted-foreground">
                                                Estado {valueText(document, "status")} · Total {money.format(valueNumber(document, "total_usd"))}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="visibleComment">Comentario visible para el cliente</Label>
                                <Textarea
                                    id="visibleComment"
                                    value={visibleComment}
                                    onChange={(event) => setVisibleComment(event.target.value)}
                                    placeholder="Obligatorio si rechazas o pides información."
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="internalComment">Comentario interno</Label>
                                <Textarea
                                    id="internalComment"
                                    value={internalComment}
                                    onChange={(event) => setInternalComment(event.target.value)}
                                    placeholder="Notas de conciliación, banco, responsable, etc."
                                />
                            </div>
                        </div>
                    </div>
                )}

                <DialogFooter className="gap-2 sm:justify-between">
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cerrar
                    </Button>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" disabled={!detail || mutation.isPending} onClick={() => mutation.mutate("info")}>
                            <AlertCircle className="mr-2 h-4 w-4" /> Pedir info
                        </Button>
                        <Button variant="destructive" disabled={!detail || mutation.isPending} onClick={() => mutation.mutate("reject")}>
                            <XCircle className="mr-2 h-4 w-4" /> Rechazar
                        </Button>
                        <Button disabled={!detail || mutation.isPending} onClick={() => mutation.mutate("approve")}>
                            <CheckCircle2 className="mr-2 h-4 w-4" /> Aprobar
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const PaymentsReviewTab = () => {
    const [selected, setSelected] = useState<AdminPaymentListItem | null>(null);
    const query = useQuery({
        queryKey: ["admin", "payments-review"],
        queryFn: () => paymentsOnboardingClient.adminListPayments(),
    });
    const detailQuery = useQuery({
        queryKey: ["admin", "payments-review-detail", selected?.id],
        queryFn: () => paymentsOnboardingClient.adminGetPaymentDetail(selected?.id ?? ""),
        enabled: Boolean(selected?.id),
    });

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando pagos...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los pagos</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    const rows = query.data ?? [];

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Cola de comprobantes y pagos iniciales. Aprobar aquí habilita el registro real del cliente.
                </p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Actualizar
                </Button>
            </div>

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        No hay pagos pendientes de revisión.
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Negocio</TableHead>
                                    <TableHead>Plan</TableHead>
                                    <TableHead>Referencia</TableHead>
                                    <TableHead>Total</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acción</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell>
                                            <p className="font-medium">{row.checkout_intents?.business_name ?? "Sin nombre"}</p>
                                            <p className="text-xs text-muted-foreground">{row.checkout_intents?.admin_email}</p>
                                        </TableCell>
                                        <TableCell>{row.checkout_intents?.plan_name_snapshot ?? "—"} · {row.checkout_intents?.billing_cycle ?? "monthly"}</TableCell>
                                        <TableCell className="font-mono text-xs">{row.provider_reference}</TableCell>
                                        <TableCell>{money.format(Number(row.total_amount_usd ?? 0))}</TableCell>
                                        <TableCell>
                                            <Badge variant={statusVariant(row.status)}>{statusLabel[row.status] ?? row.status}</Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
                                                <Eye className="mr-2 h-4 w-4" /> Revisar
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {selected && (
                <PaymentReviewDialog
                    payment={selected}
                    detail={detailQuery.data ?? null}
                    open={Boolean(selected)}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                />
            )}
        </div>
    );
};
