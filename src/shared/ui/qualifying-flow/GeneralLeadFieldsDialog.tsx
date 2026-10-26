import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { hasLeadFieldCondition } from "@/domain/bre/leadFieldConditions";
import { applyLeadFieldPatch, newCustomLeadField, type LeadCaptureField, type LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { LeadFieldCard, STANDARD_FIELD_KEYS } from "./LeadFieldCard";

const OWN_SECTION = "propios";

/**
 * «Datos generales»: los que el asistente pide en TODA ruta que llega a la
 * agenda. Se abre centrado y recorre los datos por secciones, uno a la vez,
 * igual que el paso «Datos que pedirá» (misma tarjeta, misma tabla).
 */
export const GeneralLeadFieldsDialog = ({
    open,
    onOpenChange,
    fields,
    objective,
    onFieldsChange,
    showAdminControls = false,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    /** platform_admin fuera de view-as: ve todos los controles y la clave interna. */
    showAdminControls?: boolean;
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
    const update = (position: number, patch: Partial<LeadCaptureField>) =>
        onFieldsChange(fields.map((field, at) => (at === position ? applyLeadFieldPatch(field, patch, objective) : field)));
    const makeGeneral = (position: number) => onFieldsChange(fields.map((field, at) => at === position
        ? { ...field, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [] }
        : field));
    const visible = fields
        .map((field, position) => ({ field, position }))
        .filter(({ field }) => (current === OWN_SECTION ? field.fieldKey === "custom" : field.fieldKey === current));
    const label = (key: string) => key === OWN_SECTION
        ? `Datos propios${fields.some((field) => field.fieldKey === "custom") ? ` (${fields.filter((field) => field.fieldKey === "custom").length})` : ""}`
        : fields.find((field) => field.fieldKey === key)?.label || key;
    const isGeneral = (field: LeadCaptureField) => field.enabled && !hasLeadFieldCondition(field);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] w-[96vw] max-w-3xl flex-col gap-4 overflow-hidden">
                <DialogHeader>
                    <DialogTitle>Datos generales</DialogTitle>
                    <DialogDescription>
                        Se piden a todo cliente que llegue a la agenda, por cualquier respuesta. Los datos que solo
                        necesita una respuesta se eligen dentro de esa pregunta.
                    </DialogDescription>
                </DialogHeader>
                <SubStepNav
                    label="Datos del lead"
                    current={current}
                    onSelect={setSection}
                    items={sections.map((key, at) => ({
                        key,
                        label: label(key),
                        done: key !== OWN_SECTION && fields.some((field) => field.fieldKey === key && isGeneral(field)) && at !== index,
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
                        return (
                            <LeadFieldCard
                                key={`${field.fieldKey}-${field.customKey ?? position}`}
                                field={field}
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
