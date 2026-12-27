import React, { useMemo, useRef } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { useDashboardContext } from "@/context/useDashboardContext";
import { useScoringConfig } from "../hooks/useScoringConfig";
import { useScoringData } from "../hooks/useScoringData";
import { useScoringHistory } from "../hooks/useScoringHistory";
import { getVisibleTabs } from "@/domain/auth/permissions";
import { getLeadChannelName } from "@/lib/leadDisplay";
import { useLeadConversationActions } from "@/hooks/useLeadConversationActions";
import { useLeadWorkflowUpdate } from "@/features/followup/hooks/useLeadWorkflowUpdate";
import { ScoringConfigPanel } from "./ScoringConfigPanel";
import { ScoringFilters } from "./ScoringFilters";
import { ScoringKPIs } from "./ScoringKPIs";
import { ScoringCharts } from "./ScoringCharts";
import { ScoringLeadsTable } from "./ScoringLeadsTable";
import { ScoringHistoryDialog } from "./ScoringHistoryDialog";

const LeadScoringLayer: React.FC = () => {
    const { loading, conversations, replaceConversation, refetch: refetchContext } = useDashboardContext();
    const { isAdminViewingAs, planTier, role } = useAuth();
    const { applyLeadWorkflowUpdate } = useLeadWorkflowUpdate({
        replaceConversation,
        refetchContext,
    });

    const scoringConfig = useScoringConfig();
    const {
        activeScoreAttributeKey,
        activeScoreThresholds,
        activeAppointmentLabels,
        selectedScoreAttribute,
        actualLabels,
    } = scoringConfig;

    const scoringData = useScoringData({
        activeScoreAttributeKey,
        activeScoreThresholds,
        activeAppointmentLabels,
        selectedScoreAttribute,
        actualLabels,
    });

    const scoringHistory = useScoringHistory();

    // Leído SIEMPRE de la lista viva del contexto, no del snapshot que capturó
    // openHistory: tras guardar el toggle de `agente`, replaceConversation() deja
    // esa conversación al día en `conversations`, pero sin esta relectura el
    // diálogo seguía mostrando el estado de ANTES del guardado — el toast decía
    // éxito, pero el checkbox y el resto del panel no se movían. Mismo arreglo
    // que ya usa ConversationsLayer.tsx para viewingLead.
    const liveViewingLead = useMemo(() => {
        if (!scoringHistory.viewingLead) return null;
        return conversations.find((item) => Number(item.id) === Number(scoringHistory.viewingLead!.id)) || scoringHistory.viewingLead;
    }, [conversations, scoringHistory.viewingLead]);

    const {
        sendingMessage,
        savingAgentHandoff,
        sendMessage,
        toggleAgentHandoff,
        refreshMessages,
    } = useLeadConversationActions({
        reloadMessages: (lead) => scoringHistory.loadMessages(lead as never),
        setMessages: scoringHistory.setHistoryMessages,
        replaceMessages: scoringHistory.setHistoryMessages,
        applyLeadWorkflowUpdate,
    });

    // Solo la PRIMERA carga bloquea la pantalla. `loading` es del contexto
    // global del dashboard: cualquier refetch en segundo plano (disparado desde
    // cualquier pestaña) lo vuelve a poner en true, y mostrar aquí el spinner de
    // pantalla completa desmontaba esta pestaña entera — con el diálogo de
    // historial abierto encima — a medio click. Una vez que ya se vio contenido,
    // un refetch posterior no debe volver a tapar la pantalla.
    const hasRenderedOnceRef = useRef(false);
    if (loading && !hasRenderedOnceRef.current) {
        return (
            <div className="flex h-96 items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }
    hasRenderedOnceRef.current = true;

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-bold tracking-tight">Calidad de leads</h2>
                <p className="text-sm text-muted-foreground">
                    La calidad del lead se calcula con un campo numérico configurado. El tablero usa la información más actual disponible y la complementa con el historial.
                </p>
            </div>

            {/* "Configuración" (score/umbrales) no se muestra al negocio — solo
                Simplia, viendo el negocio desde /admin ("Entrar como administrador"),
                puede tocar esta configuración. */}
            <ScoringConfigPanel isAdminViewingAs={isAdminViewingAs} {...scoringConfig} />

            <ScoringFilters
                campaignFilter={scoringData.campaignFilter}
                setCampaignFilter={scoringData.setCampaignFilter}
                labelFilters={scoringData.labelFilters}
                setLabelFilters={scoringData.setLabelFilters}
                ownerFilter={scoringData.ownerFilter}
                setOwnerFilter={scoringData.setOwnerFilter}
                bucketFilter={scoringData.bucketFilter}
                setBucketFilter={scoringData.setBucketFilter}
                filterOptions={scoringData.filterOptions}
            />

            <ScoringKPIs
                kpis={scoringData.kpis}
                scoredLeadCount={scoringData.scoredLeadCount}
                filteredMissingScoreCount={scoringData.filteredMissingScoreCount}
                hotLeads={scoringData.hotLeads}
                coldLeads={scoringData.coldLeads}
                hotAppointments={scoringData.hotAppointments}
                activeAppointmentLabels={activeAppointmentLabels}
            />

            <ScoringCharts
                filteredLeads={scoringData.filteredLeads}
                bucketDistribution={scoringData.bucketDistribution}
                averageByChannel={scoringData.averageByChannel}
                averageByDimension={scoringData.averageByDimension}
                conversionByBucket={scoringData.conversionByBucket}
                scoreDomain={scoringData.scoreDomain}
                scoreDimension={scoringData.scoreDimension}
                setScoreDimension={scoringData.setScoreDimension}
                activeAppointmentLabels={activeAppointmentLabels}
            />

            <ScoringLeadsTable
                scoreFieldLabel={scoringData.scoreFieldLabel}
                activeFilterSummary={scoringData.activeFilterSummary}
                windowedDetailRows={scoringData.windowedDetailRows}
                detailShowingLabel={scoringData.detailShowingLabel}
                detailSearch={scoringData.detailSearch}
                setDetailSearch={scoringData.setDetailSearch}
                setDetailPage={scoringData.setDetailPage}
                openHistory={scoringHistory.openHistory}
            />

            <ScoringHistoryDialog
                viewingLead={liveViewingLead}
                historyMessages={scoringHistory.historyMessages}
                loadingHistory={scoringHistory.loadingHistory}
                closeHistory={scoringHistory.closeHistory}
                planTier={planTier}
                canUseConversationPanel={getVisibleTabs(role).includes('scoring')}
                channelName={liveViewingLead ? getLeadChannelName(liveViewingLead) : ''}
                sending={sendingMessage}
                savingHandoff={savingAgentHandoff}
                onSend={(content) => sendMessage(liveViewingLead, content)}
                onToggleAgentHandoff={(enabled) => toggleAgentHandoff(liveViewingLead, enabled)}
                onTemplateSent={() => void refreshMessages(liveViewingLead)}
            />
        </div>
    );
};

export default LeadScoringLayer;
