import { CheckCircle2, DollarSign, HandHelping, Hourglass, Inbox, Loader2, UserCheck, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    FOLLOWUP_ACTION_LABELS,
    PENDING_APPROVAL_LABEL,
    followupRowActions,
} from "../model/followupActionsModel";

const PendingBadge = () => (
    <Badge variant="outline" className="h-8 gap-1.5 border-amber-300 bg-amber-50 px-2 text-xs font-medium text-amber-800">
        <Hourglass className="h-3.5 w-3.5" />
        {PENDING_APPROVAL_LABEL}
    </Badge>
);

type ColaRowActionsProps = {
    isLeadAdmin: boolean;
    /** Ya hay una solicitud de este lead esperando a un administrador. */
    pending: boolean;
    busy: boolean;
    onRequest: () => void;
    onSendToMyTray: () => void;
    onAssign: () => void;
};

/**
 * Cola de Trabajo Diaria: el asesor PIDE el seguimiento (con aprobación); el administrador se lo queda o lo asigna.
 * De las dos formas, el lead termina en «Leads por atender» con `gestion_humana` (lo hace el servidor).
 */
export const ColaRowActions = ({ isLeadAdmin, pending, busy, onRequest, onSendToMyTray, onAssign }: ColaRowActionsProps) => {
    const actions = followupRowActions("cola", isLeadAdmin);
    if (pending && actions.includes("request_follow_up")) return <PendingBadge />;

    return (
        <>
            {actions.includes("request_follow_up") && (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 border-violet-300 text-xs text-violet-700 hover:bg-violet-50"
                    disabled={busy}
                    onClick={onRequest}
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HandHelping className="h-3.5 w-3.5" />}
                    {FOLLOWUP_ACTION_LABELS.request_follow_up}
                </Button>
            )}
            {actions.includes("send_to_my_tray") && (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 border-violet-300 text-xs text-violet-700 hover:bg-violet-50"
                    disabled={busy}
                    onClick={onSendToMyTray}
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Inbox className="h-3.5 w-3.5" />}
                    {FOLLOWUP_ACTION_LABELS.send_to_my_tray}
                </Button>
            )}
            {actions.includes("assign_follow_up") && (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 text-xs"
                    disabled={busy}
                    onClick={onAssign}
                >
                    <UserCheck className="h-3.5 w-3.5" />
                    {FOLLOWUP_ACTION_LABELS.assign_follow_up}
                </Button>
            )}
        </>
    );
};

type CitasRowActionsProps = {
    isLeadAdmin: boolean;
    /** Ya hay un resultado de venta de este lead esperando a un administrador. */
    pending: boolean;
    busy: boolean;
    /** El lead cuya cita se está marcando como completada o no presentada. */
    markingStatus: boolean;
    onSaleResult: () => void;
    onMarkCompleted: () => void;
    onMarkNoShow: () => void;
};

/** Citas Agendadas: «Completada» y «No se presentó» siguen igual; la venta se registra con su ventana. */
export const CitasRowActions = ({
    isLeadAdmin,
    pending,
    busy,
    markingStatus,
    onSaleResult,
    onMarkCompleted,
    onMarkNoShow,
}: CitasRowActionsProps) => {
    const actions = followupRowActions("citas", isLeadAdmin);

    return (
        <>
            {actions.includes("sale_result") && (pending ? (
                <PendingBadge />
            ) : (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 border-emerald-300 text-xs text-emerald-700 hover:bg-emerald-50"
                    disabled={busy}
                    onClick={onSaleResult}
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <DollarSign className="h-3.5 w-3.5" />}
                    {FOLLOWUP_ACTION_LABELS.sale_result}
                </Button>
            ))}
            {actions.includes("mark_completed") && (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 border-emerald-300 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                    disabled={markingStatus}
                    onClick={onMarkCompleted}
                    title="El cliente sí llegó a la cita"
                >
                    {markingStatus ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {FOLLOWUP_ACTION_LABELS.mark_completed}
                </Button>
            )}
            {actions.includes("mark_no_show") && (
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 border-rose-300 px-2 text-xs text-rose-700 hover:bg-rose-50"
                    disabled={markingStatus}
                    onClick={onMarkNoShow}
                    title="El cliente no se presentó a la cita"
                >
                    {markingStatus ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserX className="h-3.5 w-3.5" />}
                    {FOLLOWUP_ACTION_LABELS.mark_no_show}
                </Button>
            )}
        </>
    );
};
