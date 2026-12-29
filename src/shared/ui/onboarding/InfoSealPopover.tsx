import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Misma forma que `InfoSealV1` del onboarding; se declara aquí para que `shared/` no dependa de una feature. */
export type InfoSealContent = { definition: string; examples: string[]; reason: string; expectedFormat: string };

export const InfoSealPopover = ({ info }: { info: InfoSealContent }) => (
    <Popover>
        <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label="Ver información del campo">
                <CircleHelp className="h-4 w-4" />
            </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] space-y-3 text-sm">
            <div>
                <p className="font-semibold">Qué significa</p>
                <p className="text-muted-foreground">{info.definition}</p>
            </div>
            <div>
                <p className="font-semibold">Ejemplos</p>
                <p className="text-muted-foreground">{info.examples.join(" · ")}</p>
            </div>
            <div>
                <p className="font-semibold">Por qué se pide</p>
                <p className="text-muted-foreground">{info.reason}</p>
            </div>
            <div>
                <p className="font-semibold">Formato esperado</p>
                <p className="text-muted-foreground">{info.expectedFormat}</p>
            </div>
        </PopoverContent>
    </Popover>
);
