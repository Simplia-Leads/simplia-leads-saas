import { Check } from "lucide-react";

export type WizardStage =
    | "before_start"
    | "sources"
    | "processing"
    | "gaps"
    | "internal"
    | "catalog"
    | "qualifying"
    | "objective"
    | "locations"
    | "agenda"
    | "lead_fields"
    | "style"
    | "generate"
    | "review"
    | "connect";

export const STAGES: Array<{ key: WizardStage; label: string }> = [
    { key: "before_start", label: "Antes de empezar" },
    { key: "sources", label: "Fuentes" },
    { key: "processing", label: "Análisis" },
    { key: "gaps", label: "Confirmar información" },
    { key: "internal", label: "Datos internos" },
    { key: "catalog", label: "Productos y servicios" },
    { key: "qualifying", label: "Preguntas filtro" },
    { key: "objective", label: "Objetivo" },
    { key: "locations", label: "Sedes" },
    { key: "agenda", label: "Agenda" },
    { key: "lead_fields", label: "Datos del lead" },
    { key: "style", label: "Estilo" },
    { key: "generate", label: "Generar" },
    { key: "review", label: "Activar asistente" },
    { key: "connect", label: "Activación" },
];

export const WizardProgress = ({
    stage,
    stages = STAGES,
    canVisitStage,
    isStageFilled,
    onSelectStage,
}: {
    stage: WizardStage;
    stages?: typeof STAGES;
    canVisitStage?: (stage: WizardStage) => boolean;
    isStageFilled?: (stage: WizardStage) => boolean;
    onSelectStage?: (stage: WizardStage) => void;
}) => {
    const active = stages.findIndex((item) => item.key === stage);
    return (
        <div className="mb-8 overflow-x-auto pb-2 custom-scrollbar">
            <div className="flex items-center">
                {stages.map((item, index) => {
                    const selectable = Boolean(canVisitStage?.(item.key));
                    const isActive = index === active;
                    const isCompleted = isStageFilled ? isStageFilled(item.key) : index < active;
                    const circleClass = isActive
                        ? "gradient-primary text-primary-foreground ring-4 ring-primary/15 shadow-card-hover animate-pulse-glow"
                        : isCompleted
                            ? "bg-success text-success-foreground shadow-card"
                            : "bg-muted text-muted-foreground";
                    const labelClass = isActive
                        ? "font-semibold text-primary"
                        : isCompleted
                            ? "font-medium text-success"
                            : "text-muted-foreground";
                    return (
                        <div key={item.key} className="flex flex-1 items-center last:flex-none">
                            <button
                                type="button"
                                disabled={!selectable}
                                onClick={() => onSelectStage?.(item.key)}
                                className={`flex items-center gap-2 rounded-full text-left transition-colors duration-300 ${selectable ? "cursor-pointer hover:text-primary" : "cursor-default"}`}
                                title={selectable ? `Ir a ${item.label}` : undefined}
                            >
                                <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-all duration-300 ${circleClass}`}>
                                    {isCompleted ? <Check key="check" className="h-4 w-4 animate-scale-in" /> : <span key="number">{index + 1}</span>}
                                </div>
                                <span className={`whitespace-nowrap text-sm transition-colors duration-300 ${labelClass}`}>{item.label}</span>
                            </button>
                            {index < stages.length - 1 && <div className={`mx-3 h-px flex-1 transition-colors duration-500 ${isCompleted ? "bg-success" : "bg-border"}`} />}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
