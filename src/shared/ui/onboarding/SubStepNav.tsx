import { AlertCircle, Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sub-modules inside one onboarding step ("1 · Modelo de negocio", "2 · Ticket
 * promedio"…): one small task visible at a time, while all of them stay one
 * click away. Marks which sub-modules already have data or need a fix.
 */
export type SubStepItem = { key: string; label: string; done?: boolean; error?: boolean; disabled?: boolean };

export const SubStepNav = ({
    items,
    current,
    onSelect,
    label = "Partes de este paso",
}: {
    items: SubStepItem[];
    current: string;
    onSelect: (key: string) => void;
    label?: string;
}) => (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {items.map((item, index) => {
            const active = item.key === current;
            return (
                <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-disabled={item.disabled || undefined}
                    disabled={item.disabled}
                    onClick={() => onSelect(item.key)}
                    className={cn(
                        "flex min-h-11 flex-none items-center gap-2 rounded-xl border px-3 py-2 text-sm transition",
                        active ? "border-primary bg-white font-semibold text-[#071D4F] shadow-card" : "border-border bg-white/70 text-muted-foreground hover:border-primary/40",
                        item.error && "border-destructive/60",
                        item.disabled && "cursor-not-allowed border-border/60 bg-muted/30 opacity-55 hover:border-border/60",
                    )}
                >
                    <span
                        className={cn(
                            "grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold",
                            item.error ? "bg-destructive text-white" : item.done ? "bg-success text-success-foreground" : active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                        )}
                        aria-hidden
                    >
                        {item.error ? <AlertCircle className="h-3 w-3" /> : item.done ? <Check className="h-3 w-3" /> : index + 1}
                    </span>
                    <span className="whitespace-nowrap">{item.label}</span>
                    {item.error && <span className="sr-only">(revisar)</span>}
                </button>
            );
        })}
    </div>
);
