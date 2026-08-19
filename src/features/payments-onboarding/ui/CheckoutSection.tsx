import type { ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";

interface CheckoutSectionProps {
    /** DOM id, used to scroll the step into view when the accordion advances. */
    id: string;
    stepNumber: number;
    title: string;
    icon: ReactNode;
    /** Only one section is open at a time; the page owns that state. */
    open: boolean;
    complete: boolean;
    /** One-line recap shown while the section is collapsed. */
    summary?: ReactNode;
    /** Helper copy shown under the title while the section is open. */
    description?: ReactNode;
    /**
     * Blocks collapsing. Used while the PayPhone Cajita is rendered inside the
     * payment step: the widget is injected into a DOM node by id, so hiding it
     * mid-payment would leave the customer with no way back to the card form.
     */
    locked?: boolean;
    onToggle: () => void;
    children: ReactNode;
    /** Rendered under the content, inside the same open/closed container. */
    footer?: ReactNode;
}

export const CheckoutSection = ({
    id,
    stepNumber,
    title,
    icon,
    open,
    complete,
    summary,
    description,
    locked = false,
    onToggle,
    children,
    footer,
}: CheckoutSectionProps) => {
    const badgeClass = complete
        ? "border-emerald-500 bg-emerald-500 text-white"
        : open
            ? "border-primary bg-primary text-white"
            : "border-border bg-white text-muted-foreground";

    return (
        <Card id={id} className={`overflow-hidden transition ${open ? "border-primary/40 shadow-md shadow-primary/10" : "hover:border-primary/30"}`}>
            <button
                type="button"
                onClick={onToggle}
                disabled={locked}
                aria-expanded={open}
                className={`flex w-full items-center gap-3 p-5 text-left ${locked ? "cursor-default" : ""}`}
            >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 font-display text-sm font-bold ${badgeClass}`}>
                    {complete && !open ? <Check className="h-4 w-4" aria-hidden="true" /> : stepNumber}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                        {icon}
                        {title}
                    </span>
                    {!open && summary ? (
                        <span className="mt-1 block truncate text-sm text-muted-foreground">{summary}</span>
                    ) : null}
                    {open && description ? (
                        <span className="mt-1 block text-xs text-muted-foreground">{description}</span>
                    ) : null}
                </span>
                {!locked && (
                    <ChevronDown
                        className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
                        aria-hidden="true"
                    />
                )}
            </button>
            {/*
              The content stays MOUNTED and is hidden with CSS instead of being
              unmounted: the Cajita widget lives in this subtree and re-mounting
              the node would drop it. It also keeps every typed field intact when
              the customer walks back and forth between steps.
            */}
            <div className={open ? "space-y-5 border-t px-5 pb-5 pt-5" : "hidden"}>
                {children}
                {footer}
            </div>
        </Card>
    );
};
