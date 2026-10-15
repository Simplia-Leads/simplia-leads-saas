import { lazy, Suspense, useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { IntegrationGuideId } from "@/shared/integration-guides/types";

// The viewer, its slide data and the media manifest live in their own chunk,
// downloaded the first time someone opens a guide — never with the page.
const IntegrationGuideDialog = lazy(() => import("./IntegrationGuideDialog"));

export const IntegrationGuideButton = ({
    guideId,
    label = "Ver guía paso a paso",
    variant = "outline",
    className,
}: {
    guideId: IntegrationGuideId;
    label?: string;
    variant?: "outline" | "secondary" | "ghost" | "default" | "link";
    className?: string;
}) => {
    const [open, setOpen] = useState(false);
    const [requested, setRequested] = useState(false);
    return (
        <>
            <Button
                type="button"
                variant={variant}
                size="sm"
                className={cn("min-h-10 gap-2", className)}
                onClick={() => {
                    setRequested(true);
                    setOpen(true);
                }}
            >
                <BookOpen className="h-4 w-4" aria-hidden />
                {label}
            </Button>
            {requested && (
                <Suspense fallback={null}>
                    <IntegrationGuideDialog guideId={guideId} open={open} onOpenChange={setOpen} />
                </Suspense>
            )}
        </>
    );
};
