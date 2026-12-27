import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
    Building2,
    CheckCircle2,
    Clock,
    CreditCard,
    ExternalLink,
    Globe,
    Landmark,
    Link2,
    Loader2,
    Mail,
    MapPin,
    MessageCircle,
    Paperclip,
    RefreshCw,
    Target,
    Users,
    XCircle,
    type LucideIcon,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { PartnerReferral, PartnerRewardDecision } from "@/features/partners/model/types";
import { PARTNER_REWARD_STATUS_LABELS, partnerRewardStatusVariant } from "@/features/admin/model/statusLabels";

interface PartnerReferralDialogProps {
    referral: PartnerReferral;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/** Payload EXACTO que se hashea para el step-up y se envía al aprobar — se
 * congela una sola vez, al pulsar un botón de decisión, y ni el step-up ni
 * el envío final lo vuelven a calcular. Necesario porque los campos (Monto/
 * Nota) siguen editables mientras el diálogo de 2FA está abierto (igual que
 * en PaymentReviewDialog.tsx): si cada lado recalculaba el payload por su
 * cuenta a partir del estado "vivo", cualquier pulsación de tecla entre
 * abrir el 2FA y terminarlo producía un hash distinto y el backend rechazaba
 * la solicitud con "los datos de la acción cambiaron" — bug real, visto en
 * producción 2026-09-15. */
interface FrozenRewardDecision {
    rewardStatus: PartnerRewardDecision;
    rewardAmountUsd: number | null;
    decisionNote: string | null;
    rewardProofPath: string | null;
}

const dateFormatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium" });

// Mismos límites que el backend (partners-api/index.ts::PROOF_ALLOWED_CONTENT_TYPES/
// PROOF_MAX_BYTES) — mostrados aquí para que el admin sepa la restricción
// ANTES de intentar subir, en vez de enterarse recién con el error del
// servidor. `MAX_PROOF_DIMENSION_PX` no existe en el backend: es puramente
// del cliente, para achicar fotos de celular (con frecuencia >10 MB y miles
// de píxeles de lado) antes de que salgan del navegador — pedido explícito
// del usuario ("que gaurde con lo menos recursos").
const PROOF_ALLOWED_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "application/pdf"]);
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const MAX_PROOF_DIMENSION_PX = 1600;
const PROOF_RESTRICTIONS_LABEL = "PNG, JPG o PDF · máximo 5 MB. Las fotos se comprimen automáticamente antes de subir.";

/**
 * Achica una imagen (nunca un PDF) al lado más largo de `MAX_PROOF_DIMENSION_PX`
 * y la reencoda como JPEG de calidad decreciente hasta caber en
 * `PROOF_MAX_BYTES` — evita que una foto de celular sin comprimir (10+ MB,
 * 4000+ px de lado) llegue a saturar la subida o el visor de "Ver
 * comprobante" más tarde. Si algo falla o el archivo ya cumple ambos
 * límites, devuelve el archivo original sin tocar.
 */
const compressProofImageIfNeeded = async (file: File): Promise<File> => {
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return file;
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, MAX_PROOF_DIMENSION_PX / Math.max(bitmap.width, bitmap.height));
        if (scale >= 1 && file.size <= PROOF_MAX_BYTES) return file;

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return file;
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        // Baja calidad en pasos hasta caber en el límite — nunca sube
        // resolución ni reintenta con un canvas más grande.
        for (const quality of [0.82, 0.7, 0.55, 0.4]) {
            const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
            if (blob && blob.size <= PROOF_MAX_BYTES) {
                return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
            }
        }
        return file;
    } catch {
        return file;
    }
};

/** Una fila de la ficha del partner: icono + etiqueta + valor, con "—" cuando
 * el dato no se recogió. Componente puramente presentacional, local a este
 * archivo — no hay otro lugar del módulo que necesite este layout. */
const InfoRow = ({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string | null }) => (
    <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="break-words text-sm font-medium text-foreground">{value?.trim() || "—"}</p>
        </div>
    </div>
);

/**
 * Decisión de recompensa de un referido (va a pagarse / ya se pagó /
 * rechazado) — mueve dinero real hacia un tercero externo, así que pasa por
 * maker/checker (step-up + un SEGUNDO admin debe aprobar desde /admin →
 * Seguridad → Aprobaciones), mismo patrón que PaymentReviewDialog.tsx.
 */
export const PartnerReferralDialog = ({ referral: initialReferral, open, onOpenChange, onSaved }: PartnerReferralDialogProps) => {
    // Estado local para poder reflejar de inmediato el resultado de
    // "Actualizar datos del partner" sin depender de que el padre vuelva a
    // renderizar este diálogo con una fila nueva — cada apertura del diálogo
    // es un montaje nuevo (PartnersTab sólo lo renderiza cuando hay
    // selección), así que no hay riesgo de arrastrar estado de un referido
    // distinto entre aperturas.
    const [referral, setReferral] = useState(initialReferral);
    const [rewardAmountText, setRewardAmountText] = useState(referral.rewardAmountUsd?.toString() ?? "");
    const [decisionNote, setDecisionNote] = useState(referral.decisionNote ?? "");
    const [reason, setReason] = useState("");
    const [pendingRequest, setPendingRequest] = useState<FrozenRewardDecision | null>(null);
    const [proofFile, setProofFile] = useState<File | null>(null);
    const [compressingProof, setCompressingProof] = useState(false);
    const [rewardProofPath, setRewardProofPath] = useState<string | null>(referral.rewardProofPath);

    const rewardAmountUsd = rewardAmountText.trim() === "" ? null : Number(rewardAmountText);
    const canDecide = reason.trim().length >= 4 && (rewardAmountText.trim() === "" || Number.isFinite(rewardAmountUsd));

    const mutation = useMutation({
        mutationFn: async (input: { stepUpChallengeId: string }) => {
            if (!pendingRequest) throw new Error("Falta la decisión a confirmar.");
            return partnersClient.adminRequestPartnerRewardDecision({
                referralId: referral.id,
                rewardStatus: pendingRequest.rewardStatus,
                rewardAmountUsd: pendingRequest.rewardAmountUsd,
                decisionNote: pendingRequest.decisionNote ?? "",
                rewardProofPath: pendingRequest.rewardProofPath,
                stepUpChallengeId: input.stepUpChallengeId,
                reason: reason.trim(),
            });
        },
        onSuccess: () => {
            toast.success("Solicitud enviada — pendiente de aprobación de otra persona.");
            setReason("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la decisión."),
    });

    const uploadProofMutation = useMutation({
        mutationFn: (file: File) => partnersClient.adminUploadPartnerRewardProof(referral.id, file),
        onSuccess: (storagePath) => {
            setRewardProofPath(storagePath);
            setPendingRequest({
                rewardStatus: "paid",
                rewardAmountUsd,
                decisionNote: decisionNote.trim() || null,
                rewardProofPath: storagePath,
            });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo subir el comprobante."),
    });

    const viewProofMutation = useMutation({
        mutationFn: () => partnersClient.adminGetPartnerRewardProofUrl(referral.id),
        onSuccess: (url) => window.open(url, "_blank", "noopener,noreferrer"),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo abrir el comprobante."),
    });

    // El snapshot es de una sola vez (al vincular) — si el partner llena o
    // corrige sus datos (p. ej. cuenta de cobro) DESPUÉS, la ficha se queda
    // desactualizada para siempre a menos que alguien la refresque a mano.
    // Bug real visto 2026-09-15: un partner ya vinculado llenó su banco y
    // cuenta en la landing pública y la ficha seguía mostrando "—".
    const refreshSnapshotMutation = useMutation({
        mutationFn: () => partnersClient.adminRefreshPartnerReferralSnapshot(referral.id),
        onSuccess: (updated) => {
            setReferral(updated);
            setRewardAmountText(updated.rewardAmountUsd?.toString() ?? "");
            setDecisionNote(updated.decisionNote ?? "");
            setRewardProofPath(updated.rewardProofPath);
            toast.success("Datos del partner actualizados desde el registro original.");
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudieron actualizar los datos del partner."),
    });

    const requestDecision = (rewardStatus: PartnerRewardDecision) => {
        setPendingRequest({
            rewardStatus,
            rewardAmountUsd,
            decisionNote: decisionNote.trim() || null,
            rewardProofPath: null,
        });
    };

    const handleMarkPaidClick = () => {
        if (!proofFile && !rewardProofPath) {
            toast.error("Sube el comprobante de la transferencia antes de marcar pagado.");
            return;
        }
        if (proofFile) {
            uploadProofMutation.mutate(proofFile);
        } else {
            setPendingRequest({
                rewardStatus: "paid",
                rewardAmountUsd,
                decisionNote: decisionNote.trim() || null,
                rewardProofPath,
            });
        }
    };

    // Ya hay una solicitud pedida y esperando que OTRA persona la apruebe
    // desde /admin → Seguridad → Aprobaciones — bloquear una segunda para no
    // crear dos solicitudes concurrentes sobre el mismo referido (el backend
    // no lo impide por su cuenta). Es el estado que viene del servidor
    // (`referral.pendingApprovalRequestId`), distinto del `pendingRequest`
    // local que solo existe mientras este diálogo espera el 2FA.
    const hasServerPendingApproval = Boolean(referral.pendingApprovalRequestId);
    const fieldsDisabled = mutation.isPending || Boolean(pendingRequest) || hasServerPendingApproval;

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Decisión de recompensa</DialogTitle>
                    <DialogDescription>
                        {referral.organizationName ?? "(negocio)"} — referido por {referral.partnerCompany} ({referral.partnerContactName})
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Estado actual:</span>
                        <Badge variant={partnerRewardStatusVariant(referral.rewardStatus)}>
                            {PARTNER_REWARD_STATUS_LABELS[referral.rewardStatus]}
                        </Badge>
                    </div>

                    {hasServerPendingApproval && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
                            Ya se pidió una decisión
                            {referral.pendingApprovalRewardStatus
                                ? ` (${PARTNER_REWARD_STATUS_LABELS[referral.pendingApprovalRewardStatus]})`
                                : ""} y está esperando que OTRA persona la apruebe desde
                            {" "}<strong>Seguridad → Aprobaciones</strong>. No puedes pedir otra decisión hasta que esa se decida.
                        </div>
                    )}

                    {/* Snapshot completo capturado al vincular — "toda la info que se
                        recogió" del partner, pedida explícitamente por el usuario. Se
                        muestra completa y organizada (nunca se vuelve a leer el proyecto
                        externo desde aquí): identidad y contacto, perfil del partner, el
                        negocio que dice haber referido (destacado, porque es el dato que
                        se usó para decidir a qué negocio vincular) y, en su propia
                        sección con otro color, los datos de cobro. */}
                    <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold">Ficha del partner</p>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-muted-foreground">Datos al momento de vincular</span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    disabled={refreshSnapshotMutation.isPending}
                                    onClick={() => refreshSnapshotMutation.mutate()}
                                >
                                    {refreshSnapshotMutation.isPending
                                        ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                        : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
                                    Actualizar
                                </Button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                            <InfoRow icon={Building2} label="Empresa" value={referral.partnerCompany} />
                            <InfoRow icon={Users} label="Contacto" value={referral.partnerContactName} />
                            <InfoRow icon={Mail} label="Correo" value={referral.partnerEmail} />
                            <InfoRow icon={MessageCircle} label="WhatsApp" value={referral.partnerWhatsapp} />
                            <InfoRow icon={MapPin} label="Ciudad" value={referral.partnerCity} />
                            <InfoRow icon={Globe} label="Sitio / perfil" value={referral.partnerWebProfile} />
                            <InfoRow icon={Building2} label="Tipo de partner" value={referral.partnerType} />
                            <InfoRow icon={Users} label="Clientes activos" value={referral.partnerActiveClients} />
                        </div>
                        <InfoRow icon={CheckCircle2} label="Encaje declarado" value={referral.partnerFit} />

                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950">
                            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                                <Target className="h-3.5 w-3.5" /> Negocio que el partner dice haber referido
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-amber-900 dark:text-amber-100">
                                {referral.partnerPotentialClient?.trim() || "—"}
                            </p>
                        </div>

                        <p className="text-xs text-muted-foreground">
                            Se registró el {referral.partnerSignupCreatedAt ? dateFormatter.format(new Date(referral.partnerSignupCreatedAt)) : "—"}
                            {referral.partnerSourcePage ? ` desde ${referral.partnerSourcePage}` : ""}
                        </p>
                    </div>

                    {/* Siempre visible, con "—" cuando falta un dato — igual que el
                        resto de la ficha. Antes esta sección entera desaparecía si
                        el partner no había llenado NINGÚN campo de cobro, lo que en
                        la práctica la hacía invisible para la mayoría de partners de
                        prueba y contradecía "muestra todos estos datos" pedido por
                        el usuario. */}
                    <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                            <Landmark className="h-4 w-4" /> Datos de cobro del partner
                        </p>
                        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                            <InfoRow icon={Landmark} label="Banco" value={referral.partnerPayoutBank} />
                            <InfoRow icon={CreditCard} label="Número de cuenta" value={referral.partnerPayoutAccountNumber} />
                        </div>
                        <InfoRow icon={Link2} label="Link de pago" value={referral.partnerPayoutPaymentLink} />
                    </div>

                    {referral.rewardProofPath && (
                        <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0"
                            disabled={viewProofMutation.isPending}
                            onClick={() => viewProofMutation.mutate()}
                        >
                            <ExternalLink className="mr-1 h-3.5 w-3.5" /> Ver comprobante ya guardado
                        </Button>
                    )}

                    <div className="space-y-2">
                        <Label htmlFor="rewardAmount">Monto de la recompensa (USD)</Label>
                        <Input
                            id="rewardAmount"
                            type="number"
                            min={0}
                            step="0.01"
                            value={rewardAmountText}
                            onChange={(event) => setRewardAmountText(event.target.value)}
                            placeholder="Monto acordado, a criterio del admin"
                            disabled={fieldsDisabled}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="decisionNote">Nota (opcional)</Label>
                        <Textarea
                            id="decisionNote"
                            value={decisionNote}
                            onChange={(event) => setDecisionNote(event.target.value)}
                            placeholder="Detalle del pago o motivo del rechazo."
                            disabled={fieldsDisabled}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="proofFile">Comprobante de la transferencia (obligatorio para "Marcar pagado")</Label>
                        <p className="text-xs text-muted-foreground">{PROOF_RESTRICTIONS_LABEL}</p>
                        <Input
                            id="proofFile"
                            type="file"
                            accept="image/png,image/jpeg,application/pdf"
                            onChange={async (event) => {
                                const file = event.target.files?.[0] ?? null;
                                event.target.value = "";
                                if (!file) return;
                                if (!PROOF_ALLOWED_CONTENT_TYPES.has(file.type)) {
                                    toast.error("Formato no permitido. Usa PNG, JPG o PDF.");
                                    return;
                                }
                                setCompressingProof(true);
                                try {
                                    const processed = await compressProofImageIfNeeded(file);
                                    if (processed.size > PROOF_MAX_BYTES) {
                                        toast.error("El archivo pesa más de 5 MB incluso después de comprimirlo. Usa uno más liviano.");
                                        return;
                                    }
                                    setProofFile(processed);
                                    setRewardProofPath(null);
                                } finally {
                                    setCompressingProof(false);
                                }
                            }}
                            disabled={fieldsDisabled || uploadProofMutation.isPending || compressingProof}
                        />
                        {compressingProof && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Comprimiendo imagen...
                            </p>
                        )}
                        {proofFile && !compressingProof && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Paperclip className="h-3.5 w-3.5" /> {proofFile.name} ({(proofFile.size / 1024).toFixed(0)} KB)
                            </p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="reason">Motivo de la solicitud *</Label>
                        <Textarea
                            id="reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Por qué (mínimo 4 caracteres) — otra persona debe aprobar la decisión"
                            disabled={fieldsDisabled}
                        />
                    </div>

                    <div className="space-y-1.5 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                        <p><strong className="text-destructive">Rechazar</strong> — no corresponde recompensa. No pide comprobante. Queda en "Rechazado" y se le avisa al partner por correo que en este caso no aplica.</p>
                        <p><strong>Va a pagarse</strong> — la recompensa se aprobó pero todavía NO se transfirió el dinero. Úsalo para dejar constancia de que ya se decidió pagar, antes de hacer la transferencia real. No pide comprobante todavía.</p>
                        <p><strong>Marcar pagado</strong> — la transferencia YA se hizo de verdad. Exige el comprobante subido arriba; sin él, este botón no deja avanzar. Es el único de los tres que dispara el correo "Hemos abonado $X..." al partner.</p>
                        <p>Los tres pasan por el mismo control: pides la decisión con tu código 2FA, y otra persona (nunca tú mismo) debe aprobarla desde Seguridad → Aprobaciones para que se ejecute de verdad.</p>
                    </div>
                </div>

                <DialogFooter className="flex-wrap justify-end gap-2">
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cerrar
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={!canDecide || fieldsDisabled}
                        onClick={() => requestDecision("rejected")}
                    >
                        <XCircle className="mr-2 h-4 w-4" /> Rechazar
                    </Button>
                    <Button
                        variant="outline"
                        disabled={!canDecide || fieldsDisabled}
                        onClick={() => requestDecision("pending_payment")}
                    >
                        <Clock className="mr-2 h-4 w-4" /> Va a pagarse
                    </Button>
                    <Button
                        disabled={!canDecide || fieldsDisabled || uploadProofMutation.isPending}
                        onClick={handleMarkPaidClick}
                    >
                        {mutation.isPending || uploadProofMutation.isPending
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            : <CheckCircle2 className="mr-2 h-4 w-4" />}
                        Marcar pagado
                    </Button>
                </DialogFooter>
            </DialogContent>
            {pendingRequest && (
                <StepUpDialog
                    open={Boolean(pendingRequest)}
                    onOpenChange={(next) => { if (!next) setPendingRequest(null); }}
                    title="Confirmar decisión de recompensa"
                    description="Ingresa tu código 2FA para solicitar esta decisión."
                    target={{
                        actionType: "decide_partner_reward",
                        resourceType: "partner_referral",
                        resourceId: referral.id,
                        payload: pendingRequest,
                    }}
                    onVerified={(challengeId) => {
                        mutation.mutate({ stepUpChallengeId: challengeId });
                        setPendingRequest(null);
                    }}
                />
            )}
        </Dialog>
    );
};

export default PartnerReferralDialog;
