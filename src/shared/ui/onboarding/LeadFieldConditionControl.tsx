import { GitBranch } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { leadFieldConditionOptions, leadFieldConditionSummary, type LeadFieldCondition } from "@/domain/bre/leadFieldConditions";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";

export const LeadFieldConditionControl = ({
    field,
    qualifying,
    disabled = false,
    lockedReason,
    onChange,
}: {
    field: LeadFieldCondition;
    qualifying: QualifyingTree | null | undefined;
    disabled?: boolean;
    lockedReason?: string;
    onChange: (patch: LeadFieldCondition & { captureTiming?: "when_scheduling"; blocksEarlyFlow?: false }) => void;
}) => {
    const options = leadFieldConditionOptions(qualifying);
    const selected = options.find((option) =>
        option.captureVariable === field.conditionCaptureVariable
        && option.value === field.conditionValues?.[0]);
    const conditional = Boolean(field.conditionCaptureVariable && field.conditionValues?.length);
    const summary = leadFieldConditionSummary(field, options);

    return (
        <div className="space-y-3 rounded-xl border border-violet-200/70 bg-violet-50/45 p-3 md:col-span-2">
            <div className="flex items-start gap-2">
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                    <p className="text-sm font-semibold text-[#071D4F]">¿Cuándo debe pedir este dato?</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        Puedes pedirlo siempre al agendar o solo cuando una respuesta de Preguntas filtro coincida.
                    </p>
                </div>
            </div>
            {lockedReason ? (
                <div className="rounded-lg border bg-white p-3 text-xs leading-5 text-muted-foreground">{lockedReason}</div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                        <Label>Regla de aplicación</Label>
                        <Select
                            disabled={disabled}
                            value={conditional ? "conditional" : "always"}
                            onValueChange={(value) => onChange(value === "always"
                                ? { conditionCaptureVariable: null, conditionValues: [] }
                                : selected
                                    ? { conditionCaptureVariable: selected.captureVariable, conditionValues: [selected.value], captureTiming: "when_scheduling", blocksEarlyFlow: false }
                                    : options[0]
                                        ? { conditionCaptureVariable: options[0].captureVariable, conditionValues: [options[0].value], captureTiming: "when_scheduling", blocksEarlyFlow: false }
                                        : { conditionCaptureVariable: null, conditionValues: [] })}
                        >
                            <SelectTrigger aria-label="Regla para pedir este dato"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="always">Siempre que vaya a agendar</SelectItem>
                                <SelectItem value="conditional" disabled={!options.length}>Solo si una respuesta filtro coincide</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {conditional && (
                        <div className="space-y-1.5">
                            <Label>Respuesta que activa este dato</Label>
                            <Select
                                disabled={disabled || !options.length}
                                value={selected?.id || ""}
                                onValueChange={(id) => {
                                    const option = options.find((item) => item.id === id);
                                    if (option) onChange({ conditionCaptureVariable: option.captureVariable, conditionValues: [option.value], captureTiming: "when_scheduling", blocksEarlyFlow: false });
                                }}
                            >
                                <SelectTrigger aria-label="Respuesta filtro que activa el dato"><SelectValue placeholder={summary || "Selecciona una respuesta"} /></SelectTrigger>
                                <SelectContent>{options.map((option) => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            )}
            {!lockedReason && !options.length && (
                <p className="text-xs leading-5 text-muted-foreground">Primero activa Preguntas filtro y configura una respuesta que guarde información para habilitar condiciones.</p>
            )}
            {!lockedReason && conditional && summary && (
                <p className="rounded-lg bg-white px-3 py-2 text-xs font-medium text-[#071D4F]">Se pedirá únicamente si: {summary}.</p>
            )}
        </div>
    );
};
