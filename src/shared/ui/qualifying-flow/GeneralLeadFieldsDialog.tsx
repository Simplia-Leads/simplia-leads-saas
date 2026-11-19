import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { hasLeadFieldCondition, leadFieldGeneralScope, leadFieldStorageKey } from "@/domain/bre/leadFieldConditions";
import { applyLeadFieldPatch, newCustomLeadField, type LeadCaptureField, type LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { generalLeadFields, leadFieldIdentity, setBookingGeneral } from "@/domain/bre/qualifyingFlow";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { LeadFieldCard, STANDARD_FIELD_KEYS } from "./LeadFieldCard";

const OWN_SECTION = "propios";

/**
 * «Datos generales»: los que el asistente pide en TODA ruta que llega a la
 * agenda. Se abre centrado y recorre los datos por secciones, uno a la vez,
 * igual que el paso «Datos que pedirá» (misma tarjeta, misma tabla).
 *
 * Lo que pide cada respuesta que pasa al equipo se elige dentro de esa respuesta (2026-11-19). Un dato que pide
 * alguna de ellas no se pierde al apagarlo aquí: queda solo para el equipo (`generalScope: "handoff"`).
 */
export const GeneralLeadFieldsDialog = ({
    open,
    onOpenChange,
    fields,
    objective,
    onFieldsChange,
    showAdminControls = false,
    teamFieldKeys = new Set<string>(),
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    /** platform_admin fuera de view-as: ve todos los controles y la clave interna. */
    showAdminControls?: boolean;
    /** Datos que pide alguna respuesta que pasa al equipo (`teamFieldKeysInUse`). */
    teamFieldKeys?: Set<string>;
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
    const teamOnly = (field: LeadCaptureField) => field.enabled && !hasLeadFieldCondition(field)
        && leadFieldGeneralScope(field) === "handoff";
    const update = (position: number, patch: Partial<LeadCaptureField>) => onFieldsChange(fields.map((field, at) => {
        if (at !== position) return field;
        if (patch.enabled !== undefined) {
            // Encender o apagar en la agenda no toca lo que piden las respuestas que pasan al equipo.
            const { enabled, required: _required, ...rest } = patch;
            const [toggled] = setBookingGeneral([field], leadFieldIdentity(field), Boolean(enabled), teamFieldKeys.has(leadFieldStorageKey(field)));
            return applyLeadFieldPatch(toggled, toggled.enabled && !field.enabled ? { ...rest, required: _required } : rest, objective);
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
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] w-[96vw] max-w-3xl flex-col gap-4 overflow-hidden">
                <DialogHeader>
                    <DialogTitle>Datos generales</DialogTitle>
                    <DialogDescription>
                        Se piden a todo cliente que llegue a la agenda, por cualquier respuesta. Los datos que solo
                        necesita una respuesta, y lo que pide cada respuesta que pasa a tu equipo, se eligen dentro de esa
                        pregunta.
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
                                    <p className="px-1 text-xs text-muted-foreground">Hoy solo lo pide alguna respuesta que pasa a tu equipo. Actívalo para pedirlo también al agendar.</p>
                                )}
                            </div>
                        );
                    })}
                    {current === OWN_SECTION && (
                        <Button type="button" variant="outline" className="min-h-11" onClick={() => {
                            const created = newCustomLeadField(fields);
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
                        <Button type="button" className="min-h-11" onClick={() => onOpenChange(false)}>Listo</Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
