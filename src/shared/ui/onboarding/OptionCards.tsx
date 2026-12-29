import { type LucideIcon } from "lucide-react";

export type IconBadgeVariant = "default" | "primary" | "accent" | "success" | "warning" | "destructive";

export const ICON_BADGE_VARIANT_CLASS: Record<IconBadgeVariant, string> = {
    default: "bg-secondary text-primary",
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent-foreground/20 text-accent-foreground",
    success: "bg-success/20 text-success",
    warning: "bg-warning/20 text-warning",
    destructive: "bg-destructive/20 text-destructive",
};

export const IconBadge = ({ icon: Icon, variant = "default", className, iconClassName }: { icon: LucideIcon; variant?: IconBadgeVariant; className?: string; iconClassName?: string }) => (
    <div className={`flex items-center justify-center rounded-lg p-2.5 ${ICON_BADGE_VARIANT_CLASS[variant]} ${className || ""}`}>
        <Icon className={iconClassName || "h-5 w-5"} />
    </div>
);

export const selectableCardClass = (selected: boolean) =>
    `w-full rounded-xl border p-5 shadow-card transition-all duration-200 ${selected ? "border-primary bg-primary/5 shadow-card-hover scale-[1.02]" : "hover:border-primary/50 hover:shadow-card-hover"}`;

export const SelectableOptionCard = ({ selected, icon, label, description, onClick }: { selected: boolean; icon: LucideIcon; label: string; description: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} className={`${selectableCardClass(selected)} flex flex-col items-center text-center`}>
        <IconBadge icon={icon} variant={selected ? "primary" : "default"} className={`mb-4 h-14 w-14 rounded-full ${selected ? "animate-scale-in" : ""}`} iconClassName="h-7 w-7" />
        <p className="text-base font-semibold">{label}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
    </button>
);

