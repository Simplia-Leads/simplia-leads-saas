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
import { Input } from "@/components/ui/input";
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
    const [newLabel, setNewLabel] = useState("");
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
        const label = newLabel.trim();
        if (!label) return;
        const existing = fields.find((field) => field.fieldKey === "custom" && field.label.trim().toLowerCase() === label.toLowerCase());
        if (existing) {
            // Mismo significado = mismo dato: se reutiliza, no se duplica.
            toggle(existing, true);
        } else {
            const created = newCustomLeadField(fields, label, false);
            const withField = [...fields, created];
            onFieldsChange(setLeadFieldOnExit(tree, withField, leadFieldIdentity(created), exit.ref, true));
        }
        setNewLabel("");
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
                                        onClick={() => setRequired(field, !field.required)}
                                        className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${field.required ? "border-primary bg-primary text-white" : "border-border text-muted-foreground"}`}
                                    >
                                        Obligatorio
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                    <Input
                        value={newLabel}
                        maxLength={60}
                        aria-label="Nuevo dato propio para esta ruta"
                        placeholder="Otro dato (ej: placa del vehículo)"
                        className="min-h-11 min-w-0 flex-1"
                        onChange={(event) => setNewLabel(event.target.value)}
                        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); createCustom(); } }}
                    />
                    <Button type="button" variant="outline" className="min-h-11" disabled={!newLabel.trim()} onClick={createCustom}><Plus className="mr-1 h-4 w-4" />Agregar dato</Button>
                </div>
                <p className="text-xs text-muted-foreground">«Obligatorio» aplica al dato en todas las rutas donde lo pidas. Un dato propio se crea una sola vez y puedes reutilizarlo en otras respuestas.</p>
            </fieldset>

            {otherSiblings.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <Copy className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <Select onValueChange={(siblingId) => {
                        const source = otherSiblings.find((sibling) => sibling.id === siblingId);
                        if (source) onFieldsChange(copyExitLeadFields(tree, fields, source.ref, exit.ref));
                    }}>
                        <SelectTrigger className="min-h-10 w-auto min-w-[220px]" aria-label="Usar los mismos datos que otra respuesta"><SelectValue placeholder="Usar los mismos datos que…" /></SelectTrigger>
                        <SelectContent>
                            {otherSiblings.map((sibling) => <SelectItem key={sibling.id} value={sibling.id}>«{sibling.label}»</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            )}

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
