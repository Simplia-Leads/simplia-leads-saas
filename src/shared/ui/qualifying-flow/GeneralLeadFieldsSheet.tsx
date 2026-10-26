import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { applyLeadFieldPatch, newCustomLeadField } from "@/domain/bre/leadCaptureFields";
import { LeadFieldCard } from "./LeadFieldCard";

/**
 * «Datos generales»: los que el asistente pide en TODA ruta que llega a la
 * agenda. Es la misma tarjeta y la misma tabla que el paso «Datos que pedirá»;
 * solo cambia dónde se muestra.
 */
export const GeneralLeadFieldsSheet = ({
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
    const showAdmin = showAdminControls;
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const toggle = (identity: string) => setExpanded((current) => {
        const next = new Set(current);
        if (next.has(identity)) next.delete(identity);
        else next.add(identity);
        return next;
    });
    const update = (index: number, patch: Partial<LeadCaptureField>) =>
        onFieldsChange(fields.map((field, position) => (position === index ? applyLeadFieldPatch(field, patch, objective) : field)));

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
                <SheetHeader>
                    <SheetTitle>Datos generales</SheetTitle>
                    <SheetDescription>
                        Se piden en todas las rutas que llegan a la agenda. Los datos que solo necesita una respuesta se eligen dentro de esa pregunta.
                    </SheetDescription>
                </SheetHeader>
                <div className="mt-5 space-y-3">
                    {fields.map((field, index) => {
                        const identity = field.customKey || `custom-${index}`;
                        return (
                            <LeadFieldCard
                                key={`${field.fieldKey}-${field.customKey ?? index}`}
                                field={field}
                                index={index}
                                objective={objective}
                                showAdminOnlyFields={showAdmin}
                                showInternalKey={showAdmin}
                                expanded={expanded.has(identity)}
                                onToggleExpanded={() => toggle(identity)}
                                onRemove={() => onFieldsChange(fields.filter((_, position) => position !== index))}
                                onChange={(patch) => update(index, patch)}
                                onMakeGeneral={() => onFieldsChange(fields.map((item, position) => position === index
                                    ? { ...item, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [] }
                                    : item))}
                            />
                        );
                    })}
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => {
                        const created = newCustomLeadField(fields);
                        onFieldsChange([...fields, created]);
                        setExpanded((current) => new Set(current).add(created.customKey as string));
                    }}><Plus className="mr-2 h-4 w-4" />Agregar un dato propio para todas las rutas</Button>
                </div>
                <SheetFooter className="mt-6">
                    <Button type="button" size="lg" className="min-h-12" onClick={() => onOpenChange(false)}>Listo</Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
};
