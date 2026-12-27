import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/**
 * «Avisarle por correo» (pedido del dueño, 2026-12-26): al enviar un lead a un asesor, quien envía decide si le llega
 * un correo. Viene marcada según Ajustes → Notificaciones. Solo presentación: el servidor manda el correo
 * (`_shared/lead-assigned-notice.ts`) y nunca a uno mismo.
 */
export const NotifyByEmailCheckbox = ({
    id,
    checked,
    onCheckedChange,
    disabled,
    plural = false,
}: {
    id: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    disabled?: boolean;
    /** El reparto: un correo a cada asesor que recibe leads. */
    plural?: boolean;
}) => (
    <div className="flex items-start gap-2 rounded-md border border-[#DFDDED] bg-[#F5F5F8] px-3 py-2">
        <Checkbox
            id={id}
            checked={checked}
            disabled={disabled}
            onCheckedChange={(value) => onCheckedChange(value === true)}
        />
        <Label htmlFor={id} className="text-sm font-normal leading-snug">
            {plural ? "Avisarles por correo" : "Avisarle por correo"}
            <span className="block text-xs text-[#5F6F8C]">
                {plural
                    ? "A cada asesor le llega un correo con sus leads y un enlace para abrirlos."
                    : "Le llega un correo con el lead y un enlace para abrirlo."}
            </span>
        </Label>
    </div>
);
