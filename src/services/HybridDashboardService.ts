import {
    getLiveWindow,
    getGuayaquilDateString,
    guayaquilEndOfDayIso,
    guayaquilStartOfDayIso,
    toUnixSeconds
} from '@/lib/guayaquilTime';
import { chatwootService } from './ChatwootService';
import { mapChatwootConversationToMinified } from './ConversationMapper';
import type { IncomingMessageTrafficEvent, MinifiedConversation } from '@/domain/conversation';
import {
    conversationActivityTimestamp as activityTimestamp,
    uniqueConversationsById as uniqueById,
} from '@/domain/conversation';
import type { UnknownRecord } from '@/domain/common/types';
import type { Inbox } from '@/domain/lead';
import { supabaseDashboardReadClient } from '@/infrastructure/supabase/SupabaseDashboardReadClient';
import { uniqueIncomingEvents } from '@/shared/conversation/messageTraffic';

const MAX_CHATWOOT_PAGES = 200;
const DETAIL_REFRESH_BATCH_SIZE = 5;
const INBOX_LOOKUP_TTL_MS = 2 * 60 * 1000;

let inboxLookupCache: { expiresAt: number; map: Map<number, Inbox> } = {
    expiresAt: 0,
    map: new Map(),
};

const dateToGuayaquilDay = (date?: Date) => getGuayaquilDateString(date || new Date());

const runInBatches = async <T, R>(items: T[], batchSize: number, worker: (item: T) => Promise<R>) => {
    const results: R[] = [];
    for (let index = 0; index < items.length; index += batchSize) {
        const batch = items.slice(index, index + batchSize);
        results.push(...await Promise.all(batch.map(worker)));
    }
    return results;
};

const uniqueIds = (values: number[]) =>
    Array.from(new Set(values.filter((value) => Number.isFinite(value) && value > 0)));

const readConversationInboxId = (conversation: unknown) => {
    if (!conversation || typeof conversation !== 'object' || Array.isArray(conversation)) return undefined;
    const parsed = Number((conversation as { inbox_id?: unknown }).inbox_id);
    return Number.isFinite(parsed) ? parsed : undefined;
};

const getChatwootInboxLookup = async (signal?: AbortSignal) => {
    if (Date.now() < inboxLookupCache.expiresAt && inboxLookupCache.map.size > 0) {
        return inboxLookupCache.map;
    }

    try {
        const inboxes = await chatwootService.getInboxes({ signal });
        const nextMap = new Map<number, Inbox>(
            (inboxes || [])
                .filter((inbox) => inbox && Number.isFinite(Number(inbox.id)))
                .map((inbox) => [Number(inbox.id), inbox])
        );

        if (nextMap.size > 0) {
            inboxLookupCache = {
                expiresAt: Date.now() + INBOX_LOOKUP_TTL_MS,
                map: nextMap,
            };
        }
    } catch (error) {
        console.warn('[HybridDashboardService] Chatwoot inbox lookup failed:', error);
    }

    return inboxLookupCache.map;
};

export const mergeConversationsPreferApi = (
    historical: MinifiedConversation[],
    live: MinifiedConversation[]
) => {
    const map = new Map<number, MinifiedConversation>();
    historical.forEach((conv) => map.set(conv.id, conv));
    live.forEach((conv) => map.set(conv.id, { ...conv, source: 'api' }));
    return Array.from(map.values()).sort((a, b) => activityTimestamp(b) - activityTimestamp(a));
};

export const HybridDashboardService = {
    getLiveWindow,

    async fetchChatwootWindow(params: {
        sinceUnix: number;
        untilUnix: number;
        signal?: AbortSignal;
        inboxId?: string;
        labels?: string[];
        search?: string;
        page?: number;
        paginated?: boolean;
    }): Promise<{ payload: MinifiedConversation[]; meta: UnknownRecord }> {
        const payload: MinifiedConversation[] = [];
        let page = params.page || 1;
        const maxPages = params.paginated ? page : MAX_CHATWOOT_PAGES;
        let apiMeta: UnknownRecord = {};
        const seenConversationIds = new Set<number>();
        const inboxById = await getChatwootInboxLookup(params.signal);
        const mapConversation = (conversation: unknown) =>
            mapChatwootConversationToMinified(conversation, inboxById.get(readConversationInboxId(conversation) || 0));

        while (page <= maxPages && !params.signal?.aborted) {
            const response = await chatwootService.getConversations({
                page,
                status: 'all',
                sort_by: 'last_activity_at_desc',
                since: params.sinceUnix.toString(),
                until: params.untilUnix.toString(),
                inbox_id: params.inboxId,
                labels: params.labels,
                q: params.search,
                signal: params.signal
            });

            const batch = response.payload || [];
            apiMeta = response.meta || {};
            if (batch.length === 0) break;
            const batchIds = batch
                .map((conv) => Number(conv?.id))
                .filter((id) => Number.isFinite(id) && id > 0);
            const newBatchIds = batchIds.filter((id) => !seenConversationIds.has(id));
            batchIds.forEach((id) => seenConversationIds.add(id));

            const mapped = batch
                .map(mapConversation)
                .filter((conv) => {
                    const ts = activityTimestamp(conv);
                    return ts >= params.sinceUnix && ts <= params.untilUnix;
                });

            payload.push(...mapped);

            if (params.paginated) break;

            const oldestTimestamp = Math.min(
                ...batch.map((conv) => activityTimestamp(mapConversation(conv))).filter(Boolean)
            );

            if (oldestTimestamp && oldestTimestamp < params.sinceUnix) break;
            if (newBatchIds.length === 0) break;

            page += 1;
        }

        const uniquePayload = uniqueById(payload);
        return {
            payload: uniquePayload,
            meta: {
                ...apiMeta,
                all_count: apiMeta?.all_count || apiMeta?.count || uniquePayload.length,
                page_count: uniquePayload.length
            }
        };
    },

    async fetchLiveConversations(signal?: AbortSignal) {
        const liveWindow = getLiveWindow();
        return this.fetchChatwootWindow({
            sinceUnix: liveWindow.liveStartUnix,
            untilUnix: liveWindow.nowUnix,
            signal
        });
    },

    async refreshConversationDetailsById(
        conversationIds: number[],
        params: { signal?: AbortSignal; limit?: number } = {}
    ): Promise<MinifiedConversation[]> {
        const ids = uniqueIds(conversationIds);
        if (ids.length === 0) return [];

        const limitedIds = typeof params.limit === 'number' && params.limit > 0
            ? ids.slice(0, params.limit)
            : ids;

        const refreshed = await runInBatches(limitedIds, DETAIL_REFRESH_BATCH_SIZE, async (conversationId) => {
            const detail = await chatwootService.getConversationDetails(conversationId, { signal: params.signal });
            if (!detail) return null;
            const inboxById = await getChatwootInboxLookup(params.signal);
            return mapChatwootConversationToMinified(detail, inboxById.get(readConversationInboxId(detail) || 0));
        });

        return uniqueById(refreshed.filter((conversation): conversation is MinifiedConversation => Boolean(conversation)));
    },

    async fetchTodayConversations(params: {
        page?: number;
        signal?: AbortSignal;
        inboxId?: string;
        labels?: string[];
        search?: string;
    } = {}) {
        const liveWindow = getLiveWindow();
        return this.fetchChatwootWindow({
            sinceUnix: liveWindow.todayStartUnix,
            untilUnix: liveWindow.tomorrowStartUnix - 1,
            page: params.page,
            signal: params.signal,
            inboxId: params.inboxId,
            labels: params.labels,
            search: params.search,
            paginated: true
        });
    },

    async fetchSupabaseConversations(params: {
        beforeIso?: string;
        sinceIso?: string;
        untilIso?: string;
        search?: string;
        page?: number;
        pageSize?: number;
        importedOnly?: boolean;
        updatedSinceIso?: string;
    } = {}): Promise<{ payload: MinifiedConversation[]; count: number; maxUpdatedAt: string | null }> {
        return supabaseDashboardReadClient.fetchConversations(params);
    },

    /**
     * Todas las conversaciones del negocio, desde la base (2026-12-01). La copia la mantienen al día
     * `chatwoot-label-webhook` (con cada evento de Chatwoot, en segundos) y el cron `reconcile-chatwoot-inventory`
     * (cada 5 min), así que el dashboard ya no le pregunta a Chatwoot ni por lo de hoy ni por lo viejo: una sola
     * consulta en vez de varias llamadas a `chatwoot-proxy` por pestaña (docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
     */
    async fetchAllConversationsFromSupabase() {
        return this.fetchSupabaseConversations({});
    },

    /** Solo lo que cambió desde `sinceIso` (`updated_at` de la base): el refresco de fondo del dashboard. */
    async fetchConversationsChangedSince(sinceIso: string) {
        return this.fetchSupabaseConversations({ updatedSinceIso: sinceIso });
    },

    async fetchHistoricalBeforeLiveWindow() {
        const liveWindow = getLiveWindow();
        return this.fetchSupabaseConversations({ beforeIso: liveWindow.liveStartIso });
    },

    async fetchImportedConversations(params: {
        sinceIso?: string;
        untilIso?: string;
    } = {}) {
        return this.fetchSupabaseConversations({
            sinceIso: params.sinceIso,
            untilIso: params.untilIso,
            importedOnly: true
        });
    },

    async fetchSupabaseIncomingMessageEvents(params: {
        sinceIso: string;
        untilIso: string;
        selectedInboxes?: number[];
    }): Promise<IncomingMessageTrafficEvent[]> {
        return supabaseDashboardReadClient.fetchIncomingMessageEvents(params);
    },

    /**
     * El tráfico de mensajes entrantes de Operación, todo desde `cw.messages_v2` (2026-12-01). El webhook guarda
     * cada mensaje en segundos. Antes, la parte de hoy se pedía a Chatwoot con UNA llamada por conversación y se
     * repetía en cada refresco del dashboard: fue parte de la carga que tumbó la base
     * (docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
     */
    async fetchHybridIncomingMessageEvents(params: {
        startDate?: Date;
        endDate?: Date;
        selectedInboxes?: number[];
        signal?: AbortSignal;
    }): Promise<IncomingMessageTrafficEvent[]> {
        const startDay = dateToGuayaquilDay(params.startDate);
        const endDay = dateToGuayaquilDay(params.endDate || params.startDate || new Date());
        const events = await this.fetchSupabaseIncomingMessageEvents({
            sinceIso: guayaquilStartOfDayIso(startDay),
            untilIso: guayaquilEndOfDayIso(endDay),
            selectedInboxes: params.selectedInboxes,
        });
        return uniqueIncomingEvents(events);
    },

    async fetchHybridConversations(signal?: AbortSignal) {
        const [historical, imported, live] = await Promise.all([
            this.fetchHistoricalBeforeLiveWindow(),
            this.fetchImportedConversations(),
            this.fetchLiveConversations(signal)
        ]);

        return {
            conversations: mergeConversationsPreferApi([...historical.payload, ...imported.payload], live.payload),
            liveCount: live.payload.length,
            historicalCount: uniqueById([...historical.payload, ...imported.payload]).length
        };
    },

    async fetchHybridReportConversations(startDate: string, endDate: string) {
        const startIso = guayaquilStartOfDayIso(startDate);
        const endIso = guayaquilEndOfDayIso(endDate);
        const liveWindow = getLiveWindow();
        const historicalCutoffIso = new Date(new Date(liveWindow.liveStartIso).getTime() - 1).toISOString();
        const historicalUntilIso = endIso < liveWindow.liveStartIso ? endIso : historicalCutoffIso;

        const historicalPromise = startIso < liveWindow.liveStartIso
            ? this.fetchSupabaseConversations({
                sinceIso: startIso,
                untilIso: historicalUntilIso
            })
            : Promise.resolve({ payload: [], count: 0 });

        const importedPromise = this.fetchImportedConversations({
            sinceIso: startIso,
            untilIso: endIso
        });

        const livePromise = endIso >= liveWindow.liveStartIso
            ? this.fetchChatwootWindow({
                sinceUnix: Math.max(toUnixSeconds(startIso), liveWindow.liveStartUnix),
                untilUnix: toUnixSeconds(endIso)
            })
            : Promise.resolve({ payload: [], meta: { all_count: 0 } });

        const [historical, imported, live] = await Promise.all([historicalPromise, importedPromise, livePromise]);
        return mergeConversationsPreferApi([...historical.payload, ...imported.payload], live.payload);
    }
};
