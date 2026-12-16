import { useMemo, useState, useCallback } from "react";
import { useDashboardData } from "@/features/dashboard/hooks/useDashboardData";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDashboardContext } from "@/context/useDashboardContext";
import type { ResolvedConversation } from "@/context/dashboardDataTypes";
import type { DashboardQueueLead } from "@/application/dashboard";
import { useAuth } from "@/context/useAuth";
import { getVisibleTabs, isAdmin } from "@/domain/auth/permissions";
import { useLeadConversationActions } from "@/hooks/useLeadConversationActions";
import { DateRangePicker } from "@/shared/ui/dashboard/DateRangePicker";
import { ChannelSelector } from "@/shared/ui/dashboard/ChannelSelector";
import { TabExportMenu } from "@/features/dashboard/components/TabExportMenu";
import { getGuayaquilDateString, getGuayaquilTimeString } from "@/lib/guayaquilTime";
import type { MinifiedConversation } from "@/services/StorageService";
import type { Inbox } from "@/domain/lead";
import { metaCapiClient } from "@/infrastructure/supabase/MetaCapiClient";
import { DateRange } from "react-day-picker";
import {
    getAttrs,
    getLeadChannelName,
    getLeadEmail,
    getLeadName,
    getLeadOperationDate,
    getLeadPhone,
    getRawLeadPhone,
} from "@/lib/leadDisplay";
import { ManualSaleDialog } from "@/features/manual-sale/components/ManualSaleDialog";
import { toast } from "sonner";
import {
    calculateSalesTotal,
    filterQueueBySearch,
    filterSalesRows,
} from "@/features/followup/model/leadActionQueueModel";
import {
    buildSaleResultRequest,
    isFollowupLeadAdmin,
    type SaleResultForm,
} from "@/features/followup/model/followupActionsModel";
import { useLeadWorkflowUpdate } from "@/features/followup/hooks/useLeadWorkflowUpdate";
import { useAppointmentStatusEvent } from "@/features/followup/hooks/useAppointmentStatusEvent";
import { useFollowupLeadActions, usePendingFollowupApprovals } from "@/features/followup/hooks/useFollowupLeadActions";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { useFollowupAttributeDefinitions } from "@/features/followup/hooks/useFollowupAttributeDefinitions";
import { useLeadMessageHistory } from "@/features/followup/hooks/useLeadMessageHistory";
import { useHumanFlowConfig } from "@/features/followup/hooks/useHumanFlowConfig";
import { useSalesReportExport } from "@/features/followup/hooks/useSalesReportExport";
import { FollowupQueueTable } from "./FollowupQueueTable";
import { ColaRowActions, CitasRowActions } from "./FollowupRowActions";
import { ActingForRequiredDialog, AssignFollowUpDialog, SaleResultDialog } from "./FollowupActionDialogs";
import { SalesReportPanel } from "./SalesReportPanel";
import { HumanFlowConfigPanel } from "./HumanFlowConfigPanel";
import { LeadMessageHistoryDialog } from "./LeadMessageHistoryDialog";
import type { MetaCapiEventKind, MetaCapiLeadPayload } from "@/domain/meta/metaCapiConfig";

type QueueLead = Omit<DashboardQueueLead, "id" | "labels" | "meta" | "source"> &
    Partial<ResolvedConversation> & {
        id: number;
        labels?: string[];
        meta?: MinifiedConversation["meta"];
        source?: MinifiedConversation["source"];
        owner?: string;
        account_id?: unknown;
        additional_attributes?: unknown;
        channel?: unknown;
        channel_name?: unknown;
        channel_type?: unknown;
        last_message?: unknown;
        name?: unknown;
        raw_payload?: unknown;
    };

const getWorkflowString = (value: unknown, fallback = "") =>
    String(value ?? fallback).trim();

const LeadActionQueue = () => {
    const {
        globalFilters,
        tagSettings,
        labels: allAvailableLabels,
        conversations,
        inboxes,
        setGlobalFilters,
        updateTagSettings,
        replaceConversation,
        refetch: refetchContext
    } = useDashboardContext();
    const { loading, error, data, refetch } = useDashboardData({
        ...globalFilters,
        ...tagSettings
    });
    const { role, planTier, isAdminViewingAs } = useAuth();
    const { applyLeadWorkflowUpdate } = useLeadWorkflowUpdate({
        replaceConversation,
        refetchContext,
        refetchDashboard: refetch,
    });
    const { markingLeadId, markAppointmentStatus } = useAppointmentStatusEvent();
    const {
        attributeDefinitions,
        attributeDefinitionMap,
        loadingAttributeDefinitions,
    } = useFollowupAttributeDefinitions({ conversations });
    const {
        humanConfig,
        updateHumanConfigList,
        updateHumanConfigLabel,
        saveHumanConfig,
        hasHumanConfigChanges,
        mergedLabels,
        humanFollowupQueueTags,
        humanSalesQueueTags,
        humanSaleTargetLabel,
    } = useHumanFlowConfig({
        tagSettings,
        allAvailableLabels,
        attributeDefinitionMap,
        updateTagSettings,
    });

    const [isHumanConfigOpen, setIsHumanConfigOpen] = useState(false);

    const {
        historyLead,
        isHistoryOpen,
        setIsHistoryOpen,
        historyMessages,
        setHistoryMessages,
        loadingHistory,
        openHistory,
        loadMessages,
    } = useLeadMessageHistory<QueueLead>();

    // Leído SIEMPRE de la lista viva del contexto, no del snapshot que capturó
    // openHistory: tras guardar el toggle de `agente`, replaceConversation() deja esa
    // conversación al día en `conversations`, pero sin esta relectura el diálogo seguía
    // mostrando el estado de ANTES del guardado. Mismo arreglo que ya usa
    // ConversationsLayer.tsx para viewingLead.
    const liveHistoryLead = useMemo(() => {
        if (!historyLead) return null;
        return (conversations.find((item) => Number(item.id) === Number(historyLead.id)) as typeof historyLead) || historyLead;
    }, [conversations, historyLead]);

    const {
        sendingMessage,
        savingAgentHandoff,
        sendMessage,
        toggleAgentHandoff,
    } = useLeadConversationActions({
        reloadMessages: (lead) => loadMessages(lead as QueueLead),
        setMessages: setHistoryMessages,
        replaceMessages: setHistoryMessages,
        applyLeadWorkflowUpdate,
    });

    const [followUpSearch, setFollowUpSearch] = useState("");
    // Mismo criterio que en Conversaciones: registrar ventas es del negocio, no de quien atiende.
    const canManageLeadSales = isAdmin(role) || role === "project_admin" || isAdminViewingAs;
    // El administrador de leads decide solo; el asesor pide y un administrador aprueba (fase 6, 2026-12-15).
    const isLeadAdmin = isFollowupLeadAdmin(role, isAdminViewingAs);
    const { responsableOptions } = useOrganizationMembers();
    const [scheduledSearch, setScheduledSearch] = useState("");

    const [salesStartDate, setSalesStartDate] = useState("");
    const [salesEndDate, setSalesEndDate] = useState("");
    const [salesSearch, setSalesSearch] = useState("");

    const inboxMap = useMemo(() => new Map<number, Inbox>(inboxes.map((inbox) => [Number(inbox.id), inbox])), [inboxes]);

    const getChannelName = useCallback((lead: QueueLead | Partial<MinifiedConversation>) => {
        const inbox = lead?.inbox_id ? inboxMap.get(Number(lead.inbox_id)) : null;
        return getLeadChannelName(lead, inbox);
    }, [inboxMap]);

    const buildMetaCapiLeadPayload = useCallback((lead: QueueLead, meetingId?: unknown): MetaCapiLeadPayload => {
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
        lead: QueueLead;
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

    const getQueueSearchValues = useCallback((lead: QueueLead) => {
        const attrs = getAttrs(lead);
        const channel = getChannelName(lead);

        return [
            lead.id,
            getLeadName(lead),
            getLeadPhone(lead, channel),
            getRawLeadPhone(lead),
            getLeadEmail(lead),
            attrs.celular,
            attrs.nombre_completo
        ];
    }, [getChannelName]);

    // La Cola de Trabajo Diaria y Citas Agendadas son de TODO el equipo (decisión del dueño, 2026-12-01):
    // no se asignan a una persona, cualquiera puede tomar un lead de aquí. Por eso ya no hay pastillas de
    // asesor ni filtro de producto; el reparto por asesor vive en Conversaciones → Leads por atender. Lo que
    // cada uno haga queda registrado a su nombre.
    const followUpQueue = useMemo(() => {
        const queue = (data.operationalMetrics?.followUpQueue || []) as QueueLead[];
        return filterQueueBySearch(queue, followUpSearch, getQueueSearchValues);
    }, [data, followUpSearch, getQueueSearchValues]);

    const scheduledAppointmentsQueue = useMemo(() => {
        const queue = (data.operationalMetrics?.scheduledAppointmentsQueue || []) as QueueLead[];
        return filterQueueBySearch(queue, scheduledSearch, getQueueSearchValues);
    }, [data, scheduledSearch, getQueueSearchValues]);

    const handleQueueDateRangeChange = (range: DateRange | undefined) => {
        setGlobalFilters((prev) => ({ ...prev, startDate: range?.from, endDate: range?.to }));
    };

    const handleQueueInboxesChange = (selectedInboxes: number[]) => {
        setGlobalFilters((prev) => ({ ...prev, selectedInboxes }));
    };

    const salesRows = useMemo(() => {
        return filterSalesRows({
            leads: conversations,
            saleTargetLabel: humanSaleTargetLabel,
            selectedInboxes: globalFilters.selectedInboxes || [],
            startDate: salesStartDate,
            endDate: salesEndDate,
            search: salesSearch,
            getLabels: (lead) => lead.labels || [],
            getInboxId: (lead) => lead.inbox_id,
            getOperationDate: getLeadOperationDate,
            getSearchValues: (lead) => [
                    lead.id,
                    getLeadName(lead),
                    getLeadPhone(lead, getChannelName(lead)),
                    getLeadEmail(lead),
                    getChannelName(lead)
            ],
        });
    }, [conversations, globalFilters.selectedInboxes, humanSaleTargetLabel, salesEndDate, salesSearch, salesStartDate, getChannelName]);

    const salesTotal = useMemo(
        () => calculateSalesTotal(salesRows, (lead) => getAttrs(lead).monto_operacion),
        [salesRows]
    );
    const exportSalesReport = useSalesReportExport({
        salesRows,
        tagSettings,
        salesStartDate,
        salesEndDate,
        salesSearch,
        saleTargetLabel: humanSaleTargetLabel,
        salesTotal,
        getChannelName,
    });

    // --- Acciones de las dos tablas: todas pasan por `lead-workflow-api` (fase 6, 2026-12-15) -------------
    const refreshAfterAction = useCallback(async () => {
        await Promise.allSettled([refetchContext(), refetch()]);
    }, [refetchContext, refetch]);
    const {
        busyLeadId,
        perform,
        actingForOpen,
        retryAfterActingFor,
        cancelActingFor,
    } = useFollowupLeadActions({ onChanged: refreshAfterAction });
    const pendingFollowUp = usePendingFollowupApprovals("cola", !isLeadAdmin);
    const pendingSales = usePendingFollowupApprovals("citas", !isLeadAdmin);

    const [assignLead, setAssignLead] = useState<QueueLead | null>(null);
    const [saleLead, setSaleLead] = useState<QueueLead | null>(null);

    const leadSummary = useCallback((lead: QueueLead | null) => lead
        ? { name: getLeadName(lead), detail: `ID ${lead.id} - ${getLeadPhone(lead, getChannelName(lead))} - ${getChannelName(lead)}` }
        : null, [getChannelName]);

    const handleAssignConfirm = async (targetUserId: string) => {
        if (!assignLead) return;
        await perform(
            { action: "assign_follow_up", input: { conversationId: String(assignLead.id), targetUserId } },
            () => setAssignLead(null),
        );
    };

    const handleSaleResultConfirm = async (form: SaleResultForm) => {
        if (!saleLead) return;
        const lead = saleLead;
        const { action, input } = buildSaleResultRequest(lead.id, form, isLeadAdmin);
        await perform({ action, input }, (result) => {
            setSaleLead(null);
            // `lead-workflow-api` no avisa a Meta: una venta registrada directo sigue mandando su evento desde aquí.
            if (result.mode === "direct" && action === "register_sale") {
                void sendMetaCapiWorkflowEvent({
                    eventKind: "sale",
                    lead,
                    appointmentDate: getWorkflowString(input.eventDate, getGuayaquilDateString()),
                    appointmentTime: getGuayaquilTimeString(),
                    meetingId: lead.id,
                });
            }
        });
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-96 text-red-500">
                Error: {error}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-card p-4 rounded-2xl border border-border shadow-card">
                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                    <ChannelSelector
                        selectedInboxes={globalFilters.selectedInboxes || []}
                        onChange={handleQueueInboxesChange}
                    />
                    <DateRangePicker
                        value={{ from: globalFilters.startDate, to: globalFilters.endDate }}
                        onChange={handleQueueDateRangeChange}
                    />
                </div>

                <div className="flex items-center gap-2 w-full lg:w-auto lg:ml-auto justify-end">
                    {/* Registrar una venta manual escribe `monto_operacion` y alimenta Meta CAPI: es
                        del negocio, no de quien atiende. No tenía candado de rol, y con el asesor
                        entrando a Conversaciones desde 2026-11-27 eran dos puertas abiertas. */}
                    {canManageLeadSales && <ManualSaleDialog onSuccess={() => refetch()} />}
                    <TabExportMenu tabId="followup" compact />
                    <Button variant="outline" size="icon" onClick={refetch} title="Actualizar datos">
                        <RefreshCw className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            {/* "Configurar flujo humano" no se muestra al negocio — solo Simplia,
                viendo el negocio desde /admin ("Entrar como administrador"), puede
                tocar esta configuración. */}
            {isAdminViewingAs && (
                <HumanFlowConfigPanel
                    isOpen={isHumanConfigOpen}
                    onOpenChange={setIsHumanConfigOpen}
                    humanConfig={humanConfig}
                    mergedLabels={mergedLabels}
                    attributeDefinitions={attributeDefinitions}
                    loadingAttributeDefinitions={loadingAttributeDefinitions}
                    hasHumanConfigChanges={hasHumanConfigChanges}
                    updateHumanConfigList={updateHumanConfigList}
                    updateHumanConfigLabel={updateHumanConfigLabel}
                    saveHumanConfig={saveHumanConfig}
                />
            )}

            <FollowupQueueTable<QueueLead>
                title="Cola de Trabajo Diaria"
                description={isLeadAdmin
                    ? "Leads que el seguimiento automático pasó al equipo y todavía no tienen asesor. Quédate con uno o asígnalo: pasa a «Leads por atender»."
                    : "Leads que el seguimiento automático pasó al equipo y todavía no tienen asesor. Pide el seguimiento de uno: un administrador lo aprueba y pasa a tu «Leads por atender»."}
                configuredTags={humanFollowupQueueTags}
                leads={followUpQueue}
                renderRowActions={(lead) => (
                    <ColaRowActions
                        isLeadAdmin={isLeadAdmin}
                        pending={pendingFollowUp.has(String(lead.id))}
                        busy={busyLeadId === String(lead.id)}
                        onRequest={() => { void perform({ action: "request_follow_up", input: { conversationId: String(lead.id) } }); }}
                        onSendToMyTray={() => { void perform({ action: "send_to_my_tray", input: { conversationId: String(lead.id) } }); }}
                        onAssign={() => setAssignLead(lead)}
                    />
                )}
                onOpenHistory={openHistory}
                getChannelName={getChannelName}
                searchValue={followUpSearch}
                onSearchChange={setFollowUpSearch}
            />

            <FollowupQueueTable<QueueLead>
                title="Citas Agendadas"
                description="Leads con una cita que agendó el asistente. Cuando se concreta, registra la venta exitosa o la venta perdida: el lead pasa a su Historial."
                configuredTags={humanSalesQueueTags}
                leads={scheduledAppointmentsQueue}
                renderRowActions={(lead) => (
                    <CitasRowActions
                        isLeadAdmin={isLeadAdmin}
                        pending={pendingSales.has(String(lead.id))}
                        busy={busyLeadId === String(lead.id)}
                        markingStatus={markingLeadId === lead.id}
                        onSaleResult={() => setSaleLead(lead)}
                        onMarkCompleted={() => { void markAppointmentStatus(lead.id, "completed"); }}
                        onMarkNoShow={() => { void markAppointmentStatus(lead.id, "no_show"); }}
                    />
                )}
                onOpenHistory={openHistory}
                getChannelName={getChannelName}
                searchValue={scheduledSearch}
                onSearchChange={setScheduledSearch}
            />

            <SalesReportPanel
                salesCount={salesRows.length}
                salesTotal={salesTotal}
                salesStartDate={salesStartDate}
                salesEndDate={salesEndDate}
                salesSearch={salesSearch}
                canConfigureColumns={isAdmin(role)}
                tagSettings={tagSettings}
                onSalesStartDateChange={setSalesStartDate}
                onSalesEndDateChange={setSalesEndDate}
                onSalesSearchChange={setSalesSearch}
                onExportSalesReport={exportSalesReport}
                updateTagSettings={updateTagSettings}
            />

            <AssignFollowUpDialog
                open={assignLead !== null}
                lead={leadSummary(assignLead)}
                options={responsableOptions}
                busy={assignLead !== null && busyLeadId === String(assignLead.id)}
                onCancel={() => setAssignLead(null)}
                onConfirm={(targetUserId) => { void handleAssignConfirm(targetUserId); }}
            />

            <SaleResultDialog
                open={saleLead !== null}
                lead={leadSummary(saleLead)}
                isLeadAdmin={isLeadAdmin}
                options={responsableOptions}
                defaultDate={getGuayaquilDateString()}
                busy={saleLead !== null && busyLeadId === String(saleLead.id)}
                onCancel={() => setSaleLead(null)}
                onConfirm={(form) => { void handleSaleResultConfirm(form); }}
            />

            <ActingForRequiredDialog
                open={actingForOpen}
                onCancel={cancelActingFor}
                onRetry={() => { void retryAfterActingFor(); }}
            />

            <LeadMessageHistoryDialog
                isOpen={isHistoryOpen}
                onOpenChange={setIsHistoryOpen}
                lead={liveHistoryLead}
                messages={historyMessages}
                loading={loadingHistory}
                planTier={planTier}
                canUseConversationPanel={getVisibleTabs(role).includes('followup')}
                channelName={liveHistoryLead ? getChannelName(liveHistoryLead) : ''}
                sending={sendingMessage}
                savingHandoff={savingAgentHandoff}
                onSend={(content) => sendMessage(liveHistoryLead, content)}
                onToggleAgentHandoff={(enabled) => toggleAgentHandoff(liveHistoryLead, enabled)}
            />
        </div>
    );
};

export default LeadActionQueue;
