import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, Plus, RefreshCw } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";
import { adminCreateDiscount, adminUpdateDiscount, listDiscounts } from "@/infrastructure/supabase/AdminPortalClient";
import type { AdminDiscountRow, DiscountAppliesTo, DiscountType } from "@/features/admin/model/types";
import { DISCOUNT_APPLIES_TO_LABELS, DISCOUNT_TYPE_LABELS } from "@/features/admin/model/statusLabels";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

const formatDiscountValue = (row: AdminDiscountRow): string =>
    row.onboardingPriceUsd !== null || row.recurringPlanDiscountPercent > 0
        ? [
            row.onboardingPriceUsd !== null ? `Onboarding ${money.format(row.onboardingPriceUsd)}` : "",
            row.recurringPlanDiscountPercent > 0 ? `${row.recurringPlanDiscountPercent}% permanente` : "",
        ].filter(Boolean).join(" + ")
        : row.discountType === "percent" ? `${row.value}%` : money.format(row.value);

const formatValidity = (row: AdminDiscountRow): string => {
    if (!row.startsAt && !row.endsAt) return "Sin límite";
    const start = row.startsAt ? formatDate(row.startsAt) : "Sin inicio";
    const end = row.endsAt ? formatDate(row.endsAt) : "Sin fin";
    return `${start} – ${end}`;
};

const formatRedemptions = (row: AdminDiscountRow): string =>
    row.maxRedemptions === null ? `${row.redeemedCount} (sin límite)` : `${row.redeemedCount} de ${row.maxRedemptions}`;

interface CreateDiscountDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

const CreateDiscountDialog = ({ open, onOpenChange, onSaved }: CreateDiscountDialogProps) => {
    const [code, setCode] = useState("");
    const [label, setLabel] = useState("");
    const [discountType, setDiscountType] = useState<DiscountType>("percent");
    const [value, setValue] = useState("");
    const [appliesTo, setAppliesTo] = useState<DiscountAppliesTo>("initial_total");
    const [compoundPromotion, setCompoundPromotion] = useState(false);
    const [onboardingPriceUsd, setOnboardingPriceUsd] = useState("300");
    const [recurringPlanDiscountPercent, setRecurringPlanDiscountPercent] = useState("15");
    const [startsAt, setStartsAt] = useState("");
    const [endsAt, setEndsAt] = useState("");
    const [maxRedemptions, setMaxRedemptions] = useState("");
    const [reason, setReason] = useState("");
    const [awaitingStepUp, setAwaitingStepUp] = useState(false);

    const buildPayload = () => ({
        code: code.trim().toUpperCase(),
        label: label.trim(),
        discount_type: compoundPromotion ? "fixed_amount" : discountType,
        value: compoundPromotion ? 0 : Number(value),
        applies_to: compoundPromotion ? "initial_total" : appliesTo,
        onboarding_price_usd: compoundPromotion ? Number(onboardingPriceUsd) : null,
        onboarding_fee_option_code: compoundPromotion ? "single" : null,
        recurring_plan_discount_percent: compoundPromotion ? Number(recurringPlanDiscountPercent) : 0,
        starts_at: startsAt || null,
        ends_at: endsAt || null,
        max_redemptions: maxRedemptions.trim() === "" ? null : Number(maxRedemptions),
    });

    // Un descuento (p. ej. 100%) es riesgo financiero directo — pasa por
    // maker/checker (extensión de Fase D).
    const mutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminCreateDiscount(buildPayload(), stepUpChallengeId, reason.trim()),
        onSuccess: () => {
            toast.success("Solicitud de descuento enviada — pendiente de aprobación de otra persona.");
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar el descuento."),
    });

    const canSave = code.trim().length > 0
        && label.trim().length > 0
        && (compoundPromotion
            ? onboardingPriceUsd.trim().length > 0 && recurringPlanDiscountPercent.trim().length > 0
            : value.trim().length > 0)
        && reason.trim().length >= 4;

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Nuevo descuento</DialogTitle>
                    <DialogDescription>
                        Los descuentos son solo visibles/gestionables desde este portal — no hay un catálogo público.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="discount-code">Código</Label>
                            <Input
                                id="discount-code"
                                value={code}
                                onChange={(event) => setCode(event.target.value.toUpperCase())}
                                disabled={mutation.isPending}
                                placeholder="BIENVENIDA15"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="discount-label">Etiqueta</Label>
                            <Input
                                id="discount-label"
                                value={label}
                                onChange={(event) => setLabel(event.target.value)}
                                disabled={mutation.isPending}
                                placeholder="Promo de bienvenida"
                            />
                        </div>
                    </div>

                    <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/30 p-4">
                        <div>
                            <Label htmlFor="compound-promotion">Promoción compuesta y permanente</Label>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Fija el onboarding y conserva un porcentaje sobre la base del plan en cada renovación.
                            </p>
                        </div>
                        <Switch
                            id="compound-promotion"
                            checked={compoundPromotion}
                            onCheckedChange={setCompoundPromotion}
                            disabled={mutation.isPending}
                        />
                    </div>

                    {compoundPromotion ? (
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label htmlFor="discount-onboarding-price">Precio final onboarding (USD, antes de IVA)</Label>
                                <Input
                                    id="discount-onboarding-price"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={onboardingPriceUsd}
                                    onChange={(event) => setOnboardingPriceUsd(event.target.value)}
                                    disabled={mutation.isPending}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="discount-recurring-percent">Descuento permanente del plan (%)</Label>
                                <Input
                                    id="discount-recurring-percent"
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={recurringPlanDiscountPercent}
                                    onChange={(event) => setRecurringPlanDiscountPercent(event.target.value)}
                                    disabled={mutation.isPending}
                                />
                            </div>
                        </div>
                    ) : <>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label>Tipo</Label>
                            <Select value={discountType} onValueChange={(next) => setDiscountType(next as DiscountType)} disabled={mutation.isPending}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {(Object.keys(DISCOUNT_TYPE_LABELS) as DiscountType[]).map((type) => (
                                        <SelectItem key={type} value={type}>{DISCOUNT_TYPE_LABELS[type]}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="discount-value">Valor {discountType === "percent" ? "(%)" : "(USD)"}</Label>
                            <Input
                                id="discount-value"
                                type="number"
                                min="0"
                                step="0.01"
                                value={value}
                                onChange={(event) => setValue(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>Aplica a</Label>
                        <Select value={appliesTo} onValueChange={(next) => setAppliesTo(next as DiscountAppliesTo)} disabled={mutation.isPending}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(DISCOUNT_APPLIES_TO_LABELS) as DiscountAppliesTo[]).map((option) => (
                                    <SelectItem key={option} value={option}>{DISCOUNT_APPLIES_TO_LABELS[option]}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    </>}

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="discount-starts-at">Inicio (opcional)</Label>
                            <Input
                                id="discount-starts-at"
                                type="date"
                                value={startsAt}
                                onChange={(event) => setStartsAt(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="discount-ends-at">Fin (opcional)</Label>
                            <Input
                                id="discount-ends-at"
                                type="date"
                                value={endsAt}
                                onChange={(event) => setEndsAt(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="discount-max-redemptions">Máximo de redenciones (opcional)</Label>
                        <Input
                            id="discount-max-redemptions"
                            type="number"
                            min="1"
                            step="1"
                            value={maxRedemptions}
                            onChange={(event) => setMaxRedemptions(event.target.value)}
                            disabled={mutation.isPending}
                            placeholder="Sin límite"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="discount-reason">Motivo</Label>
                        <Textarea
                            id="discount-reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            disabled={mutation.isPending}
                            placeholder="Por qué se crea este descuento (mínimo 4 caracteres) — otra persona debe aprobarlo"
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button disabled={!canSave || mutation.isPending} onClick={() => setAwaitingStepUp(true)}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Solicitar creación
                    </Button>
                </DialogFooter>
            </DialogContent>
            {awaitingStepUp && (
                <StepUpDialog
                    open={awaitingStepUp}
                    onOpenChange={setAwaitingStepUp}
                    title="Confirmar solicitud de descuento"
                    description="Ingresa tu código 2FA para solicitar este descuento."
                    target={{ actionType: "create_discount", resourceType: "billing_discount", payload: buildPayload() }}
                    onVerified={(challengeId) => mutation.mutate(challengeId)}
                />
            )}
        </Dialog>
    );
};

interface ToggleRequest {
    row: AdminDiscountRow;
    reason: string;
}

export const DiscountsPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "discounts"];
    const query = useQuery({ queryKey, queryFn: listDiscounts });
    const [createOpen, setCreateOpen] = useState(false);
    const [pendingToggle, setPendingToggle] = useState<AdminDiscountRow | null>(null);
    const [toggleReason, setToggleReason] = useState("");
    const [awaitingToggleStepUp, setAwaitingToggleStepUp] = useState(false);

    const rows: AdminDiscountRow[] = useMemo(() => query.data ?? [], [query.data]);

    // Activar/desactivar un código también pasa por maker/checker
    // (extensión de Fase D) — un interruptor que ejecutaba de inmediato
    // ahora abre un diálogo de motivo + step-up.
    const toggleMutation = useMutation({
        mutationFn: ({ request, stepUpChallengeId }: { request: ToggleRequest; stepUpChallengeId: string }) =>
            adminUpdateDiscount(request.row.id, { is_active: !request.row.isActive }, stepUpChallengeId, request.reason),
        onSuccess: () => {
            toast.success("Solicitud de cambio enviada — pendiente de aprobación de otra persona.");
            setPendingToggle(null);
            setToggleReason("");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar el cambio."),
    });

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando descuentos...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los descuentos</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Códigos de descuento redimibles en el checkout de onboarding. Solo gestionables desde este portal.
                </p>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Actualizar
                    </Button>
                    <Button size="sm" onClick={() => setCreateOpen(true)}>
                        <Plus className="mr-2 h-4 w-4" />
                        Nuevo descuento
                    </Button>
                </div>
            </div>

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        Todavía no hay descuentos creados.
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Código</TableHead>
                                    <TableHead>Etiqueta</TableHead>
                                    <TableHead>Tipo y valor</TableHead>
                                    <TableHead>Aplicación</TableHead>
                                    <TableHead>Vigencia</TableHead>
                                    <TableHead>Redenciones</TableHead>
                                    <TableHead>Activo</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell className="font-medium">{row.code}</TableCell>
                                        <TableCell>{row.label}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline">{formatDiscountValue(row)}</Badge>
                                        </TableCell>
                                        <TableCell>
                                            {row.onboardingPriceUsd !== null || row.recurringPlanDiscountPercent > 0
                                                ? "Onboarding + base del plan"
                                                : DISCOUNT_APPLIES_TO_LABELS[row.appliesTo] ?? row.appliesTo}
                                        </TableCell>
                                        <TableCell className="text-sm">{formatValidity(row)}</TableCell>
                                        <TableCell className="text-sm">{formatRedemptions(row)}</TableCell>
                                        <TableCell>
                                            <Switch
                                                checked={row.isActive}
                                                disabled={toggleMutation.isPending && toggleMutation.variables?.request.row.id === row.id}
                                                onCheckedChange={() => { setPendingToggle(row); setToggleReason(""); }}
                                            />
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            <CreateDiscountDialog
                open={createOpen}
                onOpenChange={setCreateOpen}
                onSaved={() => {
                    setCreateOpen(false);
                    void queryClient.invalidateQueries({ queryKey });
                }}
            />

            {pendingToggle && (
                <Dialog open={Boolean(pendingToggle)} onOpenChange={(next) => { if (!toggleMutation.isPending && !next) setPendingToggle(null); }}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{pendingToggle.isActive ? "Desactivar" : "Activar"} descuento {pendingToggle.code}</DialogTitle>
                            <DialogDescription>Requiere que otra persona apruebe la solicitud.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="discount-toggle-reason">Motivo</Label>
                            <Textarea
                                id="discount-toggle-reason"
                                value={toggleReason}
                                onChange={(event) => setToggleReason(event.target.value)}
                                disabled={toggleMutation.isPending}
                                placeholder="Por qué (mínimo 4 caracteres)"
                            />
                        </div>
                        <DialogFooter>
                            <Button variant="outline" disabled={toggleMutation.isPending} onClick={() => setPendingToggle(null)}>
                                Cancelar
                            </Button>
                            <Button
                                disabled={toggleReason.trim().length < 4 || toggleMutation.isPending}
                                onClick={() => setAwaitingToggleStepUp(true)}
                            >
                                {toggleMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Solicitar cambio
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                    {awaitingToggleStepUp && (
                        <StepUpDialog
                            open={awaitingToggleStepUp}
                            onOpenChange={setAwaitingToggleStepUp}
                            title="Confirmar solicitud"
                            description="Ingresa tu código 2FA para solicitar este cambio."
                            target={{
                                actionType: "update_discount",
                                resourceType: "billing_discount",
                                resourceId: pendingToggle.id,
                                payload: { is_active: !pendingToggle.isActive },
                            }}
                            onVerified={(challengeId) => toggleMutation.mutate({ request: { row: pendingToggle, reason: toggleReason.trim() }, stepUpChallengeId: challengeId })}
                        />
                    )}
                </Dialog>
            )}
        </div>
    );
};

export default DiscountsPanel;
