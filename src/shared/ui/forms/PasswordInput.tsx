import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<typeof Input>, "type"> & {
    revealLabel?: string;
    hideLabel?: string;
};

const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
    ({ className, revealLabel = "Mostrar clave", hideLabel = "Ocultar clave", ...props }, ref) => {
        const [visible, setVisible] = React.useState(false);
        const Icon = visible ? EyeOff : Eye;
        return (
            <div className="relative">
                <Input
                    {...props}
                    ref={ref}
                    type={visible ? "text" : "password"}
                    className={cn("pr-11", className)}
                />
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1/2 h-9 w-9 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setVisible((current) => !current)}
                    aria-label={visible ? hideLabel : revealLabel}
                    aria-controls={props.id}
                >
                    <Icon className="h-4 w-4" />
                </Button>
            </div>
        );
    },
);

PasswordInput.displayName = "PasswordInput";

export { PasswordInput };
