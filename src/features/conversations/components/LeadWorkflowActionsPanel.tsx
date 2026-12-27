import { useState, type ReactNode } from "react";
import { CheckCircle2, CornerUpLeft, DollarSign, HandHeart, Inbox, Send, Tag, ThumbsDown, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ACTION_BUTTON_CLASS, TONE_BADGE_CLASS, type LeadActionTone } from "@/shared/ui/lead-outcome/outcomeStyles";
import { ActingForMemberSelect } from "@/components/ActingForMemberSelect";
import type { LeadActionInput } from "@/application/lead-workflow/ports";
import type { LeadViewCapabilities, ConversationSurface } from "@/domain/conversation/leadViewActions";
import type { LeadAttendStatus } from "@/domain/lead/leadCard";
import type { LeadWorkflowAction } from "@/domain/lead/leadWorkflowRules";
import type { ResponsableOption } from "@/shared/ui/team/ResponsableSelect";
import { FollowupEligibilityNotice } from "@/features/conversations/components/FollowupEligibilityNotice";
import { useFollowupEligibility } from "@/features/conversations/hooks/useFollowupEligibility";
import { useFollowupEnrollment } from "@/features/conversations/hooks/useFollowupEnrollment";
import { useAdvisorAssignmentNoticeDefault } from "@/hooks/useAdvisorAssignmentNotice";
import {
    AdvisorPickerDialog,
    ConfirmLeadActionDialog,
    RegisterSaleDialog,
    ResolveLeadDialog,
} from "@/features/conversations/components/LeadActionDialogs";

type LeadWorkflowActionsPanelProps = {
    surface: ConversationSurface;
    capabilities: LeadViewCapabilities;
    leadName: string;
    /** La conversación abierta: con ella se consulta e inscribe el seguimiento automático. */
    conversationId: string | null;
    /** Estado en «Leads por atender». Nulo fuera de esa bandeja. */
    attendStatus: LeadAttendStatus | null;
    /** Todas las personas del equipo, cada una por su grupo y con los administradores primero. */
    responsableOptions: ResponsableOption[];
    /** Quién lo tiene hoy, para no ofrecer mandárselo a la misma persona. */
    currentOwnerId: string | null;
    /** A quién cuenta una cita por defecto: quien registra, o el dueño si lo resuelve un administrador. */
    defaultResponsibleId: string | null;
    /** Un administrador elige el responsable de la cita; un asesor lo deja como está. */
    responsibleOptional: boolean;
    busy: boolean;
    /** Solo Simplia en «Entrar como administrador», y solo cuando el servidor pidió elegir a nombre de quién. */
    showActingForSelector: boolean;
    onChangeLabel: () => void;
    /** Hace la acción. `true` si quedó hecha (o en aprobación): las ventanas se cierran. */
    onAction: (action: LeadWorkflowAction, input: Omit<LeadActionInput, "conversationId">) => Promise<boolean>;
};

type OpenDialog = null | "resolve" | "send_listado" | "send_advisor" | "assign" | "sale" | "lost" | "return";

const approvalHint = (mode: "direct" | "approval") =>
    mode === "approval" ? "Pasa por aprobación de un administrador." : null;

/** Un grupo de botones con su título y, debajo, qué pasa al pulsarlos. */
const ActionGroup = ({ title, label, help, children }: { title: string; label: string; help?: ReactNode; children: ReactNode }) => (
    <section className="space-y-2" aria-label={label}>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
        <div className="grid gap-2">{children}</div>
        {help && <p className="text-[11px] leading-relaxed text-muted-foreground">{help}</p>}
    </section>
);

/** Botón de acción con el color de su resultado (`ACTION_BUTTON_CLASS`): el mismo mapa de la ficha y del Historial. */
const ActionButton = ({ tone, icon, label, hint, disabled, onClick }: {
    tone: LeadActionTone;
    icon: ReactNode;
    label: string;
    hint?: string;
    disabled?: boolean;
    onClick: () => void;
}) => (
    <button
        type="button"
        data-tone={tone}
        disabled={disabled}
        onClick={onClick}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#773AFB]/40 disabled:pointer-events-none disabled:opacity-50 ${ACTION_BUTTON_CLASS[tone]}`}
    >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/20 ring-1 ring-inset ring-black/10 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
        <span className="min-w-0">
            <span className="block">{label}</span>
            {hint && <span className="block text-[11px] font-normal opacity-80">{hint}</span>}
        </span>
    </button>
);

/**
 * Lo que se puede hacer con el lead desde su ventana (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Qué botones
 * salen lo decide `resolveLeadViewCapabilities` (las mismas reglas del servidor): aquí solo se pintan y se abren
 * sus formularios.
 *
 *   - Listado: el administrador cambia la etiqueta (solo la escalera) o asigna el lead a un asesor, incluido él;
 *     el asesor solo ve y puede «Pedir este lead», con aprobación.
 *   - Leads por atender: «Resuelto», «Enviar al Listado» y «Enviar a otro asesor».
 *   - Historial: «Regresar a Leads por atender» (con doble confirmación) y, con una cita agendada por una persona,
 *     «Registrar venta», «Venta perdida» y «Enviar a otro asesor».
 */
export const LeadWorkflowActionsPanel = ({
    surface,
    capabilities,
    leadName,
    conversationId,
    attendStatus,
    responsableOptions,
    currentOwnerId,
    defaultResponsibleId,
    responsibleOptional,
    busy,
    showActingForSelector,
    onChangeLabel,
    onAction,
}: LeadWorkflowActionsPanelProps) => {
    const [dialog, setDialog] = useState<OpenDialog>(null);
    const { actions } = capabilities;
    // Historial: el lead que salió como «solicita información» o «interesado» se puede inscribir en el seguimiento.
    const followupOffered = surface === "historial" && capabilities.canFollowUp;
    const followup = useFollowupEligibility(conversationId, null, followupOffered);
    const enrollment = useFollowupEnrollment();
    const closeDialog = (open: boolean) => { if (!open) setDialog(null); };
    const otherAdvisors = responsableOptions.filter((option) => option.value !== currentOwnerId);
    // «Avisarle por correo» viene marcada o no según Ajustes → Notificaciones (2026-12-26).
    const notifyDefault = useAdvisorAssignmentNoticeDefault();

    const available = (action: keyof typeof actions) => {
        const item = actions[action];
        return item.available ? item : null;
    };
    const resolve = available("resolve");
    const toListado = available("send_to_listado");
    const toAdvisor = available("send_to_advisor");
    const assign = available("assign_from_listado");
    const request = available("request_lead");
    const sale = available("register_sale");
    const lost = available("mark_sale_lost");
    const back = available("return_to_attend");

    const hasAnything = Boolean(resolve || toListado || toAdvisor || assign || request || sale || lost || back || capabilities.canChangeLabel || followupOffered);
    if (!attendStatus && !hasAnything && !showActingForSelector) {
        return surface === "listado" && capabilities.inbox !== "listado" ? (
            <div className="border-b px-4 py-3 text-xs text-muted-foreground">
                Este lead ya no está en el Listado: lo gestiona una persona del equipo o salió al Historial.
            </div>
        ) : null;
    }

    return (
        <div className="space-y-4 border-b px-4 py-4">
            {showActingForSelector && (
                <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3" aria-label="A nombre de quién">
                    <p className="text-xs font-semibold text-amber-900">Este lead no tiene dueño: elige a nombre de quién lo registras.</p>
                    <ActingForMemberSelect />
                </section>
            )}

            {attendStatus && (
                <section className="space-y-2" aria-label="Estado del lead">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Estado del lead</p>
                        {attendStatus === "Activo" ? (
                            <Badge variant="outline" className={`text-[10px] font-bold ${TONE_BADGE_CLASS.appointment}`}>Activo</Badge>
                        ) : (
                            <Badge variant="outline" className={`text-[10px] font-bold ${TONE_BADGE_CLASS.lost}`}>Sin responder</Badge>
                        )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {attendStatus === "Activo"
                            ? "Ya le respondieron desde la app. Cuando termines, márcalo como resuelto."
                            : "Pasa a Activo en cuanto le respondas desde aquí. Cuando termines, márcalo como resuelto."}
                    </p>
                </section>
            )}

            {/* Dos grupos con color (dueño, 2026-12-26): cerrar la gestión (resultados) y mover el lead (a quién le toca). */}
            {surface === "atender" && resolve && (
                <ActionGroup
                    title="Cerrar la gestión"
                    label="Cerrar la gestión"
                    help="Eliges cómo quedó (cita, venta, desinteresado…) y el lead sale a tu Historial de leads."
                >
                    <ActionButton
                        tone="resolve"
                        icon={<CheckCircle2 />}
                        label="Resuelto"
                        hint="Marca el resultado"
                        disabled={busy}
                        onClick={() => setDialog("resolve")}
                    />
                </ActionGroup>
            )}

            {surface === "atender" && (toListado || toAdvisor) && (
                <ActionGroup
                    title="Mover el lead"
                    label="Mover el lead"
                    help={(toListado?.mode === "approval" || toAdvisor?.mode === "approval")
                        ? "«Enviar al Listado» y «Enviar a otro asesor» pasan por aprobación de un administrador. «Resuelto» es directo."
                        : "Al Listado, lo sigue atendiendo el asistente; a otro asesor, pasa a su bandeja."}
                >
                    {toListado && (
                        <ActionButton
                            tone="to_listado"
                            icon={<Inbox />}
                            label="Enviar al Listado"
                            hint="Vuelve al asistente"
                            disabled={busy}
                            onClick={() => setDialog("send_listado")}
                        />
                    )}
                    {toAdvisor && (
                        <ActionButton
                            tone="to_advisor"
                            icon={<Send />}
                            label="Enviar a otro asesor"
                            hint="Pasa a la bandeja de esa persona"
                            disabled={busy || otherAdvisors.length === 0}
                            onClick={() => setDialog("send_advisor")}
                        />
                    )}
                </ActionGroup>
            )}

            {surface === "listado" && (capabilities.canChangeLabel || assign || request) && (
                <ActionGroup
                    title="Qué hacer con este lead"
                    label="Acciones del Listado"
                    help={request
                        ? `${approvalHint(request.mode) ?? ""} Mientras tanto, el lead sigue con el asistente.`.trim()
                        : assign ? "Queda en los leads por atender del asesor (también puedes asignártelo a ti)." : undefined}
                >
                    {assign && (
                        <ActionButton
                            tone="assign"
                            icon={<UserPlus />}
                            label="Asignar a un asesor"
                            hint="Pasa a Leads por atender"
                            disabled={busy || responsableOptions.length === 0}
                            onClick={() => setDialog("assign")}
                        />
                    )}
                    {request && (
                        <ActionButton
                            tone="request"
                            icon={<HandHeart />}
                            label="Pedir este lead"
                            hint="Te lo asignan a ti"
                            disabled={busy}
                            onClick={() => void onAction("request_lead", {})}
                        />
                    )}
                    {capabilities.canChangeLabel && (
                        <ActionButton
                            tone="to_listado"
                            icon={<Tag />}
                            label="Cambiar etiqueta"
                            hint="Solo las del asistente"
                            disabled={busy}
                            onClick={onChangeLabel}
                        />
                    )}
                </ActionGroup>
            )}

            {followupOffered && (
                <section className="space-y-2" aria-label="Seguimiento automático">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Seguimiento automático</p>
                    <FollowupEligibilityNotice loading={followup.loading} error={followup.error} eligibility={followup.eligibility} />
                    {followup.eligibility && !followup.eligibility.eligible ? null : (
                        <Button
                            type="button"
                            size="sm"
                            className="justify-start gap-2"
                            disabled={busy || enrollment.busy || !followup.eligibility?.canEnroll || !conversationId}
                            onClick={() => {
                                if (!conversationId) return;
                                void enrollment.enroll(conversationId).then((done) => { if (done) followup.refresh(); });
                            }}
                        >
                            <Send className="h-4 w-4" />
                            Inscribir en el seguimiento automático
                        </Button>
                    )}
                </section>
            )}

            {surface === "historial" && (sale || lost) && (
                <ActionGroup
                    title="Cerrar la gestión"
                    label="Cerrar la venta"
                    help="La cita ya pasó: registra si compró o si se perdió la venta."
                >
                    {sale && (
                        <ActionButton
                            tone="sale"
                            icon={<DollarSign />}
                            label="Registrar venta"
                            hint="Monto y fecha de la venta"
                            disabled={busy}
                            onClick={() => setDialog("sale")}
                        />
                    )}
                    {lost && (
                        <ActionButton
                            tone="lost"
                            icon={<ThumbsDown />}
                            label="Venta perdida"
                            hint="No compró"
                            disabled={busy}
                            onClick={() => setDialog("lost")}
                        />
                    )}
                </ActionGroup>
            )}

            {surface === "historial" && (back || toAdvisor) && (
                <ActionGroup
                    title="Mover el lead"
                    label="Acciones del Historial"
                    help={toAdvisor?.mode === "approval"
                        ? "«Enviar a otro asesor» pasa por aprobación de un administrador."
                        : "Regresarlo lo devuelve a la bandeja de su asesor para seguir atendiéndolo."}
                >
                    {toAdvisor && (
                        <ActionButton
                            tone="to_advisor"
                            icon={<Send />}
                            label="Enviar a otro asesor"
                            hint="Pasa a la bandeja de esa persona"
                            disabled={busy || otherAdvisors.length === 0}
                            onClick={() => setDialog("send_advisor")}
                        />
                    )}
                    {back && (
                        <ActionButton
                            tone="return"
                            icon={<CornerUpLeft />}
                            label="Regresar a Leads por atender"
                            hint="Vuelve a estar pendiente"
                            disabled={busy}
                            onClick={() => setDialog("return")}
                        />
                    )}
                </ActionGroup>
            )}

            <ResolveLeadDialog
                open={dialog === "resolve"}
                onOpenChange={closeDialog}
                leadName={leadName}
                conversationId={conversationId}
                responsableOptions={responsableOptions}
                defaultResponsibleId={defaultResponsibleId}
                responsibleOptional={responsibleOptional}
                busy={busy}
                onSubmit={(request) => onAction("resolve", request)}
            />
            <RegisterSaleDialog
                open={dialog === "sale"}
                onOpenChange={closeDialog}
                leadName={leadName}
                busy={busy}
                onSubmit={(request) => onAction("register_sale", request)}
            />
            <AdvisorPickerDialog
                open={dialog === "send_advisor"}
                onOpenChange={closeDialog}
                title="Enviar a otro asesor"
                description={toAdvisor?.mode === "approval"
                    ? "Un administrador revisa la solicitud antes de que el lead cambie de asesor."
                    : "El lead pasa a los leads por atender de ese asesor."}
                submitLabel={toAdvisor?.mode === "approval" ? "Pedir el envío" : "Enviar"}
                options={otherAdvisors}
                busy={busy}
                notifyDefault={toAdvisor?.mode === "approval" ? undefined : notifyDefault}
                onSubmit={(targetUserId, notifyByEmail) => onAction("send_to_advisor", {
                    targetUserId,
                    ...(notifyByEmail === undefined ? {} : { notifyByEmail }),
                })}
            />
            <AdvisorPickerDialog
                open={dialog === "assign"}
                onOpenChange={closeDialog}
                title="Asignar a un asesor"
                description="El lead pasa a los leads por atender de esa persona, con la etiqueta de gestión humana. Puedes elegirte a ti."
                submitLabel="Asignar"
                options={responsableOptions}
                busy={busy}
                notifyDefault={notifyDefault}
                onSubmit={(targetUserId, notifyByEmail) => onAction("assign_from_listado", {
                    targetUserId,
                    ...(notifyByEmail === undefined ? {} : { notifyByEmail }),
                })}
            />
            <ConfirmLeadActionDialog
                open={dialog === "send_listado"}
                onOpenChange={closeDialog}
                title="¿Enviar este lead al Listado?"
                description={toListado?.mode === "approval"
                    ? "Un administrador revisa la solicitud. Si la aprueba, el lead vuelve al asistente (etiqueta «solicita información»)."
                    : "El lead vuelve al asistente, que lo sigue atendiendo, con la etiqueta «solicita información». Sale de Leads por atender."}
                confirmLabel={toListado?.mode === "approval" ? "Pedir el envío" : "Enviar al Listado"}
                busy={busy}
                onConfirm={() => onAction("send_to_listado", {})}
            />
            <ConfirmLeadActionDialog
                open={dialog === "lost"}
                onOpenChange={closeDialog}
                title="¿Marcar la venta como perdida?"
                description="El lead queda en el Historial con la etiqueta «venta perdida» y la conversación se resuelve."
                confirmLabel="Venta perdida"
                busy={busy}
                destructive
                onConfirm={() => onAction("mark_sale_lost", {})}
            />
            <ConfirmLeadActionDialog
                open={dialog === "return"}
                onOpenChange={closeDialog}
                title="¿Regresar este lead a Leads por atender?"
                description="Vuelve a la bandeja de su asesor con la etiqueta de gestión humana, y la conversación se reabre si estaba resuelta."
                secondStep={{
                    title: "Confirma que quieres regresarlo",
                    description: "Sale del Historial y deja de contar como cerrado. Si lo regresaste por error, tendrás que cerrarlo otra vez.",
                    confirmLabel: "Sí, regresar el lead",
                }}
                confirmLabel="Regresar"
                busy={busy}
                destructive
                onConfirm={() => onAction("return_to_attend", {})}
            />
        </div>
    );
};
