import { FileUp, Lock, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export const LOCKED_LEAD_WORK_HINT =
    "Solo un administrador puede importar leads o registrar una venta manual. Si lo necesitas, pídeselo a uno.";

/**
 * What the advisor sees instead of «Importar leads» and «Registrar venta manual» (owner's decision, 2026-12-26): the
 * same two buttons, locked, with a line that says who can use them. They open nothing; the server also answers 403.
 */
export const LockedLeadWorkActions = () => (
    <div className="ml-auto flex flex-col items-end gap-1">
        <div className="flex flex-wrap items-center gap-2">
            {[
                { label: "Importar leads", Icon: FileUp },
                { label: "Registrar venta manual", Icon: UserPlus },
            ].map(({ label, Icon }) => (
                <Tooltip key={label}>
                    <TooltipTrigger asChild>
                        {/* A disabled button fires no hover: the wrapper carries the tooltip and the keyboard focus. */}
                        <span tabIndex={0} className="inline-flex rounded-md" aria-label={`${label}: ${LOCKED_LEAD_WORK_HINT}`}>
                            <Button type="button" variant="outline" className="pointer-events-none gap-2 opacity-60" disabled>
                                <Lock className="h-3.5 w-3.5" />
                                <Icon className="h-4 w-4" />
                                {label}
                            </Button>
                        </span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs text-xs">{LOCKED_LEAD_WORK_HINT}</TooltipContent>
                </Tooltip>
            ))}
        </div>
        <p className="text-[11px] text-muted-foreground">{LOCKED_LEAD_WORK_HINT}</p>
    </div>
);
