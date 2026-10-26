import { useState } from "react";
import { Check, Copy, Plus } from "lucide-react";
import { hasLeadFieldCondition, leadFieldExitRefId } from "@/domain/bre/leadFieldConditions";
import {
    copyExitLeadFields,
    exitRefsOfField,
    leadFieldIdentity,
    leadFieldsForExit,
    setLeadFieldOnExit,
    type QualifyingExit,
} from "@/domain/bre/qualifyingFlow";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { isMeetingRequiredLeadField, newCustomLeadField } from "@/domain/bre/leadCaptureFields";

const fieldName = (field: LeadCaptureField) => field.label.trim() || "Dato sin nombre";
const listNames = (fields: LeadCaptureField[]) => fields.map((field) => `${fieldName(field)}${field.required ? "*" : ""}`);

/**
 * Qué datos pedirá el asistente cuando un cliente llega a la agenda por ESTA
 * respuesta. Los datos generales se heredan (no se vuelven a marcar en cada
 * ruta); aquí solo se eligen los extra de esta ruta.
 */
export const ExitLeadFieldsPanel = ({
    exit,
    tree,
    fields,
    objective,
    siblingExits,
    onFieldsChange,
    onEditGeneral,
}: {
    exit: QualifyingExit;
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    /** Otras salidas a agenda de la misma pregunta, para copiar sus datos. */
    siblingExits: QualifyingExit[];
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    onEditGeneral: () => void;
}) => {
    const [creating, setCreating] = useState(false);
    const [draft, setDraft] = useState<{ label: string; valueType: "text" | "number"; required: boolean }>({ label: "", valueType: "text", required: false });
    const data = leadFieldsForExit(tree, fields, exit.ref);
    const exitId = leadFieldExitRefId(exit.ref);
    // Candidatos: todo dato que NO se pide ya a todos. Correo y ciudad en
    // reuniones se piden siempre, así que nunca son «de una ruta».
    const candidates = fields.filter((field) => !(field.enabled && !hasLeadFieldCondition(field))
        && !isMeetingRequiredLeadField(field.fieldKey, objective)
        && field.valueType !== "file"
        && (field.fieldKey !== "custom" || field.label.trim()));
    const isOnThisExit = (field: LeadCaptureField) => field.enabled
        && exitRefsOfField(tree, field).some((ref) => leadFieldExitRefId(ref) === exitId);
    const toggle = (field: LeadCaptureField, on: boolean) =>
        onFieldsChange(setLeadFieldOnExit(tree, fields, leadFieldIdentity(field), exit.ref, on));
    const setRequired = (field: LeadCaptureField, required: boolean) => onFieldsChange(fields.map((item) =>
        leadFieldIdentity(item) === leadFieldIdentity(field) ? { ...item, required } : item));
    const createCustom = () => {
        const label = draft.label.trim();
        if (!label) return;
        const existing = fields.find((field) => field.fieldKey === "custom" && field.label.trim().toLowerCase() === label.toLowerCase());
        if (existing) {
            // Mismo significado = mismo dato: se reutiliza, no se duplica.
            const attached = setLeadFieldOnExit(tree, fields, leadFieldIdentity(existing), exit.ref, true);
            onFieldsChange(attached.map((item) => leadFieldIdentity(item) === leadFieldIdentity(existing) ? { ...item, required: draft.required } : item));
        } else {
            const created = { ...newCustomLeadField(fields, label, false), valueType: draft.valueType, required: draft.required };
            const withField = [...fields, created];
            onFieldsChange(setLeadFieldOnExit(tree, withField, leadFieldIdentity(created), exit.ref, true));
        }
        setCreating(false);
        setDraft({ label: "", valueType: "text", required: false });
    };
    const inherited = data.varies.filter((field) => !isOnThisExit(field));
    const askedHere = [...data.general, ...data.route];
    const otherSiblings = siblingExits.filter((sibling) => sibling.id !== exit.id);

    return (
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div>
                <p className="text-sm font-semibold text-[#071D4F]">Si responde «{exit.label}» → puede agendar</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">Antes de confirmar, el asistente pedirá estos datos. Los generales ya se piden en todas las rutas.</p>
            </div>

            <div className="rounded-xl border bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Datos generales (todas las rutas)</p>
                    <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={onEditGeneral}>Editar generales</Button>
                </div>
                <p className="mt-1 text-sm text-[#071D4F]">{data.general.length ? listNames(data.general).join(", ") : "Ninguno todavía"}</p>
            </div>

            <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-[#071D4F]">Datos extra de esta ruta</legend>
                {candidates.length === 0 && <p className="text-xs text-muted-foreground">Todos tus datos ya se piden en todas las rutas. Crea un dato propio si esta ruta necesita algo más.</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                    {candidates.map((field) => {
                        const on = isOnThisExit(field);
                        const id = `exit-${exitId}-${leadFieldIdentity(field)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                        return (
                            <div key={leadFieldIdentity(field)} className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm ${on ? "border-primary bg-primary/5" : "bg-white"}`}>
                                <Checkbox id={id} checked={on} onCheckedChange={(checked) => toggle(field, Boolean(checked))} />
                                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-medium text-[#071D4F]">{fieldName(field)}</label>
                                {on && (
                                    <button
                                        type="button"
                                        aria-pressed={field.required}
                                        aria-label={`${fieldName(field)}: ${field.required ? "obligatorio" : "opcional"}. Cambiar`}
                                        onClick={() => setRequired(field, !field.required)}
                                        className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${field.required ? "border-primary bg-primary text-white" : "border-border bg-white text-muted-foreground"}`}
                                    >
                                        {field.required ? "Obligatorio" : "Opcional"}
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreating(true)}>
                    <Plus className="mr-1 h-4 w-4" />Agregar otro dato
                </Button>
                <p className="text-xs text-muted-foreground">Marca los datos que solo necesita esta respuesta. «Obligatorio» u «Opcional» se aplica al dato en todas las respuestas donde lo pidas.</p>
            </fieldset>

            {otherSiblings.length > 0 && (
                <div className="space-y-2 rounded-xl border border-dashed bg-white/60 p-3">
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Copy className="h-4 w-4 flex-none" aria-hidden />
                        ¿Esta respuesta necesita los mismos datos extra que otra? Cópialos con un clic en vez de marcarlos otra vez:
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {otherSiblings.map((sibling) => (
                            <Button
                                key={sibling.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-10"
                                onClick={() => onFieldsChange(copyExitLeadFields(tree, fields, sibling.ref, exit.ref))}
                            >
                                Copiar los datos extra de «{sibling.label}»
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            <Dialog open={creating} onOpenChange={setCreating}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Nuevo dato para «{exit.label}»</DialogTitle>
                        <DialogDescription>
                            El asistente lo pedirá solo a quien llegue a la agenda por esta respuesta. Después podrás
                            marcarlo también en otras respuestas.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor={`new-field-${exitId}`}>Nombre del dato que verá el cliente</Label>
                            <Input
                                id={`new-field-${exitId}`}
                                value={draft.label}
                                maxLength={60}
                                placeholder="Ej: placa del vehículo"
                                onChange={(event) => setDraft((value) => ({ ...value, label: event.target.value }))}
                                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); createCustom(); } }}
                            />
                            <p className="text-xs text-muted-foreground">Escribe solo el dato; el asistente formulará la pregunta.</p>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Tipo de respuesta</Label>
                            <Select value={draft.valueType} onValueChange={(value) => setDraft((current) => ({ ...current, valueType: value as "text" | "number" }))}>
                                <SelectTrigger aria-label="Tipo de respuesta"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="text">Texto libre</SelectItem>
                                    <SelectItem value="number">Número</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Número sirve para cantidades (personas, vehículos); no lo uses para teléfonos o identificaciones.</p>
                        </div>
                        <label className="flex items-start gap-3 rounded-xl border bg-white p-3 text-sm">
                            <Checkbox className="mt-0.5" checked={draft.required} onCheckedChange={(checked) => setDraft((value) => ({ ...value, required: Boolean(checked) }))} />
                            <span>
                                <span className="block font-semibold text-[#071D4F]">¿Es obligatorio para agendar?</span>
                                <span className="mt-1 block text-xs text-muted-foreground">Si es opcional, se pedirá igual, pero el cliente podrá continuar sin darlo.</span>
                            </span>
                        </label>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancelar</Button>
                        <Button type="button" disabled={!draft.label.trim()} onClick={createCustom}>Agregar dato</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {inherited.length > 0 && (
                <p className="text-xs leading-5 text-muted-foreground">
                    También se pedirá, según la respuesta anterior del cliente: {listNames(inherited).join(", ")}.
                </p>
            )}

            <div className="flex items-start gap-2 rounded-xl bg-white p-3 text-sm text-[#071D4F]">
                <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden />
                <p>
                    Cuando alguien llegue por «{exit.label}» le pediremos: <strong>{askedHere.length ? listNames(askedHere).join(", ") : "ningún dato"}</strong>.
                    {objective === "meetings" && " Correo y ciudad siempre se piden para enviar la invitación."}
                </p>
            </div>
        </div>
    );
};
