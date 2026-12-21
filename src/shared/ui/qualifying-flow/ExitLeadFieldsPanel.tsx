import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, Lock, Plus } from "lucide-react";
import { hasLeadFieldCondition, leadFieldExitRefId, leadFieldGeneralScope, leadFieldStorageKey } from "@/domain/bre/leadFieldConditions";
import {
    exitRefsOfField,
    leadFieldIdentity,
    leadFieldsForExit,
    setHandoffExitField,
    setLeadFieldOnExit,
    teamFieldsForExit,
    type QualifyingExit,
} from "@/domain/bre/qualifyingFlow";
import { MEETING_REQUIRED_REASON, TEAM_OPTIONAL_NOTE } from "@/domain/bre/qualifyingEditor";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { isMeetingRequiredLeadField, newCustomLeadField } from "@/domain/bre/leadCaptureFields";

const fieldName = (field: LeadCaptureField) => field.label.trim() || "Dato sin nombre";
const listNames = (fields: LeadCaptureField[]) => fields.map((field) => `${fieldName(field)}${field.required ? "*" : ""}`);

const exitTitle = (exit: QualifyingExit) => exit.ref.exit === "fallback" ? "Si no responde ninguna opción clara"
    : exit.ref.exit === "completion" ? "Después de su respuesta" : `Si responde «${exit.label}»`;

/**
 * Qué datos pedirá el asistente en ESTA respuesta. Si llega a la agenda, los
 * datos generales se heredan (no se vuelven a marcar en cada ruta) y aquí solo
 * se eligen los extra de esta ruta. Si pasa al equipo pidiendo datos
 * (2026-11-19), la respuesta elige sus propios datos de todos los definidos:
 * una puede pedir solo el celular y otra solo el nombre. Cada respuesta se
 * pliega para no saturar el paso cuando la pregunta tiene muchas.
 */
export const ExitLeadFieldsPanel = ({
    exit,
    tree,
    fields,
    objective,
    defaultOpen = false,
    onFieldsChange,
    onFlowChange,
    onEditGeneral,
}: {
    exit: QualifyingExit;
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    defaultOpen?: boolean;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    /** Árbol y datos juntos: lo que pide una respuesta que pasa al equipo vive en el árbol. */
    onFlowChange: (tree: QualifyingTree, fields: LeadCaptureField[]) => void;
    onEditGeneral: () => void;
}) => {
    const [open, setOpen] = useState(defaultOpen);
    const [creating, setCreating] = useState(false);
    const [draft, setDraft] = useState<{ label: string; valueType: "text" | "number"; required: boolean }>({ label: "", valueType: "text", required: false });
    const exitId = leadFieldExitRefId(exit.ref);
    // «Pedir datos antes de pasar al equipo»: la salida no agenda, avisa al equipo con lo que elija aquí.
    const toTeam = exit.destination.kind === "handoff";
    const setRequired = (field: LeadCaptureField, required: boolean) => onFieldsChange(fields.map((item) =>
        leadFieldIdentity(item) === leadFieldIdentity(field) ? { ...item, required } : item));
    const attach = (nextFields: LeadCaptureField[], field: LeadCaptureField) => {
        if (toTeam) {
            const result = setHandoffExitField(tree, nextFields, exit.ref, leadFieldIdentity(field), true);
            onFlowChange(result.tree, result.fields);
        } else {
            onFieldsChange(setLeadFieldOnExit(tree, nextFields, leadFieldIdentity(field), exit.ref, true));
        }
    };
    const createCustom = () => {
        const label = draft.label.trim();
        if (!label) return;
        const existing = fields.find((field) => field.fieldKey === "custom" && field.label.trim().toLowerCase() === label.toLowerCase());
        if (existing) {
            // Mismo significado = mismo dato: se reutiliza, no se duplica.
            const withRequired = fields.map((item) => leadFieldIdentity(item) === leadFieldIdentity(existing) ? { ...item, required: draft.required } : item);
            attach(withRequired, existing);
        } else {
            const created = { ...newCustomLeadField(fields, label, false), valueType: draft.valueType, required: draft.required };
            attach([...fields, created], created);
        }
        setCreating(false);
        setDraft({ label: "", valueType: "text", required: false });
    };

    // Hacia el equipo, correo y ciudad se piden o no; hacia la reunión van siempre y no se tocan.
    const optionalToTeam = (field: LeadCaptureField) => toTeam && isMeetingRequiredLeadField(field.fieldKey, objective);
    const requiredPill = (field: LeadCaptureField) => optionalToTeam(field) ? (
        <span className="rounded-full border border-dashed px-3 py-1 text-xs font-medium text-muted-foreground">Si lo pides, es obligatorio</span>
    ) : (
        <button
            type="button"
            aria-pressed={field.required}
            disabled={isMeetingRequiredLeadField(field.fieldKey, objective)}
            aria-label={`${fieldName(field)}: ${field.required ? "obligatorio" : "opcional"}. Cambiar`}
            onClick={() => setRequired(field, !field.required)}
            className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${field.required ? "border-primary bg-primary text-white" : "border-border bg-white text-muted-foreground"}`}
        >
            {field.required ? "Obligatorio" : "Opcional"}
        </button>
    );

    // ---- Respuesta que pasa al equipo: su propia lista. ----
    const teamFields = toTeam ? teamFieldsForExit(tree, fields, exit.ref) : [];
    const teamKeys = new Set(teamFields.map(leadFieldStorageKey));
    const teamCandidates = fields.filter((field) => field.valueType !== "file" && (field.fieldKey !== "custom" || field.label.trim()));
    const toggleTeam = (field: LeadCaptureField, on: boolean) => {
        const result = setHandoffExitField(tree, fields, exit.ref, leadFieldIdentity(field), on);
        onFlowChange(result.tree, result.fields);
    };

    // ---- Respuesta que llega a la agenda: generales + extras de la ruta. ----
    const data = toTeam ? null : leadFieldsForExit(tree, fields, exit.ref);
    const candidates = fields.filter((field) => !(field.enabled && !hasLeadFieldCondition(field))
        && !isMeetingRequiredLeadField(field.fieldKey, objective)
        && field.valueType !== "file"
        && (field.fieldKey !== "custom" || field.label.trim()));
    const isOnThisExit = (field: LeadCaptureField) => field.enabled
        && exitRefsOfField(tree, field).some((ref) => leadFieldExitRefId(ref) === exitId);
    const toggle = (field: LeadCaptureField, on: boolean) =>
        onFieldsChange(setLeadFieldOnExit(tree, fields, leadFieldIdentity(field), exit.ref, on));
    // Un dato que hoy solo pide alguna respuesta que pasa al equipo no es extra de una ruta a la agenda.
    const teamOnly = fields.filter((field) => field.enabled && !hasLeadFieldCondition(field)
        && leadFieldGeneralScope(field) === "handoff" && field.valueType !== "file");
    const inherited = data ? data.varies.filter((field) => !isOnThisExit(field)) : [];
    const askedHere = toTeam ? teamFields : data ? [...data.general, ...data.route] : [];
    const extraCount = data?.route.length ?? 0;
    const meetingLocked = objective === "meetings" ? fields.filter((field) => isMeetingRequiredLeadField(field.fieldKey, objective)) : [];

    return (
        <Collapsible open={open} onOpenChange={setOpen} className="rounded-2xl border border-emerald-200 bg-emerald-50/40">
            <CollapsibleTrigger className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl p-4 text-left">
                <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#071D4F]">
                        {exitTitle(exit)} → {toTeam ? "pasa a tu equipo después de pedir los datos" : "puede agendar"}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                        {toTeam
                            ? (teamFields.length ? `${teamFields.length} ${teamFields.length === 1 ? "dato elegido" : "datos elegidos"}` : "Ningún dato elegido")
                            : extraCount ? `${extraCount} ${extraCount === 1 ? "dato extra" : "datos extra"} además de los generales` : "Solo los datos generales"}
                    </span>
                </span>
                <ChevronDown className={`h-5 w-5 flex-none text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 px-4 pb-4">
                {toTeam ? (
                    <fieldset className="min-w-0 space-y-2">
                        <legend className="text-sm font-semibold text-[#071D4F]">¿Qué datos pide esta respuesta antes de avisar a tu equipo?</legend>
                        <p className="text-xs leading-5 text-muted-foreground">
                            Elige solo los que tu equipo necesita para este caso. Cada respuesta que pasa a tu equipo tiene su
                            propia lista; empieza con tus datos generales y puedes quitar o sumar.
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {teamCandidates.map((field) => {
                                const on = teamKeys.has(leadFieldStorageKey(field));
                                const id = `team-${exitId}-${leadFieldIdentity(field)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                                return (
                                    <div key={leadFieldIdentity(field)} className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm ${on ? "border-primary bg-primary/5" : "bg-white"}`}>
                                        <Checkbox id={id} checked={on} onCheckedChange={(checked) => toggleTeam(field, Boolean(checked))} />
                                        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-medium text-[#071D4F]">
                                            {fieldName(field)}
                                            {optionalToTeam(field) && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Opcional</span>}
                                        </label>
                                        {on && requiredPill(field)}
                                    </div>
                                );
                            })}
                        </div>
                        {objective === "meetings" && <p className="text-xs leading-5 text-muted-foreground">{TEAM_OPTIONAL_NOTE}</p>}
                        <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreating(true)}>
                            <Plus className="mr-1 h-4 w-4" />Agregar otro dato
                        </Button>
                        <p className="text-xs text-muted-foreground">«Obligatorio» u «Opcional» se aplica al dato en todas las respuestas donde lo pidas.</p>
                    </fieldset>
                ) : (
                    <>
                        <p className="text-xs leading-5 text-muted-foreground">
                            Antes de confirmar, el asistente pedirá estos datos. Los generales ya se piden en todas las rutas
                            que llegan a la agenda.
                        </p>
                        <div className="rounded-xl border bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Datos generales (todas las rutas)</p>
                                <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={onEditGeneral}>Editar generales</Button>
                            </div>
                            <p className="mt-1 text-sm text-[#071D4F]">{data?.general.length ? listNames(data.general).join(", ") : "Ninguno todavía"}</p>
                        </div>
                        {meetingLocked.length > 0 && (
                            <div className="rounded-xl border bg-white p-3" role="group" aria-label="Datos que se piden siempre hacia la reunión">
                                <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Se piden siempre hacia la reunión</p>
                                <ul className="mt-2 space-y-1.5">
                                    {meetingLocked.map((field) => (
                                        <li key={leadFieldIdentity(field)} className="flex items-center gap-2 text-sm font-medium text-[#071D4F]">
                                            <Lock className="h-3.5 w-3.5 flex-none text-muted-foreground" aria-hidden />
                                            {fieldName(field)}
                                            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white">Obligatorio</span>
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-2 text-xs text-muted-foreground">{MEETING_REQUIRED_REASON}</p>
                            </div>
                        )}
                        <fieldset className="min-w-0 space-y-2">
                            <legend className="text-sm font-semibold text-[#071D4F]">Datos extra de esta ruta</legend>
                            {candidates.length === 0 && teamOnly.length === 0 && <p className="text-xs text-muted-foreground">Todos tus datos ya se piden en todas las rutas. Crea un dato propio si esta ruta necesita algo más.</p>}
                            <div className="grid gap-2 sm:grid-cols-2">
                                {candidates.map((field) => {
                                    const on = isOnThisExit(field);
                                    const id = `exit-${exitId}-${leadFieldIdentity(field)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                                    return (
                                        <div key={leadFieldIdentity(field)} className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm ${on ? "border-primary bg-primary/5" : "bg-white"}`}>
                                            <Checkbox id={id} checked={on} onCheckedChange={(checked) => toggle(field, Boolean(checked))} />
                                            <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-medium text-[#071D4F]">{fieldName(field)}</label>
                                            {on && requiredPill(field)}
                                        </div>
                                    );
                                })}
                                {teamOnly.map((field) => (
                                    <div key={`team-only-${leadFieldIdentity(field)}`} className="flex min-h-12 items-start gap-3 rounded-xl border border-dashed bg-muted/30 p-3 text-sm text-muted-foreground">
                                        <Checkbox checked={false} disabled aria-label={`${fieldName(field)}: no se pide en esta respuesta`} className="mt-0.5" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block font-medium">{fieldName(field)}</span>
                                            <span className="block text-xs">Hoy solo lo pide alguna respuesta que pasa a tu equipo. Para pedirlo aquí, actívalo en los datos generales.</span>
                                        </span>
                                    </div>
                                ))}
                            </div>
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreating(true)}>
                                <Plus className="mr-1 h-4 w-4" />Agregar otro dato
                            </Button>
                            <p className="text-xs text-muted-foreground">Marca los datos que solo necesita esta respuesta. «Obligatorio» u «Opcional» se aplica al dato en todas las respuestas donde lo pidas.</p>
                        </fieldset>
                        {inherited.length > 0 && (
                            <p className="text-xs leading-5 text-muted-foreground">
                                También se pedirá, según la respuesta anterior del cliente: {listNames(inherited).join(", ")}.
                            </p>
                        )}
                    </>
                )}

                <Dialog open={creating} onOpenChange={setCreating}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Nuevo dato para «{exit.label}»</DialogTitle>
                            <DialogDescription>
                                {toTeam
                                    ? "El asistente lo pedirá en esta respuesta, antes de pasar el caso a tu equipo."
                                    : "El asistente lo pedirá solo a quien llegue a la agenda por esta respuesta."}
                                {" "}Después podrás marcarlo también en otras respuestas.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor={`new-field-${exitId}`}>Nombre del dato que verá el cliente</Label>
                                <Input
                                    id={`new-field-${exitId}`}
                                    value={draft.label}
                                    maxLength={60}
                                    placeholder={toTeam ? "Ej: horario para llamarle" : "Ej: placa del vehículo"}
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
                                    <span className="block font-semibold text-[#071D4F]">{toTeam ? "¿Es obligatorio antes de pasarlo al equipo?" : "¿Es obligatorio para agendar?"}</span>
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
            </CollapsibleContent>

            <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl bg-white p-3 text-sm text-[#071D4F]">
                {toTeam && !askedHere.length
                    ? <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amber-600" aria-hidden />
                    : <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden />}
                <p>
                    {toTeam
                        ? (askedHere.length
                            ? <>Antes de avisar a tu equipo le pediremos: <strong>{listNames(askedHere).join(", ")}</strong>.</>
                            : "No pide ningún dato: pasa directo a tu equipo. Marca al menos uno o desmarca «Pedir datos antes de pasar al equipo».")
                        : <>Cuando alguien llegue por «{exit.label}» le pediremos: <strong>{askedHere.length ? listNames(askedHere).join(", ") : "ningún dato"}</strong>.
                            {objective === "meetings" && " Correo y ciudad siempre se piden para enviar la invitación."}</>}
                </p>
            </div>
        </Collapsible>
    );
};
