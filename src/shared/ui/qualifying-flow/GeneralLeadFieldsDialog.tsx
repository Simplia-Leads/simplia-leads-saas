import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { hasLeadFieldCondition, leadFieldGeneralScope } from "@/domain/bre/leadFieldConditions";
import {
    applyLeadFieldPatch,
    isMeetingRequiredLeadField,
    newCustomLeadField,
    type LeadCaptureField,
    type LeadFieldObjective,
} from "@/domain/bre/leadCaptureFields";
import {
    generalLeadFields,
    leadFieldIdentity,
    setBookingGeneral,
    setHandoffGeneral,
    type GeneralLeadFieldsStage,
} from "@/domain/bre/qualifyingFlow";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { LeadFieldCard, STANDARD_FIELD_KEYS } from "./LeadFieldCard";

const OWN_SECTION = "propios";

const fieldName = (field: LeadCaptureField) => field.label.trim() || "Dato sin nombre";

/**
 * «Datos generales»: los que el asistente pide en TODA ruta que llega a la
 * agenda. Se abre centrado y recorre los datos por secciones, uno a la vez,
 * igual que el paso «Datos que pedirá» (misma tarjeta, misma tabla).
 *
 * Con `mode="handoff"` (2026-11-19) es «Datos generales para pasar al equipo»:
 * los mismos datos ya definidos, elegidos aparte para las respuestas que pasan
 * al equipo después de pedir los datos. Cada dato guarda dónde se pide en
 * `generalScope`; marcar uno aquí no lo agrega ni lo quita de la agenda.
 */
export const GeneralLeadFieldsDialog = ({
    open,
    onOpenChange,
    fields,
    objective,
    onFieldsChange,
    showAdminControls = false,
    mode = "booking",
    handoffExists = false,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    /** platform_admin fuera de view-as: ve todos los controles y la clave interna. */
    showAdminControls?: boolean;
    mode?: GeneralLeadFieldsStage;
    /** Alguna respuesta pasa al equipo pidiendo datos: hay dos selecciones, la de la agenda y la del equipo. */
    handoffExists?: boolean;
}) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        {mode === "handoff" ? (
            <HandoffGeneralFields fields={fields} objective={objective} onFieldsChange={onFieldsChange} onDone={() => onOpenChange(false)} />
        ) : (
            <BookingGeneralFields
                fields={fields}
                objective={objective}
                onFieldsChange={onFieldsChange}
                showAdminControls={showAdminControls}
                handoffExists={handoffExists}
                onDone={() => onOpenChange(false)}
            />
        )}
    </Dialog>
);

const BookingGeneralFields = ({
    fields,
    objective,
    onFieldsChange,
    showAdminControls,
    handoffExists,
    onDone,
}: {
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    showAdminControls: boolean;
    handoffExists: boolean;
    onDone: () => void;
}) => {
    const sections = [
        ...STANDARD_FIELD_KEYS.filter((key) => fields.some((field) => field.fieldKey === key)),
        OWN_SECTION,
    ];
    const [section, setSection] = useState<string>(sections[0]);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const current = sections.includes(section) ? section : sections[0];
    const index = sections.indexOf(current);
    const toggle = (identity: string) => setExpanded((value) => {
        const next = new Set(value);
        if (next.has(identity)) next.delete(identity);
        else next.add(identity);
        return next;
    });
    // Un dato que solo se pide antes de pasar al equipo se ve apagado aquí: en la agenda no se pide.
    const teamOnly = (field: LeadCaptureField) => handoffExists && field.enabled && !hasLeadFieldCondition(field)
        && leadFieldGeneralScope(field) === "handoff";
    const update = (position: number, patch: Partial<LeadCaptureField>) => onFieldsChange(fields.map((field, at) => {
        if (at !== position) return field;
        if (handoffExists && patch.enabled !== undefined) {
            // Encender o apagar en la agenda no toca la selección del equipo ni su «obligatorio».
            const { enabled, required: _required, ...rest } = patch;
            const [toggled] = setBookingGeneral([field], leadFieldIdentity(field), Boolean(enabled), true);
            return applyLeadFieldPatch(toggled, rest, objective);
        }
        return applyLeadFieldPatch(field, patch, objective);
    }));
    const makeGeneral = (position: number) => onFieldsChange(fields.map((field, at) => at === position
        ? { ...field, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], generalScope: "all" }
        : field));
    const visible = fields
        .map((field, position) => ({ field, position }))
        .filter(({ field }) => (current === OWN_SECTION ? field.fieldKey === "custom" : field.fieldKey === current));
    const label = (key: string) => key === OWN_SECTION
        ? `Datos propios${fields.some((field) => field.fieldKey === "custom") ? ` (${fields.filter((field) => field.fieldKey === "custom").length})` : ""}`
        : fields.find((field) => field.fieldKey === key)?.label || key;
    const general = new Set(generalLeadFields(fields, "booking").map(leadFieldIdentity));

    return (
        <DialogContent className="flex max-h-[92dvh] w-[96vw] max-w-3xl flex-col gap-4 overflow-hidden">
            <DialogHeader>
                <DialogTitle>{handoffExists ? "Datos generales para agendar" : "Datos generales"}</DialogTitle>
                <DialogDescription>
                    Se piden a todo cliente que llegue a la agenda, por cualquier respuesta. Los datos que solo
                    necesita una respuesta se eligen dentro de esa pregunta.
                    {handoffExists && " Los datos para pasar al equipo se eligen aparte, en «Datos generales para pasar al equipo»."}
                </DialogDescription>
            </DialogHeader>
            <SubStepNav
                label="Datos del lead"
                current={current}
                onSelect={setSection}
                items={sections.map((key, at) => ({
                    key,
                    label: label(key),
                    done: key !== OWN_SECTION && fields.some((field) => field.fieldKey === key && general.has(leadFieldIdentity(field))) && at !== index,
                }))}
            />
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                {current === OWN_SECTION && (
                    <p className="text-sm text-muted-foreground">
                        Un dato que tu negocio necesita y que no está en la lista estándar. Si solo lo necesita una
                        respuesta (por ejemplo, la placa en seguro vehicular), créalo mejor dentro de esa respuesta.
                    </p>
                )}
                {visible.map(({ field, position }) => {
                    const identity = field.customKey || `custom-${position}`;
                    const shown = teamOnly(field) ? { ...field, enabled: false, required: false } : field;
                    return (
                        <div key={`${field.fieldKey}-${field.customKey ?? position}`} className="space-y-1">
                            <LeadFieldCard
                                field={shown}
                                index={position}
                                objective={objective}
                                showAdminOnlyFields={showAdminControls}
                                showInternalKey={showAdminControls}
                                expanded={expanded.has(identity)}
                                onToggleExpanded={() => toggle(identity)}
                                onRemove={() => onFieldsChange(fields.filter((_, at) => at !== position))}
                                onChange={(patch) => update(position, patch)}
                                onMakeGeneral={() => makeGeneral(position)}
                            />
                            {teamOnly(field) && (
                                <p className="px-1 text-xs text-muted-foreground">Hoy solo se pide antes de pasar al equipo. Actívalo para pedirlo también al agendar.</p>
                            )}
                        </div>
                    );
                })}
                {current === OWN_SECTION && (
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => {
                        const created = { ...newCustomLeadField(fields), generalScope: handoffExists ? "booking" as const : "all" as const };
                        onFieldsChange([...fields, created]);
                        setExpanded((value) => new Set(value).add(created.customKey as string));
                    }}><Plus className="mr-2 h-4 w-4" />Agregar un dato propio para todas las rutas</Button>
                )}
            </div>
            <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
                <Button type="button" variant="outline" className="min-h-11" disabled={index <= 0} onClick={() => setSection(sections[index - 1])}>
                    <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                </Button>
                {index < sections.length - 1 ? (
                    <Button type="button" className="min-h-11" onClick={() => setSection(sections[index + 1])}>
                        Siguiente dato<ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                ) : (
                    <Button type="button" className="min-h-11" onClick={onDone}>Listo</Button>
                )}
            </DialogFooter>
        </DialogContent>
    );
};

/**
 * La selección del equipo: una lista de casillas sobre los datos ya definidos. Un dato de ruta no aparece (se
 * marca dentro de su respuesta) y uno del inicio de la conversación ya se pide a todos.
 */
const HandoffGeneralFields = ({
    fields,
    objective,
    onFieldsChange,
    onDone,
}: {
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    onDone: () => void;
}) => {
    const [draft, setDraft] = useState("");
    const chosen = new Set(generalLeadFields(fields, "handoff").map(leadFieldIdentity));
    const candidates = fields.filter((field) => !(field.enabled && hasLeadFieldCondition(field))
        && field.valueType !== "file"
        && (field.fieldKey !== "custom" || field.label.trim()));
    const setRequired = (field: LeadCaptureField, required: boolean) => onFieldsChange(fields.map((item) =>
        leadFieldIdentity(item) === leadFieldIdentity(field) ? { ...item, required } : item));
    const create = () => {
        const label = draft.trim();
        if (!label) return;
        const existing = fields.find((field) => field.fieldKey === "custom" && field.label.trim().toLowerCase() === label.toLowerCase());
        if (existing) {
            // Mismo significado = mismo dato: se reutiliza, no se duplica.
            onFieldsChange(setHandoffGeneral(fields, leadFieldIdentity(existing), true));
        } else {
            onFieldsChange([...fields, { ...newCustomLeadField(fields, label, true), generalScope: "handoff" }]);
        }
        setDraft("");
    };

    return (
        <DialogContent className="flex max-h-[92dvh] w-[96vw] max-w-2xl flex-col gap-4 overflow-hidden">
            <DialogHeader>
                <DialogTitle>Datos generales para pasar al equipo</DialogTitle>
                <DialogDescription>
                    El asistente los pide antes de avisar a tu equipo, a todo cliente que elija una respuesta con
                    «Pedir datos antes de pasar al equipo». Son los mismos datos que ya definiste: aquí solo eliges
                    cuáles, sin cambiar lo que se pide al agendar. Los datos que solo necesita una respuesta se marcan
                    dentro de esa respuesta.
                </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {candidates.map((field) => {
                    const identity = leadFieldIdentity(field);
                    const atStart = field.enabled && field.captureTiming === "conversation_start";
                    const on = chosen.has(identity);
                    const locked = isMeetingRequiredLeadField(field.fieldKey, objective);
                    const id = `team-${identity}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                    return (
                        <div key={identity} className={`flex min-h-12 flex-wrap items-center gap-3 rounded-xl border p-3 text-sm ${on ? "border-primary bg-primary/5" : "bg-white"}`}>
                            <Checkbox id={id} checked={on} disabled={atStart}
                                onCheckedChange={(checked) => onFieldsChange(setHandoffGeneral(fields, identity, Boolean(checked)))} />
                            <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-medium text-[#071D4F]">
                                {fieldName(field)}
                                {atStart && <span className="block text-xs font-normal text-muted-foreground">Se pide al inicio de la conversación a todos.</span>}
                                {locked && !atStart && <span className="block text-xs font-normal text-muted-foreground">Al agendar se pide siempre (la invitación lo necesita). Aquí decides si también antes de pasar al equipo.</span>}
                            </label>
                            {on && !atStart && (
                                <button
                                    type="button"
                                    aria-pressed={field.required}
                                    disabled={locked}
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
                <p className="text-xs text-muted-foreground">
                    «Obligatorio» u «Opcional» es uno por dato: vale igual al agendar y antes de pasar al equipo.
                </p>
                <div className="grid gap-1.5 rounded-xl border bg-white p-3">
                    <Label htmlFor="team-new-field">Otro dato que tu equipo necesita</Label>
                    <div className="flex flex-wrap gap-2">
                        <Input
                            id="team-new-field"
                            className="min-w-0 flex-1"
                            value={draft}
                            maxLength={60}
                            placeholder="Ej: horario para llamarle"
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); create(); } }}
                        />
                        <Button type="button" variant="outline" className="min-h-10" disabled={!draft.trim()} onClick={create}>
                            <Plus className="mr-1 h-4 w-4" />Agregar
                        </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">Se pedirá solo antes de pasar al equipo. Escribe solo el dato; el asistente formulará la pregunta.</p>
                </div>
            </div>
            <DialogFooter>
                <Button type="button" className="min-h-11" onClick={onDone}>Listo</Button>
            </DialogFooter>
        </DialogContent>
    );
};
