import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";
import { adminCreatePlan, adminUpdatePlan } from "@/infrastructure/supabase/AdminPortalClient";
import type { AdminPlanRow } from "@/features/admin/model/types";

interface PlanEditDialogProps {
    plan: AdminPlanRow | null; // null = modo creación
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * `admin_create_plan` (organization-integrations-api) only accepts
 * code/name/monthly_price_usd/included_qualified_leads/extra_lead_price_usd/
 * included_whatsapp_messages/extra_whatsapp_message_price_usd — it hardcodes
 * annual_discount_percent/annual_price_usd/is_popular/is_active/features to
 * their table defaults (is_active=true, is_popular=false, features=[]) and
 * silently ignores anything else in the body. So this dialog only shows
 * those extra fields in edit mode (backed by admin_update_plan, which does
 * accept all of them) — showing them in create mode would look like they
 * apply but the backend would drop them, which is worse than not offering
 * them until the plan exists and can be edited.
 */
export const PlanEditDialog = ({ plan, open, onOpenChange, onSaved }: PlanEditDialogProps) => {
    const isEdit = plan !== null;

    const [code, setCode] = useState(plan?.code ?? "");
    const [name, setName] = useState(plan?.name ?? "");
    const [monthlyPriceUsd, setMonthlyPriceUsd] = useState(String(plan?.monthlyPriceUsd ?? 0));
    const [includedQualifiedLeads, setIncludedQualifiedLeads] = useState(String(plan?.includedQualifiedLeads ?? 0));
    const [extraLeadPriceUsd, setExtraLeadPriceUsd] = useState(String(plan?.extraLeadPriceUsd ?? 0));
    const [includedWhatsappMessages, setIncludedWhatsappMessages] = useState(String(plan?.includedWhatsappMessages ?? 0));
    const [extraWhatsappMessagePriceUsd, setExtraWhatsappMessagePriceUsd] = useState(String(plan?.extraWhatsappMessagePriceUsd ?? 0));
    const [annualDiscountPercent, setAnnualDiscountPercent] = useState(String(plan?.annualDiscountPercent ?? 0));
    const [annualPriceUsd, setAnnualPriceUsd] = useState(plan?.annualPriceUsd === null || plan?.annualPriceUsd === undefined ? "" : String(plan.annualPriceUsd));
    const [isPopular, setIsPopular] = useState(plan?.isPopular ?? false);
    const [isActive, setIsActive] = useState(plan?.isActive ?? true);
    const [features, setFeatures] = useState((plan?.features ?? []).join("\n"));
    const [reason, setReason] = useState("");
    const [awaitingStepUp, setAwaitingStepUp] = useState(false);

    const buildUpdates = () => {
        const featuresList = features.split("\n").map((line) => line.trim()).filter(Boolean);
        return {
            name: name.trim(),
            monthly_price_usd: Number(monthlyPriceUsd),
            included_qualified_leads: Number(includedQualifiedLeads),
            extra_lead_price_usd: Number(extraLeadPriceUsd),
            included_whatsapp_messages: Number(includedWhatsappMessages),
            extra_whatsapp_message_price_usd: Number(extraWhatsappMessagePriceUsd),
            annual_discount_percent: Number(annualDiscountPercent),
            annual_price_usd: annualPriceUsd.trim() === "" ? null : Number(annualPriceUsd),
            is_popular: isPopular,
            is_active: isActive,
            features: featuresList,
        };
    };

    const buildCreatePayload = () => ({
        code: code.trim(),
        name: name.trim(),
        monthly_price_usd: Number(monthlyPriceUsd),
        included_qualified_leads: Number(includedQualifiedLeads),
        extra_lead_price_usd: Number(extraLeadPriceUsd),
        included_whatsapp_messages: Number(includedWhatsappMessages),
        extra_whatsapp_message_price_usd: Number(extraWhatsappMessagePriceUsd),
    });

    // Crear o editar un plan pasa por maker/checker (extensión de Fase D) —
    // por consistencia con el resto del catálogo de Planes/Descuentos.
    const updateMutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminUpdatePlan((plan as AdminPlanRow).id, buildUpdates(), stepUpChallengeId, reason.trim()),
        onSuccess: () => {
            toast.success("Solicitud de actualización del plan enviada — pendiente de aprobación de otra persona.");
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar la actualización del plan."),
    });
    const createMutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminCreatePlan(buildCreatePayload(), stepUpChallengeId, reason.trim()),
        onSuccess: () => {
            toast.success("Solicitud de nuevo plan enviada — pendiente de aprobación de otra persona.");
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar la creación del plan."),
    });
    const mutation = isEdit ? updateMutation : createMutation;

    const canSave = name.trim().length > 0 && reason.trim().length >= 4 && (isEdit || code.trim().length > 0);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{isEdit ? `Editar plan — ${plan.name}` : "Nuevo plan"}</DialogTitle>
                    <DialogDescription>
                        {isEdit
                            ? "Cambios en precios/cupos no afectan facturación retroactiva de negocios ya suscritos."
                            : "El plan se crea activo y con las opciones destacado/descuento anual/features en sus valores por defecto — edítalo después de creado para ajustarlos."}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="plan-code">Código</Label>
                            <Input
                                id="plan-code"
                                value={code}
                                onChange={(event) => setCode(event.target.value)}
                                disabled={isEdit || mutation.isPending}
                                placeholder="starter"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plan-name">Nombre</Label>
                            <Input
                                id="plan-name"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                disabled={mutation.isPending}
                                placeholder="Starter"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="plan-monthly-price">Precio mensual (USD)</Label>
                            <Input
                                id="plan-monthly-price"
                                type="number"
                                min="0"
                                step="0.01"
                                value={monthlyPriceUsd}
                                onChange={(event) => setMonthlyPriceUsd(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plan-included-leads">SQLs incluidos</Label>
                            <Input
                                id="plan-included-leads"
                                type="number"
                                min="0"
                                step="0.01"
                                value={includedQualifiedLeads}
                                onChange={(event) => setIncludedQualifiedLeads(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plan-extra-lead-price">Precio extra por SQL (USD)</Label>
                            <Input
                                id="plan-extra-lead-price"
                                type="number"
                                min="0"
                                step="0.01"
                                value={extraLeadPriceUsd}
                                onChange={(event) => setExtraLeadPriceUsd(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plan-included-whatsapp">WhatsApp incluidos</Label>
                            <Input
                                id="plan-included-whatsapp"
                                type="number"
                                min="0"
                                step="0.01"
                                value={includedWhatsappMessages}
                                onChange={(event) => setIncludedWhatsappMessages(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="plan-extra-whatsapp-price">Precio extra por WhatsApp (USD)</Label>
                            <Input
                                id="plan-extra-whatsapp-price"
                                type="number"
                                min="0"
                                step="0.01"
                                value={extraWhatsappMessagePriceUsd}
                                onChange={(event) => setExtraWhatsappMessagePriceUsd(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                    </div>

                    {isEdit && (
                        <>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-2">
                                    <Label htmlFor="plan-annual-discount">Descuento anual (%)</Label>
                                    <Input
                                        id="plan-annual-discount"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={annualDiscountPercent}
                                        onChange={(event) => setAnnualDiscountPercent(event.target.value)}
                                        disabled={mutation.isPending}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="plan-annual-price">Precio anual (USD, opcional)</Label>
                                    <Input
                                        id="plan-annual-price"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={annualPriceUsd}
                                        onChange={(event) => setAnnualPriceUsd(event.target.value)}
                                        disabled={mutation.isPending}
                                        placeholder="Sin definir"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-between">
                                <Label htmlFor="plan-is-popular">Destacado</Label>
                                <Switch
                                    id="plan-is-popular"
                                    checked={isPopular}
                                    onCheckedChange={setIsPopular}
                                    disabled={mutation.isPending}
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <Label htmlFor="plan-is-active">Activo</Label>
                                <Switch
                                    id="plan-is-active"
                                    checked={isActive}
                                    onCheckedChange={setIsActive}
                                    disabled={mutation.isPending}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="plan-features">Features (una por línea)</Label>
                                <Textarea
                                    id="plan-features"
                                    value={features}
                                    onChange={(event) => setFeatures(event.target.value)}
                                    disabled={mutation.isPending}
                                    rows={5}
                                    placeholder={"Soporte prioritario\nReportes IA ilimitados"}
                                />
                            </div>
                        </>
                    )}

                    <div className="space-y-2">
                        <Label htmlFor="plan-reason">Motivo</Label>
                        <Textarea
                            id="plan-reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            disabled={mutation.isPending}
                            placeholder="Por qué (mínimo 4 caracteres) — otra persona debe aprobarlo"
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button
                        disabled={!canSave || mutation.isPending}
                        onClick={() => setAwaitingStepUp(true)}
                    >
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {isEdit ? "Solicitar cambio" : "Solicitar creación"}
                    </Button>
                </DialogFooter>
            </DialogContent>
            {awaitingStepUp && (
                <StepUpDialog
                    open={awaitingStepUp}
                    onOpenChange={setAwaitingStepUp}
                    title={isEdit ? "Confirmar solicitud de cambio de plan" : "Confirmar solicitud de nuevo plan"}
                    description="Ingresa tu código 2FA para solicitar esto."
                    target={isEdit ? {
                        actionType: "update_plan",
                        resourceType: "subscription_plan",
                        resourceId: (plan as AdminPlanRow).id,
                        payload: buildUpdates(),
                    } : {
                        actionType: "create_plan",
                        resourceType: "subscription_plan",
                        payload: buildCreatePayload(),
                    }}
                    onVerified={(challengeId) => mutation.mutate(challengeId)}
                />
            )}
        </Dialog>
    );
};

export default PlanEditDialog;
