import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MinifiedConversation } from '../services/StorageService';
import { chatwootRepository } from '@/infrastructure/chatwoot/ChatwootRepository';
import { dedupeContactAttributeDefinitions } from '@/infrastructure/chatwoot/ContactAttributeDefinitionMapper';
import { hybridConversationRepository, mergeConversationsPreferApi } from '@/infrastructure/conversation/HybridConversationRepository';
import { labelEventClient } from '@/infrastructure/supabase/LabelEventClient';
import { commercialAuditClient } from '@/infrastructure/supabase/CommercialAuditClient';
import { CW_DATA_PLANE } from '@/infrastructure/supabase/cwDataPlane';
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
import { useAuth } from './useAuth';
import { getAdminViewTarget } from '@/lib/adminViewContext';
import type { SyncRunEvidence } from '@/domain/dashboard';

// Presupuesto de llamadas a Chatwoot (incidente 2026-12-01, docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
// CADA pestaña abierta hace todo esto por su cuenta, y cada llamada pasa por `chatwoot-proxy`, que consulta la base
// unas 5 veces para autenticar y buscar el token. Con estos valores viejos (detalle de 250 conversaciones cada
// 2 min, refresco 0,3 s después de CUALQUIER cambio de cualquier negocio, también en pestañas ocultas) una sola
// computadora llegó a 90 llamadas por minuto y tumbó la base del plan gratuito. Lo vigila
// tests/features/dashboardRefreshBudget.test.mjs: no los bajes sin medir.
const POLL_INTERVAL_MS = 30000;
const REALTIME_REFRESH_DELAY_MS = 5000;
const MIN_BACKGROUND_REFRESH_GAP_MS = 15000;
const HISTORICAL_DETAIL_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const HISTORICAL_DETAIL_REFRESH_LIMIT = 50;

/** Una pestaña que nadie está mirando no refresca: lo hace al volver a ella. */
const isTabVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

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
    const { organizationId } = useAuth();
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
    const [syncEvidence, setSyncEvidence] = useState<SyncRunEvidence>({
        organizationId: '',
        syncStatus: 'unknown',
        lastSyncAt: null,
        webhookStatus: 'unknown',
        lastWebhookAt: null,
        freshnessSeconds: null,
    });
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

    // Settings identity is the effective organization (view-as aware). The
    // numeric Chatwoot account id is retained only as source metadata because
    // separate Chatwoot installations routinely reuse it.
    const updateTagSettings = useCallback(async (newConfig: TagConfig) => {
        const normalizedConfig = activeLabelsReady
            ? pruneTagConfigToAvailableLabels(newConfig, labels)
            : normalizeTagConfig(newConfig);
        setTagSettings(normalizedConfig);
        if (!organizationId) throw new Error('organizationId is required to save dashboard settings');
        await dashboardSettingsRepository.saveTagSettings(normalizedConfig, organizationId, requireChatwootAccountId());
    }, [activeLabelsReady, labels, organizationId]);

    const loadTagSettings = useCallback(async () => {
        const accountId = getChatwootAccountId();
        if (accountId === null || !organizationId) return;
        const saved = await dashboardSettingsRepository.loadTagSettings(organizationId, accountId);
        if (saved) setTagSettings(saved);
    }, [organizationId]);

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
                .from(CW_DATA_PLANE.inboxes)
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
                .from(CW_DATA_PLANE.labels)
                .select('title')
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
                .from(CW_DATA_PLANE.conversations)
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
                .from(CW_DATA_PLANE.attributeDefinitions)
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

        // Do not fall back to the legacy account_id=0 attribute catalog: it is
        // cross-tenant by construction. A subsequent full sync repopulates the
        // organization-scoped v2 definitions.
        setContactAttributeDefinitions([]);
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
        const targetOrganizationId = organizationId || getAdminViewTarget()?.organizationId || '';
        try {
            const events = await commercialAuditClient.fetchAuditEvents(targetOrganizationId);
            setCommercialAuditEvents(events);
        } catch (eventsError) {
            console.warn('[Dashboard] Could not load commercial audit events:', eventsError);
            setCommercialAuditEvents([]);
        }
    }, [organizationId]);

    const fetchSyncEvidence = useCallback(async () => {
        const targetOrganizationId = organizationId || getAdminViewTarget()?.organizationId || '';
        if (!targetOrganizationId) return;
        try {
            const { data, error: evidenceError } = await (supabase.schema('cw') as unknown as {
                rpc: (name: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>;
            }).rpc('get_dashboard_freshness_evidence', { p_organization_id: targetOrganizationId });
            if (evidenceError) throw new Error(evidenceError.message || 'No se pudo leer la evidencia de sincronización.');
            const record = asRecord(data);
            const syncStatus = ['running', 'success', 'partial', 'error'].includes(String(record.syncStatus))
                ? String(record.syncStatus) as SyncRunEvidence['syncStatus']
                : 'unknown';
            const webhookStatus = ['healthy', 'stale'].includes(String(record.webhookStatus))
                ? String(record.webhookStatus) as SyncRunEvidence['webhookStatus']
                : 'unknown';
            setSyncEvidence({
                organizationId: targetOrganizationId,
                syncStatus,
                lastSyncAt: record.lastSyncAt ? String(record.lastSyncAt) : null,
                webhookStatus,
                lastWebhookAt: record.lastWebhookAt ? String(record.lastWebhookAt) : null,
                freshnessSeconds: Number.isFinite(Number(record.freshnessSeconds))
                    ? Number(record.freshnessSeconds)
                    : null,
            });
        } catch (evidenceError) {
            console.warn('[Dashboard] Could not load sync evidence:', evidenceError);
        }
    }, [organizationId]);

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
                fetchCommercialAuditEvents(),
                fetchSyncEvidence(),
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
    }, [fetchCommercialAuditEvents, fetchLabelEvents, fetchSyncEvidence, previousLiveFallback, updateVisualState]);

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
                fetchSyncEvidence(),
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
        fetchSyncEvidence,
        loadTagSettings,
        refreshHybridData,
        updateVisualState
    ]);

    useEffect(() => {
        initData();

        // Todo refresco en segundo plano pasa por aquí: nunca con la pestaña oculta y nunca dos en menos de
        // MIN_BACKGROUND_REFRESH_GAP_MS (incidente 2026-12-01).
        let lastBackgroundRefreshAt = Date.now();
        let pendingWhileHidden = false;
        const runBackgroundRefresh = (withLabelEvents: boolean) => {
            if (!isTabVisible()) {
                pendingWhileHidden = true;
                return;
            }
            const signal = abortControllerRef.current?.signal;
            if (!signal || signal.aborted) return;
            lastBackgroundRefreshAt = Date.now();
            void Promise.all([
                refreshHybridData(signal),
                fetchSyncEvidence(),
                ...(withLabelEvents ? [fetchLabelEvents()] : []),
            ]);
        };

        // Un cambio en tiempo real programa UN refresco y los que llegan mientras tanto se suman a ese mismo. Antes
        // cada cambio reiniciaba un temporizador de 0,3 s: con webhooks seguidos, un refresco tras otro.
        let realtimeRefreshId: number | null = null;
        const scheduleRealtimeRefresh = () => {
            if (realtimeRefreshId !== null) return;
            const sinceLast = Date.now() - lastBackgroundRefreshAt;
            const wait = Math.max(REALTIME_REFRESH_DELAY_MS, MIN_BACKGROUND_REFRESH_GAP_MS - sinceLast);
            realtimeRefreshId = window.setTimeout(() => {
                realtimeRefreshId = null;
                runBackgroundRefresh(true);
            }, wait);
        };

        // Solo los cambios de ESTE negocio. Sin filtro, el webhook de cualquier otro negocio refrescaba esta
        // pestaña (y para Simplia, que puede leer varios, todos).
        const realtimeOrganizationId = organizationId || getAdminViewTarget()?.organizationId || null;
        const realtimeFilter = realtimeOrganizationId ? { filter: `organization_id=eq.${realtimeOrganizationId}` } : {};
        const realtimeChannel = realtimeOrganizationId
            ? supabase
                .channel(`cw-dashboard-v2-${realtimeOrganizationId}`)
                .on('postgres_changes', {
                    event: '*',
                    schema: 'cw',
                    table: 'conversations_current_v2',
                    ...realtimeFilter,
                }, scheduleRealtimeRefresh)
                .on('postgres_changes', {
                    event: '*',
                    schema: 'cw',
                    table: 'conversation_label_events_v2',
                    ...realtimeFilter,
                }, scheduleRealtimeRefresh)
                .subscribe()
            : null;

        const intervalId = window.setInterval(() => {
            if (Date.now() - lastBackgroundRefreshAt < MIN_BACKGROUND_REFRESH_GAP_MS) return;
            runBackgroundRefresh(false);
        }, POLL_INTERVAL_MS);

        // Al volver a la pestaña: un solo refresco si quedó algo pendiente o si ya pasó el intervalo.
        const onVisibilityChange = () => {
            if (!isTabVisible()) return;
            if (pendingWhileHidden || Date.now() - lastBackgroundRefreshAt >= POLL_INTERVAL_MS) {
                pendingWhileHidden = false;
                runBackgroundRefresh(true);
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            if (realtimeRefreshId !== null) window.clearTimeout(realtimeRefreshId);
            if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [fetchLabelEvents, fetchSyncEvidence, initData, refreshHybridData, organizationId]);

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
            syncEvidence,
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
