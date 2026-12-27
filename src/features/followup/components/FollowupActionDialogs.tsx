import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ActingForMemberSelect } from "@/components/ActingForMemberSelect";
import { useActingForMember } from "@/hooks/useActingForMember";
import { ResponsableSelect, type ResponsableOption } from "@/shared/ui/team/ResponsableSelect";
import { NotifyByEmailCheckbox } from "@/shared/ui/team/NotifyByEmailCheckbox";
import {
    SALE_OUTCOME_LABELS,
    validateSaleResultForm,
    type SaleOutcome,
    type SaleResultForm,
} from "../model/followupActionsModel";

type LeadSummary = { name: string; detail: string };

const LeadHeader = ({ lead }: { lead: LeadSummary | null }) => (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
        <div className="font-semibold">{lead?.name ?? ""}</div>
        <div className="text-xs text-muted-foreground">{lead?.detail ?? ""}</div>
    </div>
);

type AssignFollowUpDialogProps = {
    open: boolean;
    lead: LeadSummary | null;
    options: ResponsableOption[];
    busy: boolean;
    /** «Avisarle por correo» (2026-12-26): marcada o no según Ajustes → Notificaciones. */
    notifyDefault: boolean;
    onCancel: () => void;
    onConfirm: (targetUserId: string, notifyByEmail: boolean) => void;
};

/** «Asignar seguimiento»: el administrador elige a quién le llega el lead en «Leads por atender». */
export const AssignFollowUpDialog = ({ open, lead, options, busy, notifyDefault, onCancel, onConfirm }: AssignFollowUpDialogProps) => {
    const [targetUserId, setTargetUserId] = useState<string | null>(null);
    const [notify, setNotify] = useState(notifyDefault);

    useEffect(() => {
        if (open) {
            setTargetUserId(null);
            setNotify(notifyDefault);
        }
    }, [open, notifyDefault]);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Asignar seguimiento</DialogTitle>
                    <DialogDescription>
                        El lead sale de la Cola de Trabajo Diaria y le aparece a esa persona en «Leads por atender».
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                    <LeadHeader lead={lead} />
                    <div className="space-y-2">
                        <Label>Asesor</Label>
                        <ResponsableSelect
                            options={options}
                            value={targetUserId}
                            onChange={setTargetUserId}
                            ariaLabel="Asesor que recibe el lead"
                            className="w-full"
                        />
                    </div>
                    <NotifyByEmailCheckbox id="assign-follow-up-notify" checked={notify} onCheckedChange={setNotify} disabled={busy} />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel} disabled={busy}>Cancelar</Button>
                    <Button
                        className="bg-violet-600 hover:bg-violet-700"
                        disabled={!targetUserId || busy}
                        onClick={() => targetUserId && onConfirm(targetUserId, notify)}
                    >
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Asignar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

type SaleResultDialogProps = {
    open: boolean;
    lead: LeadSummary | null;
    /** Un administrador decide solo y puede poner a otro responsable; el asesor pide, a su nombre. */
    isLeadAdmin: boolean;
    options: ResponsableOption[];
    defaultDate: string;
    busy: boolean;
    onCancel: () => void;
    onConfirm: (form: SaleResultForm) => void;
};

const emptyForm = (defaultDate: string): SaleResultForm => ({
    outcome: "won",
    amount: "",
    eventDate: defaultDate,
    responsibleUserId: "",
    note: "",
});

/**
 * La ventana de Citas Agendadas: «Venta exitosa» (monto y fecha) o «Venta perdida». El desplegable de responsable
 * solo lo ve el administrador. Al aprobarse (o de inmediato, si quien lo registra es administrador), el lead pasa
 * a su Historial.
 */
export const SaleResultDialog = ({
    open,
    lead,
    isLeadAdmin,
    options,
    defaultDate,
    busy,
    onCancel,
    onConfirm,
}: SaleResultDialogProps) => {
    const [form, setForm] = useState<SaleResultForm>(() => emptyForm(defaultDate));
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            setForm(emptyForm(defaultDate));
            setError(null);
        }
    }, [open, defaultDate]);

    const setOutcome = (outcome: SaleOutcome) => {
        setForm((prev) => ({ ...prev, outcome }));
        setError(null);
    };

    const submit = () => {
        const problem = validateSaleResultForm(form);
        if (problem) {
            setError(problem);
            return;
        }
        onConfirm(form);
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Resultado de la venta</DialogTitle>
                    <DialogDescription>
                        {isLeadAdmin
                            ? "El lead pasa a su Historial en cuanto lo confirmes."
                            : "Un administrador revisa tu solicitud. Cuando la apruebe, el lead pasa a su Historial."}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    <LeadHeader lead={lead} />

                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Resultado de la venta">
                        {(["won", "lost"] as const).map((outcome) => (
                            <Button
                                key={outcome}
                                type="button"
                                variant={form.outcome === outcome ? "default" : "outline"}
                                className={form.outcome === outcome
                                    ? outcome === "won" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                                    : ""}
                                onClick={() => setOutcome(outcome)}
                                disabled={busy}
                            >
                                {SALE_OUTCOME_LABELS[outcome]}
                            </Button>
                        ))}
                    </div>

                    {form.outcome === "won" ? (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="sale-result-amount">Monto de la venta</Label>
                                <Input
                                    id="sale-result-amount"
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="any"
                                    placeholder="Ejemplo: 1500"
                                    value={form.amount}
                                    onChange={(event) => setForm((prev) => ({ ...prev, amount: event.target.value }))}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="sale-result-date">Fecha de la venta</Label>
                                <Input
                                    id="sale-result-date"
                                    type="date"
                                    value={form.eventDate}
                                    onChange={(event) => setForm((prev) => ({ ...prev, eventDate: event.target.value }))}
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <Label htmlFor="sale-result-note">
                                Motivo <span className="font-normal text-muted-foreground">(opcional)</span>
                            </Label>
                            <Textarea
                                id="sale-result-note"
                                maxLength={500}
                                placeholder="Por qué no se concretó la venta"
                                value={form.note}
                                onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))}
                            />
                        </div>
                    )}

                    {isLeadAdmin && (
                        <div className="space-y-2">
                            <Label>
                                Responsable <span className="font-normal text-muted-foreground">(opcional)</span>
                            </Label>
                            <ResponsableSelect
                                options={options}
                                value={form.responsibleUserId || null}
                                onChange={(userId) => setForm((prev) => ({ ...prev, responsibleUserId: userId }))}
                                placeholder="Quien registra (tú)"
                                ariaLabel="Responsable de la venta"
                                className="w-full"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Si no eliges a nadie, la venta queda a nombre de quien la registra, o del asesor que tenía el lead.
                            </p>
                        </div>
                    )}

                    {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onCancel} disabled={busy}>Cancelar</Button>
                    <Button
                        className={form.outcome === "won" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"}
                        onClick={submit}
                        disabled={busy}
                    >
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {isLeadAdmin ? `Registrar ${SALE_OUTCOME_LABELS[form.outcome].toLowerCase()}` : "Enviar a aprobación"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

type ActingForRequiredDialogProps = {
    open: boolean;
    onCancel: () => void;
    onRetry: () => void;
};

/**
 * Simplia mirando el negocio, sobre un lead sin dueño: el servidor no sabe a nombre de quién registrar (409,
 * `acting_for_required`). Se elige aquí mismo y se repite la acción.
 */
export const ActingForRequiredDialog = ({ open, onCancel, onRetry }: ActingForRequiredDialogProps) => {
    const actingFor = useActingForMember();
    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>¿A nombre de quién lo registras?</DialogTitle>
                    <DialogDescription>
                        Este lead no tiene un asesor asignado. Elige a qué miembro del negocio le cuenta lo que haces
                        sobre él y repetimos la acción.
                    </DialogDescription>
                </DialogHeader>
                <div className="py-2">
                    <ActingForMemberSelect />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel}>Cancelar</Button>
                    <Button disabled={!actingFor} onClick={onRetry}>Repetir la acción</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
