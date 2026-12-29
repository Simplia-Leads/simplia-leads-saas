import { supabase } from '@/lib/supabase';
import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import { CW_DATA_PLANE } from '@/infrastructure/supabase/cwDataPlane';
import { readAllPages } from '@/infrastructure/supabase/readAllPages';
import type {
    CampaignAudienceSource,
    CampaignKind,
    CampaignLimits,
    CampaignRecipientStatus,
    CampaignStatus,
    CampaignVariableMapping,
} from '@/domain/campaigns/campaignModel';
import type { CampaignChannelKind } from '@/domain/campaigns/channelWindows';
import { isPricingCategory, type PricingCategory } from '@/domain/campaigns/campaignCosts';
import { type EmailCampaignReadiness, parseEmailCampaignReadiness } from '@/domain/campaigns/emailCampaignQuota';
import { type EmailTemplateDraft, normalizeEmailTemplateDraft } from '@/domain/campaigns/emailTemplate';
import {
    normalizeTemplateStatus,
    type WhatsappTemplateButton,
    type WhatsappTemplateCategory,
    type WhatsappTemplateDraft,
    type WhatsappTemplateStatus,
    type WhatsappTemplateVariable,
} from '@/domain/campaigns/whatsappTemplate';

/**
 * Adaptador de Campañas puntuales (/campanas).
 *
 * Lee directo por PostgREST: las tablas `campaigns`, `campaign_recipients`,
 * `whatsapp_templates`, etc. tienen RLS de lectura por negocio y la UI nunca
 * escribe en ellas. Todo lo que escribe va por la Edge Function `campaigns-api`,
 * que valida rol, plan, transiciones y límites, y habla con Meta.
 * Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md
 */

const FUNCTION_NAME = 'campaigns-api';

type Row = Record<string, unknown>;
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const nullableText = (value: unknown) => (value === null || value === undefined || value === '' ? null : String(value));
const num = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};
const nullableNum = (value: unknown) => (value === null || value === undefined ? null : num(value));
const record = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});

// ---------------------------------------------------------------------------
// Tipos de vista
// ---------------------------------------------------------------------------

export interface WhatsappCloudAccount {
    phoneNumberId: string;
    wabaId: string;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    status: 'unchecked' | 'connected' | 'invalid_token' | 'missing_permission' | 'error';
    lastCheckedAt: string | null;
    lastError: string | null;
}

export interface WhatsappTemplate {
    id: string;
    metaTemplateId: string | null;
    name: string;
    language: string;
    categoryRequested: WhatsappTemplateCategory | null;
    category: WhatsappTemplateCategory | null;
    status: WhatsappTemplateStatus;
    rejectedReason: string | null;
    qualityScore: string | null;
    headerText: string;
    bodyText: string;
    footerText: string;
    buttons: WhatsappTemplateButton[];
    variables: WhatsappTemplateVariable[];
    origin: 'simplialeads' | 'meta';
    lastSyncedAt: string | null;
    deletedAt: string | null;
    createdAt: string;
}

export interface CampaignAudienceFilters {
    channels: CampaignChannelKind[];
    includeLabels: string[];
    excludeLabels: string[];
    lastIncomingFrom: string | null;
    lastIncomingTo: string | null;
    /** Conversaciones quitadas a mano en el editor (se respetan al contar, estimar y lanzar). */
    excludeConversationIds: number[];
}

export const DEFAULT_AUDIENCE_FILTERS: CampaignAudienceFilters = {
    channels: [],
    includeLabels: [],
    excludeLabels: ['desinteresado'],
    lastIncomingFrom: null,
    lastIncomingTo: null,
    excludeConversationIds: [],
};

export interface Campaign {
    id: string;
    kind: CampaignKind;
    audienceSource: CampaignAudienceSource;
    name: string;
    status: CampaignStatus;
    messageText: string;
    templateId: string | null;
    /** Solo campañas por correo. */
    emailTemplateId: string | null;
    senderName: string;
    replyTo: string;
    /** Por qué se pausó sola (email_auth_failed, email_blocked); null si la pausó una persona. */
    pauseReason: string | null;
    /** Campaña de asesor: a quién le llegan las respuestas (nulo = campaña normal). */
    advisorUserId: string | null;
    /** `conversation` = una plantilla enviada desde la conversación (un destinatario, 2026-12-26). */
    origin: 'campaign' | 'conversation';
    variableMapping: CampaignVariableMapping;
    audienceFilters: CampaignAudienceFilters;
    batchSize: number;
    batchIntervalMinutes: number;
    scheduledAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    cancelledAt: string | null;
    deletedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CampaignStats {
    total: number;
    pending: number;
    sent: number;
    failed: number;
    skipped: number;
    replied: number;
    nextBatchAt: string | null;
}

export const EMPTY_CAMPAIGN_STATS: CampaignStats = { total: 0, pending: 0, sent: 0, failed: 0, skipped: 0, replied: 0, nextBatchAt: null };

export interface CampaignRecipient {
    id: string;
    phoneE164: string | null;
    /** Solo campañas por correo. */
    email: string | null;
    unsubscribedAt: string | null;
    displayName: string;
    channel: string;
    chatwootConversationId: number | null;
    batchNumber: number;
    scheduledFor: string | null;
    status: CampaignRecipientStatus;
    skipReason: string | null;
    errorMessage: string | null;
    renderedText: string | null;
    sentAt: string | null;
    repliedAt: string | null;
    replyConversationId: number | null;
    firstReplyPreview: string | null;
    /** Instantánea al enviarse: el precio no cambia aunque luego cambie la tarifa. */
    costUsd: number | null;
    costCategory: PricingCategory | null;
    costCountryCode: string | null;
}

export interface CampaignImportSummary {
    id: string;
    fileName: string;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
    excludedRows: number;
    createdAt: string;
}

export interface WindowAudienceRow {
    conversationId: number;
    channel: CampaignChannelKind;
    name: string;
    labels: string[];
    lastIncomingAt: string;
    windowExpiresAt: string | null;
}

export interface WindowAudienceSnapshot {
    generatedAt: string;
    total: number;
    expiring1h: number;
    expiring6h: number;
    byChannel: Array<{ channel: CampaignChannelKind; total: number; expiring1h: number; expiring6h: number }>;
    rows: WindowAudienceRow[];
}

/** «No contactar»: un celular (WhatsApp) o un correo (Campañas por correo). */
export interface CampaignSuppression {
    phoneE164: string | null;
    email: string | null;
    reason: string;
    createdAt: string;
}

// ---------------------------------------------------------------------------
// Mapeo de filas
// ---------------------------------------------------------------------------

const mapAccount = (row: Row): WhatsappCloudAccount => ({
    phoneNumberId: text(row.phone_number_id),
    wabaId: text(row.waba_id),
    displayPhoneNumber: nullableText(row.display_phone_number),
    verifiedName: nullableText(row.verified_name),
    status: (text(row.status) || 'unchecked') as WhatsappCloudAccount['status'],
    lastCheckedAt: nullableText(row.last_checked_at),
    lastError: nullableText(row.last_error),
});

const asCategory = (value: unknown) => {
    const category = text(value).toUpperCase();
    return category === 'MARKETING' || category === 'UTILITY' || category === 'AUTHENTICATION'
        ? category as WhatsappTemplateCategory
        : null;
};

const mapTemplate = (row: Row): WhatsappTemplate => ({
    id: text(row.id),
    metaTemplateId: nullableText(row.meta_template_id),
    name: text(row.name),
    language: text(row.language),
    categoryRequested: asCategory(row.category_requested),
    category: asCategory(row.category),
    status: normalizeTemplateStatus(row.status),
    rejectedReason: nullableText(row.rejected_reason),
    qualityScore: nullableText(row.quality_score),
    headerText: text(row.header_text),
    bodyText: text(row.body_text),
    footerText: text(row.footer_text),
    buttons: Array.isArray(row.buttons) ? row.buttons as WhatsappTemplateButton[] : [],
    variables: Array.isArray(row.variables) ? row.variables as WhatsappTemplateVariable[] : [],
    origin: text(row.origin) === 'meta' ? 'meta' : 'simplialeads',
    lastSyncedAt: nullableText(row.last_synced_at),
    deletedAt: nullableText(row.deleted_at),
    createdAt: text(row.created_at),
});

const mapFilters = (value: unknown): CampaignAudienceFilters => {
    const filters = record(value);
    const list = (items: unknown) => (Array.isArray(items) ? items.map(text).filter(Boolean) : []);
    return {
        channels: list(filters.channels) as CampaignChannelKind[],
        includeLabels: list(filters.includeLabels),
        excludeLabels: Array.isArray(filters.excludeLabels) ? list(filters.excludeLabels) : ['desinteresado'],
        lastIncomingFrom: nullableText(filters.lastIncomingFrom),
        lastIncomingTo: nullableText(filters.lastIncomingTo),
        excludeConversationIds: Array.isArray(filters.excludeConversationIds)
            ? filters.excludeConversationIds.map(num).filter((value) => value > 0)
            : [],
    };
};

const asCampaignKind = (value: unknown): CampaignKind =>
    text(value) === 'template' ? 'template' : text(value) === 'email' ? 'email' : 'window';

const mapCampaign = (row: Row): Campaign => ({
    id: text(row.id),
    kind: asCampaignKind(row.kind),
    audienceSource: text(row.audience_source) === 'import' ? 'import' : 'conversations',
    name: text(row.name),
    status: (text(row.status) || 'draft') as CampaignStatus,
    messageText: text(row.message_text),
    templateId: nullableText(row.template_id),
    emailTemplateId: nullableText(row.email_template_id),
    senderName: text(row.sender_name),
    replyTo: text(row.reply_to),
    pauseReason: nullableText(row.pause_reason),
    origin: text(row.origin) === 'conversation' ? 'conversation' : 'campaign',
    advisorUserId: nullableText(row.advisor_user_id),
    variableMapping: record(row.variable_mapping) as CampaignVariableMapping,
    audienceFilters: mapFilters(row.audience_filters),
    batchSize: num(row.batch_size),
    batchIntervalMinutes: num(row.batch_interval_minutes),
    scheduledAt: nullableText(row.scheduled_at),
    startedAt: nullableText(row.started_at),
    completedAt: nullableText(row.completed_at),
    cancelledAt: nullableText(row.cancelled_at),
    deletedAt: nullableText(row.deleted_at),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
});

const mapRecipient = (row: Row): CampaignRecipient => ({
    id: text(row.id),
    phoneE164: nullableText(row.phone_e164),
    email: nullableText(row.email),
    unsubscribedAt: nullableText(row.unsubscribed_at),
    displayName: text(row.display_name),
    channel: text(row.channel),
    chatwootConversationId: nullableNum(row.chatwoot_conversation_id),
    batchNumber: num(row.batch_number),
    scheduledFor: nullableText(row.scheduled_for),
    status: (text(row.status) || 'pending') as CampaignRecipientStatus,
    skipReason: nullableText(row.skip_reason),
    errorMessage: nullableText(row.error_message),
    renderedText: nullableText(row.rendered_text),
    sentAt: nullableText(row.sent_at),
    repliedAt: nullableText(row.replied_at),
    replyConversationId: nullableNum(row.reply_conversation_id),
    firstReplyPreview: nullableText(row.first_reply_preview),
    costUsd: nullableNum(row.cost_usd),
    costCategory: isPricingCategory(row.cost_category) ? row.cost_category : null,
    costCountryCode: nullableText(row.cost_country_code),
});

const assertOk = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
};

// ---------------------------------------------------------------------------
// Lecturas
// ---------------------------------------------------------------------------

export const fetchWhatsappCloudAccount = async (organizationId: string): Promise<WhatsappCloudAccount | null> => {
    const { data, error } = await supabase.from('organization_whatsapp_cloud_accounts').select('*')
        .eq('organization_id', organizationId).maybeSingle();
    assertOk(error);
    return data ? mapAccount(data as Row) : null;
};

export const fetchWhatsappTemplates = async (organizationId: string): Promise<WhatsappTemplate[]> => {
    const { data, error } = await supabase.from('whatsapp_templates').select('*')
        .eq('organization_id', organizationId).is('deleted_at', null)
        .order('created_at', { ascending: false });
    assertOk(error);
    return ((data ?? []) as Row[]).map(mapTemplate);
};

export const fetchCampaigns = async (organizationId: string): Promise<Campaign[]> => {
    const { data, error } = await supabase.from('campaigns').select('*').eq('organization_id', organizationId)
        .order('created_at', { ascending: false }).limit(500);
    assertOk(error);
    return ((data ?? []) as Row[]).map(mapCampaign);
};

export const fetchCampaignStats = async (organizationId: string): Promise<Record<string, CampaignStats>> => {
    const { data, error } = await supabase.rpc('campaign_stats', { p_organization_id: organizationId });
    assertOk(error);
    const stats: Record<string, CampaignStats> = {};
    for (const row of (data ?? []) as Row[]) {
        stats[text(row.campaign_id)] = {
            total: num(row.total),
            pending: num(row.pending),
            sent: num(row.sent),
            failed: num(row.failed),
            skipped: num(row.skipped),
            replied: num(row.replied),
            nextBatchAt: nullableText(row.next_batch_at),
        };
    }
    return stats;
};

export type RecipientFilter = 'all' | 'replied' | 'no_reply' | 'failed' | 'skipped' | 'pending';

export const RECIPIENTS_PAGE_SIZE = 50;

export const fetchCampaignRecipients = async (
    campaignId: string,
    filter: RecipientFilter,
    page: number,
): Promise<{ rows: CampaignRecipient[]; total: number }> => {
    let query = supabase.from('campaign_recipients').select('*', { count: 'exact' }).eq('campaign_id', campaignId);
    if (filter === 'replied') query = query.not('replied_at', 'is', null);
    if (filter === 'no_reply') query = query.eq('status', 'sent').is('replied_at', null);
    if (filter === 'failed') query = query.eq('status', 'failed');
    if (filter === 'skipped') query = query.eq('status', 'skipped');
    if (filter === 'pending') query = query.in('status', ['pending', 'claimed']);
    const from = page * RECIPIENTS_PAGE_SIZE;
    const { data, error, count } = await query
        .order('batch_number', { ascending: true })
        .order('created_at', { ascending: true }).order('id', { ascending: true }) // un Excel entra en un solo insert: mismo created_at
        .range(from, from + RECIPIENTS_PAGE_SIZE - 1);
    assertOk(error);
    return { rows: ((data ?? []) as Row[]).map(mapRecipient), total: count ?? 0 };
};

export const fetchCampaignImports = async (campaignId: string): Promise<CampaignImportSummary[]> => {
    const { data, error } = await supabase.from('campaign_imports').select('*').eq('campaign_id', campaignId)
        .order('created_at', { ascending: true });
    assertOk(error);
    return ((data ?? []) as Row[]).map((row) => ({
        id: text(row.id),
        fileName: text(row.file_name),
        totalRows: num(row.total_rows),
        validRows: num(row.valid_rows),
        invalidRows: num(row.invalid_rows),
        duplicateRows: num(row.duplicate_rows),
        excludedRows: num(row.excluded_rows),
        createdAt: text(row.created_at),
    }));
};

export const fetchCampaignSuppressions = async (organizationId: string): Promise<CampaignSuppression[]> => {
    const rows = await readAllPages<Row>((from, to) => supabase.from('campaign_suppressions').select('phone_e164, email, reason, created_at')
        .eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to));
    return rows.map((row) => ({
        phoneE164: nullableText(row.phone_e164),
        email: nullableText(row.email),
        reason: text(row.reason),
        createdAt: text(row.created_at),
    }));
};

const filtersPayload = (filters: CampaignAudienceFilters) => ({
    channels: filters.channels,
    includeLabels: filters.includeLabels,
    excludeLabels: filters.excludeLabels,
    lastIncomingFrom: filters.lastIncomingFrom,
    lastIncomingTo: filters.lastIncomingTo,
    excludeConversationIds: filters.excludeConversationIds ?? [],
});

export interface AudienceCandidate {
    conversationId: number;
    contactId: number | null;
    channel: CampaignChannelKind;
    name: string;
    phoneE164: string | null;
    labels: string[];
    lastIncomingAt: string;
    windowExpiresAt: string | null;
}

export const AUDIENCE_PAGE_SIZE = 50;

/**
 * Lista de candidatos para revisar y quitar a mano. Se pide SIN las exclusiones
 * manuales, para que el excluido siga visible (desmarcado) y se pueda volver a incluir.
 */
export const fetchAudienceCandidates = async (input: {
    organizationId: string;
    mode: 'open' | 'closed';
    filters: CampaignAudienceFilters;
    search: string;
    page: number;
}): Promise<{ rows: AudienceCandidate[]; total: number }> => {
    let query = supabase.rpc(
        'campaign_conversation_candidates',
        {
            p_organization_id: input.organizationId,
            p_mode: input.mode,
            p_filters: { ...filtersPayload(input.filters), excludeConversationIds: [] },
        },
        { count: 'exact' },
    );
    // Solo letras, números, espacios y «+»: el texto va dentro de un filtro de PostgREST.
    const search = input.search.replace(/[^\p{L}\p{N}\s+]/gu, '').trim();
    if (search) query = query.or(`contact_name.ilike.*${search}*,phone_e164.ilike.*${search}*`);
    const from = input.page * AUDIENCE_PAGE_SIZE; // orden total: sin él, dos páginas podían repetir o saltarse a alguien
    const { data, error, count } = await query.order('last_incoming_at', { ascending: false }).order('chatwoot_conversation_id', { ascending: false }).range(from, from + AUDIENCE_PAGE_SIZE - 1);
    assertOk(error);
    return {
        total: count ?? 0,
        rows: ((data ?? []) as Row[]).map((row) => ({
            conversationId: num(row.chatwoot_conversation_id),
            contactId: nullableNum(row.chatwoot_contact_id),
            channel: text(row.channel) as CampaignChannelKind,
            name: text(row.contact_name),
            phoneE164: nullableText(row.phone_e164),
            labels: Array.isArray(row.labels) ? row.labels.map(text) : [],
            lastIncomingAt: text(row.last_incoming_at),
            windowExpiresAt: nullableText(row.window_expires_at),
        })),
    };
};

export const fetchWindowAudience = async (
    organizationId: string,
    filters: CampaignAudienceFilters,
    limit = 100,
): Promise<WindowAudienceSnapshot> => {
    const { data, error } = await supabase.rpc('campaign_window_audience', {
        p_organization_id: organizationId,
        p_filters: filtersPayload(filters),
        p_limit: limit,
        p_offset: 0,
    });
    assertOk(error);
    const payload = record(data);
    return {
        generatedAt: text(payload.generatedAt),
        total: num(payload.total),
        expiring1h: num(payload.expiring1h),
        expiring6h: num(payload.expiring6h),
        byChannel: (Array.isArray(payload.byChannel) ? payload.byChannel : []).map((entry) => {
            const item = record(entry);
            return {
                channel: text(item.channel) as CampaignChannelKind,
                total: num(item.total),
                expiring1h: num(item.expiring1h),
                expiring6h: num(item.expiring6h),
            };
        }),
        rows: (Array.isArray(payload.rows) ? payload.rows : []).map((entry) => {
            const item = record(entry);
            return {
                conversationId: num(item.conversationId),
                channel: text(item.channel) as CampaignChannelKind,
                name: text(item.name),
                labels: Array.isArray(item.labels) ? item.labels.map(text) : [],
                lastIncomingAt: text(item.lastIncomingAt),
                windowExpiresAt: nullableText(item.windowExpiresAt),
            };
        }),
    };
};

/** Cuántos leads cumplen los filtros ahora (vista previa antes de lanzar). */
export const countConversationAudience = async (
    organizationId: string,
    mode: 'open' | 'closed',
    filters: CampaignAudienceFilters,
): Promise<number> => {
    const { count, error } = await supabase.rpc(
        'campaign_conversation_candidates',
        { p_organization_id: organizationId, p_mode: mode, p_filters: filtersPayload(filters) },
        { count: 'exact', head: true },
    );
    assertOk(error);
    return count ?? 0;
};

// ---------------------------------------------------------------------------
// Costos de WhatsApp (docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md)
// ---------------------------------------------------------------------------

export interface PricingCategoryPrice {
    priceId: string;
    priceUsd: number;
    effectiveFrom: string;
    source: 'seed' | 'manual' | 'meta_csv';
    reason: string;
    createdByEmail: string;
}

export interface PricingCountry {
    countryCode: string;
    name: string;
    metaMarket: string;
    callingPrefixes: string[];
    prices: Partial<Record<PricingCategory, PricingCategoryPrice>>;
    /** La modificación más reciente entre sus categorías. */
    lastUpdatedAt: string | null;
}

export interface PriceHistoryEntry extends PricingCategoryPrice {
    category: PricingCategory;
    supersededAt: string | null;
}

const mapPrice = (row: Row): PricingCategoryPrice => ({
    priceId: text(row.id),
    priceUsd: num(row.price_usd),
    effectiveFrom: text(row.effective_from),
    source: (['seed', 'manual', 'meta_csv'].includes(text(row.source)) ? text(row.source) : 'manual') as PricingCategoryPrice['source'],
    reason: text(row.reason),
    createdByEmail: text(row.created_by_email),
});

/** Tabla completa de tarifas vigentes (≈230 países × 4 categorías, ~920 filas: cerca del tope de 1000 por petición). */
export const fetchPricingTable = async (): Promise<PricingCountry[]> => {
    const [countryRows, priceRows] = await Promise.all([
        readAllPages<Row>((from, to) => supabase.from('whatsapp_pricing_countries').select('*').eq('is_active', true).order('name_es').order('country_code').range(from, to)),
        readAllPages<Row>((from, to) => supabase.from('whatsapp_message_prices').select('*').is('superseded_at', null).order('country_code').order('category').order('id').range(from, to)),
    ]);
    const pricesByCountry = new Map<string, Partial<Record<PricingCategory, PricingCategoryPrice>>>();
    for (const row of priceRows) {
        if (!isPricingCategory(row.category)) continue;
        const code = text(row.country_code);
        const entry = pricesByCountry.get(code) ?? {};
        entry[row.category] = mapPrice(row);
        pricesByCountry.set(code, entry);
    }
    return countryRows.map((row) => {
        const code = text(row.country_code);
        const prices = pricesByCountry.get(code) ?? {};
        const dates = Object.values(prices)
            .map((price) => price?.effectiveFrom ?? '')
            .filter(Boolean)
            .sort();
        const lastUpdatedAt = dates.length ? dates[dates.length - 1] : null;
        return {
            countryCode: code,
            name: text(row.name_es),
            metaMarket: text(row.meta_market),
            callingPrefixes: Array.isArray(row.calling_prefixes) ? row.calling_prefixes.map(text) : [],
            prices,
            lastUpdatedAt,
        };
    });
};

export const fetchPriceHistory = async (countryCode: string): Promise<PriceHistoryEntry[]> => {
    const { data, error } = await supabase.from('whatsapp_message_prices').select('*')
        .eq('country_code', countryCode)
        .order('effective_from', { ascending: false })
        .limit(200);
    assertOk(error);
    return ((data ?? []) as Row[])
        .filter((row) => isPricingCategory(row.category))
        .map((row) => ({
            ...mapPrice(row),
            category: row.category as PricingCategory,
            supersededAt: nullableText(row.superseded_at),
        }));
};

/** País por defecto de la vista de costos: el fiscal del negocio, o el de su número de WhatsApp. */
export const fetchBusinessPricingCountry = async (organizationId: string): Promise<string | null> => {
    const { data, error } = await supabase.rpc('campaign_business_pricing_country', { p_organization_id: organizationId });
    assertOk(error);
    return nullableText(data);
};

export interface CostByCountry {
    countryCode: string;
    countryName: string;
    messages: number;
    usd: number;
    unitPriceUsd: number | null;
}

export interface CampaignCostEstimate {
    category: PricingCategory | null;
    messages: number;
    billableMessages: number;
    totalUsd: number;
    byCountry: CostByCountry[];
}

const mapCostByCountry = (entry: unknown): CostByCountry => {
    const item = record(entry);
    return {
        countryCode: text(item.countryCode),
        countryName: text(item.countryName) || text(item.countryCode),
        messages: num(item.messages),
        usd: num(item.totalUsd ?? item.usd),
        unitPriceUsd: nullableNum(item.unitPriceUsd),
    };
};

export const fetchCampaignCostEstimate = async (input: {
    organizationId: string;
    kind: CampaignKind;
    templateId: string | null;
    campaignId: string | null;
    filters: CampaignAudienceFilters;
}): Promise<CampaignCostEstimate> => {
    const { data, error } = await supabase.rpc('campaign_cost_estimate', {
        p_organization_id: input.organizationId,
        p_kind: input.kind,
        p_template_id: input.templateId,
        p_campaign_id: input.campaignId,
        p_filters: filtersPayload(input.filters),
    });
    assertOk(error);
    const payload = record(data);
    return {
        category: isPricingCategory(payload.category) ? payload.category : null,
        messages: num(payload.messages),
        billableMessages: num(payload.billableMessages),
        totalUsd: num(payload.totalUsd),
        byCountry: (Array.isArray(payload.byCountry) ? payload.byCountry : []).map(mapCostByCountry),
    };
};

export interface CostSummaryFilters {
    countryCodes: string[];
    categories: PricingCategory[];
    kinds: CampaignKind[];
    campaignIds: string[];
}

export const EMPTY_COST_FILTERS: CostSummaryFilters = { countryCodes: [], categories: [], kinds: [], campaignIds: [] };

export interface CampaignCostRow {
    campaignId: string;
    name: string;
    kind: CampaignKind;
    status: CampaignStatus;
    deletedAt: string | null;
    category: PricingCategory | null;
    sentMessages: number;
    billableMessages: number;
    spentUsd: number;
    pendingMessages: number;
    pendingUsd: number;
}

export interface CampaignCostSummary {
    spentUsd: number;
    billableMessages: number;
    sentMessages: number;
    pendingUsd: number;
    pendingMessages: number;
    monthly: Array<{ month: string; category: PricingCategory; usd: number; messages: number }>;
    byCategory: Array<{ category: PricingCategory; usd: number; messages: number }>;
    byCountry: CostByCountry[];
    byCampaign: CampaignCostRow[];
}

export const EMPTY_COST_SUMMARY: CampaignCostSummary = {
    spentUsd: 0, billableMessages: 0, sentMessages: 0, pendingUsd: 0, pendingMessages: 0,
    monthly: [], byCategory: [], byCountry: [], byCampaign: [],
};

export const fetchCampaignCostSummary = async (input: {
    organizationId: string;
    from: Date | null;
    to: Date | null;
    filters: CostSummaryFilters;
}): Promise<CampaignCostSummary> => {
    const { data, error } = await supabase.rpc('campaign_cost_summary', {
        p_organization_id: input.organizationId,
        p_from: input.from ? input.from.toISOString() : null,
        p_to: input.to ? input.to.toISOString() : null,
        p_filters: { ...input.filters },
    });
    assertOk(error);
    const payload = record(data);
    const list = (value: unknown) => (Array.isArray(value) ? value : []);
    return {
        spentUsd: num(payload.spentUsd),
        billableMessages: num(payload.billableMessages),
        sentMessages: num(payload.sentMessages),
        pendingUsd: num(payload.pendingUsd),
        pendingMessages: num(payload.pendingMessages),
        monthly: list(payload.monthly).map(record)
            .filter((item) => isPricingCategory(item.category))
            .map((item) => ({ month: text(item.month), category: item.category as PricingCategory, usd: num(item.usd), messages: num(item.messages) })),
        byCategory: list(payload.byCategory).map(record)
            .filter((item) => isPricingCategory(item.category))
            .map((item) => ({ category: item.category as PricingCategory, usd: num(item.usd), messages: num(item.messages) })),
        byCountry: list(payload.byCountry).map(mapCostByCountry),
        // Las campañas por correo no tienen costo por mensaje: no van en la tabla de gasto.
        byCampaign: list(payload.byCampaign).map(record).filter((item) => text(item.kind) !== 'email').map((item) => ({
            campaignId: text(item.campaignId),
            name: text(item.name),
            kind: asCampaignKind(item.kind),
            status: (text(item.status) || 'draft') as CampaignStatus,
            deletedAt: nullableText(item.deletedAt),
            category: isPricingCategory(item.category) ? item.category : null,
            sentMessages: num(item.sentMessages),
            billableMessages: num(item.billableMessages),
            spentUsd: num(item.spentUsd),
            pendingMessages: num(item.pendingMessages),
            pendingUsd: num(item.pendingUsd),
        })),
    };
};

export interface VariableCoverage {
    total: number;
    /** Cuántos destinatarios no tienen el dato (antes del respaldo), por variable. */
    missing: Record<string, number>;
}

/** ¿A cuántos les falta cada dato? (public.campaign_variable_coverage) */
export const fetchVariableCoverage = async (input: {
    organizationId: string;
    kind: CampaignKind;
    campaignId: string | null;
    filters: CampaignAudienceFilters;
    mapping: CampaignVariableMapping;
    keys: string[];
}): Promise<VariableCoverage> => {
    const { data, error } = await supabase.rpc('campaign_variable_coverage', {
        p_organization_id: input.organizationId,
        p_kind: input.kind,
        p_campaign_id: input.campaignId,
        p_filters: filtersPayload(input.filters),
        p_mapping: input.mapping,
        p_keys: input.keys,
    });
    assertOk(error);
    const payload = record(data);
    return {
        total: num(payload.total),
        missing: Object.fromEntries(Object.entries(record(payload.keys)).map(([key, value]) => [key, num(value)])),
    };
};

export const fetchLabelCatalog = async (): Promise<string[]> => {
    const { data, error } = await supabase.schema('cw').from(CW_DATA_PLANE.labels).select('title').order('title');
    assertOk(error);
    return Array.from(new Set(((data ?? []) as Row[]).map((row) => text(row.title).trim()).filter(Boolean)));
};

// ---------------------------------------------------------------------------
// Escrituras (campaigns-api)
// ---------------------------------------------------------------------------

type ApiResult = Row & { ok?: boolean; error?: string };

const callApi = async <T extends ApiResult>(action: string, payload: Row = {}): Promise<T> => {
    const result = await invokeAuthenticatedFunction<T>(FUNCTION_NAME, { action, ...payload });
    if (!result?.ok) throw new Error(text(result?.error) || 'No se pudo completar la acción.');
    return result;
};

export const fetchCampaignLimits = async (): Promise<CampaignLimits> => {
    const result = await callApi<ApiResult & { limits: CampaignLimits }>('get_limits');
    return result.limits;
};

export const saveWhatsappCloudAccount = (input: { phoneNumberId: string; wabaId: string; accessToken: string }) =>
    callApi('save_whatsapp_config', input);

export const testWhatsappCloudAccount = () =>
    callApi<ApiResult & { status: WhatsappCloudAccount['status']; error: string | null }>('test_whatsapp_config');

export const syncWhatsappTemplates = () =>
    callApi<ApiResult & { created: number; updated: number; removed: number }>('sync_templates');

export const createWhatsappTemplate = (draft: WhatsappTemplateDraft) => callApi('create_template', { draft });

export const updateWhatsappTemplate = (templateId: string, draft: WhatsappTemplateDraft) =>
    callApi('update_template', { templateId, draft });

export const deleteWhatsappTemplate = (templateId: string) => callApi('delete_template', { templateId });

export const refreshWhatsappTemplate = (templateId?: string) =>
    callApi('refresh_template_status', templateId ? { templateId } : {});

export interface CampaignInput {
    name: string;
    kind: CampaignKind;
    audienceSource: CampaignAudienceSource;
    messageText: string;
    templateId: string | null;
    variableMapping: CampaignVariableMapping;
    audienceFilters: CampaignAudienceFilters;
    batchSize: number;
    batchIntervalMinutes: number;
    scheduledAt: string | null;
    /** Solo campañas por correo. */
    emailTemplateId?: string | null;
    senderName?: string;
    replyTo?: string;
    /** Campaña de asesor. `null` la deja normal; omitido no cambia lo guardado. */
    advisorUserId?: string | null;
}

const campaignPayload = (input: CampaignInput): Row => ({
    ...input,
    audienceFilters: filtersPayload(input.audienceFilters),
});

export const createCampaign = async (input: CampaignInput): Promise<Campaign> => {
    const result = await callApi<ApiResult & { campaign: Row }>('create_campaign', campaignPayload(input));
    return mapCampaign(result.campaign);
};

export const updateCampaign = async (campaignId: string, input: CampaignInput): Promise<Campaign> => {
    const result = await callApi<ApiResult & { campaign: Row }>('update_campaign', { campaignId, ...campaignPayload(input) });
    return mapCampaign(result.campaign);
};

export interface ImportChunkResult {
    importId: string;
    inserted: number;
    invalid: number;
    duplicates: number;
    excluded: number;
    truncated: number;
}

export interface ImportChunkPayload {
    campaignId: string;
    importId: string | null;
    fileName: string;
    columns: string[];
    phoneColumn: string;
    nameColumn: string;
    defaultCallingCode: string;
    rows: Array<{ phone: string; name: string; data: Record<string, string> }>;
}

/** Lista de Excel de una campaña por correo: exige declarar el consentimiento en la primera tanda. */
export interface EmailImportChunkPayload {
    campaignId: string;
    importId: string | null;
    fileName: string;
    columns: string[];
    emailColumn: string;
    nameColumn: string;
    consentAttested: boolean;
    rows: Array<{ email: string; name: string; data: Record<string, string> }>;
}

export const addEmailCampaignImportRows = (payload: EmailImportChunkPayload) =>
    callApi<ApiResult & ImportChunkResult>('add_import_rows', { ...payload });

export const addCampaignImportRows = (payload: ImportChunkPayload) =>
    callApi<ApiResult & ImportChunkResult>('add_import_rows', { ...payload });

export const clearCampaignImport = (campaignId: string) => callApi('clear_import', { campaignId });

export type CampaignLifecycleAction = 'launch' | 'pause' | 'resume' | 'cancel' | 'delete';

export const runCampaignAction = (campaignId: string, action: CampaignLifecycleAction) =>
    callApi<ApiResult & { campaign: Row; recipients?: number }>(`${action}_campaign`, { campaignId });

export const addCampaignSuppression = (phone: string, reason: string) => callApi('add_suppression', { phone, reason });

export const removeCampaignSuppression = (phone: string) => callApi('remove_suppression', { phone });

export const addEmailSuppression = (email: string, reason: string) => callApi('add_suppression', { email, reason });

export const removeEmailSuppression = (email: string) => callApi('remove_suppression', { email });

// ---------------------------------------------------------------------------
// Campañas por correo (docs/campaigns/CAMPANAS_POR_CORREO.md)
// ---------------------------------------------------------------------------

export interface EmailTemplate {
    id: string;
    name: string;
    subject: string;
    preheader: string;
    draft: EmailTemplateDraft;
    variables: string[];
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
}

const mapEmailTemplate = (row: Row): EmailTemplate => ({
    id: text(row.id),
    name: text(row.name),
    subject: text(row.subject),
    preheader: text(row.preheader),
    draft: normalizeEmailTemplateDraft({
        name: row.name,
        subject: row.subject,
        preheader: row.preheader,
        design: row.design,
        blocks: row.blocks,
    }),
    variables: Array.isArray(row.variables) ? row.variables.map(text) : [],
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
    deletedAt: nullableText(row.deleted_at),
});

export const fetchEmailTemplates = async (organizationId: string): Promise<EmailTemplate[]> => {
    const { data, error } = await supabase.from('email_templates').select('*')
        .eq('organization_id', organizationId).is('deleted_at', null)
        .order('updated_at', { ascending: false });
    assertOk(error);
    return ((data ?? []) as Row[]).map(mapEmailTemplate);
};

/** Requisitos y cupo del buzón (public.email_campaign_readiness, la misma fuente que usa el envío). */
export const fetchEmailCampaignReadiness = async (organizationId: string): Promise<EmailCampaignReadiness> => {
    const { data, error } = await supabase.rpc('email_campaign_readiness', { p_organization_id: organizationId });
    assertOk(error);
    return parseEmailCampaignReadiness(data);
};

export interface EmailAudienceStats {
    matching: number;
    withEmail: number;
    distinctEmails: number;
    suppressed: number;
    eligible: number;
}

export const fetchEmailAudienceStats = async (organizationId: string, filters: CampaignAudienceFilters): Promise<EmailAudienceStats> => {
    const { data, error } = await supabase.rpc('campaign_email_audience_stats', {
        p_organization_id: organizationId,
        p_filters: filtersPayload(filters),
    });
    assertOk(error);
    const payload = record(data);
    return {
        matching: num(payload.matching),
        withEmail: num(payload.withEmail),
        distinctEmails: num(payload.distinctEmails),
        suppressed: num(payload.suppressed),
        eligible: num(payload.eligible),
    };
};

export interface EmailAudienceCandidate {
    conversationId: number;
    channel: CampaignChannelKind;
    name: string;
    email: string;
    labels: string[];
    lastIncomingAt: string;
}

/** Candidatos con correo para revisar y quitar a mano (sin las exclusiones manuales, para poder volver a incluirlos). */
export const fetchEmailAudienceCandidates = async (input: {
    organizationId: string;
    filters: CampaignAudienceFilters;
    search: string;
    page: number;
}): Promise<{ rows: EmailAudienceCandidate[]; total: number }> => {
    let query = supabase.rpc(
        'campaign_email_candidates',
        { p_organization_id: input.organizationId, p_filters: { ...filtersPayload(input.filters), excludeConversationIds: [] } },
        { count: 'exact' },
    );
    // Solo letras, números, espacios, @ . y -: el texto va dentro de un filtro de PostgREST.
    const search = input.search.replace(/[^\p{L}\p{N}\s@.\-_]/gu, '').trim();
    if (search) query = query.or(`contact_name.ilike.*${search}*,email.ilike.*${search}*`);
    const from = input.page * AUDIENCE_PAGE_SIZE; // orden total: sin él, dos páginas podían repetir o saltarse a alguien
    const { data, error, count } = await query.order('last_incoming_at', { ascending: false }).order('chatwoot_conversation_id', { ascending: false }).range(from, from + AUDIENCE_PAGE_SIZE - 1);
    assertOk(error);
    return {
        total: count ?? 0,
        rows: ((data ?? []) as Row[]).map((row) => ({
            conversationId: num(row.chatwoot_conversation_id),
            channel: text(row.channel) as CampaignChannelKind,
            name: text(row.contact_name),
            email: text(row.email),
            labels: Array.isArray(row.labels) ? row.labels.map(text) : [],
            lastIncomingAt: text(row.last_incoming_at),
        })),
    };
};

/** ¿A cuántos les falta cada dato de la plantilla de correo? (public.campaign_email_variable_coverage) */
export const fetchEmailVariableCoverage = async (input: {
    organizationId: string;
    campaignId: string | null;
    filters: CampaignAudienceFilters;
    mapping: CampaignVariableMapping;
    keys: string[];
}): Promise<VariableCoverage> => {
    const { data, error } = await supabase.rpc('campaign_email_variable_coverage', {
        p_organization_id: input.organizationId,
        p_campaign_id: input.campaignId,
        p_filters: filtersPayload(input.filters),
        p_mapping: input.mapping,
        p_keys: input.keys,
    });
    assertOk(error);
    const payload = record(data);
    return {
        total: num(payload.total),
        missing: Object.fromEntries(Object.entries(record(payload.keys)).map(([key, value]) => [key, num(value)])),
    };
};

export const createEmailTemplate = async (template: EmailTemplateDraft): Promise<EmailTemplate> => {
    const result = await callApi<ApiResult & { template: Row }>('create_email_template', { template });
    return mapEmailTemplate(result.template);
};

export const updateEmailTemplate = async (templateId: string, template: EmailTemplateDraft): Promise<EmailTemplate> => {
    const result = await callApi<ApiResult & { template: Row }>('update_email_template', { templateId, template });
    return mapEmailTemplate(result.template);
};

export const duplicateEmailTemplate = (templateId: string) => callApi('duplicate_email_template', { templateId });

export const archiveEmailTemplate = (templateId: string) => callApi('archive_email_template', { templateId });

/** Sube una imagen ya comprimida en el navegador (máx. 1 MB) al bucket público de la campaña. */
export const uploadEmailAsset = async (dataBase64: string): Promise<{ url: string }> => {
    const result = await callApi<ApiResult & { url: string }>('upload_email_asset', { dataBase64 });
    return { url: text(result.url) };
};

export interface EmailTestPayload {
    templateId?: string | null;
    template?: EmailTemplateDraft;
    senderName?: string;
    replyTo?: string;
}

export const sendEmailTest = async (payload: EmailTestPayload): Promise<{ to: string }> => {
    const result = await callApi<ApiResult & { to: string }>('send_email_test', { ...payload });
    return { to: text(result.to) };
};
