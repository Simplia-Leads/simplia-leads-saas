import type { ReactNode } from "react";
import { CircleCheck, HelpCircle, History, Lightbulb } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The frame every onboarding step shares, answering the same five questions
 * in the same order: what to do (title), what it is for, the step itself, and
 * — only when asked — a finished example, how to know it is right, and what
 * to do without the data. Help is collapsed so the screen shows one task.
 */
export type StepDraftState = {
    restored: boolean;
    dirty: boolean;
    discardedStale: boolean;
    onDiscard: () => void;
};

export const DraftNotice = ({ draft }: { draft: StepDraftState }) => {
    if (draft.discardedStale) {
        return (
            <p className="flex items-start gap-2 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground" role="status">
                <History className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
                Este paso se guardó desde otra pestaña o dispositivo, así que te mostramos la versión guardada más reciente.
            </p>
        );
    }
    if (!draft.restored && !draft.dirty) return null;
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            <span className="flex items-start gap-2">
                <History className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
                {draft.restored
                    ? "Recuperamos lo que escribiste y aún no guardaste en este dispositivo."
                    : "Tienes cambios sin guardar. Se conservan en este dispositivo aunque cambies de paso."}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={draft.onDiscard} className="h-8 text-amber-900 hover:bg-amber-100">
                Descartar cambios
            </Button>
        </div>
    );
};

export const OnboardingStepShell = ({
    eyebrow,
    title,
    purpose,
    example,
    exampleSlot,
    check,
    fallback,
    draft,
    wide = false,
    children,
}: {
    eyebrow: string;
    title: string;
    purpose: string;
    example?: string;
    /** A visual example (simulated preview or recorded clip); shown above the text example. */
    exampleSlot?: ReactNode;
    check?: string;
    fallback?: string;
    draft?: StepDraftState;
    wide?: boolean;
    children: ReactNode;
}) => (
    <section className={cn("mx-auto space-y-5", wide ? "max-w-6xl" : "max-w-3xl")} aria-labelledby="onboarding-step-title">
        <header className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">{eyebrow}</p>
            <h1 id="onboarding-step-title" className="font-display text-2xl font-extrabold leading-tight text-[#071D4F] sm:text-3xl">
                {title}
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">{purpose}</p>
        </header>

        {draft && <DraftNotice draft={draft} />}

        <div>{children}</div>

        {(example || exampleSlot || check || fallback) && (
            <Accordion type="multiple" className="rounded-2xl border border-border bg-white px-4" aria-label="Ayuda de este paso">
                {(example || exampleSlot) && (
                    <AccordionItem value="example">
                        <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                            <span className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-primary" aria-hidden />Ver un ejemplo</span>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-3 text-sm">
                            {exampleSlot ?? null}
                            {example && <p className="text-muted-foreground">{example}</p>}
                            <p className="text-xs text-muted-foreground">Ejemplo con datos ficticios: no se guarda como tu respuesta.</p>
                        </AccordionContent>
                    </AccordionItem>
                )}
                {check && (
                    <AccordionItem value="check">
                        <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                            <span className="flex items-center gap-2"><CircleCheck className="h-4 w-4 text-primary" aria-hidden />¿Cómo sé que quedó bien?</span>
                        </AccordionTrigger>
                        <AccordionContent className="text-sm text-muted-foreground">{check}</AccordionContent>
                    </AccordionItem>
                )}
                {fallback && (
                    <AccordionItem value="fallback" className="border-b-0">
                        <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                            <span className="flex items-center gap-2"><HelpCircle className="h-4 w-4 text-primary" aria-hidden />¿No tienes este dato?</span>
                        </AccordionTrigger>
                        <AccordionContent className="text-sm text-muted-foreground">{fallback}</AccordionContent>
                    </AccordionItem>
                )}
            </Accordion>
        )}
    </section>
);
