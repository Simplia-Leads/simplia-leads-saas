import { useEffect, useRef } from "react";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Onboarding navigation: three parts on top (with their own progress), and
 * the steps of the active part right below. Purely presentational — the
 * wizard decides which steps exist, which are open and which are done.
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
    return (
    <nav aria-label="Avance del onboarding" className="mb-6 space-y-3">
        <ol className="grid grid-cols-3 gap-2 sm:gap-3">
            {parts.map((part, index) => {
                const complete = part.total > 0 && part.done >= part.total;
                return (
                    <li key={part.id}>
                        <button
                            type="button"
                            onClick={() => onSelectPart(part.id)}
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
                            <span className="hidden text-xs text-muted-foreground md:block">{part.summary}</span>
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
