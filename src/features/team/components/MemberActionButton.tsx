import type { ReactNode } from 'react';
import { KeyRound, Loader2, Package, PencilLine, Repeat, Send, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TEAM_MEMBER_ACTION_HELP, type TeamMemberAction } from '../model/memberSections';

// Un color por tipo de acción: violeta reenviar, azul marino editar, gris contraseña, verde azulado productos, verde
// reparto, ámbar reemplazar y rojo eliminar. Ajustes → Equipo, 2026-12-23.
const ACTION_STYLE: Record<TeamMemberAction, { className: string; icon: ReactNode }> = {
    resend_invitation: { className: 'border-[#773AFB]/40 text-[#773AFB] hover:bg-[#773AFB]/10 hover:text-[#773AFB]', icon: <Send className="h-3.5 w-3.5" /> },
    edit_identity: { className: 'border-[#071D4F]/25 text-[#071D4F] hover:bg-[#071D4F]/5 hover:text-[#071D4F]', icon: <PencilLine className="h-3.5 w-3.5" /> },
    password_reset: { className: 'border-[#DFDDED] text-[#5F6F8C] hover:bg-[#F5F5F8] hover:text-[#071D4F]', icon: <KeyRound className="h-3.5 w-3.5" /> },
    products: { className: 'border-teal-300 text-teal-800 hover:bg-teal-50 hover:text-teal-900', icon: <Package className="h-3.5 w-3.5" /> },
    lead_settings: { className: 'border-emerald-300 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
    replace_member: { className: 'border-amber-300 text-amber-900 hover:bg-amber-50 hover:text-amber-900', icon: <Repeat className="h-3.5 w-3.5" /> },
    remove_member: { className: 'border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800', icon: <Trash2 className="h-3.5 w-3.5" /> },
};

interface MemberActionButtonProps {
    action: TeamMemberAction;
    onClick: () => void;
    disabled?: boolean;
    busy?: boolean;
}

/** Un botón por fila de la columna «Acciones», con su color y, al pasar el mouse, qué hace y qué pasa al usarlo. */
export const MemberActionButton = ({ action, onClick, disabled, busy }: MemberActionButtonProps) => {
    const { label, help } = TEAM_MEMBER_ACTION_HELP[action];
    const style = ACTION_STYLE[action];
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onClick}
                    disabled={disabled || busy}
                    className={`h-8 w-full justify-start gap-2 bg-white text-xs font-medium ${style.className}`}
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : style.icon}
                    <span className="truncate">{label}</span>
                </Button>
            </TooltipTrigger>
            <TooltipContent side="left" className="max-w-xs text-xs leading-5">{help}</TooltipContent>
        </Tooltip>
    );
};
