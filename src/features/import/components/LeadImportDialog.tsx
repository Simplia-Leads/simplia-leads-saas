import { useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { getGuayaquilDateString } from "@/lib/guayaquilTime";
import { IMPORT_CHANNELS, IMPORT_SUMMARY_MAX, describeBulkSummary } from "@/domain/lead/leadBulkRules";
import { bulkGoesToApproval } from "@/domain/lead/leadBulkSubmit";
import { ResponsableSelect } from "@/shared/ui/team/ResponsableSelect";
import { useImportCallingCode } from "../hooks/useImportCallingCode";
import { leadImportRepository } from "../infrastructure/LeadImportRepository";
import { toLeadImportSubmitRow, validateLeadImportRow } from "../model/leadImportValidation";
import { LeadImportBulkPanel } from "./LeadImportBulkPanel";
import type { LeadImportFormValues } from "../domain/leadImportTypes";

interface LeadImportDialogProps {
    onSuccess?: () => void;
    trigger?: React.ReactNode;
}

const emptyValues = (advisorUserId: string | null): LeadImportFormValues => ({
    nombre: "",
    canal: "",
    cedula: "",
    telefono: "",
    correo: "",
    resumen: "",
    asesor: advisorUserId ?? "",
    ultima_interaccion: getGuayaquilDateString(),
});

/**
 * «Importar leads» (Conversaciones). Sirve para dar seguimiento: cada lead entra a «Leads por atender» del asesor
 * elegido. Un administrador importa al momento; un asesor manda una solicitud que un administrador aprueba.
 */
export function LeadImportDialog({ onSuccess, trigger }: LeadImportDialogProps) {
    const { role, isAdminViewingAs } = useAuth();
    const { bulkMembers, responsableOptions } = useOrganizationMembers();
    const { callingCode, setCallingCode } = useImportCallingCode();
    const goesToApproval = bulkGoesToApproval(role, isAdminViewingAs);
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState<"single" | "bulk">("single");
    const [saving, setSaving] = useState(false);
    const [values, setValues] = useState<LeadImportFormValues>(() => emptyValues(null));

    const handleChange = (field: keyof LeadImportFormValues, value: string) => setValues((prev) => ({ ...prev, [field]: value }));
    const handleReset = () => {
        setMode("single");
        setValues(emptyValues(null));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const errors = validateLeadImportRow(values, bulkMembers, callingCode);
        if (errors.length > 0) {
            toast.error(errors[0], { duration: 8000 });
            return;
        }
        // Simplia mirando el negocio importa a nombre de un miembro; el servidor también lo exige (fase 2, 2026-12-01).
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        setSaving(true);
        try {
            const response = await leadImportRepository.submit([toLeadImportSubmitRow(values, bulkMembers)], {
                defaultCallingCode: callingCode || undefined,
            });
            if (response.mode === "approval") {
                if (!response.requestId) {
                    toast.error(response.rejected[0]?.reason || "El servidor no aceptó el lead.", { duration: 8000 });
                    return;
                }
                toast.success("Enviado a aprobación. Un administrador lo revisa en Aprobaciones y, cuando lo apruebe, entra a Leads por atender.", { duration: 8000 });
            } else {
                const outcome = response.outcomes[0];
                if (!outcome || outcome.status === "invalid" || outcome.status === "error") {
                    toast.error(outcome?.reason || "No se pudo importar el lead.", { duration: 8000 });
                    return;
                }
                if (outcome.status === "skipped") {
                    toast.info(outcome.reason || "Ese lead ya estaba donde tenía que estar: no se cambió nada.", { duration: 8000 });
                } else {
                    toast.success(describeBulkSummary(response.summary, { one: "lead", many: "leads" }));
                }
            }
            setOpen(false);
            handleReset();
            onSuccess?.();
        } catch (error) {
            console.error("Error importando lead:", error);
            toast.error(error instanceof Error ? error.message : "No se pudo importar el lead.", { duration: 8000 });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (saving) return;
                setOpen(nextOpen);
                if (!nextOpen) handleReset();
            }}
        >
            <DialogTrigger asChild>
                {trigger || (
                    <Button variant="outline" className="gap-2">
                        <FileUp className="h-4 w-4" />
                        Importar leads
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="sm:max-w-[700px] max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-xl">Importar leads</DialogTitle>
                    <DialogDescription>
                        Sirve para darles seguimiento: cada lead entra a «Leads por atender» del asesor que elijas. No cuenta como
                        venta ni como cita. Si el lead ya existe se reconoce por teléfono y, si no coincide, por correo: no se duplica.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-wrap items-end gap-3 border-b pb-3">
                    <div className="flex gap-2">
                        <Button type="button" size="sm" variant={mode === "single" ? "default" : "outline"} onClick={() => setMode("single")}>
                            Un lead
                        </Button>
                        <Button type="button" size="sm" variant={mode === "bulk" ? "default" : "outline"} onClick={() => setMode("bulk")}>
                            Carga masiva
                        </Button>
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                        <Label htmlFor="import-calling-code" className="text-xs text-muted-foreground">Código de país de los teléfonos</Label>
                        <Input
                            id="import-calling-code"
                            className="h-8 w-20"
                            inputMode="numeric"
                            placeholder="Ej. 593"
                            value={callingCode}
                            onChange={(event) => setCallingCode(event.target.value)}
                        />
                    </div>
                </div>

                {goesToApproval && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        Lo que importes no entra al momento: un administrador lo revisa en Aprobaciones y, cuando lo aprueba, queda en
                        Leads por atender del asesor elegido.
                    </p>
                )}

                {mode === "bulk" && <LeadImportBulkPanel callingCode={callingCode} onSuccess={onSuccess} onClose={() => setOpen(false)} />}

                {mode === "single" && (
                    <form onSubmit={handleSubmit} className="space-y-4 py-2">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="import-nombre" className="font-semibold">
                                    Nombre <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="import-nombre"
                                    placeholder="Ej. Ana Ruiz"
                                    value={values.nombre}
                                    onChange={(event) => handleChange("nombre", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="import-canal" className="font-semibold">
                                    Canal <span className="text-destructive">*</span>
                                </Label>
                                <Select value={values.canal} onValueChange={(value) => handleChange("canal", value)}>
                                    <SelectTrigger id="import-canal">
                                        <SelectValue placeholder="Elige el canal" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {IMPORT_CHANNELS.map((channel) => (
                                            <SelectItem key={channel.value} value={channel.value}>{channel.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="import-ultima" className="font-semibold">
                                    Última interacción <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="import-ultima"
                                    type="date"
                                    value={values.ultima_interaccion}
                                    onChange={(event) => handleChange("ultima_interaccion", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="import-telefono">
                                    Teléfono <span className="text-xs font-normal text-muted-foreground">(teléfono o correo, uno es obligatorio)</span>
                                </Label>
                                <Input
                                    id="import-telefono"
                                    placeholder="Ej. 0987654321"
                                    value={values.telefono}
                                    onChange={(event) => handleChange("telefono", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="import-correo">
                                    Correo <span className="text-xs font-normal text-muted-foreground">(teléfono o correo, uno es obligatorio)</span>
                                </Label>
                                <Input
                                    id="import-correo"
                                    type="email"
                                    placeholder="Ej. ana@ejemplo.com"
                                    value={values.correo}
                                    onChange={(event) => handleChange("correo", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="import-cedula">
                                    Cédula / RUC <span className="text-xs font-normal text-muted-foreground">(Opcional)</span>
                                </Label>
                                <Input
                                    id="import-cedula"
                                    value={values.cedula}
                                    onChange={(event) => handleChange("cedula", event.target.value)}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label className="font-semibold">
                                    Asesor <span className="text-destructive">*</span>
                                </Label>
                                <ResponsableSelect
                                    options={responsableOptions}
                                    value={values.asesor || null}
                                    onChange={(userId) => handleChange("asesor", userId)}
                                    ariaLabel="Asesor que atenderá al lead"
                                    placeholder="Elige al asesor"
                                    invalid={!values.asesor}
                                />
                            </div>

                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="import-resumen">
                                    Resumen del historial <span className="text-xs font-normal text-muted-foreground">(Opcional)</span>
                                </Label>
                                <Textarea
                                    id="import-resumen"
                                    rows={3}
                                    maxLength={IMPORT_SUMMARY_MAX}
                                    placeholder="En qué quedó la conversación. Lo ve el asesor."
                                    value={values.resumen}
                                    onChange={(event) => handleChange("resumen", event.target.value)}
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 border-t pt-4">
                            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={saving} className="gap-2">
                                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                                {goesToApproval ? "Enviar a aprobación" : "Importar lead"}
                            </Button>
                        </div>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
