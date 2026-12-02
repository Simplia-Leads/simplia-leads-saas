import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueueAssignments } from '@/hooks/useQueueAssignments';
import { AdvisorSwitcher } from '@/shared/ui/dashboard/AdvisorSwitcher';
import { ADVISOR_SCOPE_ALL, ADVISOR_SCOPE_UNASSIGNED } from '@/domain/followup/advisorScope';
import { RefreshCw, DollarSign, CalendarDays, AlertTriangle, UserCheck, History } from 'lucide-react';
import { useLeadsToAttend } from '@/features/conversations/hooks/useLeadsToAttend';
import { useLeadHistory } from '@/features/conversations/hooks/useLeadHistory';
import { LeadsToAttendTable } from '@/features/conversations/components/LeadsToAttendTable';
import { LeadHistoryTable } from '@/features/conversations/components/LeadHistoryTable';
import { LeadAttendActionsPanel } from '@/features/conversations/components/LeadAttendActionsPanel';
import { MyAvailabilityToggle } from '@/features/conversations/components/MyAvailabilityToggle';
import { AvailabilityRequestsBanner } from '@/features/conversations/components/AvailabilityRequestsBanner';
import { ConversationListFilterBar } from '@/features/conversations/components/ConversationListFilterBar';
import {
    CONVERSATIONS_VIEW_LABEL,
    CONVERSATIONS_VIEW_PARAM,
    allowedConversationsViews,
    resolveConversationsView,
    withConversationsView,
    type ConversationsView,
} from '@/shared/conversation/conversationsView';
import { assignLeadToMember, sendLeadToHistory } from '@/infrastructure/supabase/LeadAssignmentsClient';
import { ensureActingForMember } from '@/hooks/useActingForMember';
import {
    EMPTY_CONVERSATION_LIST_FILTERS,
    collectConversationFilterOptions,
    conversationCampaign,
    matchesConversationListFilters,
    type ConversationFilterSubject,
    type ConversationListFilters,
} from '@/domain/conversation/conversationListFilters';
import {
    EMPTY_LEAD_ATTEND_FILTERS,
    filterLeadsToAttend,
    leadAttendStatus,
    type LeadHistoryEntry,
    type LeadToAttend,
} from '@/domain/lead/leadCard';
import { useOrganizationMembers } from '@/hooks/useOrganizationMembers';
import { useLeadWorkflowUpdate } from "@/features/followup/hooks/useLeadWorkflowUpdate";
import { useFollowupAttributeDefinitions } from "@/features/followup/hooks/useFollowupAttributeDefinitions";
import { useHumanFlowConfig } from "@/features/followup/hooks/useHumanFlowConfig";
import {
    AppointmentFormValue,
    buildWorkflowFieldPayload,
    formatAppointmentFieldValue,
    getAppointmentFieldInitialValue,
    validateAppointmentFieldValue,
} from "@/features/followup/model/leadActionQueueModel";
import { WorkflowField } from "@/features/followup/components/WorkflowField";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { getGuayaquilDateString, getGuayaquilTimeString } from "@/lib/guayaquilTime";
import { metaCapiClient } from "@/infrastructure/supabase/MetaCapiClient";
import type { MetaCapiEventKind, MetaCapiLeadPayload } from "@/domain/meta/metaCapiConfig";
import { friendlyErrorMessage } from "@/lib/displayCopy";
import { ManualSaleDialog } from "@/features/manual-sale/components/ManualSaleDialog";

type WorkflowModalStep = "closed" | "edit" | "confirm" | "saving";

const getWorkflowString = (value: unknown, fallback = "") =>
    String(value ?? fallback).trim();
import { useDashboardContext } from '@/context/useDashboardContext';
import { useAuth } from '@/context/useAuth';
import type { MinifiedConversation } from '@/services/StorageService';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    AlertCircle,
    Clock,
    ExternalLink,
    Loader2,
    MessageSquare,
    MessageSquareText,
    Search,
    UserCircle
} from 'lucide-react';
import {
    getConversationMessageRole,
    formatDateTime,
    getAttrs,
    getChatwootUrl,
    getInitials,
    getLeadChannelName,
    getLeadEmail,
    getLeadExternalUrl,
    getLeadInboxName,
    getLeadName,
    getLeadNameHint,
    getLastMessage,
    getLeadPhone,
    getMessagePreview,
    getMessageTimestamp,
    getRawLeadPhone,
    normalize
} from '@/lib/leadDisplay';
import { formatBusinessLabel } from '@/lib/displayCopy';
import { getVisibleTabs, isAdmin } from '@/domain/auth/permissions';
import { ConversationComposer } from '@/shared/ui/conversation/ConversationComposer';
import { LeadCardPanel } from '@/shared/ui/lead-card/LeadCardPanel';
import { useLeadCard } from '@/hooks/useLeadCard';
import { ConversationMessageList } from '@/shared/ui/conversation/ConversationMessageList';
import { isAgentHandoffEnabled } from '@/shared/conversation/composerModel';
import { loadConversationHistory } from '@/shared/conversation/loadConversationHistory';
import { useLeadConversationActions } from '@/hooks/useLeadConversationActions';
import { isWhatsappChannel } from '@/lib/leadDisplay';
import {
    buildWindowedListState,
    WINDOWED_TABLE_MAX_HEIGHT_PX
} from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { toast } from 'sonner';
import type { ConversationMessage, Inbox } from '@/domain/lead';

const dayStartUnix = (date?: Date) => {
    if (!date) return 0;
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    return Math.floor(start.getTime() / 1000);
};

const dayEndUnix = (date?: Date) => {
    if (!date) return Number.MAX_SAFE_INTEGER;
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);
    return Math.floor(end.getTime() / 1000);
};

const ConversationsLayer = () => {
    const location = useLocation();
    const { planTier, role, organizationId, isAdminViewingAs } = useAuth();
    // De quién son los leads que se están viendo (decisión del dueño, 2026-12-01). Quien administra el negocio ve
    // todo y elige asesor con las pastillas; un asesor solo ve lo suyo, y eso lo recorta el servidor.
    const {
        assignmentByConversation,
        advisorOptions,
        defaultAdvisorFilter,
        currentUserId,
        seesEverything,
        reload: reloadAssignments,
    } = useQueueAssignments();
    const [advisorFilter, setAdvisorFilter] = useState(ADVISOR_SCOPE_ALL);
    useEffect(() => {
        setAdvisorFilter(defaultAdvisorFilter);
    }, [defaultAdvisorFilter]);
    // «Disponible para recibir leads» solo tiene sentido para quien entra en el reparto.
    const isRoutedAdvisor = Boolean(currentUserId) && advisorOptions.some((advisor) => advisor.userId === currentUserId);
    const allowedViews = allowedConversationsViews(seesEverything);

    // Las vistas de la pestaña (2026-12-01): Listado (solo administradores), Leads por atender e Historial de leads.
    // Viven en la URL porque los correos de derivación abren directamente «Leads por atender» (`?view=atender`).
    // Se relee en cada navegación del router (`location.key`) y NO al tocar el segmento, que escribe con
    // `replaceState` igual que las pestañas. Un asesor que pide el Listado cae en su bandeja.
    const readViewFromUrl = () => resolveConversationsView(
        new URLSearchParams(window.location.search).get(CONVERSATIONS_VIEW_PARAM),
        seesEverything,
    );
    const [view, setView] = useState<ConversationsView>(readViewFromUrl);
    useEffect(() => {
        setView(readViewFromUrl());
    }, [location.key, location.search, seesEverything]);
    const changeView = (next: ConversationsView) => {
        if (!allowedViews.includes(next)) return;
        const search = withConversationsView(window.location.search, next);
        window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
        setView(next);
    };

    const leadsToAttend = useLeadsToAttend();
    // El número del segmento es el de la vista de asesor elegida: es lo que esa persona tiene pendiente.
    const leadsToAttendCount = useMemo(
        () => filterLeadsToAttend(leadsToAttend.leads, { ...EMPTY_LEAD_ATTEND_FILTERS, advisor: advisorFilter }).length,
        [leadsToAttend.leads, advisorFilter],
    );
    // Una cita o una venta cuentan para quien las registra (decisión del dueño, 2026-12-01).
    const { currentMemberName } = useOrganizationMembers();
    const [listFilters, setListFilters] = useState<ConversationListFilters>(EMPTY_CONVERSATION_LIST_FILTERS);
    // Escribir se habilita exactamente para los roles a los que ya se les
    // despliega esta pestaña — así el permiso no se puede desincronizar de la
    // navegación (hoy: platform_admin, company_owner, company_admin, project_admin).
    const canUseConversationPanel = getVisibleTabs(role).includes('chats');
    // Registrar una venta manual escribe `monto_operacion` y alimenta Meta CAPI: es del negocio, no
    // de quien atiende. Antes no tenía candado porque solo entraban administradores a esta pantalla.
    const canManageLeadSales = isAdmin(role) || role === 'project_admin' || isAdminViewingAs;
    const {
        conversations,
        inboxes,
        globalFilters,
        loading,
        error,
        dataSource,
        liveError,
        historicalError,
        tagSettings,
        labels: allAvailableLabels,
        replaceConversation,
        refetch: refetchContext,
        updateTagSettings,
    } = useDashboardContext();

    // El Historial de leads usa el rango de fechas del dashboard y solo se pide con la vista abierta.
    const leadHistory = useLeadHistory(
        { startDate: globalFilters.startDate, endDate: globalFilters.endDate },
        view === 'historial',
    );
    // Lo que se hizo con un lead cambia las tres vistas: la bandeja, el historial y de quién es cada lead.
    const refreshLeadViews = useCallback(() => {
        void leadsToAttend.reload();
        void leadHistory.reload();
        void reloadAssignments();
    }, [leadsToAttend.reload, leadHistory.reload, reloadAssignments]);

    const { applyLeadWorkflowUpdate } = useLeadWorkflowUpdate({
        replaceConversation,
        refetchContext,
        refetchDashboard: () => {},
    });

    const {
        attributeDefinitionMap,
    } = useFollowupAttributeDefinitions({ conversations });

    const {
        manualLabels,
        configuredAppointmentFields,
        configuredSaleFields,
        humanAppointmentTargetLabel,
        humanSaleTargetLabel,
    } = useHumanFlowConfig({
        tagSettings,
        allAvailableLabels,
        attributeDefinitionMap,
        updateTagSettings,
    });

    const [search, setSearch] = useState('');
    const [viewingConv, setViewingConv] = useState<MinifiedConversation | null>(null);
    const [messages, setMessages] = useState<ConversationMessage[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [page, setPage] = useState(1);

    const selectedInboxKey = (globalFilters.selectedInboxes || []).join(',');
    const selectedInboxes = useMemo(
        () => selectedInboxKey
            ? selectedInboxKey.split(',').map(Number).filter(Number.isFinite)
            : [],
        [selectedInboxKey]
    );

    const inboxMap = useMemo(
        () => new Map<number, Inbox>(inboxes.map((inbox) => [Number(inbox.id), inbox])),
        [inboxes]
    );

    const getInbox = useCallback(
        (lead: MinifiedConversation) => lead?.inbox_id ? inboxMap.get(Number(lead.inbox_id)) || null : null,
        [inboxMap]
    );

    const getChannelName = useCallback(
        (lead: MinifiedConversation) => getLeadChannelName(lead, getInbox(lead)),
        [getInbox]
    );

    // Lo que miran los filtros nuevos del Listado, sacado una vez por conversación.
    const toFilterSubject = useCallback((lead: MinifiedConversation): ConversationFilterSubject => {
        const attrs = getAttrs(lead) as Record<string, unknown>;
        const product = attrs.producto;
        return {
            labels: lead.labels || [],
            lastMessageRole: getConversationMessageRole(getLastMessage(lead)),
            campaign: conversationCampaign(attrs),
            product: typeof product === 'string' || typeof product === 'number' ? String(product).trim() : '',
            status: String(lead.status || ''),
        };
    }, []);

    const filterSubjects = useMemo(
        () => new Map(conversations.map((lead) => [lead.id, toFilterSubject(lead)])),
        [conversations, toFilterSubject]
    );

    const listFilterOptions = useMemo(
        () => collectConversationFilterOptions([...filterSubjects.values()], allAvailableLabels),
        [filterSubjects, allAvailableLabels]
    );

    const conversationById = useMemo(
        () => new Map(conversations.map((lead) => [String(lead.id), lead])),
        [conversations]
    );

    const filteredConversations = useMemo(() => {
        const query = normalize(search);
        const startUnix = dayStartUnix(globalFilters.startDate);
        const endUnix = dayEndUnix(globalFilters.endDate);

        return conversations
            .filter((lead) => {
                // Una conversación pertenece al periodo si SE CREÓ en él o si tuvo
                // actividad (un mensaje nuevo) en él — filtrar solo por creación
                // escondía del listado cualquier lead viejo que volvió a escribir
                // dentro del rango seleccionado.
                const createdTs = lead.created_at || 0;
                const activityTs = lead.timestamp || 0;
                if (createdTs || activityTs) {
                    const createdInRange = createdTs > 0 && createdTs >= startUnix && createdTs <= endUnix;
                    const activityInRange = activityTs > 0 && activityTs >= startUnix && activityTs <= endUnix;
                    if (!createdInRange && !activityInRange) return false;
                }
                if (selectedInboxes.length > 0 && !selectedInboxes.includes(Number(lead.inbox_id))) return false;
                return true;
            })
            // El Listado es de quien administra el negocio y muestra TODAS las conversaciones: no lleva pastillas de
            // asesor ni se filtra por ellas (decisión del dueño, 2026-12-01). Las pastillas son de «Leads por atender» e
            // «Historial de leads»; si se aplicaran aquí, un asesor elegido allá escondería filas sin que se viera por qué.
            .filter((lead) => {
                const subject = filterSubjects.get(lead.id);
                return subject ? matchesConversationListFilters(subject, listFilters) : true;
            })
            .filter((lead) => {
                if (!query) return true;

                const channel = getChannelName(lead);
                const attrs = getAttrs(lead);
                const haystack = [
                    lead.id,
                    getLeadName(lead),
                    getLeadPhone(lead, channel),
                    getRawLeadPhone(lead),
                    getLeadEmail(lead),
                    channel,
                    getLeadInboxName(lead, getInbox(lead)),
                    ...(lead.labels || []),
                    attrs.nombre_completo,
                    attrs.celular,
                    attrs.correo,
                    attrs.canal
                ].map(normalize).join(' ');

                return haystack.includes(query);
            })
            .sort((a, b) => (b.timestamp || b.created_at || 0) - (a.timestamp || a.created_at || 0));
    }, [conversations, globalFilters.startDate, globalFilters.endDate, selectedInboxes, search, getChannelName, getInbox,
        filterSubjects, listFilters]);

    const windowedConversations = useMemo(
        () => buildWindowedListState(filteredConversations, page),
        [filteredConversations, page]
    );

    useEffect(() => {
        setPage(1);
    }, [search, globalFilters.startDate, globalFilters.endDate, selectedInboxKey, listFilters]);

    useEffect(() => {
        if (page !== windowedConversations.page) setPage(windowedConversations.page);
    }, [page, windowedConversations.page]);

    // --- WORKFLOW STATE & FUNCTIONS ---
    const [selectedLead, setSelectedLead] = useState<MinifiedConversation | null>(null);
    const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);
    const [isTagConfirmOpen, setIsTagConfirmOpen] = useState(false);
    const [newTag, setNewTag] = useState<string>("");

    const [operationLead, setOperationLead] = useState<MinifiedConversation | null>(null);
    const [operationValues, setOperationValues] = useState<Record<string, AppointmentFormValue>>({});
    const [operationModalStep, setOperationModalStep] = useState<WorkflowModalStep>("closed");
    const [isSavingOperation, setIsSavingOperation] = useState(false);

    const [appointmentLead, setAppointmentLead] = useState<MinifiedConversation | null>(null);
    const [appointmentValues, setAppointmentValues] = useState<Record<string, AppointmentFormValue>>({});
    const [appointmentModalStep, setAppointmentModalStep] = useState<WorkflowModalStep>("closed");
    const [isSavingAppointment, setIsSavingAppointment] = useState(false);

    const buildMetaCapiLeadPayload = useCallback((lead: MinifiedConversation, meetingId?: unknown): MetaCapiLeadPayload => {
        const channel = getChannelName(lead);
        return {
            id: lead.id,
            fullName: getLeadName(lead),
            email: getLeadEmail(lead),
            phone: getRawLeadPhone(lead) || getLeadPhone(lead, channel),
            conversationId: String(lead.id),
            meetingId: getWorkflowString(meetingId, String(lead.id)),
        };
    }, [getChannelName]);

    const sendMetaCapiWorkflowEvent = useCallback(async (params: {
        eventKind: Exclude<MetaCapiEventKind, "test">;
        lead: MinifiedConversation;
        appointmentDate: string;
        appointmentTime: string;
        meetingId?: unknown;
    }) => {
        // Free trial: no Meta CAPI events go out, even from a manual
        // workflow update (docs/business/SL-PMO-011).
        if (planTier === "trial") return;
        try {
            const result = await metaCapiClient.sendEvent({
                eventKind: params.eventKind,
                lead: buildMetaCapiLeadPayload(params.lead, params.meetingId),
                channel: getChannelName(params.lead),
                appointmentDate: params.appointmentDate,
                appointmentTime: params.appointmentTime,
            });

            if (result.skipped) {
                if (result.reason && !result.reason.toLowerCase().includes("no esta configurado")) {
                    toast.info(`Meta CAPI omitido: ${result.reason}`);
                }
                return;
            }

            toast.success(result.testMode ? "Meta CAPI enviado en modo test" : "Meta CAPI enviado correctamente");
        } catch (capiError) {
            console.error("Meta CAPI event failed after workflow update:", capiError);
            toast.error("El cambio se guardó, pero Meta CAPI no pudo recibir el evento.");
        }
    }, [buildMetaCapiLeadPayload, getChannelName, planTier]);

    const closeAppointmentWorkflow = (force = false) => {
        if (isSavingAppointment && !force) return;
        setAppointmentModalStep("closed");
        setAppointmentLead(null);
        setAppointmentValues({});
    };

    const closeOperationWorkflow = (force = false) => {
        if (isSavingOperation && !force) return;
        setOperationModalStep("closed");
        setOperationLead(null);
        setOperationValues({});
    };

    const openAppointmentDialog = (lead: MinifiedConversation) => {
        if (configuredAppointmentFields.length === 0) {
            toast.error("Configura primero los campos de cita agendada en la seccion de flujo humano");
            return;
        }

        const attrs = getAttrs(lead);
        const nextValues = configuredAppointmentFields.reduce<Record<string, AppointmentFormValue>>((acc, field) => {
            const rawValue = attrs[field.key];
            acc[field.key] = getAppointmentFieldInitialValue(field, rawValue, currentMemberName);
            return acc;
        }, {});

        setAppointmentLead(lead);
        setAppointmentValues(nextValues);
        setAppointmentModalStep("edit");
    };

    const openOperationDialog = (lead: MinifiedConversation) => {
        if (configuredSaleFields.length === 0) {
            toast.error("Configura primero los campos de venta exitosa en la seccion de flujo humano");
            return;
        }

        const attrs = getAttrs(lead);
        const nextValues = configuredSaleFields.reduce<Record<string, AppointmentFormValue>>((acc, field) => {
            const rawValue =
                field.key === "fecha_monto_operacion"
                    ? lead.timestamp || lead.created_at ? formatDateTime(lead.timestamp || lead.created_at).split(' ')[0] : getGuayaquilDateString()
                    : attrs[field.key];
            acc[field.key] = getAppointmentFieldInitialValue(field, rawValue, currentMemberName);
            return acc;
        }, {});

        setOperationLead(lead);
        setOperationValues(nextValues);
        setOperationModalStep("edit");
    };

    const handleOpenTagChange = (lead: MinifiedConversation) => {
        setSelectedLead(lead);
        setNewTag("");
        setIsTagDialogOpen(true);
    };

    const handleConfirmTagChange = () => {
        if (!newTag || !selectedLead) return;
        const normalizedTag = newTag.toLowerCase().replace(/_/g, " ");
        const isAppointment = newTag === humanAppointmentTargetLabel || normalizedTag.includes("agenda cita") || normalizedTag.includes("cita agendada");
        const isSale = newTag === humanSaleTargetLabel || normalizedTag.includes("venta exitosa");

        if (isAppointment) {
            setIsTagDialogOpen(false);
            openAppointmentDialog(selectedLead);
        } else if (isSale) {
            setIsTagDialogOpen(false);
            openOperationDialog(selectedLead);
        } else {
            setIsTagConfirmOpen(true);
        }
    };

    const executeTagChange = async () => {
        if (!selectedLead || !newTag) return;

        try {
            await applyLeadWorkflowUpdate({
                lead: selectedLead as any,
                nextLabels: [newTag],
                rawPayload: {
                    action: "change_followup_status",
                    selected_label: newTag
                },
                successMessage: `Estado cambiado a: ${newTag}`
            });
            refreshLeadViews();

            setIsTagDialogOpen(false);
            setIsTagConfirmOpen(false);
            setNewTag("");
            setSelectedLead(null);
        } catch (tagError) {
            console.error("Error changing tag:", tagError);
            toast.error(friendlyErrorMessage("changeStatus"));
        }
    };

    const handleAppointmentFormConfirm = () => {
        if (!appointmentLead) return;

        const invalidField = configuredAppointmentFields
            .map((field) => ({
                field,
                error: validateAppointmentFieldValue(field, appointmentValues[field.key])
            }))
            .find((result) => result.error);

        if (invalidField?.error) {
            toast.error(invalidField.error);
            return;
        }
        setAppointmentModalStep("confirm");
    };

    const executeAppointmentConfirm = async () => {
        if (!appointmentLead) return;
        setIsSavingAppointment(true);
        setAppointmentModalStep("saving");
        try {
            const appointmentPayload = buildWorkflowFieldPayload(configuredAppointmentFields, appointmentValues, currentMemberName);

            await applyLeadWorkflowUpdate({
                lead: appointmentLead as any,
                nextLabels: [humanAppointmentTargetLabel],
                contactAttributePatch: appointmentPayload,
                conversationAttributePatch: appointmentPayload,
                rawPayload: {
                    action: "schedule_human_appointment",
                    fields: appointmentPayload,
                    target_label: humanAppointmentTargetLabel
                },
                successMessage: "Cita guardada correctamente"
            });

            const appointmentDate = getWorkflowString(appointmentPayload.fecha_visita, getGuayaquilDateString());
            const appointmentTime = getWorkflowString(appointmentPayload.hora_visita, getGuayaquilTimeString());
            const appointmentMeetingId = appointmentPayload.meeting_id || appointmentPayload.id || appointmentLead.id;

            closeAppointmentWorkflow(true);
            // La cita saca al lead de «Leads por atender» y lo pasa al Historial (chatwoot-proxy → close_lead_to_history).
            refreshLeadViews();
            void sendMetaCapiWorkflowEvent({
                eventKind: "appointment",
                lead: appointmentLead,
                appointmentDate,
                appointmentTime,
                meetingId: appointmentMeetingId,
            });
        } catch (appointmentError) {
            console.error("Error confirming human appointment:", appointmentError);
            toast.error(friendlyErrorMessage("saveAppointment"));
            setAppointmentModalStep("confirm");
        } finally {
            setIsSavingAppointment(false);
        }
    };

    const handleOperationFormConfirm = () => {
        if (!operationLead) return;

        const invalidField = configuredSaleFields
            .map((field) => ({
                field,
                error: validateAppointmentFieldValue(field, operationValues[field.key])
            }))
            .find((result) => result.error);

        if (invalidField?.error) {
            toast.error(invalidField.error);
            return;
        }
        setOperationModalStep("confirm");
    };

    const executeOperationConfirm = async () => {
        if (!operationLead) return;
        setIsSavingOperation(true);
        setOperationModalStep("saving");
        try {
            const salePayload = buildWorkflowFieldPayload(configuredSaleFields, operationValues, currentMemberName);

            await applyLeadWorkflowUpdate({
                lead: operationLead as any,
                nextLabels: [humanSaleTargetLabel],
                contactAttributePatch: salePayload,
                conversationAttributePatch: salePayload,
                rawPayload: {
                    action: "confirm_operation",
                    fields: salePayload,
                    target_label: humanSaleTargetLabel
                },
                successMessage: "Venta guardada correctamente"
            });

            const operationDate = getWorkflowString(salePayload.fecha_monto_operacion, getGuayaquilDateString());
            const operationTime = getGuayaquilTimeString();
            const operationMeetingId = salePayload.meeting_id || salePayload.id || operationLead.id;

            closeOperationWorkflow(true);
            // La venta saca al lead de «Leads por atender» y lo pasa al Historial (chatwoot-proxy → close_lead_to_history).
            refreshLeadViews();
            void sendMetaCapiWorkflowEvent({
                eventKind: "sale",
                lead: operationLead,
                appointmentDate: operationDate,
                appointmentTime: operationTime,
                meetingId: operationMeetingId,
            });
        } catch (operationError) {
            console.error("Error confirming operation:", operationError);
            toast.error(friendlyErrorMessage("saveSale"));
            setOperationModalStep("confirm");
        } finally {
            setIsSavingOperation(false);
        }
    };
    // --- END WORKFLOW STATE & FUNCTIONS ---

    // El lead que se está viendo, pero leído SIEMPRE de la lista viva del
    // contexto: tras cambiar la etiqueta o el checkbox `agente`,
    // replaceConversation actualiza esa lista, y sin este lookup el panel
    // seguiría mostrando el snapshot viejo que capturó handleOpenHistory.
    const viewingLead = useMemo(() => {
        if (!viewingConv) return null;
        return conversations.find((item) => Number(item.id) === Number(viewingConv.id)) || viewingConv;
    }, [conversations, viewingConv]);
    const leadCard = useLeadCard(viewingConv ? Number(viewingConv.id) : null);

    const loadConversationMessages = useCallback(async (lead: MinifiedConversation) => {
        return loadConversationHistory({
            conversationId: lead.id,
            chatwootUrl: getChatwootUrl(lead),
            organizationId,
            conversationCreatedAt: lead.created_at || lead.timestamp,
            fallbackMessage: lead.last_non_activity_message || null,
        });
    }, [organizationId]);

    const {
        sendingMessage,
        savingAgentHandoff,
        sendMessage,
        toggleAgentHandoff,
    } = useLeadConversationActions({
        reloadMessages: (lead) => loadConversationMessages(lead as MinifiedConversation),
        setMessages,
        replaceMessages: setMessages,
        applyLeadWorkflowUpdate,
    });

    const handleOpenHistory = async (lead: MinifiedConversation) => {
        setViewingConv(lead);
        setMessages([]);
        setLoadingHistory(true);

        try {
            setMessages(await loadConversationMessages(lead));
        } catch (historyError) {
            console.error('[ChatwootPage] History Error:', historyError);
            toast.error('Error al cargar el historial');
        } finally {
            setLoadingHistory(false);
        }
    };

    /**
     * Abre el historial de una conversación de «Leads por atender» o del Historial. Esas listas no dependen del
     * rango de fechas del Listado, así que el lead puede no estar en la lista viva: entonces se abre solo con el
     * id, y el panel carga la ficha y los mensajes desde la base (como hacía la tarjeta en Seguimiento).
     */
    const openConversationById = (conversationId: string, leadName: string | null) => {
        const known = conversationById.get(conversationId);
        void handleOpenHistory(known ?? ({
            id: Number(conversationId),
            status: 'open',
            labels: [],
            timestamp: 0,
            meta: { sender: { name: leadName ?? undefined } },
        } as MinifiedConversation));
    };
    const openLeadToAttend = (lead: LeadToAttend) => openConversationById(lead.conversationId, lead.leadName);
    const resolveAttendName = useCallback((lead: LeadToAttend) => {
        const known = conversationById.get(lead.conversationId);
        return lead.leadName || (known ? getLeadName(known) : `Conversación ${lead.conversationId}`);
    }, [conversationById]);
    const openHistoryEntry = (entry: LeadHistoryEntry) => openConversationById(entry.conversationId, entry.leadName);
    const resolveHistoryName = useCallback((entry: LeadHistoryEntry) => {
        const known = conversationById.get(entry.conversationId);
        return entry.leadName || (known ? getLeadName(known) : `Conversación ${entry.conversationId}`);
    }, [conversationById]);

    // Notification links carry only a conversation id. Resolve it within the
    // authenticated organization's own snapshot before opening the dialog.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const id = params.get('conversation');
        if (!id || !/^\d+$/.test(id) || !conversations.length) return;
        // Hasta saber el rol no se sabe si esta persona puede abrir cualquier lead o solo los suyos.
        if (!role) return;
        // Un asesor solo abre lo de su bandeja (decisión del dueño, 2026-12-01): espera a que cargue para decidir.
        if (!seesEverything && !leadsToAttend.loaded) return;
        const lead = conversationById.get(id);
        // El correo de derivación abre «Leads por atender»: ese lead está en la cola de trabajo aunque quede
        // fuera de las fechas del Listado, así que se abre igual (con su ficha desde la base).
        const fromLeadsToAttend = params.get(CONVERSATIONS_VIEW_PARAM) === 'atender';
        params.delete('conversation');
        window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`);
        if (!seesEverything && !leadsToAttend.leads.some((item) => item.conversationId === id)) {
            toast.info(`La conversación #${id} no está en tus leads por atender: la atiende otro asesor o ya salió al historial.`);
            return;
        }
        if (!lead && (fromLeadsToAttend || !seesEverything)) {
            openConversationById(id, null);
            return;
        }
        if (!lead) {
            // Sin esto el enlace (p. ej. desde Campañas) no hacía nada y parecía roto.
            toast.info(`La conversación #${id} todavía no está sincronizada en el dashboard. Búscala de nuevo en unos minutos.`);
            return;
        }
        void handleOpenHistory(lead);
        // `location.key` hace que el enlace funcione también cuando la pestaña ya
        // estaba montada (antes solo dependía de `conversations`, así que entrar desde
        // Seguimiento sin recargar no abría nada). Un clic manual en otra pestaña no
        // pasa por el router, así que no vuelve a disparar esto.
    }, [conversations, location.key, location.search, role, seesEverything, leadsToAttend.loaded, leadsToAttend.leads]);

    // --- Estado del lead y «Enviar a un asesor» (2026-12-01) -----------------------------------------------------
    // El lead abierto, si está en «Leads por atender»: entonces se ofrecen su estado y las tres salidas al historial.
    const viewingAttendEntry = useMemo(
        () => (viewingConv ? leadsToAttend.leads.find((item) => item.conversationId === String(viewingConv.id)) ?? null : null),
        [viewingConv, leadsToAttend.leads],
    );
    const viewingAdvisorId = viewingConv
        ? viewingAttendEntry?.assignedUserId ?? assignmentByConversation.get(String(viewingConv.id))?.advisorUserId ?? null
        : null;
    const [savingLeadAction, setSavingLeadAction] = useState(false);

    const handleSendToHistory = async () => {
        if (!viewingConv || !organizationId) return;
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        setSavingLeadAction(true);
        try {
            await sendLeadToHistory(organizationId, String(viewingConv.id));
            toast.success('Lead enviado al historial');
            setViewingConv(null);
            refreshLeadViews();
        } catch (sendError) {
            console.error('Error sending lead to history:', sendError);
            toast.error(sendError instanceof Error && sendError.message ? sendError.message : 'No se pudo enviar el lead al historial');
        } finally {
            setSavingLeadAction(false);
        }
    };

    const handleAssignLead = async (userId: string) => {
        if (!viewingConv || !organizationId) return;
        setSavingLeadAction(true);
        try {
            await assignLeadToMember(organizationId, String(viewingConv.id), userId);
            const advisorName = advisorOptions.find((advisor) => advisor.userId === userId)?.displayName ?? 'el asesor';
            toast.success(`Lead enviado a ${advisorName}: ya aparece en sus leads por atender`);
            refreshLeadViews();
        } catch (assignError) {
            console.error('Error assigning lead:', assignError);
            toast.error(assignError instanceof Error && assignError.message ? assignError.message : 'No se pudo mandar el lead al asesor');
        } finally {
            setSavingLeadAction(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Asesores que pidieron dejar de recibir leads: solo lo ve quien administra el negocio (2026-12-01). */}
            <AvailabilityRequestsBanner enabled={seesEverything} onChanged={refreshLeadViews} />
            <Card className="border-border bg-card">
                <CardHeader className="pb-4 border-b space-y-4">
                    {/* Las vistas de cada quien (2026-12-01): el administrador tiene las tres; el asesor solo su
                        bandeja y su historial. «Leads por atender» es a donde lleva el correo de derivación. */}
                    <div role="tablist" aria-label="Vista de Conversaciones" className="flex w-fit max-w-full flex-wrap rounded-xl border bg-muted/40 p-1">
                        {allowedViews.map((option) => {
                            const Icon = option === 'listado' ? MessageSquare : option === 'atender' ? UserCheck : History;
                            return (
                                <button
                                    key={option}
                                    type="button"
                                    role="tab"
                                    aria-selected={view === option}
                                    onClick={() => changeView(option)}
                                    className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${view === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                                >
                                    <Icon className="h-4 w-4" />
                                    {CONVERSATIONS_VIEW_LABEL[option]}
                                    {option === 'atender' && leadsToAttendCount > 0 && (
                                        <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">{leadsToAttendCount}</Badge>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {view === 'atender' ? (
                        <div className="space-y-1">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <UserCheck className="h-5 w-5 text-primary" />
                                {CONVERSATIONS_VIEW_LABEL.atender}
                            </CardTitle>
                            <CardDescription>
                                {seesEverything
                                    ? 'La bandeja de cada asesor: lo que el asistente le pasó al equipo (pidió una persona, se derivó, faltan datos, no pudo responder) y lo que un administrador le mandó. Primero lo más urgente.'
                                    : 'Tu bandeja: los leads que te tocan. Primero lo más urgente; respóndeles y, al terminar, marca cómo salieron.'}
                            </CardDescription>
                        </div>
                    ) : view === 'historial' ? (
                        <div className="space-y-1">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <History className="h-5 w-5 text-primary" />
                                {CONVERSATIONS_VIEW_LABEL.historial}
                            </CardTitle>
                            <CardDescription>
                                {seesEverything
                                    ? 'Los leads que ya se gestionaron, en las fechas de arriba: con quién y cómo salieron.'
                                    : 'Los leads que ya gestionaste, en las fechas de arriba.'}
                            </CardDescription>
                        </div>
                    ) : (
                    <div className="flex flex-col lg:flex-row gap-4 justify-between lg:items-center">
                        <div className="space-y-1">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <MessageSquare className="h-5 w-5 text-primary" />
                                Listado de Conversaciones
                            </CardTitle>
                            <CardDescription>
                                Total encontrado: <span className="font-bold text-foreground">{windowedConversations.total}</span>
                                {windowedConversations.total > 0 && (
                                    <span> · página {windowedConversations.page} de {windowedConversations.pageCount}</span>
                                )}
                            </CardDescription>
                            {(liveError || historicalError || error) && (
                                <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                                    <AlertCircle className="h-3.5 w-3.5" />
                                    La lista está usando la mejor información disponible. Algunos datos recientes podrían tardar en actualizarse.
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            {/* Registrar una venta manual mueve dinero y no tenía ningún candado de
                                rol: con el asesor entrando aquí desde 2026-11-27, se restringe a
                                quien administra el negocio. */}
                            {canManageLeadSales && <ManualSaleDialog onSuccess={() => refetchContext()} />}
                            <Badge variant="outline" className="h-9 justify-center px-3">
                                {dataSource === 'HYBRID' ? 'Datos en vivo + historial' : dataSource === 'API_ONLY' ? 'Datos en vivo' : 'Historial disponible'}
                            </Badge>
                            <div className="relative min-w-[260px]">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Buscar por ID, nombre, número, estado o canal..."
                                    className="pl-9 h-9 text-sm"
                                    value={search}
                                    onChange={(event) => {
                                        setPage(1);
                                        setSearch(event.target.value);
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                    )}

                    {/* De quién son los leads que se ven: solo para quien ve todo el negocio, y solo en «Leads por atender» e
                        «Historial de leads». El Listado muestra todas las conversaciones del negocio, sin pastillas
                        (decisión del dueño, 2026-12-01). Un asesor ve lo suyo y nada más, y eso lo recorta el servidor. */}
                    <div className="flex flex-wrap items-center gap-3">
                        {seesEverything && view !== 'listado' && (
                            <AdvisorSwitcher
                                advisors={advisorOptions}
                                value={advisorFilter}
                                onChange={setAdvisorFilter}
                                currentUserId={currentUserId}
                                unassignedValue={ADVISOR_SCOPE_UNASSIGNED}
                            />
                        )}
                        <MyAvailabilityToggle isAdvisor={isRoutedAdvisor} />
                    </div>

                    {view === 'listado' && (
                        <ConversationListFilterBar filters={listFilters} options={listFilterOptions} onChange={setListFilters} />
                    )}
                </CardHeader>

                <CardContent className="pt-6">
                    {view === 'atender' ? (
                        <LeadsToAttendTable
                            leads={leadsToAttend.leads}
                            advisorFilter={seesEverything ? advisorFilter : ADVISOR_SCOPE_ALL}
                            seesEverything={seesEverything}
                            loading={leadsToAttend.loading}
                            resolveName={resolveAttendName}
                            onOpen={openLeadToAttend}
                            onRefresh={() => void leadsToAttend.reload()}
                        />
                    ) : view === 'historial' ? (
                        <LeadHistoryTable
                            entries={leadHistory.entries}
                            advisorFilter={seesEverything ? advisorFilter : ADVISOR_SCOPE_ALL}
                            seesEverything={seesEverything}
                            loading={leadHistory.loading}
                            resolveName={resolveHistoryName}
                            onOpen={openHistoryEntry}
                            onRefresh={() => void leadHistory.reload()}
                        />
                    ) : loading ? (
                        <div className="flex flex-col items-center justify-center py-24 gap-4">
                            <Loader2 className="animate-spin h-10 w-10 text-primary/40" />
                            <p className="text-sm text-muted-foreground animate-pulse">Cargando conversaciones...</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="rounded-xl border border-border overflow-hidden bg-background shadow-sm">
                                <div
                                    className={windowedConversations.hasVerticalScroll ? 'overflow-auto overscroll-contain' : 'overflow-x-auto'}
                                    style={windowedConversations.hasVerticalScroll ? { maxHeight: `${WINDOWED_TABLE_MAX_HEIGHT_PX}px` } : undefined}
                                >
                                    <table className="w-full min-w-[1480px] text-sm text-left border-collapse">
                                        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                                            <tr className="text-muted-foreground uppercase text-[10px] tracking-wider font-bold border-b">
                                                <th className="px-6 py-4">Nombre del lead</th>
                                                <th className="px-6 py-4">Canal</th>
                                                <th className="px-6 py-4">Numero</th>
                                                <th className="px-6 py-4">Producto</th>
                                                <th className="px-6 py-4">Estado</th>
                                                <th className="px-6 py-4">Historial de mensajes</th>
                                                <th className="px-6 py-4">URL</th>
                                                <th className="px-6 py-4">Fecha de ingreso</th>
                                                <th className="px-6 py-4">Última interacción</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                            {windowedConversations.visibleItems.length === 0 ? (
                                                <tr>
                                                    <td colSpan={9} className="px-6 py-24 text-center">
                                                        <div className="flex flex-col items-center gap-2 opacity-40">
                                                            <Search className="h-10 w-10" />
                                                            <p className="text-sm font-medium">No se encontraron resultados</p>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ) : (
                                                windowedConversations.visibleItems.map((lead) => {
                                                    const inbox = getInbox(lead);
                                                    const displayName = getLeadName(lead);
                                                    const channelDisplay = getLeadChannelName(lead, inbox);
                                                    const phoneDisplay = getLeadPhone(lead, channelDisplay);
                                                    const lastMessage = getMessagePreview(lead);
                                                    const lastMessageDate = formatDateTime(getMessageTimestamp(lead));
                                                    const externalUrl = getLeadExternalUrl(lead, channelDisplay);
                                                    const createdDate = formatDateTime(lead.created_at || lead.timestamp);
                                                    const lastInteractionDate = formatDateTime(lead.timestamp || lead.created_at);

                                                    return (
                                                        <tr key={lead.id} className="hover:bg-muted/20 transition-colors">
                                                            <td className="px-6 py-4">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs uppercase shadow-sm shrink-0">
                                                                        {getInitials(displayName)}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <div className="font-semibold text-foreground truncate">
                                                                            {displayName}
                                                                        </div>
                                                                        {getLeadNameHint(lead) && (
                                                                            <div className="text-[10px] text-muted-foreground truncate">
                                                                                {getLeadNameHint(lead)}
                                                                            </div>
                                                                        )}
                                                                        <div className="text-[10px] text-muted-foreground font-mono truncate">
                                                                            ID {lead.id}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <Badge variant="secondary" className="px-2 py-0 text-[10px] uppercase font-bold">
                                                                    {channelDisplay}
                                                                </Badge>
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium italic">
                                                                    <UserCircle className="w-3 h-3" />
                                                                    {phoneDisplay || 'Sin numero'}
                                                                </span>
                                                            </td>
                                                            <td className="px-6 py-4 text-xs font-medium text-foreground">
                                                                {String(getAttrs(lead).producto || "-")}
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <div className="flex flex-col gap-2 max-w-[260px]">
                                                                    <div className="flex flex-wrap gap-1">
                                                                        {(lead.labels || []).length > 0 ? (
                                                                            (lead.labels || []).map((label) => (
                                                                                <Badge key={label} variant="outline" className="text-[10px] font-bold px-2 py-0.5 whitespace-nowrap">
                                                                                    {formatBusinessLabel(label)}
                                                                                </Badge>
                                                                            ))
                                                                        ) : (
                                                                            <span className="text-xs text-muted-foreground">Sin estado</span>
                                                                        )}
                                                                    </div>
                                                                    <Button 
                                                                        variant="outline" 
                                                                        size="sm" 
                                                                        className="h-7 text-xs flex items-center gap-1 mt-1 w-fit border-primary/20 hover:bg-primary/5"
                                                                        onClick={() => handleOpenTagChange(lead)}
                                                                    >
                                                                        <RefreshCw className="h-3 w-3" />
                                                                        Cambiar estado
                                                                    </Button>
                                                                </div>
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenHistory(lead)}
                                                                    className="flex max-w-[360px] flex-col text-left hover:text-primary"
                                                                >
                                                                    <span className="text-xs truncate text-foreground font-medium">
                                                                        {lastMessage}
                                                                    </span>
                                                                    <span className="text-[10px] text-muted-foreground flex items-center gap-1 mt-1">
                                                                        <Clock className="w-3 h-3" />
                                                                        {lastMessageDate}
                                                                    </span>
                                                                    <span className="mt-1.5 inline-flex items-center gap-1 self-start rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                                                                        <MessageSquareText className="h-3.5 w-3.5" />
                                                                        Ver historial de conversación
                                                                    </span>
                                                                </button>
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                {externalUrl ? (
                                                                    <a href={externalUrl} target="_blank" rel="noreferrer">
                                                                        <Button size="sm" variant="outline" className="h-8 gap-2 text-xs">
                                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                                            Abrir URL
                                                                        </Button>
                                                                    </a>
                                                                ) : (
                                                                    <span className="text-xs text-muted-foreground">Sin URL</span>
                                                                )}
                                                            </td>
                                                            <td className="px-6 py-4 text-xs text-muted-foreground">{createdDate}</td>
                                                            <td className="px-6 py-4 text-xs text-muted-foreground">{lastInteractionDate}</td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                                <TablePaginationControls pageState={windowedConversations} onPageChange={setPage} />
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Dialog
                open={!!viewingConv}
                onOpenChange={(open) => {
                    if (open) return;
                    setViewingConv(null);
                    // Al cerrar, «Leads por atender» refleja lo que se hizo (respondido → Activo, cambio de estado).
                    if (view === 'atender') void leadsToAttend.reload();
                }}
            >
                {/* Columna flex acotada al viewport (dvh, no vh: en móvil la barra
                    de direcciones cambia el alto y vh dejaría el composer fuera de
                    pantalla). El historial es la ÚNICA parte que scrollea; cabecera,
                    composer y pie quedan siempre visibles. */}
                <DialogContent className="flex h-[92dvh] w-[96vw] max-w-[1600px] flex-col gap-0 overflow-hidden p-0">
                    <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                        <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                            <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
                            <span className="truncate">Historial de: {viewingConv ? getLeadName(viewingConv) : ''}</span>
                        </DialogTitle>
                        {viewingConv && getLeadNameHint(viewingConv) && (
                            <p className="text-xs text-muted-foreground">{getLeadNameHint(viewingConv)}</p>
                        )}
                        <DialogDescription className="text-xs sm:text-sm">
                            Mensajes disponibles del lead. Responde, cambia la etiqueta o el estado del agente desde aquí mismo.
                        </DialogDescription>
                    </DialogHeader>

                    {/* El chat ocupa todo el alto/ancho disponible; a la derecha
                        (solo en pantallas sm+, en móvil sigue apilado) queda todo
                        lo demás — estado, seguimiento manual y responder — en su
                        propia columna angosta con scroll propio. */}
                    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                        <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                            <ConversationMessageList messages={messages} loading={loadingHistory} />
                        </ScrollArea>

                        <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                            <ScrollArea className="min-h-0 flex-1">
                                {viewingLead && (
                                    <LeadAttendActionsPanel
                                        attendStatus={viewingAttendEntry ? leadAttendStatus(viewingAttendEntry) : null}
                                        seesEverything={seesEverything}
                                        advisors={advisorOptions}
                                        currentAdvisorId={viewingAdvisorId}
                                        busy={savingLeadAction || isSavingAppointment || isSavingOperation}
                                        onAppointment={() => openAppointmentDialog(viewingLead)}
                                        onSale={() => openOperationDialog(viewingLead)}
                                        onSendToHistory={handleSendToHistory}
                                        onAssign={handleAssignLead}
                                    />
                                )}
                                <LeadCardPanel card={leadCard.card} loading={leadCard.loading} />
                                {viewingLead && (
                                    <ConversationComposer
                                        planTier={planTier}
                                        canUseConversationPanel={canUseConversationPanel}
                                        hasChatwootConversation={Boolean(getChatwootUrl(viewingLead))}
                                        isWhatsapp={isWhatsappChannel(viewingLead, getChannelName(viewingLead))}
                                        messages={messages}
                                        labels={viewingLead.labels || []}
                                        agentHandoffEnabled={isAgentHandoffEnabled(viewingLead)}
                                        sending={sendingMessage}
                                        savingHandoff={savingAgentHandoff}
                                        onSend={(content) => sendMessage(viewingLead, content)}
                                        onToggleAgentHandoff={(enabled) => toggleAgentHandoff(viewingLead, enabled)}
                                        onChangeLabel={() => handleOpenTagChange(viewingLead)}
                                    />
                                )}
                            </ScrollArea>
                        </div>
                    </div>

                    <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setViewingConv(null);
                                if (view === 'atender') void leadsToAttend.reload();
                            }}
                        >
                            Cerrar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={appointmentModalStep !== "closed"}
                onOpenChange={(open) => {
                    if (!open) closeAppointmentWorkflow();
                }}
            >
                <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:w-full">
                    <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                        <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                            <CalendarDays className="h-5 w-5 shrink-0 text-violet-600" />
                            Marcar cita agendada
                        </DialogTitle>
                        <DialogDescription className="text-xs sm:text-sm">
                            Completa los campos configurados para guardar los datos del cliente y cambiar el estado a{" "}
                            <strong>{formatBusinessLabel(humanAppointmentTargetLabel)}</strong>.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                        <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                            <div className="font-semibold">{appointmentLead ? getLeadName(appointmentLead) : ""}</div>
                            <div className="text-xs text-muted-foreground">
                                ID {appointmentLead?.id} · {appointmentLead ? getChannelName(appointmentLead) : ""}
                            </div>
                        </div>

                        {appointmentModalStep === "edit" ? (
                            <div className="space-y-4">
                                {configuredAppointmentFields.map((field) => (
                                    <WorkflowField
                                        key={field.key}
                                        field={field}
                                        value={appointmentValues[field.key]}
                                        onValueChange={(key, val) => setAppointmentValues(prev => ({...prev, [key]: val}))}
                                        fieldIdPrefix="appointment"
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-sm text-muted-foreground">
                                    Vas a guardar la cita agendada de <strong>{appointmentLead ? getLeadName(appointmentLead) : ""}</strong> y cambiar el estado a{" "}
                                    <strong>{formatBusinessLabel(humanAppointmentTargetLabel)}</strong>.
                                </p>
                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                                    <p className="mb-2 font-semibold">Datos que se guardarán</p>
                                    <div className="space-y-1">
                                        {configuredAppointmentFields.map((field) => (
                                            <div key={`confirm-appointment-${field.key}`}>
                                                <span className="font-medium">{field.label}:</span>{" "}
                                                <span>{formatAppointmentFieldValue(field, appointmentValues[field.key])}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                {appointmentModalStep === "saving" && (
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Guardando cambios...
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                        {appointmentModalStep === "edit" ? (
                            <>
                                <Button variant="ghost" onClick={() => closeAppointmentWorkflow()}>Cancelar</Button>
                                <Button className="bg-violet-600 hover:bg-violet-700" onClick={handleAppointmentFormConfirm}>
                                    Guardar cita
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    variant="ghost"
                                    onClick={() => setAppointmentModalStep("edit")}
                                    disabled={isSavingAppointment}
                                >
                                    Volver
                                </Button>
                                <Button
                                    className="bg-violet-600 hover:bg-violet-700"
                                    onClick={() => executeAppointmentConfirm()}
                                    disabled={isSavingAppointment}
                                >
                                    {isSavingAppointment ? "Guardando..." : "Confirmar cita"}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={operationModalStep !== "closed"}
                onOpenChange={(open) => {
                    if (!open) closeOperationWorkflow();
                }}
            >
                <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:w-full">
                    <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                        <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                            <DollarSign className="h-5 w-5 shrink-0 text-emerald-600" />
                            Confirmar operación
                        </DialogTitle>
                        <DialogDescription className="text-xs sm:text-sm">
                            Completa los campos configurados para marcar este lead como{" "}
                            <strong>{formatBusinessLabel(humanSaleTargetLabel)}</strong>.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                        <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                            <div className="font-semibold">{operationLead ? getLeadName(operationLead) : ""}</div>
                            <div className="text-xs text-muted-foreground">
                                ID {operationLead?.id} · {operationLead ? getChannelName(operationLead) : ""}
                            </div>
                        </div>

                        {operationModalStep === "edit" ? (
                            <div className="space-y-4">
                                {configuredSaleFields.map((field) => (
                                    <WorkflowField
                                        key={field.key}
                                        field={field}
                                        value={operationValues[field.key]}
                                        onValueChange={(key, val) => setOperationValues(prev => ({...prev, [key]: val}))}
                                        fieldIdPrefix="sale"
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-sm text-muted-foreground">
                                    Vas a confirmar la venta de <strong>{operationLead ? getLeadName(operationLead) : ""}</strong> y cambiar el estado a{" "}
                                    <strong>{formatBusinessLabel(humanSaleTargetLabel)}</strong>.
                                </p>
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                                    <p className="mb-2 font-semibold">Datos que se guardarán</p>
                                    <div className="space-y-1">
                                        {configuredSaleFields.map((field) => (
                                            <div key={`confirm-sale-${field.key}`}>
                                                <span className="font-medium">{field.label}:</span>{" "}
                                                <span>{formatAppointmentFieldValue(field, operationValues[field.key])}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                {operationModalStep === "saving" && (
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Guardando cambios...
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                        {operationModalStep === "edit" ? (
                            <>
                                <Button variant="ghost" onClick={() => closeOperationWorkflow()}>Cancelar</Button>
                                <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={handleOperationFormConfirm}>
                                    Confirmar
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    variant="ghost"
                                    onClick={() => setOperationModalStep("edit")}
                                    disabled={isSavingOperation}
                                >
                                    Volver
                                </Button>
                                <Button
                                    className="bg-emerald-600 hover:bg-emerald-700"
                                    onClick={() => executeOperationConfirm()}
                                    disabled={isSavingOperation}
                                >
                                    {isSavingOperation ? "Guardando..." : "Confirmar venta"}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isTagDialogOpen} onOpenChange={setIsTagDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Cambiar estado</DialogTitle>
                        <DialogDescription>
                            Selecciona un estado. Los estados actuales se reemplazarán por el estado elegido.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="py-6 space-y-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium">Nuevo estado</label>
                            <Select onValueChange={setNewTag} value={newTag}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Seleccionar estado..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {manualLabels.map((label) => (
                                        <SelectItem key={`manual-label-${label}`} value={label}>
                                            {formatBusinessLabel(label)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsTagDialogOpen(false)}>Cancelar</Button>
                        <Button
                            disabled={!newTag}
                            onClick={handleConfirmTagChange}
                            className="bg-amber-600 hover:bg-amber-700"
                        >
                            Cambiar estado
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={isTagConfirmOpen} onOpenChange={setIsTagConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Confirmar cambio de estado
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-4 pt-2">
                            <p>
                                Vas a reemplazar todos los estados actuales de <strong>{selectedLead ? getLeadName(selectedLead) : ""}</strong> por{" "}
                                <Badge variant="secondary">{formatBusinessLabel(newTag)}</Badge>. ¿Estás seguro?
                            </p>
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm">
                                <p className="font-bold mb-1">Recuerda</p>
                                <p>Si cambias a un estado de cita o agendamiento, revisa antes que la información necesaria del cliente quede actualizada.</p>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={executeTagChange} className="bg-amber-600 hover:bg-amber-700">
                            Sí, confirmar cambio
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

export default ConversationsLayer;
