import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MinifiedConversation } from '../services/StorageService';
import { chatwootRepository } from '@/infrastructure/chatwoot/ChatwootRepository';
import { dedupeContactAttributeDefinitions } from '@/infrastructure/chatwoot/ContactAttributeDefinitionMapper';
import { hybridConversationRepository, mergeConversationsPreferApi } from '@/infrastructure/conversation/HybridConversationRepository';
import { labelEventClient } from '@/infrastructure/supabase/LabelEventClient';
import { commercialAuditClient } from '@/infrastructure/supabase/CommercialAuditClient';
import { dashboardSettingsRepository } from '@/infrastructure/settings/DashboardSettingsRepository';
import { indexedConversationRepository } from '@/infrastructure/storage/IndexedConversationRepository';
import { getChatwootAccountId, requireChatwootAccountId } from '@/lib/chatwootRuntimeConfig';
import { supabase } from '../lib/supabase';
import { applyLatestLabelState, collectKnownLabels, getLeadAttrs, resolveLeadStage } from '../lib/conversationState';
import type { CommercialAuditEvent } from '../lib/commercialFacts';
import { DEFAULT_TAG_CONFIG, normalizeTagConfig, pruneTagConfigToAvailableLabels, type ContactAttributeDefinition, type DashboardFilters, type TagConfig } from '@/domain/dashboard';
import { asRecord } from '@/domain/common/types';
import type { ConversationLabelEvent } from '@/domain/conversation';
import type { Inbox } from '@/domain/lead';
import { DashboardDataContext } from './dashboardDataContextValue';
import type { DashboardDataSource, ResolvedConversation } from './dashboardDataTypes';

const POLL_INTERVAL_MS = 30000;
const HISTORICAL_DETAIL_REFRESH_INTERVAL_MS = 2 * 60 * 1000;
const HISTORICAL_DETAIL_REFRESH_LIMIT = 250;

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error || 'Error desconocido');

type ErrorLike = {
    name?: string;
    message?: string;
};

type SupabaseInboxRow = {
    chatwoot_inbox_id?: number | string;
    id?: number | string;
    name?: string;
    channel_type?: string;
    website_url?: string;
    website_token?: string;
    provider?: string;
    slug?: string;
    raw_payload?: unknown;
};

type ConversationLabelsRow = {
    labels?: unknown;
};

type CatalogLabelRow = {
    title?: unknown;
};

type AttributeKeyCatalogRow = {
    attribute_key?: unknown;
    attribute_scope?: unknown;
    source_names?: unknown;
    raw_payload?: unknown;
};

const isErrorLike = (error: unknown): error is ErrorLike =>
    typeof error === 'object' && error !== null;

const isAbortError = (error: unknown) =>
    isErrorLike(error) && (
        error.name === 'AbortError' ||
        error.name === 'CanceledError' ||
        error.message === 'canceled'
    );

const filterConversationLabels = (
    conversation: MinifiedConversation,
    activeLabelSet: Set<string>,
): MinifiedConversation => {
    const currentLabels = Array.isArray(conversation.labels)
        ? conversation.labels.filter((label) => activeLabelSet.has(String(label || '').trim()))
        : [];
    const historicalLabels = Array.isArray(conversation.historical_labels)
        ? conversation.historical_labels.filter((label) => activeLabelSet.has(String(label || '').trim()))
        : [];

    return {
        ...conversation,
        labels: currentLabels,
        historical_labels: historicalLabels,
    };
};

const normalizeSupabaseInbox = (inbox: SupabaseInboxRow): Inbox | null => {
    const id = Number(inbox.chatwoot_inbox_id ?? inbox.id);
    if (!Number.isFinite(id)) return null;
    const rawPayload = asRecord(inbox.raw_payload);
    const rawChannel = asRecord(rawPayload.channel);

    return {
        id,
        name: inbox.name,
        channel_type: inbox.channel_type || String(rawPayload.channel_type || rawChannel.channel_type || rawChannel.type || '') || undefined,
        website_url: inbox.website_url,
        website_token: inbox.website_token,
        provider: inbox.provider || String(rawPayload.provider || rawChannel.provider || '') || undefined,
        slug: inbox.slug || String(rawPayload.slug || rawChannel.slug || '') || undefined,
        channel: rawChannel,
        raw_payload: rawPayload
    };
};

export const DashboardDataProvider = ({ children }: { children: ReactNode }) => {
    const [conversations, setConversations] = useState<MinifiedConversation[]>([]);
    const [labelEvents, setLabelEvents] = useState<ConversationLabelEvent[]>([]);
    const [commercialAuditEvents, setCommercialAuditEvents] = useState<CommercialAuditEvent[]>([]);
    const [inboxes, setInboxes] = useState<Inbox[]>([]);
    const [labels, setLabels] = useState<string[]>([]);
    const [activeLabelsReady, setActiveLabelsReady] = useState(false);
    const [contactAttributeDefinitions, setContactAttributeDefinitions] = useState<ContactAttributeDefinition[]>([]);
    const [tagSettings, setTagSettings] = useState<TagConfig>(DEFAULT_TAG_CONFIG);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [dataSource, setDataSource] = useState<DashboardDataSource>('HYBRID');
    const [lastLiveFetchAt, setLastLiveFetchAt] = useState<Date | null>(null);
    const [liveError, setLiveError] = useState<string | null>(null);
    const [historicalError, setHistoricalError] = useState<string | null>(null);
    const [globalFilters, setGlobalFilters] = useState<DashboardFilters>({});

    const conversationsRef = useRef<MinifiedConversation[]>([]);
    const abortControllerRef = useRef<AbortController | null>(null);
    const isFetchingRef = useRef(false);
    const lastHistoricalDetailRefreshAtRef = useRef(0);

    const updateVisualState = useCallback(async (newData: MinifiedConversation[], persist = true) => {
        conversationsRef.current = newData;
        setConversations(newData);

        if (persist && newData.length > 0) {
            try {
                await indexedConversationRepository.saveConversations(newData, { replaceAll: true });
            } catch (storageError) {
                console.warn('[Dashboard] IndexedDB cache write failed:', storageError);
            }
        }
    }, []);

    const replaceConversation = useCallback(async (conversation: MinifiedConversation) => {
        let nextConversations: MinifiedConversation[] = [];

        setConversations((prev) => {
            const existingIndex = prev.findIndex((item) => Number(item.id) === Number(conversation.id));
            if (existingIndex >= 0) {
                nextConversations = prev.map((item, index) => (
                    index === existingIndex
                        ? { ...item, ...conversation }
                        : item
                ));
            } else {
                nextConversations = [{ ...conversation }, ...prev];
            }

            conversationsRef.current = nextConversations;
            return nextConversations;
        });

        try {
            await indexedConversationRepository.saveConversations(nextConversations, { replaceAll: true });
        } catch (storageError) {
            console.warn('[Dashboard] IndexedDB cache write failed after conversation patch:', storageError);
        }
    }, []);

    const effectiveTagSettings = useMemo(
        () => activeLabelsReady ? pruneTagConfigToAvailableLabels(tagSettings, labels) : tagSettings,
        [activeLabelsReady, labels, tagSettings]
    );

    const resolvedConversations = useMemo<ResolvedConversation[]>(() => {
        const activeLabelSet = new Set(labels);
        const patched = applyLatestLabelState(conversations, labelEvents)
            .map((conversation) => activeLabelsReady
                ? filterConversationLabels(conversation, activeLabelSet)
                : conversation);
        return patched.map(conv => {
            const resolvedAttrs = getLeadAttrs(conv);
            return {
                ...conv,
                resolvedLabels: conv.labels || [],
                resolvedAttrs,
                resolvedStage: resolveLeadStage(conv, effectiveTagSettings)
            };
        });
    }, [activeLabelsReady, conversations, labelEvents, effectiveTagSettings, labels]);

    const effectiveLabels = useMemo(() => {
        if (activeLabelsReady) return [...labels];

        return collectKnownLabels({
            catalogLabels: [
                ...labels,
                ...(tagSettings.availableLabels || []),
                ...(tagSettings.discoveredLabels || []),
            ],
            conversations: resolvedConversations,
            labelEvents
        });
    }, [activeLabelsReady, labels, tagSettings.availableLabels, tagSettings.discoveredLabels, resolvedConversations, labelEvents]);

    // Both calls MUST pass the real per-organization Chatwoot account id.
    // dashboardSettingsRepository defaults to account_id=0 when omitted, which
    // used to mean every organization silently shared (and could overwrite)
    // the SAME funnel config row — exactly the account_id=0 corruption class
    // already fixed for Meta Ads/CAPI (see requireChatwootAccountId's own
    // comment). Now that "Configurar embudo" is admin-view-as only (see
    // DashboardLayout.tsx), requireChatwootAccountId() throwing loudly here is
    // correct: view-as always has the target account id resolved by the time
    // this dashboard renders.
    const updateTagSettings = useCallback(async (newConfig: TagConfig) => {
        const normalizedConfig = activeLabelsReady
            ? pruneTagConfigToAvailableLabels(newConfig, labels)
            : normalizeTagConfig(newConfig);
        setTagSettings(normalizedConfig);
        await dashboardSettingsRepository.saveTagSettings(normalizedConfig, requireChatwootAccountId());
    }, [activeLabelsReady, labels]);

    const loadTagSettings = useCallback(async () => {
        const accountId = getChatwootAccountId();
        if (accountId === null) return;
        const saved = await dashboardSettingsRepository.loadTagSettings(accountId);
        if (saved) setTagSettings(saved);
    }, []);

    const fetchInboxes = useCallback(async (signal: AbortSignal) => {
        try {
            const inboxesData = await chatwootRepository.fetchInboxes(signal);
            const normalizedApiInboxes = Array.isArray(inboxesData)
                ? inboxesData.filter((inbox): inbox is Inbox => Boolean(inbox && inbox.id && inbox.channel_type))
                : [];

            if (normalizedApiInboxes.length > 0) {
                setInboxes(normalizedApiInboxes);
                return;
            }

            console.warn('[Dashboard] Chatwoot inboxes returned empty, trying Supabase fallback');
        } catch (apiError: unknown) {
            if (!isAbortError(apiError)) {
                console.warn('[Dashboard] Chatwoot inboxes failed, trying Supabase:', apiError);
            }
        }

        try {
            const { data, error: dbError } = await supabase
                .schema('cw')
                .from('inboxes')
                .select('*')
                .order('name', { ascending: true });

            if (dbError) throw dbError;
            setInboxes(((data || []) as SupabaseInboxRow[])
                .map(normalizeSupabaseInbox)
                .filter((inbox): inbox is Inbox => Boolean(inbox)));
        } catch (dbError) {
            console.error('Failed to fetch inboxes from Supabase:', dbError);
        }
    }, []);

    const fetchLabels = useCallback(async (signal: AbortSignal) => {
        try {
            const labelsData = await chatwootRepository.fetchLabels(signal);
            const normalizedApiLabels = Array.isArray(labelsData)
                ? Array.from(new Set(labelsData.filter(l => typeof l === 'string').map(l => l.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))
                : [];
            setLabels(normalizedApiLabels);
            setActiveLabelsReady(true);
            return;
        } catch (labelsError: unknown) {
            if (!isAbortError(labelsError)) {
                console.warn('[Dashboard] Chatwoot labels failed, trying fallback:', labelsError);
            }
        }

        try {
            const { data, error: catalogError } = await supabase
                .schema('cw')
                .from('label_catalog')
                .select('title')
                .eq('account_id', 0)
                .order('title', { ascending: true });

            if (catalogError) throw catalogError;

            const catalogLabels = Array.from(new Set(
                ((data || []) as CatalogLabelRow[])
                    .map((row) => String(row.title || '').trim())
                    .filter(Boolean)
            )).sort((a, b) => a.localeCompare(b));

            if (catalogLabels.length > 0) {
                setLabels(catalogLabels);
                setActiveLabelsReady(true);
                return;
            }
        } catch (catalogError) {
            console.warn('[Dashboard] Label catalog fallback failed, trying conversations:', catalogError);
        }

        try {
            const { data, error: dbError } = await supabase
                .schema('cw')
                .from('conversations_current')
                .select('labels');

            if (dbError) throw dbError;

            const fallbackLabels = Array.from(new Set([
                ...((data || []) as ConversationLabelsRow[]).flatMap((row) => Array.isArray(row.labels) ? row.labels : []),
                ...conversationsRef.current.flatMap((conv) => Array.isArray(conv?.labels) ? conv.labels : [])
            ].map(label => String(label || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));

            setLabels(fallbackLabels);
            setActiveLabelsReady(false);
        } catch (dbError) {
            console.error('Failed to fetch fallback labels:', dbError);
            setLabels(Array.from(new Set(
                conversationsRef.current
                    .flatMap((conv) => Array.isArray(conv?.labels) ? conv.labels : [])
                    .map(label => String(label || '').trim())
                    .filter(Boolean)
            )).sort((a, b) => a.localeCompare(b)));
            setActiveLabelsReady(false);
        }
    }, []);

    const fetchContactAttributeDefinitions = useCallback(async (signal: AbortSignal) => {
        try {
            const normalizedDefinitions = await chatwootRepository.fetchContactAttributeDefinitions(signal);
            if (normalizedDefinitions.length > 0) {
                setContactAttributeDefinitions(normalizedDefinitions);
                return;
            }
        } catch (attributeError: unknown) {
            if (!isAbortError(attributeError)) {
                console.warn('[Dashboard] Chatwoot attribute definitions failed, trying Supabase:', attributeError);
            }
        }

        try {
            const { data, error: dbError } = await supabase
                .schema('cw')
                .from('attribute_definitions')
                .select('*')
                .eq('attribute_scope', 'contact')
                .order('attribute_display_name', { ascending: true });

            if (dbError) throw dbError;
            const definitions = dedupeContactAttributeDefinitions((data || []) as unknown[]);
            if (definitions.length > 0) {
                setContactAttributeDefinitions(definitions);
                return;
            }
        } catch (dbError) {
            console.error('Failed to fetch contact attribute definitions from Supabase:', dbError);
        }

        try {
            const { data, error: catalogError } = await supabase
                .schema('cw')
                .from('attribute_key_catalog')
                .select('attribute_key, attribute_scope, source_names, raw_payload')
                .eq('account_id', 0)
                .in('attribute_scope', ['contact', 'resolved'])
                .order('attribute_key', { ascending: true });

            if (catalogError) throw catalogError;

            setContactAttributeDefinitions(dedupeContactAttributeDefinitions(
                ((data || []) as AttributeKeyCatalogRow[]).map((row) => ({
                    attribute_key: row.attribute_key,
                    attribute_display_name: row.attribute_key,
                    attribute_display_type: 'text',
                    attribute_scope: row.attribute_scope === 'resolved' ? 'contact' : row.attribute_scope,
                    raw_payload: {
                        source_names: row.source_names,
                        ...(typeof row.raw_payload === 'object' && row.raw_payload !== null ? row.raw_payload : {}),
                    },
                }))
            ));
        } catch (catalogError) {
            console.error('Failed to fetch contact attribute catalog from Supabase:', catalogError);
            setContactAttributeDefinitions([]);
        }
    }, []);

    const fetchLabelEvents = useCallback(async () => {
        try {
            const events = await labelEventClient.fetchLabelEvents();
            setLabelEvents(events);
        } catch (eventsError) {
            console.warn('[Dashboard] Could not load conversation label events:', eventsError);
            setLabelEvents([]);
        }
    }, []);

    const fetchCommercialAuditEvents = useCallback(async () => {
        try {
            const events = await commercialAuditClient.fetchAuditEvents();
            setCommercialAuditEvents(events);
        } catch (eventsError) {
            console.warn('[Dashboard] Could not load commercial audit events:', eventsError);
            setCommercialAuditEvents([]);
        }
    }, []);

    const previousLiveFallback = useCallback(() => {
        const liveWindow = hybridConversationRepository.getLiveWindow();
        return conversationsRef.current.filter((conv) => {
            const timestamp = conv.timestamp || conv.created_at || 0;
            return timestamp >= liveWindow.liveStartUnix;
        });
    }, []);

    const refreshHybridData = useCallback(async (signal: AbortSignal, showLoading = false) => {
        if (isFetchingRef.current) return;
        isFetchingRef.current = true;

        if (showLoading) setLoading(true);

        try {
            const [historicalResult, importedResult, liveResult] = await Promise.allSettled([
                hybridConversationRepository.fetchHistoricalBeforeLiveWindow(),
                hybridConversationRepository.fetchImportedConversations(),
                hybridConversationRepository.fetchLiveConversations(signal)
            ]);

            if (signal.aborted) return;

            const historicalSucceeded = historicalResult.status === 'fulfilled';
            const importedSucceeded = importedResult.status === 'fulfilled';
            const liveSucceeded = liveResult.status === 'fulfilled';

            const historical = historicalSucceeded ? historicalResult.value.payload : [];
            const imported = importedSucceeded ? importedResult.value.payload : [];
            const live = liveSucceeded ? liveResult.value.payload : previousLiveFallback();

            setHistoricalError(historicalSucceeded ? null : errorMessage(historicalResult.reason));
            setLiveError(liveSucceeded ? null : errorMessage(liveResult.reason));

            if (liveSucceeded) setLastLiveFetchAt(new Date());

            if (!historicalSucceeded && !importedSucceeded && !liveSucceeded && conversationsRef.current.length === 0) {
                setError('No se pudo cargar ni Chatwoot live ni Supabase historico.');
                return;
            }

            let merged = mergeConversationsPreferApi([...historical, ...imported], live);

            const now = Date.now();
            const shouldRefreshHistoricalSnapshots = historicalSucceeded && (
                showLoading ||
                lastHistoricalDetailRefreshAtRef.current === 0 ||
                (now - lastHistoricalDetailRefreshAtRef.current) >= HISTORICAL_DETAIL_REFRESH_INTERVAL_MS
            );

            if (shouldRefreshHistoricalSnapshots) {
                const liveConversationIds = new Set(live.map((conversation) => Number(conversation.id)));
                const staleHistoricalIds = historical
                    .filter((conversation) => !liveConversationIds.has(Number(conversation.id)))
                    .sort((a, b) => (b.timestamp || b.created_at || 0) - (a.timestamp || a.created_at || 0))
                    .map((conversation) => Number(conversation.id))
                    .filter((conversationId) => Number.isFinite(conversationId))
                    .slice(0, HISTORICAL_DETAIL_REFRESH_LIMIT);

                if (staleHistoricalIds.length > 0) {
                    try {
                        const refreshedHistoricalSnapshots = await hybridConversationRepository.refreshConversationDetailsById(
                            staleHistoricalIds,
                            {
                                signal,
                                limit: HISTORICAL_DETAIL_REFRESH_LIMIT
                            }
                        );

                        if (!signal.aborted && refreshedHistoricalSnapshots.length > 0) {
                            merged = mergeConversationsPreferApi(merged, refreshedHistoricalSnapshots);
                        }
                    } catch (historicalRefreshError) {
                        if (!isAbortError(historicalRefreshError)) {
                            console.warn('[Dashboard] Historical snapshot refresh failed, keeping Supabase fallback:', historicalRefreshError);
                        }
                    }
                }

                lastHistoricalDetailRefreshAtRef.current = now;
            }

            await Promise.all([
                fetchLabelEvents(),
                fetchCommercialAuditEvents()
            ]);
            await updateVisualState(merged);

            if (historicalSucceeded && liveSucceeded) setDataSource('HYBRID');
            else if (liveSucceeded) setDataSource('API_ONLY');
            else setDataSource('SUPABASE_ONLY');

            setError(null);
        } catch (unexpectedError: unknown) {
            if (!isAbortError(unexpectedError)) {
                setError(errorMessage(unexpectedError));
            }
        } finally {
            isFetchingRef.current = false;
            setLoading(false);
        }
    }, [fetchCommercialAuditEvents, fetchLabelEvents, previousLiveFallback, updateVisualState]);

    const initData = useCallback(async () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }

        isFetchingRef.current = false;
        const controller = new AbortController();
        abortControllerRef.current = controller;
        const signal = controller.signal;

        try {
            setLoading(true);

            await loadTagSettings();

            try {
                const cachedConversations = await indexedConversationRepository.loadConversations();
                if (cachedConversations.length > 0 && !signal.aborted) {
                    await updateVisualState(cachedConversations.map(c => ({ ...c, source: c.source || 'cache' })), false);
                }
            } catch (storageError) {
                console.warn('[Dashboard] IndexedDB cache read failed:', storageError);
            }

            await Promise.all([
                fetchInboxes(signal),
                fetchLabels(signal),
                fetchContactAttributeDefinitions(signal),
                fetchLabelEvents(),
                fetchCommercialAuditEvents(),
                refreshHybridData(signal, conversationsRef.current.length === 0)
            ]);
        } catch (initError: unknown) {
            if (!isAbortError(initError)) {
                setError(errorMessage(initError));
                setLoading(false);
            }
        }
    }, [
        fetchCommercialAuditEvents,
        fetchContactAttributeDefinitions,
        fetchInboxes,
        fetchLabelEvents,
        fetchLabels,
        loadTagSettings,
        refreshHybridData,
        updateVisualState
    ]);

    useEffect(() => {
        initData();

        const intervalId = window.setInterval(() => {
            const signal = abortControllerRef.current?.signal;
            if (signal && !signal.aborted) {
                refreshHybridData(signal);
            }
        }, POLL_INTERVAL_MS);

        return () => {
            window.clearInterval(intervalId);
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [initData, refreshHybridData]);

    return (
        <DashboardDataContext.Provider value={{
            conversations: resolvedConversations,
            labelEvents,
            commercialAuditEvents,
            inboxes,
            labels: effectiveLabels,
            contactAttributeDefinitions,
            tagSettings: effectiveTagSettings,
            loading,
            error,
            dataSource,
            lastLiveFetchAt,
            liveError,
            historicalError,
            updateTagSettings,
            globalFilters,
            setGlobalFilters,
            replaceConversation,
            refetch: initData
        }}>
            {children}
        </DashboardDataContext.Provider>
    );
};
