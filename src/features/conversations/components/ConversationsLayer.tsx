import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueueAssignments } from '@/hooks/useQueueAssignments';
import { ADVISOR_SCOPE_ALL } from '@/domain/followup/advisorScope';
import { RefreshCw, AlertTriangle, UserCheck, History } from 'lucide-react';
import { useLeadsToAttend } from '@/features/conversations/hooks/useLeadsToAttend';
import { useLeadHistory } from '@/features/conversations/hooks/useLeadHistory';
import { useLeadWorkflowActions } from '@/features/conversations/hooks/useLeadWorkflowActions';
import { usePreviousLead } from '@/features/conversations/hooks/usePreviousLead';
import { LeadsToAttendTable } from '@/features/conversations/components/LeadsToAttendTable';
import { LeadHistoryTable } from '@/features/conversations/components/LeadHistoryTable';
import { LeadConversationDialog } from '@/features/conversations/components/LeadConversationDialog';
import { LeadWorkflowActionsPanel } from '@/features/conversations/components/LeadWorkflowActionsPanel';
import { AdvisorViewBand } from '@/features/conversations/components/AdvisorViewBand';
import { MyAvailabilityToggle } from '@/features/conversations/components/MyAvailabilityToggle';
import { AvailabilityRequestsBanner } from '@/features/conversations/components/AvailabilityRequestsBanner';
import { LeadFilterBar } from '@/shared/ui/lead-filters/LeadFilterBar';
import { latestShownMessageAt } from '@/domain/conversation/readMarker';
import {
    CONVERSATIONS_VIEW_LABEL,
    CONVERSATIONS_VIEW_PARAM,
    allowedConversationsViews,
    resolveConversationsView,
    withConversationsView,
    type ConversationsView,
} from '@/shared/conversation/conversationsView';
import { conversationsViewDescription } from '@/domain/lead/inboxDescriptions';
import {
    EMPTY_CONVERSATION_LIST_FILTERS,
    NO_CAMPAIGN_LABEL,
    collectConversationFilterOptions,
    filterBarChoices,
    hasConversationListFilters,
    type ConversationFilterOptions,
    matchesConversationListFilters,
    type ConversationFilterSubject,
    type ConversationListFilters,
} from '@/domain/conversation/conversationListFilters';
import {
    exitLabelOfHistoryLead,
    resolveLeadViewCapabilities,
    type ConversationSurface,
} from '@/domain/conversation/leadViewActions';
import {
    EMPTY_LEAD_ATTEND_FILTERS,
    describeLeadToAttend,
    filterLeadsToAttend,
    leadAttendStatus,
    type LeadHistoryEntry,
    type LeadToAttend,
} from '@/domain/lead/leadCard';
import { BOT_LADDER_LABELS, readEnHistorial } from '@/domain/lead/labelPolicy';
import type { LeadWorkflowAction } from '@/domain/lead/leadWorkflowRules';
import type { LeadActionInput } from '@/application/lead-workflow/ports';
import { useOrganizationMembers } from '@/hooks/useOrganizationMembers';
import { useActingForMember } from '@/hooks/useActingForMember';
import { useCatalogProducts, useLeadAdCampaigns } from '@/hooks/useLeadAdCampaigns';
import { channelSlugFromName } from '@/domain/channels/leadChannel';
import { useLeadWorkflowUpdate } from "@/features/followup/hooks/useLeadWorkflowUpdate";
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
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import type { MetaCapiEventKind, MetaCapiLeadPayload } from "@/domain/meta/metaCapiConfig";
import { friendlyErrorMessage } from "@/lib/displayCopy";
import { ManualSaleDialog } from "@/features/manual-sale/components/ManualSaleDialog";
import { LeadImportDialog } from "@/features/import";
import { useDashboardContext } from '@/context/useDashboardContext';
import { useAuth } from '@/context/useAuth';
import type { MinifiedConversation } from '@/services/StorageService';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
    AlertCircle,
    Loader2,
    MessageSquare,
    Search,
} from 'lucide-react';
import {
    getConversationMessageRole,
    formatDateTime,
    getAttrs,
    getChatwootUrl,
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
import { canRegisterLeadWork, getVisibleTabs, showsLockedLeadWork } from '@/domain/auth/permissions';
import { LockedLeadWorkActions } from '@/features/conversations/components/LockedLeadWorkActions';
import {
    LeadChannelCell,
    LeadHistoryCell,
    LeadNameCell,
    LeadUrlCell,
    type LeadRowDetails,
} from '@/shared/ui/lead-table/LeadTableCells';
import { labelBadgeClass } from '@/shared/ui/lead-outcome/outcomeStyles';
import { ConversationComposer } from '@/shared/ui/conversation/ConversationComposer';
import { useLeadCard } from '@/hooks/useLeadCard';
import { isAgentHandoffEnabled } from '@/shared/conversation/composerModel';
import { loadConversationHistory } from '@/infrastructure/conversation/loadConversationHistory';
import { useLeadConversationActions } from '@/hooks/useLeadConversationActions';
import { useConversationTemplateSend } from '@/hooks/useConversationTemplateSend';
import { SendTemplateDialog } from '@/shared/ui/conversation/SendTemplateDialog';
import { isWhatsappChannel } from '@/lib/leadDisplay';
import {
    buildWindowedListState,
    WINDOWED_TABLE_MAX_HEIGHT_PX
} from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { toast } from 'sonner';
import type { ConversationMessage, Inbox } from '@/domain/lead';

const getWorkflowString = (value: unknown, fallback = "") =>
    String(value ?? fallback).trim();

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
    const allowedViews = allowedConversationsViews();

    // Las vistas de la pestaña: Listado, Leads por atender e Historial de leads, para todos los roles; lo que cambia
    // por rol es lo que cada una ofrece (el asesor ve el Listado en solo lectura). Viven en la URL porque los correos
    // de derivación abren directamente «Leads por atender» (`?view=atender`). Se relee en cada navegación del router
    // (`location.key`) y NO al tocar el segmento, que escribe con `replaceState` igual que las pestañas. Sin `view`,
    // el administrador abre el Listado y el asesor su bandeja.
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
        const search = withConversationsView(window.location.search, next, seesEverything);
        window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
        setView(next);
    };

    const {
        conversations,
        inboxes,
        globalFilters,
        loading,
        error,
        dataSource,
        liveError,
        historicalError,
        replaceConversation,
        refetch: refetchContext,
    } = useDashboardContext();

    // La foto de conversaciones cambia cuando llega un mensaje: la bandeja se vuelve a pedir (punto verde).
    const leadsToAttend = useLeadsToAttend(conversations);
    // El número del segmento es el de la vista de asesor elegida: es lo que esa persona tiene pendiente. El verde
    // cuenta cuántos de esos tienen mensajes que esta persona no ha leído.
    const advisorLeadsToAttend = useMemo(
        () => filterLeadsToAttend(leadsToAttend.leads, { ...EMPTY_LEAD_ATTEND_FILTERS, advisor: advisorFilter }),
        [leadsToAttend.leads, advisorFilter],
    );
    const leadsToAttendCount = advisorLeadsToAttend.length;
    const leadsToAttendUnread = advisorLeadsToAttend.filter((lead) => (lead.unreadCount ?? 0) > 0).length;
    // Campaña = el anuncio por el que llegó (decisión del dueño, 2026-12-26); productos = los que creó el negocio.
    const { campaignOf } = useLeadAdCampaigns(conversations);
    const catalogProducts = useCatalogProducts();
    // Cada persona del equipo por su grupo («Operador 1»): la banda «Viendo los leads de» y los desplegables de
    // asesor y de responsable.
    const { responsableOptions } = useOrganizationMembers();
    const actingFor = useActingForMember();
    const [listFilters, setListFilters] = useState<ConversationListFilters>(EMPTY_CONVERSATION_LIST_FILTERS);
    // Cada vista guarda sus filtros: cambiar de vista no arrastra los de otra.
    const [attendFilters, setAttendFilters] = useState<ConversationListFilters>(EMPTY_CONVERSATION_LIST_FILTERS);
    const [historyFilters, setHistoryFilters] = useState<ConversationListFilters>(EMPTY_CONVERSATION_LIST_FILTERS);
    // Escribir se habilita exactamente para los roles a los que ya se les
    // despliega esta pestaña — así el permiso no se puede desincronizar de la
    // navegación (hoy: platform_admin, company_owner, company_admin, project_admin, operator).
    const canUseConversationPanel = getVisibleTabs(role).includes('chats');
    // Importar leads y registrar una venta manual: solo los administradores, y una sola vez, arriba del Listado
    // (decisión del dueño, 2026-12-26). El asesor ve los dos botones con candado y la ayuda de pedírselo a uno.
    const showLeadWorkActions = canRegisterLeadWork(role, isAdminViewingAs);
    const showLockedLeadWork = showsLockedLeadWork(role, isAdminViewingAs);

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

    // Lo que miran los filtros de las tres vistas, sacado una vez por conversación. La campaña es solo la del anuncio
    // (`lead_ad_attributions`) y el canal, el del logo.
    const toFilterSubject = useCallback((lead: MinifiedConversation): ConversationFilterSubject => {
        const attrs = getAttrs(lead) as Record<string, unknown>;
        const product = attrs.producto;
        return {
            labels: lead.labels || [],
            lastMessageRole: getConversationMessageRole(getLastMessage(lead)),
            campaign: campaignOf(lead.id),
            product: typeof product === 'string' || typeof product === 'number' ? String(product).trim() : '',
            channel: channelSlugFromName(getChannelName(lead)),
        };
    }, [campaignOf, getChannelName]);

    const filterSubjects = useMemo(
        () => new Map(conversations.map((lead) => [lead.id, toFilterSubject(lead)])),
        [conversations, toFilterSubject]
    );

    // Solo las etiquetas, campañas y canales que traen las conversaciones (decisión del dueño, 2026-12-26), no todas
    // las del negocio. Los productos suman los del catálogo.
    const listFilterOptions = useMemo(
        () => collectConversationFilterOptions([...filterSubjects.values()], catalogProducts),
        [filterSubjects, catalogProducts]
    );

    const conversationById = useMemo(
        () => new Map(conversations.map((lead) => [String(lead.id), lead])),
        [conversations]
    );

    // Canal, campaña, URL y fechas de una conversación de «Leads por atender» o del Historial: esas filas salen de
    // funciones SQL que no los traen, y el dashboard ya los tiene. Null si la conversación aún no está sincronizada.
    const describeLeadRow = useCallback((conversationId: string): LeadRowDetails | null => {
        const lead = conversationById.get(conversationId);
        if (!lead) return null;
        const channelName = getChannelName(lead);
        return {
            channelName,
            campaign: campaignOf(lead.id) || NO_CAMPAIGN_LABEL,
            externalUrl: getLeadExternalUrl(lead, channelName),
            createdAt: formatDateTime(lead.created_at || lead.timestamp),
            lastInteractionAt: formatDateTime(lead.timestamp || lead.created_at),
            phone: getLeadPhone(lead, channelName),
        };
    }, [conversationById, getChannelName, campaignOf]);

    // El sujeto de filtro de una fila de «Leads por atender» o del Historial: lo que sabe la foto del panel, con el
    // producto de la fila (lo que capturó el asistente) cuando lo trae.
    const subjectForRow = useCallback((conversationId: string, rowProduct: string | null | undefined): ConversationFilterSubject => {
        const known = filterSubjects.get(Number(conversationId));
        return {
            labels: known?.labels ?? [],
            lastMessageRole: known?.lastMessageRole ?? null,
            campaign: campaignOf(conversationId),
            product: (rowProduct ?? '').trim() || known?.product || '',
            channel: known?.channel ?? '',
        };
    }, [filterSubjects, campaignOf]);

    const attendSubjects = useMemo(
        () => advisorLeadsToAttend.map((lead) => subjectForRow(lead.conversationId, lead.product)),
        [advisorLeadsToAttend, subjectForRow]
    );
    const attendFilterOptions = useMemo(
        () => collectConversationFilterOptions(attendSubjects, catalogProducts),
        [attendSubjects, catalogProducts]
    );
    const attendLeadsFiltered = useMemo(
        () => leadsToAttend.leads.filter((lead) => matchesConversationListFilters(subjectForRow(lead.conversationId, lead.product), attendFilters)),
        [leadsToAttend.leads, subjectForRow, attendFilters]
    );
    const historyFilterOptions = useMemo(
        () => collectConversationFilterOptions(leadHistory.entries.map((entry) => subjectForRow(entry.conversationId, entry.product)), catalogProducts),
        [leadHistory.entries, subjectForRow, catalogProducts]
    );
    const historyEntriesFiltered = useMemo(
        () => leadHistory.entries.filter((entry) => matchesConversationListFilters(subjectForRow(entry.conversationId, entry.product), historyFilters)),
        [leadHistory.entries, subjectForRow, historyFilters]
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

    // --- CAMBIAR ETIQUETA EN EL LISTADO (solo un administrador, solo las de la escalera) ---
    const [selectedLead, setSelectedLead] = useState<MinifiedConversation | null>(null);
    const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);
    const [isTagConfirmOpen, setIsTagConfirmOpen] = useState(false);
    const [newTag, setNewTag] = useState<string>("");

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

    const handleOpenTagChange = (lead: MinifiedConversation) => {
        setSelectedLead(lead);
        setNewTag("");
        setIsTagDialogOpen(true);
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
    // --- END CAMBIAR ETIQUETA ---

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
        refreshMessages,
    } = useLeadConversationActions({
        reloadMessages: (lead) => loadConversationMessages(lead as MinifiedConversation),
        setMessages,
        replaceMessages: setMessages,
        applyLeadWorkflowUpdate,
    });

    // «Enviar plantilla» con la ventana de 24 h cerrada (Fase 9, 2026-12-26).
    const templateSend = useConversationTemplateSend({
        conversationId: viewingLead ? Number(viewingLead.id) : null,
        onSent: () => void refreshMessages(viewingLead),
    });

    // Cada apertura del historial tiene su número; cerrar la ventana (o abrir otra) lo cambia. Una carga que termina
    // tarde ya no se muestra ni marca nada como leído: la persona no vio esos mensajes (revisión de Codex, PR #151).
    const historyRequestRef = useRef(0);

    const handleOpenHistory = async (lead: MinifiedConversation) => {
        const request = ++historyRequestRef.current;
        setViewingConv(lead);
        setMessages([]);
        setLoadingHistory(true);

        try {
            const loaded = await loadConversationMessages(lead);
            if (request !== historyRequestRef.current) return;
            setMessages(loaded);
            // Abrirla la marca como leída por esta persona, hasta el último mensaje que se le mostró (punto verde).
            void leadsToAttend.markRead(String(lead.id), latestShownMessageAt(loaded));
        } catch (historyError) {
            if (request !== historyRequestRef.current) return;
            console.error('[ChatwootPage] History Error:', historyError);
            toast.error('Error al cargar el historial');
        } finally {
            if (request === historyRequestRef.current) setLoadingHistory(false);
        }
    };

    /** Cierra la ventana del historial y descarta una carga que siga en curso. */
    const stopViewing = () => {
        historyRequestRef.current += 1;
        setLoadingHistory(false);
        setViewingConv(null);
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

    // --- Lo que se puede hacer con el lead abierto (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5) ---------------
    // La vista en la que se abrió manda: el Listado y el Historial son de solo lectura, y «Leads por atender» tiene la
    // caja para escribir. Qué botones salen lo decide `resolveLeadViewCapabilities`, con las mismas reglas del servidor.
    const surface: ConversationSurface = view;
    const viewingAttendEntry = useMemo(
        () => (viewingConv ? leadsToAttend.leads.find((item) => item.conversationId === String(viewingConv.id)) ?? null : null),
        [viewingConv, leadsToAttend.leads],
    );
    const viewingHistoryEntry = useMemo(
        () => (viewingConv ? leadHistory.entries.find((item) => item.conversationId === String(viewingConv.id)) ?? null : null),
        [viewingConv, leadHistory.entries],
    );
    const viewingOwnerId = !viewingConv ? null : surface === 'historial'
        ? viewingHistoryEntry?.creditedUserId ?? null
        : viewingAttendEntry?.assignedUserId ?? assignmentByConversation.get(String(viewingConv.id))?.advisorUserId ?? null;
    // Quien registra: en «Entrar como administrador», el miembro que Simplia eligió; si no, quien tiene la sesión.
    const actingUserId = isAdminViewingAs ? actingFor?.userId ?? null : currentUserId;
    const viewingCapabilities = useMemo(
        () => (viewingLead
            ? resolveLeadViewCapabilities({
                surface,
                userId: actingUserId,
                isLeadAdmin: seesEverything,
                labels: viewingLead.labels || [],
                enHistorial: readEnHistorial(getAttrs(viewingLead)),
                ownerUserId: viewingOwnerId,
                historyExitLabel: viewingHistoryEntry ? exitLabelOfHistoryLead(viewingHistoryEntry, viewingLead.labels || []) : null,
                // «Cambió de producto»: el lead sigue abierto con otro asesor; esta fila solo se lee.
                historyReadOnly: viewingHistoryEntry?.outcome === 'product_change',
            })
            : null),
        [viewingLead, surface, actingUserId, seesEverything, viewingOwnerId, viewingHistoryEntry],
    );
    // El botón «Cambiar etiqueta» de cada fila del Listado: solo un administrador, y solo si el lead sigue en el Listado.
    const canChangeListadoLabel = (lead: MinifiedConversation): boolean => resolveLeadViewCapabilities({
        surface: 'listado',
        userId: actingUserId,
        isLeadAdmin: seesEverything,
        labels: lead.labels || [],
        enHistorial: readEnHistorial(getAttrs(lead)),
        ownerUserId: null,
        historyExitLabel: null,
    }).canChangeLabel;
    const previousLead = usePreviousLead(viewingConv ? Number(viewingConv.id) : null);
    const { run: runLeadAction, busy: workflowBusy, actingForRequired } = useLeadWorkflowActions();
    // Solo Simplia, y solo cuando el servidor pidió elegir a nombre de quién registra (un lead sin dueño).
    const showActingForSelector = isAdminViewingAs && actingForRequired;
    const viewingBusy = workflowBusy;

    const performLeadAction = async (
        action: LeadWorkflowAction,
        input: Omit<LeadActionInput, 'conversationId'>,
        conversation: MinifiedConversation | null = viewingConv,
    ): Promise<boolean> => {
        if (!conversation) return false;
        const result = await runLeadAction(action, { ...input, conversationId: String(conversation.id) });
        if (!result) return false;
        refreshLeadViews();
        // Directo: el lead ya cambió de bandeja, así que la ventana se cierra. A aprobación: el lead sigue donde estaba.
        if (result.mode === 'direct') {
            if (action === 'resolve' && input.label === 'cita_agendada_humano') {
                void sendMetaCapiWorkflowEvent({
                    eventKind: 'appointment',
                    lead: conversation,
                    appointmentDate: input.eventDate ?? getGuayaquilDateString(),
                    appointmentTime: input.eventTime ?? getGuayaquilTimeString(),
                });
            }
            // The sale is not sent from here: `lead-workflow-api` sends it when saving (and approving) it, and the
            // hook reports the outcome (docs/integraciones/META_ADS_Y_CAPI.md, «La venta sale del servidor»).
            stopViewing();
        }
        return true;
    };

    const renderFilterBar = (
        filters: ConversationListFilters,
        setFilters: (next: ConversationListFilters) => void,
        options: ConversationFilterOptions,
        showListadoChecks: boolean,
    ) => (
        <LeadFilterBar
            filters={filters}
            onChange={setFilters}
            {...filterBarChoices(options)}
            canClear={hasConversationListFilters(filters)}
            onClear={() => setFilters(EMPTY_CONVERSATION_LIST_FILTERS)}
            showListadoChecks={showListadoChecks}
        />
    );

    const closeViewing = () => {
        // Lo que se le mostró mientras estaba abierta (también lo que mandó o recargó), nada más.
        if (viewingConv) void leadsToAttend.markRead(String(viewingConv.id), latestShownMessageAt(messages));
        stopViewing();
        // Al cerrar, «Leads por atender» refleja lo que se hizo (respondido → Activo).
        if (view === 'atender') void leadsToAttend.reload();
    };

    return (
        <div className="space-y-6">
            {/* Asesores que pidieron dejar de recibir leads: solo lo ve quien administra el negocio (2026-12-01). */}
            <AvailabilityRequestsBanner enabled={seesEverything} />
            <Card className="border-border bg-card">
                <CardHeader className="pb-4 border-b space-y-4">
                    {/* Las tres vistas son de todos; lo que cada una ofrece cambia por rol. «Leads por atender» es a donde
                        lleva el correo de derivación. */}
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
                                    {/* En verde: cuántos tienen mensajes que esta persona no ha leído. */}
                                    {option === 'atender' && leadsToAttendUnread > 0 && (
                                        <span
                                            className="inline-flex h-5 min-w-5 items-center justify-center gap-1 rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white"
                                            title={`${leadsToAttendUnread} con mensajes nuevos`}
                                            aria-label={`${leadsToAttendUnread} con mensajes nuevos`}
                                        >
                                            {leadsToAttendUnread}
                                        </span>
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
                            <CardDescription>{conversationsViewDescription('atender', seesEverything)}</CardDescription>
                        </div>
                    ) : view === 'historial' ? (
                        <div className="space-y-1">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <History className="h-5 w-5 text-primary" />
                                {CONVERSATIONS_VIEW_LABEL.historial}
                            </CardTitle>
                            <CardDescription>{conversationsViewDescription('historial', seesEverything)}</CardDescription>
                        </div>
                    ) : (
                    <div className="flex flex-col lg:flex-row gap-4 justify-between lg:items-center">
                        <div className="space-y-1">
                            <CardTitle className="text-xl flex items-center gap-2">
                                <MessageSquare className="h-5 w-5 text-primary" />
                                Listado de Conversaciones
                            </CardTitle>
                            <CardDescription className="max-w-3xl">{conversationsViewDescription('listado', seesEverything)}</CardDescription>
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

                    {/* De quién son los leads que se ven: la banda «Viendo los leads de: Operador 1», solo para
                        quien ve todo el negocio y solo en «Leads por atender» e «Historial de leads». El Listado muestra todas
                        las conversaciones del negocio, sin banda. Un asesor ve lo suyo y nada más: lo recorta el servidor. */}
                    <div className="flex flex-wrap items-center gap-3">
                        {seesEverything && view !== 'listado' && (
                            <AdvisorViewBand
                                responsableOptions={responsableOptions}
                                value={advisorFilter}
                                onChange={setAdvisorFilter}
                            />
                        )}
                        <MyAvailabilityToggle isAdvisor={isRoutedAdvisor} />
                        {/* Las dos cargas de leads: una sola vez, arriba del Listado, y solo para los administradores
                            (decisión del dueño, 2026-12-26). El asesor las ve con candado y sabe a quién pedírselas. */}
                        {view === 'listado' && showLeadWorkActions && (
                            <div className="ml-auto flex flex-wrap items-center gap-2">
                                <LeadImportDialog onSuccess={refreshLeadViews} />
                                <ManualSaleDialog onSuccess={() => { refetchContext(); refreshLeadViews(); }} />
                            </div>
                        )}
                        {view === 'listado' && showLockedLeadWork && <LockedLeadWorkActions />}
                    </div>

                    {/* Una sola barra para las tres vistas (decisión del dueño, 2026-12-26): canal, campaña del anuncio,
                        producto y etiquetas, con las opciones de las filas de ESA vista. Lo propio de cada una (sin
                        respuesta, espera, ventana, resultado) va con su tabla. */}
                    {view === 'listado' && renderFilterBar(listFilters, setListFilters, listFilterOptions, true)}
                    {view === 'atender' && renderFilterBar(attendFilters, setAttendFilters, attendFilterOptions, false)}
                    {view === 'historial' && renderFilterBar(historyFilters, setHistoryFilters, historyFilterOptions, false)}
                </CardHeader>

                <CardContent className="pt-6">
                    {view === 'atender' ? (
                        <LeadsToAttendTable
                            leads={attendLeadsFiltered}
                            externalFiltersKey={hasConversationListFilters(attendFilters) ? JSON.stringify(attendFilters) : ''}
                            advisorFilter={seesEverything ? advisorFilter : ADVISOR_SCOPE_ALL}
                            seesEverything={seesEverything}
                            loading={leadsToAttend.loading}
                            resolveName={resolveAttendName}
                            describeRow={describeLeadRow}
                            onOpen={openLeadToAttend}
                            onRefresh={() => void leadsToAttend.reload()}
                        />
                    ) : view === 'historial' ? (
                        <LeadHistoryTable
                            entries={historyEntriesFiltered}
                            externalFiltersKey={hasConversationListFilters(historyFilters) ? JSON.stringify(historyFilters) : ''}
                            advisorFilter={seesEverything ? advisorFilter : ADVISOR_SCOPE_ALL}
                            seesEverything={seesEverything}
                            loading={leadHistory.loading}
                            resolveName={resolveHistoryName}
                            describeRow={describeLeadRow}
                            onOpen={openHistoryEntry}
                            onRefresh={() => void leadHistory.reload()}
                            onRequestLead={async (conversationId) => {
                                const result = await runLeadAction('request_lead', { conversationId });
                                if (result) refreshLeadViews();
                                return Boolean(result);
                            }}
                            requestBusy={workflowBusy}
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
                                            {/* Las columnas del dueño (2026-12-26): el teléfono va bajo el nombre y el canal es su logo. */}
                                            <tr className="text-muted-foreground uppercase text-[10px] tracking-wider font-bold border-b">
                                                <th className="px-6 py-4">Nombre del lead</th>
                                                <th className="px-6 py-4">Canal</th>
                                                <th className="px-6 py-4">Campaña</th>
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
                                                    const channelDisplay = getChannelName(lead);

                                                    return (
                                                        <tr key={lead.id} className="hover:bg-muted/20 transition-colors">
                                                            <td className="px-6 py-4">
                                                                <LeadNameCell
                                                                    name={getLeadName(lead)}
                                                                    conversationId={lead.id}
                                                                    contact={getLeadPhone(lead, channelDisplay)}
                                                                    hint={getLeadNameHint(lead)}
                                                                />
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <LeadChannelCell channel={describeLeadChannel(channelDisplay)} />
                                                            </td>
                                                            <td className="px-6 py-4 text-xs font-medium text-foreground">
                                                                {filterSubjects.get(lead.id)?.campaign || NO_CAMPAIGN_LABEL}
                                                            </td>
                                                            <td className="px-6 py-4 text-xs font-medium text-foreground">
                                                                {String(getAttrs(lead).producto || "-")}
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <div className="flex flex-col gap-2 max-w-[260px]">
                                                                    <div className="flex flex-wrap gap-1">
                                                                        {(lead.labels || []).length > 0 ? (
                                                                            (lead.labels || []).map((label) => (
                                                                                <Badge key={label} variant="outline" className={`text-[10px] font-bold px-2 py-0.5 whitespace-nowrap ${labelBadgeClass(label)}`}>
                                                                                    {formatBusinessLabel(label)}
                                                                                </Badge>
                                                                            ))
                                                                        ) : (
                                                                            <span className="text-xs text-muted-foreground">Sin estado</span>
                                                                        )}
                                                                    </div>
                                                                    {canChangeListadoLabel(lead) && (
                                                                        <Button
                                                                            variant="outline"
                                                                            size="sm"
                                                                            className="h-7 text-xs flex items-center gap-1 mt-1 w-fit border-primary/20 hover:bg-primary/5"
                                                                            onClick={() => handleOpenTagChange(lead)}
                                                                        >
                                                                            <RefreshCw className="h-3 w-3" />
                                                                            Cambiar etiqueta
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <LeadHistoryCell
                                                                    onOpen={() => void handleOpenHistory(lead)}
                                                                    preview={getMessagePreview(lead)}
                                                                    previewAt={formatDateTime(getMessageTimestamp(lead))}
                                                                />
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <LeadUrlCell url={getLeadExternalUrl(lead, channelDisplay)} />
                                                            </td>
                                                            <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatDateTime(lead.created_at || lead.timestamp)}</td>
                                                            <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatDateTime(lead.timestamp || lead.created_at)}</td>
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

            <LeadConversationDialog
                open={!!viewingConv}
                onClose={closeViewing}
                surface={surface}
                title={viewingConv ? getLeadName(viewingConv) : ''}
                nameHint={viewingConv ? getLeadNameHint(viewingConv) || null : null}
                messages={messages}
                loadingHistory={loadingHistory}
                card={leadCard.card}
                cardLoading={leadCard.loading}
                channelName={viewingConv ? getChannelName(viewingConv) : null} lead={viewingLead}
                suggestion={surface === 'atender' && viewingAttendEntry ? describeLeadToAttend(viewingAttendEntry) : null}
                previousLead={previousLead}
                canOpenPreviousLead={Boolean(previousLead) && (
                    seesEverything || leadHistory.entries.some((entry) => entry.conversationId === previousLead?.previousConversationId)
                )}
                onOpenPreviousLead={(conversationId) => openConversationById(conversationId, null)}
                actions={viewingLead && viewingCapabilities ? (
                    <LeadWorkflowActionsPanel
                        surface={surface}
                        capabilities={viewingCapabilities}
                        leadName={getLeadName(viewingLead)}
                        conversationId={viewingConv ? String(viewingConv.id) : null}
                        attendStatus={surface === 'atender' && viewingAttendEntry ? leadAttendStatus(viewingAttendEntry) : null}
                        responsableOptions={responsableOptions}
                        currentOwnerId={viewingOwnerId}
                        defaultResponsibleId={isAdminViewingAs ? actingFor?.userId ?? viewingOwnerId : viewingOwnerId ?? currentUserId}
                        responsibleOptional={!seesEverything}
                        busy={viewingBusy}
                        showActingForSelector={showActingForSelector}
                        onChangeLabel={() => handleOpenTagChange(viewingLead)}
                        onAction={(action, input) => performLeadAction(action, input)}
                    />
                ) : null}
                composer={viewingLead && viewingCapabilities?.canWrite ? (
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
                        onOpenTemplateSend={templateSend.openDialog}
                    />
                ) : null}
            />

            <SendTemplateDialog {...templateSend.dialogProps} />

            <Dialog open={isTagDialogOpen} onOpenChange={setIsTagDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Cambiar etiqueta</DialogTitle>
                        <DialogDescription>
                            Elige una de las etiquetas del asistente. La etiqueta actual se reemplaza por la elegida.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="py-6 space-y-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium">Nueva etiqueta</label>
                            <Select onValueChange={setNewTag} value={newTag}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Seleccionar etiqueta..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {BOT_LADDER_LABELS.map((label) => (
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
                            onClick={() => { setIsTagDialogOpen(false); setIsTagConfirmOpen(true); }}
                            className="bg-amber-600 hover:bg-amber-700"
                        >
                            Cambiar etiqueta
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={isTagConfirmOpen} onOpenChange={setIsTagConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Confirmar cambio de etiqueta
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-4 pt-2">
                            <p>
                                Vas a reemplazar la etiqueta actual de <strong>{selectedLead ? getLeadName(selectedLead) : ""}</strong> por{" "}
                                <Badge variant="secondary">{formatBusinessLabel(newTag)}</Badge>. ¿Estás seguro?
                            </p>
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm">
                                <p className="font-bold mb-1">Solo la escalera del asistente</p>
                                <p>Para pasar el lead a una persona, usa «Asignar a un asesor». Citas y ventas se registran desde Leads por atender y el Historial.</p>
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
