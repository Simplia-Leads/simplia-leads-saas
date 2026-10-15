import { lazy, Suspense, useState } from "react";
import { HelpCircle, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { STAGE_SHORT_LABELS, type WizardStage } from "@/features/onboarding-bre/model/onboardingParts";

// The panel and its knowledge base (which pulls four guide modules) download
// only the first time someone asks for help.
const OnboardingHelpPanel = lazy(() => import("./OnboardingHelpPanel"));

/**
 * Floating "¿Te ayudo?" button of the onboarding. Opens on request only —
 * never by itself — as a side panel (full width on phones) that does not
 * cover the step's main button.
 */
export const OnboardingHelpButton = ({ stage }: { stage: WizardStage }) => {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                className="fixed bottom-4 right-4 z-40 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#071D4F] px-5 text-sm font-bold text-white shadow-[0_10px_30px_rgba(7,29,79,.25)] transition hover:bg-[#000B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:bottom-6 sm:right-6"
            >
                <HelpCircle className="h-4 w-4" aria-hidden />
                ¿Te ayudo?
            </button>
            <Sheet open={open} onOpenChange={setOpen}>
                <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
                    {/* Title lives here, not in the lazy panel, so the dialog is labelled even while it loads. */}
                    <SheetHeader className="text-left">
                        <SheetTitle className="font-display text-xl text-[#071D4F]">Tu guía Simplia</SheetTitle>
                        <SheetDescription>Estás en «{STAGE_SHORT_LABELS[stage]}». Las respuestas salen de nuestras guías; nunca compartas claves aquí.</SheetDescription>
                    </SheetHeader>
                    {open && (
                        <Suspense fallback={<div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Cargando ayuda…</div>}>
                            <OnboardingHelpPanel stage={stage} />
                        </Suspense>
                    )}
                </SheetContent>
            </Sheet>
        </>
    );
};
