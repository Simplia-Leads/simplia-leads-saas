import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NotifyByEmailCheckbox } from "@/shared/ui/team/NotifyByEmailCheckbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RESOLVE_CHOICE_CLASS, TONE_DOT_CLASS, labelTone } from "@/shared/ui/lead-outcome/outcomeStyles";
import {
    buildResolveRequest,
    buildSaleRequest,
    resolveLabelOptions,
    type ResolveRequest,
    type SaleRequest,
} from "@/domain/conversation/leadActionForms";
import { getGuayaquilDateString } from "@/lib/guayaquilTime";
import { isFollowupEnrollableLabel } from "@/domain/lead/leadWorkflowRules";
import { FollowupEligibilityNotice } from "@/features/conversations/components/FollowupEligibilityNotice";
import { useFollowupEligibility } from "@/features/conversations/hooks/useFollowupEligibility";
import { ResponsableSelect, type ResponsableOption } from "@/shared/ui/team/ResponsableSelect";

/**
 * Las ventanas de las acciones de un lead (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Cada una valida con las
 * reglas de dominio (`leadActionForms`), que son las mismas del servidor, y entrega a su `onSubmit` lo que hay que
 * mandar; la llamada y los avisos son de quien las abre. `onSubmit` devuelve si quedó hecho, para cerrar la ventana.
 */

type DialogShellProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    busy: boolean;
    submitLabel: string;
    submitDisabled?: boolean;
    onSubmit: () => void;
    error?: string | null;
    children: React.ReactNode;
};

const DialogShell = ({ open, onOpenChange, title, description, busy, submitLabel, submitDisabled, onSubmit, error, children }: DialogShellProps) => (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
        <DialogContent className="max-w-md">
            <DialogHeader>
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">{children}</div>
            {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
            <DialogFooter>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
                <Button type="button" disabled={busy || submitDisabled} onClick={onSubmit}>
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {submitLabel}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
);

// --- «Resuelto» ----------------------------------------------------------------------------------------

type ResolveLeadDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    leadName: string;
    /** La conversación que se resuelve: con ella se consulta si se puede inscribir en el seguimiento automático. */
    conversationId: string | null;
    responsableOptions: ResponsableOption[];
    /** Quien registra (o el dueño del lead, si lo resuelve un administrador): la cita cuenta para él por defecto. */
    defaultResponsibleId: string | null;
    /** Un asesor no tiene que tocar el responsable: ya viene puesto con quien registra. */
    responsibleOptional: boolean;
    busy: boolean;
    onSubmit: (request: ResolveRequest) => Promise<boolean>;
};

export const ResolveLeadDialog = ({
    open, onOpenChange, leadName, conversationId, responsableOptions, defaultResponsibleId, responsibleOptional, busy, onSubmit,
}: ResolveLeadDialogProps) => {
    const [label, setLabel] = useState("");
    const [eventDate, setEventDate] = useState("");
    const [eventTime, setEventTime] = useState("");
    const [responsibleUserId, setResponsibleUserId] = useState("");
    const [enrollFollowup, setEnrollFollowup] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setLabel("");
        setEnrollFollowup(false);
        setEventDate("");
        setEventTime("");
        setResponsibleUserId(defaultResponsibleId ?? "");
        setError(null);
    }, [open, defaultResponsibleId]);

    const withAppointment = label === "cita_agendada_humano";
    // «Solicita información» e «Interesado» ofrecen el seguimiento automático, explicando si se puede y por qué.
    const offersFollowup = isFollowupEnrollableLabel(label);
    const followup = useFollowupEligibility(conversationId, offersFollowup ? label : null, open && offersFollowup);

    const submit = async () => {
        const built = buildResolveRequest({
            label, eventDate, eventTime, responsibleUserId, fallbackResponsibleUserId: defaultResponsibleId,
            enrollFollowup: enrollFollowup && Boolean(followup.eligibility?.canEnroll),
        });
        if ("error" in built) { setError(built.error); return; }
        setError(null);
        if (await onSubmit(built.input)) onOpenChange(false);
    };

    return (
        <DialogShell
            open={open}
            onOpenChange={onOpenChange}
            title="Resuelto"
            description={`Elige cómo quedó ${leadName}. Sale de Leads por atender y queda en el Historial de leads.`}
            busy={busy}
            submitLabel="Resolver lead"
            submitDisabled={!label}
            onSubmit={() => void submit()}
            error={error}
        >
            <div className="space-y-2">
                <Label id="resolve-label">¿Cómo quedó el lead?</Label>
                {/* Botones con el color de cada resultado (dueño, 2026-12-26): cita verde, venta perdida rojo suave… */}
                <div role="radiogroup" aria-labelledby="resolve-label" className="grid gap-2 sm:grid-cols-2">
                    {resolveLabelOptions().map((option) => {
                        const tone = labelTone(option.value);
                        const selected = label === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                data-tone={tone}
                                onClick={() => { setLabel(option.value); setError(null); }}
                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium text-[#071D4F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#773AFB]/40 ${selected ? RESOLVE_CHOICE_CLASS[tone].selected : RESOLVE_CHOICE_CLASS[tone].idle}`}
                            >
                                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE_DOT_CLASS[tone]}`} aria-hidden="true" />
                                {option.label}
                            </button>
                        );
                    })}
                </div>
            </div>
            {offersFollowup && (
                <section className="space-y-3" aria-label="Seguimiento automático">
                    <p className="text-sm font-medium">¿Quieres hacerle seguimiento automático?</p>
                    <FollowupEligibilityNotice loading={followup.loading} error={followup.error} eligibility={followup.eligibility} />
                    <div className="flex items-start gap-2">
                        <Checkbox
                            id="resolve-enroll-followup"
                            checked={enrollFollowup && Boolean(followup.eligibility?.canEnroll)}
                            disabled={!followup.eligibility?.canEnroll}
                            onCheckedChange={(checked) => setEnrollFollowup(checked === true)}
                        />
                        <Label htmlFor="resolve-enroll-followup" className="text-sm font-normal leading-snug">
                            Sí, inscribirlo en el seguimiento automático. Si responde, vuelve al Listado y el asistente lo retoma.
                        </Label>
                    </div>
                </section>
            )}
            {withAppointment && (
                <>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="resolve-date">Fecha de la cita</Label>
                            <Input id="resolve-date" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="resolve-time">Hora</Label>
                            <Input id="resolve-time" type="time" value={eventTime} onChange={(event) => setEventTime(event.target.value)} />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label>Responsable{responsibleOptional ? " (opcional)" : ""}</Label>
                        <ResponsableSelect
                            options={responsableOptions}
                            value={responsibleUserId || null}
                            onChange={setResponsibleUserId}
                            ariaLabel="Responsable de la cita"
                            className="w-full"
                        />
                        <p className="text-[11px] text-muted-foreground">
                            {responsibleOptional
                                ? "Si no eliges a nadie, la cita cuenta a tu nombre."
                                : "La cita cuenta para esta persona."}
                        </p>
                    </div>
                </>
            )}
        </DialogShell>
    );
};

// --- «Registrar venta» ---------------------------------------------------------------------------------

type RegisterSaleDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    leadName: string;
    busy: boolean;
    onSubmit: (request: SaleRequest) => Promise<boolean>;
};

export const RegisterSaleDialog = ({ open, onOpenChange, leadName, busy, onSubmit }: RegisterSaleDialogProps) => {
    const [amount, setAmount] = useState("");
    const [eventDate, setEventDate] = useState("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setAmount("");
        setEventDate(getGuayaquilDateString());
        setError(null);
    }, [open]);

    const submit = async () => {
        const built = buildSaleRequest({ amount, eventDate, responsibleUserId: "" });
        if ("error" in built) { setError(built.error); return; }
        setError(null);
        if (await onSubmit(built.input)) onOpenChange(false);
    };

    return (
        <DialogShell
            open={open}
            onOpenChange={onOpenChange}
            title="Registrar venta"
            description={`La cita de ${leadName} pasa a venta exitosa y la conversación se resuelve.`}
            busy={busy}
            submitLabel="Registrar venta"
            onSubmit={() => void submit()}
            error={error}
        >
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                    <Label htmlFor="sale-amount">Monto</Label>
                    <Input id="sale-amount" inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="sale-date">Fecha de la venta</Label>
                    <Input id="sale-date" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
                </div>
            </div>
        </DialogShell>
    );
};

// --- «Enviar a otro asesor» / «Asignar a un asesor» ---------------------------------------------------

type AdvisorPickerDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    submitLabel: string;
    /** El dueño de hoy no se ofrece: mandárselo a la misma persona no cambia nada. */
    options: ResponsableOption[];
    busy: boolean;
    /**
     * «Avisarle por correo» (2026-12-26): con valor, la casilla aparece marcada o no según Ajustes. Sin valor (una
     * solicitud que va a aprobación), no aparece: el servidor usa el ajuste del negocio al aprobarla.
     */
    notifyDefault?: boolean;
    onSubmit: (targetUserId: string, notifyByEmail: boolean | undefined) => Promise<boolean>;
};

export const AdvisorPickerDialog = ({
    open, onOpenChange, title, description, submitLabel, options, busy, notifyDefault, onSubmit,
}: AdvisorPickerDialogProps) => {
    const [target, setTarget] = useState("");
    const [notify, setNotify] = useState(notifyDefault ?? true);

    useEffect(() => {
        if (open) {
            setTarget("");
            setNotify(notifyDefault ?? true);
        }
    }, [open, notifyDefault]);

    return (
        <DialogShell
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={description}
            busy={busy}
            submitLabel={submitLabel}
            submitDisabled={!target}
            onSubmit={() => void (async () => {
                if (await onSubmit(target, notifyDefault === undefined ? undefined : notify)) onOpenChange(false);
            })()}
        >
            <div className="space-y-2">
                <Label>Asesor</Label>
                <ResponsableSelect
                    options={options}
                    value={target || null}
                    onChange={setTarget}
                    placeholder="Elige al asesor"
                    ariaLabel="Asesor que recibe el lead"
                    className="w-full"
                />
            </div>
            {notifyDefault !== undefined && (
                <NotifyByEmailCheckbox id="advisor-picker-notify" checked={notify} onCheckedChange={setNotify} disabled={busy} />
            )}
        </DialogShell>
    );
};

// --- Confirmaciones ------------------------------------------------------------------------------------

type ConfirmLeadActionDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    /** Si se pasa, hay una segunda confirmación con este texto antes de ejecutar (acciones difíciles de deshacer). */
    secondStep?: { title: string; description: string; confirmLabel: string };
    confirmLabel: string;
    busy: boolean;
    destructive?: boolean;
    onConfirm: () => Promise<boolean>;
};

/** Confirma una acción. Con `secondStep` pide una segunda confirmación: «Regresar a Leads por atender» la lleva. */
export const ConfirmLeadActionDialog = ({
    open, onOpenChange, title, description, secondStep, confirmLabel, busy, destructive, onConfirm,
}: ConfirmLeadActionDialogProps) => {
    const [step, setStep] = useState<1 | 2>(1);

    useEffect(() => {
        if (open) setStep(1);
    }, [open]);

    const onSecondStep = secondStep !== undefined && step === 1;
    const current = onSecondStep || !secondStep ? { title, description, confirmLabel: secondStep ? "Continuar" : confirmLabel } : secondStep;

    const confirm = async () => {
        if (onSecondStep) { setStep(2); return; }
        if (await onConfirm()) onOpenChange(false);
    };

    return (
        <DialogShell
            open={open}
            onOpenChange={onOpenChange}
            title={current.title}
            description={current.description}
            busy={busy}
            submitLabel={current.confirmLabel}
            onSubmit={() => void confirm()}
        >
            {destructive && step === 2 && (
                <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Esta es la última confirmación.
                </p>
            )}
        </DialogShell>
    );
};
