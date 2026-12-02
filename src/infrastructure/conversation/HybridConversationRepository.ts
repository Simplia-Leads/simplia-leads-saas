import { HybridDashboardService } from "@/services/HybridDashboardService";
import type { ConversationRepository } from "@/application/dashboard";

export const hybridConversationRepository: ConversationRepository = {
    fetchHybridConversations: (signal) => HybridDashboardService.fetchHybridConversations(signal),
    fetchHistoricalBeforeLiveWindow: () => HybridDashboardService.fetchHistoricalBeforeLiveWindow(),
    fetchImportedConversations: () => HybridDashboardService.fetchImportedConversations(),
    fetchLiveConversations: (signal) => HybridDashboardService.fetchLiveConversations(signal),
    fetchAllConversationsFromSupabase: () => HybridDashboardService.fetchAllConversationsFromSupabase(),
    fetchConversationsChangedSince: (sinceIso) => HybridDashboardService.fetchConversationsChangedSince(sinceIso),
    refreshConversationDetailsById: (conversationIds, params) =>
        HybridDashboardService.refreshConversationDetailsById(conversationIds, params),
    getLiveWindow: () => HybridDashboardService.getLiveWindow(),
};

export { mergeConversationsPreferApi } from "@/services/HybridDashboardService";
