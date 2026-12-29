import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock, CreditCard, FileText, Loader2, RefreshCw, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fileToBase64, paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { pendingCheckoutCajitaReports, runPayphoneCajitaConfirm } from "@/features/payments-onboarding/infrastructure/payphoneCajitaReturn";
import {
    CHECKOUT_CARD_REGISTER_FAILED,
    checkoutCardReturnNotice,
    checkoutCardStatusCopy,
    checkoutPayAgainPath,
    type CheckoutCardReturnNotice,
} from "@/features/payments-onboarding/model/checkoutCardReturn";
import type { CheckoutStatus } from "@/features/payments-onboarding/model/types";
import { useAuth } from "@/context/useAuth";
import { PublicAccessHeader, publicCardClass, publicContentContainerClass } from "@/shared/ui/public-access/PublicAccessShell";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const STATUS_COPY: Record<CheckoutStatus, { label: string; title: string; description: string; icon: "clock" | "check" | "x" | "alert" }> = {
    checkout_created: {
        label: "Checkout creado",
        title: "Completa el pago inicial",
        description: "Aún falta aceptar términos, generar el pago y subir comprobante.",
        icon: "clock",
    },
    terms_accepted: {
        label: "T&C aceptados",
        title: "Sube tu comprobante",
        description: "Ya aceptaste T&C; falta cargar evidencia de transferencia.",
        icon: "clock",
    },
    awaiting_payment: {
        label: "Esperando comprobante",
        title: "Sube tu comprobante",
        description: "Generamos tu referencia de pago; falta subir el comprobante.",
        icon: "clock",
    },
    proof_uploaded: {
        label: "Comprobante cargado",
        title: "Envía a revisión",
        description: "Recibimos el archivo; falta enviarlo formalmente a revisión.",
        icon: "clock",
    },
    pending_review: {
        label: "En revisión",
        title: "Tu pago está en revisión",
        description: "El equipo de Simplia validará el comprobante. Mientras no tengas usuario y contraseña, este enlace seguro es tu portal de seguimiento.",
        icon: "clock",
    },
    approved: {
        label: "Aprobado",
        title: "Pago aprobado",
        description: "Ya puedes crear tu cuenta administrativa y continuar con la configuración inicial.",
        icon: "check",
    },
    rejected: {
        label: "Rechazado",
        title: "No pudimos validar el pago",
        description: "Revisa el motivo y vuelve a subir un comprobante correcto.",
        icon: "x",
    },
    requires_information: {
        label: "Falta información",
        title: "Necesitamos información adicional",
        description: "Sube un nuevo comprobante y, si hace falta, agrega una nota para el equipo de Simplia.",
        icon: "alert",
    },
    converted: {
        label: "Cuenta creada",
        title: "Tu cuenta ya fue creada",
        description: "Inicia sesión para continuar con la plataforma.",
        icon: "check",
    },
    canceled: {
        label: "Cancelado",
        title: "Checkout cancelado",
        description: "Contacta a Simplia si necesitas reactivar el proceso.",
        icon: "x",
    },
    expired: {
        label: "Expirado",
        title: "El enlace expiró",
        description: "Contacta a Simplia para generar un nuevo proceso de pago.",
        icon: "x",
    },
};

// Cómo se ve el resultado del pago con tarjeta: el error usa el estilo de alerta destructiva del componente.
const CARD_NOTICE_TONE_CLASS: Record<CheckoutCardReturnNotice["tone"], string> = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    info: "border-[#DFDDED] bg-white",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    error: "",
};

const StatusIcon = ({ type }: { type: "clock" | "check" | "x" | "alert" }) => {
    if (type === "check") return <CheckCircle2 className="h-10 w-10 text-emerald-500" />;
    if (type === "x") return <XCircle className="h-10 w-10 text-red-500" />;
    if (type === "alert") return <AlertCircle className="h-10 w-10 text-amber-500" />;
    return <Clock className="h-10 w-10 text-primary" />;
};

const fileList = (files: FileList | null) => Array.from(files ?? []).slice(0, 3);

const CheckoutStatusPage = () => {
    const { token = "" } = useParams();
    const { user, refreshAccessState } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const queryClient = useQueryClient();
    const [proofFiles, setProofFiles] = useState<File[]>([]);
    const [comment, setComment] = useState("");
    const accessRefreshKeyRef = useRef("");

    const queryKey = ["payments-onboarding", "checkout-status", token];
    const statusQuery = useQuery({
        queryKey,
        queryFn: () => paymentsOnboardingClient.getCheckoutStatus(token),
        enabled: Boolean(token),
        refetchInterval: (query) => query.state.data?.status === "pending_review" ? 10000 : false,
    });

    useEffect(() => {
        const checkout = statusQuery.data;
        if (
            user &&
            checkout?.checkoutKind === "trial_conversion" &&
            ["pending_review", "rejected", "requires_information", "converted"].includes(checkout.status)
        ) {
            const refreshKey = `${user.id}:${checkout.id}:${checkout.status}`;
            if (accessRefreshKeyRef.current === refreshKey) return;
            accessRefreshKeyRef.current = refreshKey;
            void refreshAccessState();
        }
    }, [refreshAccessState, statusQuery.data, user]);

    // Retorno de la Cajita de PayPhone: llega a /checkout/status/:token?id=..&clientTransactionId=..
    // El Confirm se hace CLIENT-SIDE (con el token guardado en sessionStorage antes del redirect),
    // así el pago se confirma desde la IP del cliente en Ecuador y esquiva el geo-bloqueo. Luego se
    // reporta el resultado al backend, que lo registra (y lo re-verifica best-effort). Ver SL-PMO-003.
    const payphoneId = searchParams.get("id");
    const payphoneClientTx = searchParams.get("clientTransactionId");
    const confirmStartedRef = useRef(false);
    // El último retorno de tarjeta de esta pestaña y lo que respondió el servidor. El resultado queda a la vista (antes era
    // un aviso que desaparecía), y «Reintentar» repite el registro con la misma transacción (C1, C3).
    const [cardReturn, setCardReturn] = useState<{ id: string; clientTransactionId: string } | null>(null);
    const [cardNotice, setCardNotice] = useState<CheckoutCardReturnNotice | null>(null);
    const confirmMutation = useMutation({
        mutationFn: (pending: { id: string; clientTransactionId: string }) => runPayphoneCajitaConfirm({
            ...pending,
            checkoutTokenFromPath: token,
        }),
        onSuccess: (result) => {
            setCardNotice(checkoutCardReturnNotice(result.paymentStatus));
            void queryClient.invalidateQueries({ queryKey });
        },
        // La tarjeta pudo cobrarse: el retorno queda guardado en esta pestaña y la página pide no volver a pagar (C1).
        onError: () => setCardNotice(CHECKOUT_CARD_REGISTER_FAILED),
    });

    useEffect(() => {
        if (!token || confirmStartedRef.current) return;
        // Un retorno que no se pudo registrar (red, pestaña recargada) se reintenta solo al volver a esta página.
        const pending = payphoneId && payphoneClientTx
            ? { id: payphoneId, clientTransactionId: payphoneClientTx }
            : pendingCheckoutCajitaReports(token)[0] ?? null;
        if (!pending) return;
        confirmStartedRef.current = true;
        setCardReturn(pending);
        confirmMutation.mutate(pending);
        if (payphoneId || payphoneClientTx) {
            const next = new URLSearchParams(searchParams);
            next.delete("id");
            next.delete("clientTransactionId");
            setSearchParams(next, { replace: true });
        }
    }, [token, payphoneId, payphoneClientTx, confirmMutation, searchParams, setSearchParams]);

    const retryMutation = useMutation({
        mutationFn: async () => {
            if (!proofFiles.length) throw new Error("Sube al menos un comprobante.");
            let checkout = await paymentsOnboardingClient.createManualBankPayment(token);
            for (const file of proofFiles) {
                const fileBase64 = await fileToBase64(file);
                checkout = await paymentsOnboardingClient.uploadPaymentProof({
                    token,
                    fileName: file.name,
                    contentType: file.type,
                    fileBase64,
                    comment: comment.trim() || undefined,
                });
            }
            checkout = await paymentsOnboardingClient.submitPaymentForReview(token);
            return checkout;
        },
        onSuccess: () => {
            toast.success("Comprobante enviado nuevamente");
            setProofFiles([]);
            setComment("");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo reenviar el comprobante."),
    });

    if (!token) {
        return (
            <div className="public-access-theme flex min-h-screen items-center justify-center bg-[#F5F5F8] px-5">
                <Alert variant="destructive" className="max-w-lg">
                    <AlertTitle>Enlace inválido</AlertTitle>
                    <AlertDescription>
                        El enlace de estado no incluye token de checkout.
                        <Button asChild className="mt-4 w-full">
                            <Link to="/checkout/status">Solicitar enlace por correo</Link>
                        </Button>
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    if (statusQuery.isLoading) {
        return (
            <div className="public-access-theme flex min-h-screen items-center justify-center bg-[#F5F5F8]">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (statusQuery.error || !statusQuery.data) {
        return (
            <div className="public-access-theme flex min-h-screen items-center justify-center bg-[#F5F5F8] px-5">
                <Alert variant="destructive" className="max-w-lg">
                    <AlertTitle>No se pudo cargar el estado</AlertTitle>
                    <AlertDescription>
                        {statusQuery.error instanceof Error ? statusQuery.error.message : "Intenta de nuevo."}
                        <Button asChild className="mt-4 w-full">
                            <Link to="/checkout/status">Solicitar nuevo enlace</Link>
                        </Button>
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    const checkout = statusQuery.data;
    const baseCopy = STATUS_COPY[checkout.status];
    const kindCopy = checkout.checkoutKind === "trial_conversion" && checkout.status === "pending_review"
        ? {
            ...baseCopy,
            description: "Pago en revisión; tu información está protegida y no será eliminada mientras el equipo de Simplia valida el comprobante.",
        }
        : checkout.checkoutKind === "trial_conversion" && checkout.status === "converted"
            ? {
                ...baseCopy,
                label: "Plan activo",
                title: "Tu plan ya está activo",
                description: "El período pagado comenzó al aprobarse el pago. Puedes volver al dashboard.",
            }
        : baseCopy;
    // Una tarjeta en verificación o rechazada no tiene comprobante que validar: el texto lo dice (C2, C6).
    const cardCopy = checkoutCardStatusCopy({ status: checkout.status, provider: checkout.payment?.provider, checkoutKind: checkout.checkoutKind });
    const copy = cardCopy ? { ...kindCopy, ...cardCopy } : kindCopy;
    const canRetry = checkout.status === "rejected" || checkout.status === "requires_information" || checkout.status === "awaiting_payment";
    const bankAccounts = checkout.bankAccounts?.length
        ? checkout.bankAccounts
        : checkout.bankAccount
            ? [checkout.bankAccount]
            : [];

    return (
        <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
            <PublicAccessHeader>
                    <div className="flex items-center gap-4 text-sm">
                        <Link to="/checkout/status" className="font-semibold text-[#773AFB] hover:underline">Solicitar enlace</Link>
                        <Link to="/login" className="font-semibold text-[#071D4F] hover:underline">Login</Link>
                    </div>
            </PublicAccessHeader>

            <main className={`${publicContentContainerClass} grid gap-6 py-10 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-8`}>
                <div className="space-y-6">
                    {confirmMutation.isPending && (
                        <Alert>
                            <CreditCard className="h-4 w-4" />
                            <AlertTitle>Confirmando tu pago con PayPhone…</AlertTitle>
                            <AlertDescription>Estamos validando la transacción con PayPhone. Esto toma unos segundos.</AlertDescription>
                        </Alert>
                    )}
                    {!confirmMutation.isPending && cardNotice && (
                        <Alert variant={cardNotice.tone === "error" ? "destructive" : "default"} className={CARD_NOTICE_TONE_CLASS[cardNotice.tone]}>
                            <CreditCard className="h-4 w-4" />
                            <AlertTitle>{cardNotice.title}</AlertTitle>
                            <AlertDescription>
                                <p>{cardNotice.description}</p>
                                {(cardNotice.retry && cardReturn) || cardNotice.payAgain ? (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {cardNotice.retry && cardReturn && (
                                            <Button type="button" size="sm" variant="outline" onClick={() => confirmMutation.mutate(cardReturn)}>
                                                <RefreshCw className="mr-2 h-4 w-4" />
                                                Reintentar el registro del pago
                                            </Button>
                                        )}
                                        {cardNotice.payAgain && (
                                            <Button size="sm" asChild>
                                                <Link to={checkoutPayAgainPath(checkout.checkoutKind)}>Volver a pagar con tarjeta</Link>
                                            </Button>
                                        )}
                                    </div>
                                ) : null}
                            </AlertDescription>
                        </Alert>
                    )}
                    <Card className={publicCardClass}>
                        <CardContent className="flex flex-col items-center p-10 text-center">
                            <StatusIcon type={copy.icon} />
                            <Badge className="mt-4">{copy.label}</Badge>
                            <h1 className="mt-4 font-display text-3xl font-bold text-foreground">{copy.title}</h1>
                            <p className="mt-2 max-w-xl text-muted-foreground">{copy.description}</p>
                            {checkout.latestReview?.visible_comment && (
                                <Alert className="mt-6 text-left">
                                    <AlertCircle className="h-4 w-4" />
                                    <AlertTitle>Comentario de Simplia</AlertTitle>
                                    <AlertDescription>{checkout.latestReview.visible_comment}</AlertDescription>
                                </Alert>
                            )}
                            <div className="mt-7 flex flex-wrap justify-center gap-3">
                                <Button variant="outline" onClick={() => void statusQuery.refetch()} disabled={statusQuery.isFetching}>
                                    {statusQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                    Actualizar estado
                                </Button>
                                {checkout.status === "approved" && (
                                    <Button asChild>
                                        <Link to={`/register/${token}`}>Crear mi cuenta</Link>
                                    </Button>
                                )}
                                {checkout.status === "converted" && (
                                    <Button asChild>
                                        <Link to={checkout.checkoutKind === "trial_conversion" ? "/" : "/login"}>
                                            {checkout.checkoutKind === "trial_conversion" ? "Volver al dashboard" : "Iniciar sesión"}
                                        </Link>
                                    </Button>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {canRetry && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5 text-primary" /> Subir nuevo comprobante</CardTitle>
                            </CardHeader>
                            <CardContent className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-2 sm:col-span-2">
                                    <Label htmlFor="proofFiles">Comprobantes (1 a 3)</Label>
                                    <Input id="proofFiles" type="file" multiple accept="image/png,image/jpeg,application/pdf" onChange={(event) => setProofFiles(fileList(event.target.files))} required />
                                </div>
                                <div className="space-y-2 sm:col-span-2">
                                    <Label htmlFor="comment">Nota opcional</Label>
                                    <Input id="comment" value={comment} onChange={(event) => setComment(event.target.value)} />
                                </div>
                                <div className="sm:col-span-2">
                                    <Button onClick={() => retryMutation.mutate()} disabled={retryMutation.isPending}>
                                        {retryMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                        Enviar a revisión
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </div>

                <aside className="space-y-4">
                    <Card>
                        <CardHeader>
                            <CardTitle>Resumen del pago</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Negocio</span><strong className="text-right">{checkout.businessName}</strong></div>
                            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Plan</span><strong>{checkout.planName}</strong></div>
                            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Ciclo</span><strong>{checkout.billingCycle === "annual" ? "Anual" : "Mensual"}</strong></div>
                            <div className="flex justify-between gap-4"><span className="text-muted-foreground">Referencia</span><strong>{checkout.payment?.providerReference ?? "—"}</strong></div>
                            <div className="border-t pt-3">
                                <p className="text-xs uppercase tracking-wide text-muted-foreground">Total inicial</p>
                                <p className="font-display text-3xl font-extrabold text-[#773AFB]">{money.format(checkout.totalAmountUsd)}</p>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Transferencia</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            {bankAccounts.length === 0 ? (
                                <p className="text-muted-foreground">La cuenta bancaria será confirmada por Simplia.</p>
                            ) : bankAccounts.map((bank, index) => (
                                <div key={bank.id ?? `${bank.bank}-${bank.account_number}-${index}`} className="rounded-lg border border-border bg-muted/35 p-3">
                                    <div><span className="text-muted-foreground">Banco: </span>{bank.bank ?? "Por confirmar"}</div>
                                    <div><span className="text-muted-foreground">Tipo: </span>{bank.account_type ?? "Por confirmar"}</div>
                                    <div><span className="text-muted-foreground">Cuenta: </span><strong>{bank.account_number ?? "Por confirmar"}</strong></div>
                                    <div><span className="text-muted-foreground">Titular: </span>{bank.holder ?? "Simplia"}</div>
                                    {bank.holder_id && <div><span className="text-muted-foreground">RUC / ID: </span>{bank.holder_id}</div>}
                                    {bank.email && <div><span className="text-muted-foreground">Correo: </span>{bank.email}</div>}
                                    {bank.phone && <div><span className="text-muted-foreground">Celular: </span>{bank.phone}</div>}
                                    {bank.region && <div><span className="text-muted-foreground">Región: </span>{bank.region}</div>}
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Comprobantes</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {checkout.proofs.length === 0 ? (
                                <p className="text-sm text-muted-foreground">Aún no hay comprobantes cargados.</p>
                            ) : checkout.proofs.map((proof) => (
                                <div key={proof.id} className="rounded-lg border bg-white p-3 text-sm">
                                    <p className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4" /> {proof.original_file_name}</p>
                                    <p className="text-xs text-muted-foreground">Estado: {proof.status}</p>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </aside>
            </main>
        </div>
    );
};

export default CheckoutStatusPage;
