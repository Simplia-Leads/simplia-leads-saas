import { useMemo, useState } from "react";
import { BookOpen, Lightbulb, MessageCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ONBOARDING_HELP_KNOWLEDGE } from "@/features/onboarding-bre/model/onboardingHelpKnowledge";
import { SUPPORT_PHONE_DISPLAY, searchOnboardingHelp, supportWhatsAppUrl, type HelpEntry } from "@/features/onboarding-bre/model/onboardingHelpSearch";
import { STAGE_SHORT_LABELS, type WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { ONBOARDING_STEP_COPY } from "@/features/onboarding-bre/model/onboardingStepCopy";

/**
 * Body of the "¿Te ayudo?" side panel (lazy-loaded with its knowledge base).
 * Answers come only from the curated knowledge base — no model call per
 * question. When nothing fits, it says so and offers WhatsApp with the
 * current step already written in the message.
 */
const Answer = ({ entry }: { entry: HelpEntry }) => (
    <article className="space-y-1 rounded-xl border border-border bg-white p-3">
        <h3 className="text-sm font-semibold text-[#071D4F]">{entry.question}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{entry.answer}</p>
    </article>
);

export const OnboardingHelpPanel = ({ stage }: { stage: WizardStage }) => {
    const [query, setQuery] = useState("");
    const [shown, setShown] = useState<"explain" | "example" | null>(null);
    const stepLabel = STAGE_SHORT_LABELS[stage];
    const copy = ONBOARDING_STEP_COPY[stage];
    const results = useMemo(() => searchOnboardingHelp(ONBOARDING_HELP_KNOWLEDGE, query, stage), [query, stage]);
    const suggestions = useMemo(
        () => ONBOARDING_HELP_KNOWLEDGE.filter((entry) => entry.stages.includes(stage) && !entry.id.startsWith(`${stage}-`)).slice(0, 4),
        [stage],
    );
    const whatsappUrl = supportWhatsAppUrl(stepLabel, query);

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div className="grid gap-2">
                <Button type="button" variant={shown === "explain" ? "default" : "outline"} className="min-h-11 justify-start" onClick={() => setShown(shown === "explain" ? null : "explain")}>
                    <BookOpen className="mr-2 h-4 w-4" aria-hidden />Explícame este paso
                </Button>
                <Button type="button" variant={shown === "example" ? "default" : "outline"} className="min-h-11 justify-start" onClick={() => setShown(shown === "example" ? null : "example")}>
                    <Lightbulb className="mr-2 h-4 w-4" aria-hidden />Muéstrame un ejemplo
                </Button>
                <Button type="button" variant="outline" className="min-h-11 justify-start" asChild>
                    <a href={supportWhatsAppUrl(stepLabel)} target="_blank" rel="noreferrer">
                        <MessageCircle className="mr-2 h-4 w-4" aria-hidden />Escríbenos por WhatsApp
                    </a>
                </Button>
            </div>

            {shown === "explain" && (
                <div className="space-y-2 rounded-xl bg-primary/5 p-3 text-sm" aria-live="polite">
                    <p className="font-semibold text-[#071D4F]">{copy.title}</p>
                    <p className="text-muted-foreground">{copy.purpose}</p>
                    <p className="text-muted-foreground"><strong className="text-foreground">¿Cómo sé que quedó bien?</strong> {copy.check}</p>
                    <p className="text-muted-foreground"><strong className="text-foreground">¿No tienes el dato?</strong> {copy.fallback}</p>
                </div>
            )}
            {shown === "example" && (
                <div className="space-y-1 rounded-xl bg-primary/5 p-3 text-sm" aria-live="polite">
                    <p className="text-muted-foreground">{copy.example}</p>
                    <p className="text-xs text-muted-foreground">Ejemplo con datos ficticios. En el paso, abre «Ver un ejemplo» para verlo completo.</p>
                </div>
            )}

            <div className="space-y-2">
                <label htmlFor="onboarding-help-search" className="text-sm font-semibold text-[#071D4F]">Escribe tu pregunta</label>
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input id="onboarding-help-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ej.: ¿qué pongo en LTV?" className="min-h-11 pl-9" autoComplete="off" />
                </div>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite">
                {query.trim() ? (
                    results.length ? (
                        results.map(({ entry }) => <Answer key={entry.id} entry={entry} />)
                    ) : (
                        <div className="space-y-2 rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
                            <p>No encontré una respuesta exacta para esta configuración. Escríbenos por WhatsApp y te ayudamos.</p>
                            <Button type="button" size="sm" asChild>
                                <a href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4" aria-hidden />Preguntar por WhatsApp</a>
                            </Button>
                        </div>
                    )
                ) : (
                    suggestions.length > 0 && (
                        <>
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preguntas frecuentes de este paso</p>
                            {suggestions.map((entry) => <Answer key={entry.id} entry={entry} />)}
                        </>
                    )
                )}
            </div>

            <p className="border-t border-border pt-3 text-sm text-muted-foreground">
                ¿Necesitas ayuda adicional?{" "}
                <a href={supportWhatsAppUrl(stepLabel)} target="_blank" rel="noreferrer" className="font-semibold text-primary underline-offset-2 hover:underline">
                    Escríbenos por WhatsApp al {SUPPORT_PHONE_DISPLAY}
                </a>
            </p>
        </div>
    );
};

export default OnboardingHelpPanel;
