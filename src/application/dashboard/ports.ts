import type { ContactAttributeDefinition, DashboardFilters } from "@/domain/dashboard";
import type { TagConfig } from "@/domain/dashboard";
import type { Inbox } from "@/domain/lead";
import type { MinifiedConversation } from "@/services/StorageService";

export interface ConversationRepository {
    fetchHybridConversations(signal?: AbortSignal): Promise<{
        conversations: MinifiedConversation[];
        liveCount: number;
        historicalCount: number;
    }>;
    fetchHistoricalBeforeLiveWindow(): Promise<{ payload: MinifiedConversation[]; count: number }>;
    fetchImportedConversations(): Promise<{ payload: MinifiedConversation[]; count: number }>;
    fetchLiveConversations(signal?: AbortSignal): Promise<{ payload: MinifiedConversation[]; meta: unknown }>;
    /** Todas las conversaciones desde la base: la carga completa del dashboard (2026-12-01). */
    fetchAllConversationsFromSupabase(): Promise<{ payload: MinifiedConversation[]; count: number; maxUpdatedAt: string | null }>;
    /** Solo lo que cambió desde `sinceIso` (`updated_at` de la base): el refresco de fondo del dashboard. */
    fetchConversationsChangedSince(sinceIso: string): Promise<{ payload: MinifiedConversation[]; count: number; maxUpdatedAt: string | null }>;
    refreshConversationDetailsById(
        conversationIds: number[],
        params?: { signal?: AbortSignal; limit?: number },
    ): Promise<MinifiedConversation[]>;
    getLiveWindow(): {
        liveStartUnix: number;
        liveStartIso: string;
        nowUnix: number;
        todayStartUnix: number;
        tomorrowStartUnix: number;
    };
}

export interface ConversationCacheRepository {
    saveConversations(conversations: MinifiedConversation[], options?: { replaceAll?: boolean }): Promise<void>;
    loadConversations(): Promise<MinifiedConversation[]>;
    clearConversations(): Promise<void>;
}

export interface CatalogRepository {
    fetchInboxes(signal?: AbortSignal): Promise<Inbox[]>;
    fetchLabels(signal?: AbortSignal): Promise<string[]>;
    fetchContactAttributeDefinitions(signal?: AbortSignal): Promise<ContactAttributeDefinition[]>;
}

export interface DashboardSettingsRepository {
    loadTagSettings(organizationId: string, accountId: number): Promise<TagConfig | null>;
    saveTagSettings(config: TagConfig, organizationId: string, accountId: number): Promise<void>;
}

export interface DashboardQuery {
    filters: DashboardFilters;
    signal?: AbortSignal;
}
