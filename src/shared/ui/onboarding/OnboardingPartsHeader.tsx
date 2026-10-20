import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Onboarding navigation: a compact bar for the part the user is in right now
 * (not the 3 parts at once — showing all of them up front told the user
 * nothing useful), with a collapsible panel to jump to another part, and the
 * steps of the active part right below. Purely presentational — the wizard
 * decides which steps exist, which are open and which are done.
 */
export type OnboardingHeaderPart = {
    id: string;
    label: string;
    summary: string;
    done: number;
    total: number;
    active: boolean;
    disabled: boolean;
};

export type OnboardingHeaderStep = {
    key: string;
    label: string;
    status: "current" | "done" | "optional" | "available" | "locked";
    hasDraft: boolean;
    lockedReason?: string;
};

export const OnboardingPartsHeader = ({
    parts,
    steps,
    onSelectPart,
    onSelectStep,
}: {
    parts: OnboardingHeaderPart[];
    steps: OnboardingHeaderStep[];
    onSelectPart: (id: string) => void;
    onSelectStep: (key: string) => void;
}) => {
    // On narrow screens the step row scrolls sideways: keep the current step in view.
    const stepsRef = useRef<HTMLOListElement>(null);
    const currentKey = steps.find((step) => step.status === "current")?.key;
    useEffect(() => {
        const current = stepsRef.current?.querySelector<HTMLElement>("[aria-current=\"step\"]");
        current?.scrollIntoView?.({ block: "nearest", inline: "center" });
    }, [currentKey]);

    // Abierto por defecto: ver las tres partes de un vistazo es lo que hace
    // entender el recorrido completo. Se puede cerrar para ganar alto, y
    // entonces la barra compacta resume la parte activa — pero nunca se
    // muestran las dos cosas a la vez, que era pura repetición.
    const [partsPanelOpen, setPartsPanelOpen] = useState(true);
    const activePart = parts.find((part) => part.active) ?? parts[0];
    const activeIndex = Math.max(0, parts.findIndex((part) => part.id === activePart?.id));
    const activeComplete = Boolean(activePart) && activePart.total > 0 && activePart.done >= activePart.total;
    const partsPanelId = "onboarding-parts-panel";

    const handleSelectPart = (partId: string) => {
        onSelectPart(partId);
    };

    return (
    <nav aria-label="Avance del onboarding" className="mb-6 space-y-3">
        <div className="rounded-2xl border border-border bg-white">
            <button
                type="button"
                onClick={() => setPartsPanelOpen((open) => !open)}
                aria-expanded={partsPanelOpen}
                aria-controls={partsPanelId}
                className={cn("flex w-full items-center gap-3 text-left", partsPanelOpen ? "min-h-11 px-3 py-2 sm:px-4" : "min-h-11 p-3 sm:p-4")}
            >
                {partsPanelOpen ? (
                    <span className="min-w-0 flex-1 text-sm font-semibold text-[#071D4F]">Las 3 partes de tu configuración</span>
                ) : (
                    <>
                        <span
                            className={cn(
                                "grid h-7 w-7 flex-none place-items-center rounded-full text-xs font-bold",
                                activeComplete ? "bg-success text-success-foreground" : "bg-primary text-primary-foreground",
                            )}
                            aria-hidden
                        >
                            {activeComplete ? <Check className="h-3.5 w-3.5" /> : activeIndex + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm font-bold leading-tight text-[#071D4F] sm:text-base">{activePart?.label}</span>
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {activePart?.done} de {activePart?.total} {activePart?.total === 1 ? "paso" : "pasos"}
                                </span>
                            </span>
                            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                                <span
                                    className={cn("block h-full rounded-full transition-all", activeComplete ? "bg-success" : "bg-primary")}
                                    style={{ width: `${activePart?.total ? Math.round((activePart.done / activePart.total) * 100) : 0}%` }}
                                />
                            </span>
                        </span>
                    </>
                )}
                <span className="flex flex-none items-center gap-1 text-xs font-medium text-muted-foreground">
                    <span className="hidden sm:inline">{partsPanelOpen ? "Ocultar partes" : "Ver partes"}</span>
                    <ChevronDown className={cn("h-4 w-4 transition-transform", partsPanelOpen && "rotate-180")} aria-hidden />
                </span>
            </button>
            {partsPanelOpen && (
                <div id={partsPanelId} className="border-t border-border p-3 sm:p-4">
                    <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
                        {parts.map((part, index) => {
                            const complete = part.total > 0 && part.done >= part.total;
                            return (
                                <li key={part.id}>
                                    <button
                                        type="button"
                                        onClick={() => handleSelectPart(part.id)}
                                        aria-current={part.active ? "step" : undefined}
                                        className={cn(
                                            "flex h-full w-full flex-col gap-2 rounded-2xl border bg-white p-3 text-left transition sm:p-4",
                                            part.active ? "border-primary shadow-card" : "border-border hover:border-primary/40",
                                            part.disabled && "cursor-not-allowed opacity-60 hover:border-border",
                                        )}
                                    >
                                        <span className="flex items-center gap-2">
                                            <span
                                                className={cn(
                                                    "grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-bold",
                                                    complete ? "bg-success text-success-foreground" : part.active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                                                )}
                                                aria-hidden
                                            >
                                                {complete ? <Check className="h-3.5 w-3.5" /> : index + 1}
                                            </span>
                                            <span className={cn("text-sm font-bold leading-tight sm:text-base", part.active ? "text-[#071D4F]" : "text-muted-foreground")}>
                                                {part.label}
                                            </span>
                                        </span>
                                        <span className="text-xs text-muted-foreground">{part.summary}</span>
                                        <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                                            <span
                                                className={cn("block h-full rounded-full transition-all", complete ? "bg-success" : "bg-primary")}
                                                style={{ width: `${part.total ? Math.round((part.done / part.total) * 100) : 0}%` }}
                                            />
                                        </span>
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            {part.done} de {part.total} {part.total === 1 ? "paso" : "pasos"}
                                        </span>
                                        {part.disabled && <span className="sr-only">. Bloqueado. Presiona para saber qué falta.</span>}
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            )}
        </div>

        <ol ref={stepsRef} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Pasos de esta parte">
            {steps.map((step, index) => {
                const locked = step.status === "locked";
                return (
                    <li key={step.key} className="flex-none">
                        <button
                            type="button"
                            onClick={() => onSelectStep(step.key)}
                            title={locked ? step.lockedReason : undefined}
                            aria-current={step.status === "current" ? "step" : undefined}
                            className={cn(
                                "flex min-h-11 items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition",
                                step.status === "current" && "border-primary bg-primary/10 font-semibold text-[#071D4F]",
                                step.status === "done" && "border-success/30 bg-success/10 text-[#071D4F] hover:border-success/60",
                                (step.status === "available" || step.status === "optional") && "border-border bg-white text-[#071D4F] hover:border-primary/40",
                                locked && "cursor-help border-dashed border-border bg-transparent text-muted-foreground hover:border-primary/40",
                            )}
                        >
                            <span
                                className={cn(
                                    "grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold",
                                    step.status === "done" ? "bg-success text-success-foreground" : step.status === "current" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                                )}
                                aria-hidden
                            >
                                {step.status === "done" ? <Check className="h-3 w-3" /> : locked ? <Lock className="h-3 w-3" /> : index + 1}
                            </span>
                            <span className="whitespace-nowrap">{step.label}</span>
                            {step.status === "optional" && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Opcional</span>
                            )}
                            {step.hasDraft && (
                                <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                    <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
                                    Sin guardar
                                </span>
                            )}
                            {locked && <span className="sr-only">. Bloqueado: {step.lockedReason}</span>}
                        </button>
                    </li>
                );
            })}
        </ol>
    </nav>
    );
};
