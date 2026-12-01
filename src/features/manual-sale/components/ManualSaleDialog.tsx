import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    UserPlus,
    DollarSign,
    Calendar,
    MapPin,
    Building2,
    UserCircle,
    Phone,
    CreditCard,
    CheckCircle2,
    Loader2,
    AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getGuayaquilDateString, getGuayaquilTimeString } from "@/lib/guayaquilTime";
import { parseAmountValue } from "@/features/import/model/importNormalizers";
import { useAuth } from "@/context/useAuth";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import { manualSaleRepository } from "../infrastructure/ManualSaleRepository";
import { validateManualSaleRow } from "../model/manualSaleValidation";
import { ManualSaleBulkPanel } from "./ManualSaleBulkPanel";
import type { ManualSaleFormValues } from "../domain/manualSaleTypes";
import { metaCapiClient } from "@/infrastructure/supabase/MetaCapiClient";
import { META_CAPI_SALE_ORIGIN_OPTIONS } from "@/domain/meta/metaCapiConfig";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import type { MetaCapiLeadPayload } from "@/domain/meta/metaCapiConfig";

interface ManualSaleDialogProps {
    onSuccess?: () => void;
    trigger?: React.ReactNode;
}

export function ManualSaleDialog({ onSuccess, trigger }: ManualSaleDialogProps) {
    const { user, organizationId, planTier, isAdminViewingAs } = useAuth();
    // «Responsable» vacío = quien la registra (decisión del dueño, 2026-12-01). Nulo si Simplia mira el negocio.
    const { currentMemberName } = useOrganizationMembers();
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState<"single" | "bulk">("single");
    const [step, setStep] = useState<"form" | "confirm" | "saving">("form");
    const [values, setValues] = useState<ManualSaleFormValues>(() => ({
        nombre_completo: "",
        cedula: "",
        celular: "",
        fecha_monto_operacion: getGuayaquilDateString(),
        monto_operacion: "",
        agencia: "",
        responsable: "",
        sale_origin: "",
    }));

    const effectiveResponsable = values.responsable?.trim() || currentMemberName || "";

    const handleChange = (field: keyof ManualSaleFormValues, val: string) => {
        setValues((prev) => ({ ...prev, [field]: val }));
    };

    const handleReset = () => {
        setMode("single");
        setStep("form");
        setValues({
            nombre_completo: "",
            cedula: "",
            celular: "",
            fecha_monto_operacion: getGuayaquilDateString(),
            monto_operacion: "",
            agencia: "",
            responsable: "",
            sale_origin: "",
        });
    };

    const handleContinueToConfirm = (event: React.FormEvent) => {
        event.preventDefault();
        const errors = validateManualSaleRow(values);
        if (errors.length > 0) {
            toast.error(errors[0]);
            return;
        }

        setStep("confirm");
    };

    const handleExecuteSave = async () => {
        // Simplia mirando el negocio registra a nombre de un miembro; la RPC también lo exige (fase 2, 2026-12-01).
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        setStep("saving");
        try {
            const amountParsed = parseAmountValue(values.monto_operacion);
            const saveResult = await manualSaleRepository.saveManualSale({
                nombre_completo: values.nombre_completo.trim(),
                cedula: values.cedula?.trim() || "",
                celular: values.celular?.trim() || "",
                fecha_monto_operacion: values.fecha_monto_operacion.trim(),
                monto_operacion_raw: values.monto_operacion.trim() || String(amountParsed.number),
                monto_operacion_numero: amountParsed.number,
                agencia: values.agencia?.trim() || "",
                responsable: effectiveResponsable,
                target_label: "venta_exitosa",
            }, organizationId || '', user?.id);

            toast.success("¡Venta manual guardada exitosamente!");
            setOpen(false);
            handleReset();
            onSuccess?.();

            // Meta CAPI: la venta manual no pasaba por aquí (SL-PMO gap conocido). No
            // bloquea el guardado si falla, mismo criterio que "Venta exitosa" de la cola.
            if (planTier !== "trial") {
                const leadPayload: MetaCapiLeadPayload = {
                    id: saveResult.conversationId,
                    fullName: values.nombre_completo.trim(),
                    phone: values.celular?.trim() || "",
                    conversationId: saveResult.conversationId,
                    meetingId: saveResult.conversationId,
                };
                metaCapiClient.sendEvent({
                    eventKind: "sale",
                    lead: leadPayload,
                    channel: "Ingreso Manual",
                    appointmentDate: values.fecha_monto_operacion.trim(),
                    appointmentTime: getGuayaquilTimeString(),
                    // Donde se cerró la venta: Meta lo usa como action_source del evento.
                    saleOrigin: values.sale_origin || undefined,
                }).then((result) => {
                    if (!result.skipped) {
                        toast.success(result.testMode ? "Meta CAPI enviado en modo test" : "Meta CAPI enviado correctamente");
                    }
                }).catch((capiError) => {
                    console.error("Meta CAPI event failed after manual sale:", capiError);
                    toast.error("La venta se guardó, pero Meta CAPI no pudo recibir el evento.");
                });
            }
        } catch (error: any) {
            console.error("Error guardando venta manual:", error);
            const errDetails = error?.message || error?.details || error?.hint || error?.error_description || (typeof error === "object" ? JSON.stringify(error) : String(error));
            toast.error(`Error DB: ${errDetails}`, { duration: 8000 });
            setStep("confirm");
        }
    };

    const formattedAmount = parseAmountValue(values.monto_operacion).number.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
    });

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (step === "saving") return;
                setOpen(nextOpen);
                if (!nextOpen) handleReset();
            }}
        >
            <DialogTrigger asChild>
                {trigger || (
                    <Button className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm gap-2 font-medium">
                        <UserPlus className="h-4 w-4" />
                        Registrar Venta Manual
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-xl">
                        <DollarSign className="h-6 w-6 text-emerald-600 p-1 bg-emerald-100 rounded-full dark:bg-emerald-950/50" />
                        Subir Prospecto con Venta Exitosa
                    </DialogTitle>
                    <DialogDescription>
                        {mode === "bulk"
                            ? "Carga varias ventas a la vez desde una plantilla."
                            : step === "form"
                                ? "Ingresa los datos del nuevo cliente para registrarlo directamente en la base de datos."
                                : "Revisa cuidadosamente los datos antes de confirmar la inserción definitiva."}
                    </DialogDescription>
                </DialogHeader>

                {step === "form" && (
                    <div className="flex gap-2 border-b pb-3">
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "single" ? "default" : "outline"}
                            onClick={() => setMode("single")}
                        >
                            Una venta
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "bulk" ? "default" : "outline"}
                            onClick={() => setMode("bulk")}
                        >
                            Carga masiva
                        </Button>
                    </div>
                )}

                {mode === "bulk" && step === "form" && (
                    <ManualSaleBulkPanel onSuccess={onSuccess} onClose={() => setOpen(false)} />
                )}

                {mode === "single" && step === "form" && (
                    <form onSubmit={handleContinueToConfirm} className="space-y-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="nombre" className="flex items-center gap-1 font-semibold">
                                    <UserCircle className="w-3.5 h-3.5 text-muted-foreground" />
                                    Nombre Completo <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="nombre"
                                    placeholder="Ej. Juan Pérez"
                                    required
                                    value={values.nombre_completo}
                                    onChange={(event) => handleChange("nombre_completo", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="cedula" className="flex items-center gap-1">
                                    <CreditCard className="w-3.5 h-3.5 text-muted-foreground" />
                                    Cédula / RUC <span className="text-xs text-muted-foreground font-normal">(Opcional)</span>
                                </Label>
                                <Input
                                    id="cedula"
                                    placeholder="Ej. 0912345678"
                                    value={values.cedula}
                                    onChange={(event) => handleChange("cedula", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="telefono" className="flex items-center gap-1">
                                    <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                                    Teléfono / Celular <span className="text-xs text-muted-foreground font-normal">(Opcional)</span>
                                </Label>
                                <Input
                                    id="telefono"
                                    placeholder="Ej. 0987654321"
                                    value={values.celular}
                                    onChange={(event) => handleChange("celular", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="monto" className="flex items-center gap-1 font-semibold">
                                    <DollarSign className="w-3.5 h-3.5 text-muted-foreground" />
                                    Monto de la Operación ($) <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="monto"
                                    type="text"
                                    placeholder="Ej. 15000"
                                    required
                                    value={values.monto_operacion}
                                    onChange={(event) => handleChange("monto_operacion", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="fecha" className="flex items-center gap-1 font-semibold">
                                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                                    Fecha de Registro <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="fecha"
                                    type="date"
                                    required
                                    value={values.fecha_monto_operacion}
                                    onChange={(event) => handleChange("fecha_monto_operacion", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="sale_origin" className="flex items-center gap-1 font-semibold">
                                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                                    ¿Dónde se concretó la venta? <span className="text-destructive">*</span>
                                </Label>
                                <Select
                                    value={values.sale_origin}
                                    onValueChange={(value) => handleChange("sale_origin", value)}
                                >
                                    <SelectTrigger id="sale_origin">
                                        <SelectValue placeholder="Elige el lugar del cierre" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {META_CAPI_SALE_ORIGIN_OPTIONS.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {option.label}
                                                <span className="ml-2 text-xs text-muted-foreground">{option.hint}</span>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">
                                    Meta recibe este dato como el origen de la venta. Elige dónde cerró el cliente, no dónde la registras.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="agencia" className="flex items-center gap-1">
                                    <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                                    Agencia <span className="text-xs text-muted-foreground font-normal">(Opcional)</span>
                                </Label>
                                <Input
                                    id="agencia"
                                    placeholder="Ej. Sucursal Centro"
                                    value={values.agencia}
                                    onChange={(event) => handleChange("agencia", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="responsable" className="flex items-center gap-1">
                                    <UserCircle className="w-3.5 h-3.5 text-muted-foreground" />
                                    Responsable <span className="text-xs text-muted-foreground font-normal">(Opcional)</span>
                                </Label>
                                <Input
                                    id="responsable"
                                    placeholder={currentMemberName ? `Si lo dejas vacío: ${currentMemberName}` : "Ej. Carlos Asesor"}
                                    value={values.responsable}
                                    onChange={(event) => handleChange("responsable", event.target.value)}
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-4 border-t">
                            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium">
                                Revisar Datos
                            </Button>
                        </div>
                    </form>
                )}

                {(step === "confirm" || step === "saving") && (
                    <div className="space-y-6 py-2">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold mb-3">
                                <CheckCircle2 className="w-5 h-5" />
                                Doble Confirmación de Registro
                            </div>
                            <p className="text-xs text-muted-foreground mb-4">
                                Estás a punto de registrar un nuevo prospecto como <strong>Venta Exitosa</strong> en la base de datos comercial. Estos valores sumarán directamente al dashboard.
                            </p>

                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm bg-white/80 dark:bg-background/80 p-3 rounded-lg border">
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Nombre:</dt>
                                    <dd className="font-semibold">{values.nombre_completo || "-"}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Monto Contable:</dt>
                                    <dd className="font-bold text-emerald-600 text-base">{formattedAmount}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Cédula:</dt>
                                    <dd>{values.cedula || <span className="italic text-muted-foreground">No ingresada</span>}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Teléfono:</dt>
                                    <dd>{values.celular || <span className="italic text-muted-foreground">No ingresado</span>}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Fecha de Venta:</dt>
                                    <dd className="font-medium">{values.fecha_monto_operacion}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Etiqueta Final:</dt>
                                    <dd className="font-bold text-emerald-600">venta_exitosa</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Agencia:</dt>
                                    <dd>{values.agencia || <span className="italic text-muted-foreground">No ingresada</span>}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground font-medium">Responsable:</dt>
                                    <dd>{effectiveResponsable || <span className="italic text-muted-foreground">No ingresado</span>}</dd>
                                </div>
                            </dl>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200 dark:bg-amber-950/20 dark:border-amber-900">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>Esta acción creará el registro contable en la BDD y generará el evento de auditoría correspondiente.</span>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setStep("form")}
                                disabled={step === "saving"}
                            >
                                Modificar Campos
                            </Button>
                            <Button
                                type="button"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2"
                                onClick={handleExecuteSave}
                                disabled={step === "saving"}
                            >
                                {step === "saving" && <Loader2 className="w-4 h-4 animate-spin" />}
                                Confirmar y Subir Venta
                            </Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
