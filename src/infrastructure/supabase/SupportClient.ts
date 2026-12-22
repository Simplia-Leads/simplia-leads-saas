import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import { supabase } from '@/lib/supabase';
import type {
    HelpCenterPayload,
    HelpEventName,
    HelpFaqItem,
    HelpVideo,
    MySupportTicket,
    SqlObjection,
    SupportAdminWorkspace,
    SupportWorkspaceDateRange,
    SupportAttachment,
    SupportChannel,
    SupportMetrics,
    SupportTicket,
    SupportTicketUpdate,
} from '@/domain/support/types';

const FUNCTION_NAME = 'support-api';

type Raw = Record<string, unknown>;
interface BaseResponse { ok: boolean; error?: string }

const text = (value: unknown) => String(value ?? '');
const nullableText = (value: unknown) => value === null || value === undefined || value === '' ? null : String(value);
const number = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const bool = (value: unknown) => value === true;
const record = (value: unknown): Raw => value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : {};
const rows = (value: unknown): Raw[] => Array.isArray(value) ? value.filter((item): item is Raw => Boolean(item && typeof item === 'object')) : [];
const stringArray = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : [];

const mapVideo = (rawValue: unknown): HelpVideo => {
    const raw = record(rawValue);
    return {
        id: text(raw.id),
        slug: text(raw.slug),
        title: text(raw.title),
        description: text(raw.description),
        category: text(raw.category) as HelpVideo['category'],
        priority: text(raw.priority) as HelpVideo['priority'],
        durationSeconds: raw.duration_seconds === null || raw.duration_seconds === undefined ? null : number(raw.duration_seconds),
        videoUrl: nullableText(raw.video_url),
        thumbnailUrl: nullableText(raw.thumbnail_url),
        transcript: nullableText(raw.transcript),
        audienceRoles: stringArray(raw.audience_roles) as HelpVideo['audienceRoles'],
        displayOrder: number(raw.display_order),
        isStartHere: bool(raw.is_start_here),
        status: text(raw.status) as HelpVideo['status'],
        contentVersion: number(raw.content_version, 1),
        lastReviewedAt: nullableText(raw.last_reviewed_at),
        publishedAt: nullableText(raw.published_at),
    };
};

const mapFaq = (rawValue: unknown): HelpFaqItem => {
    const raw = record(rawValue);
    return {
        id: text(raw.id),
        slug: text(raw.slug),
        category: text(raw.category) as HelpFaqItem['category'],
        question: text(raw.question),
        answer: text(raw.answer),
        relatedVideoId: nullableText(raw.related_video_id),
        audienceRoles: stringArray(raw.audience_roles) as HelpFaqItem['audienceRoles'],
        displayOrder: number(raw.display_order),
        status: text(raw.status) as HelpFaqItem['status'],
        contentVersion: number(raw.content_version, 1),
        lastReviewedAt: nullableText(raw.last_reviewed_at),
        publishedAt: nullableText(raw.published_at),
    };
};

const mapChannel = (rawValue: unknown): SupportChannel => {
    const raw = record(rawValue);
    const organization = record(raw.organizations);
    return {
        id: text(raw.id),
        organizationId: nullableText(raw.organization_id),
        organizationName: nullableText(organization.name),
        channelType: text(raw.channel_type) as SupportChannel['channelType'],
        label: text(raw.label),
        destination: text(raw.destination),
        status: text(raw.status) as SupportChannel['status'],
        assignedOwnerId: nullableText(raw.assigned_owner_id),
        notes: nullableText(raw.notes),
        createdAt: text(raw.created_at),
        updatedAt: text(raw.updated_at),
    };
};

const mapTicket = (rawValue: unknown): SupportTicket => {
    const raw = record(rawValue);
    const organization = record(raw.organizations);
    return {
        id: text(raw.id),
        ticketNumber: text(raw.ticket_number),
        organizationId: text(raw.organization_id),
        organizationName: text(organization.name) || 'Negocio sin nombre',
        requesterUserId: nullableText(raw.requester_user_id),
        contactName: nullableText(raw.contact_name),
        contactPhone: nullableText(raw.contact_phone),
        contactEmail: nullableText(raw.contact_email),
        sourceChannel: text(raw.source_channel),
        module: text(raw.module),
        category: text(raw.category) as SupportTicket['category'],
        priority: text(raw.priority) as SupportTicket['priority'],
        status: text(raw.status) as SupportTicket['status'],
        title: text(raw.title),
        description: text(raw.description),
        assignedTo: nullableText(raw.assigned_to),
        firstResponseDueAt: nullableText(raw.first_response_due_at),
        resolutionDueAt: nullableText(raw.resolution_due_at),
        firstRespondedAt: nullableText(raw.first_responded_at),
        resolutionNotes: nullableText(raw.resolution_notes),
        shouldBeFaq: bool(raw.should_be_faq),
        shouldBeVideo: bool(raw.should_be_video),
        shouldBeBug: bool(raw.should_be_bug),
        shouldBeImprovement: bool(raw.should_be_improvement),
        createdAt: text(raw.created_at),
        updatedAt: text(raw.updated_at),
        resolvedAt: nullableText(raw.resolved_at),
        closedAt: nullableText(raw.closed_at),
    };
};

const mapUpdate = (rawValue: unknown): SupportTicketUpdate => {
    const raw = record(rawValue);
    return {
        id: text(raw.id),
        ticketId: text(raw.ticket_id),
        actorUserId: nullableText(raw.actor_user_id),
        updateType: text(raw.update_type),
        body: nullableText(raw.body),
        metadata: record(raw.metadata),
        isInternal: raw.is_internal === undefined ? true : bool(raw.is_internal),
        createdAt: text(raw.created_at),
    };
};

const mapMyTicket = (rawValue: unknown): MySupportTicket => {
    const raw = record(rawValue);
    return {
        id: text(raw.id),
        ticketNumber: text(raw.ticket_number),
        organizationId: text(raw.organization_id),
        requesterUserId: nullableText(raw.requester_user_id),
        contactName: nullableText(raw.contact_name),
        contactEmail: nullableText(raw.contact_email),
        sourceChannel: text(raw.source_channel),
        module: text(raw.module),
        category: text(raw.category) as MySupportTicket['category'],
        priority: text(raw.priority) as MySupportTicket['priority'],
        status: text(raw.status) as MySupportTicket['status'],
        title: text(raw.title),
        description: text(raw.description),
        firstResponseDueAt: nullableText(raw.first_response_due_at),
        resolutionDueAt: nullableText(raw.resolution_due_at),
        firstRespondedAt: nullableText(raw.first_responded_at),
        reopenedCount: number(raw.reopened_count),
        createdAt: text(raw.created_at),
        updatedAt: text(raw.updated_at),
        resolvedAt: nullableText(raw.resolved_at),
        closedAt: nullableText(raw.closed_at),
        closureReason: nullableText(raw.closure_reason),
    };
};

const mapAttachment = (rawValue: unknown): SupportAttachment => {
    const raw = record(rawValue);
    return {
        id: text(raw.id),
        ticketId: text(raw.ticket_id),
        updateId: nullableText(raw.update_id),
        storagePath: text(raw.storage_path),
        fileName: text(raw.file_name),
        contentType: text(raw.content_type),
        sizeBytes: number(raw.size_bytes),
        createdAt: text(raw.created_at),
    };
};

const mapMetrics = (rawValue: unknown): SupportMetrics => {
    const raw = record(rawValue);
    return {
        openTickets: number(raw.open_tickets),
        overdueTickets: number(raw.overdue_tickets),
        criticalTickets: number(raw.critical_tickets),
        resolvedTickets: number(raw.resolved_tickets),
        averageFirstResponseHours: raw.average_first_response_hours === null ? null : number(raw.average_first_response_hours),
        averageResolutionHours: raw.average_resolution_hours === null ? null : number(raw.average_resolution_hours),
        helpEventsLast30Days: record(raw.help_events_last_30_days) as SupportMetrics['helpEventsLast30Days'],
    };
};

const invoke = async <T extends BaseResponse>(body: Record<string, unknown>): Promise<T> => {
    const result = await invokeAuthenticatedFunction<T>(FUNCTION_NAME, body);
    if (!result.ok) throw new Error(result.error || 'No se pudo completar la operación de soporte.');
    return result;
};

export const supportClient = {
    async getHelpCenter(): Promise<HelpCenterPayload> {
        const result = await invoke<BaseResponse & Raw>({ action: 'get_help_center' });
        const channel = record(result.channel);
        return {
            enabled: bool(result.enabled),
            faqsEnabled: bool(result.faqs_enabled),
            videosEnabled: bool(result.videos_enabled),
            minimumPublishedVideos: number(result.minimum_published_videos, 12),
            organizationName: text(result.organization_name),
            videos: rows(result.videos).map(mapVideo),
            faqs: rows(result.faqs).map(mapFaq),
            channel: {
                whatsapp: channel.whatsapp ? mapChannel(channel.whatsapp) : null,
                email: channel.email ? mapChannel(channel.email) : null,
            },
        };
    },

    async recordHelpEvent(eventName: HelpEventName, metadata: Record<string, string> = {}): Promise<void> {
        await invoke({ action: 'record_help_event', eventName, metadata });
    },

    async submitSupportRequest(input: {
        module: string;
        urgency: string;
        problem: string;
        category?: string;
        initialAttachmentCount?: number;
    }): Promise<{ ticketId: string; ticketNumber: string; emailSent: boolean }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'submit_support_request', ...input });
        return {
            ticketId: text(result.ticket_id),
            ticketNumber: text(result.ticket_number),
            emailSent: bool(result.email_sent),
        };
    },

    async listMyTickets(status?: string): Promise<MySupportTicket[]> {
        const result = await invoke<BaseResponse & Raw>({ action: 'list_my_tickets', status });
        return rows(result.tickets).map(mapMyTicket);
    },

    async getMyTicket(ticketId: string): Promise<{
        ticket: MySupportTicket;
        updates: SupportTicketUpdate[];
        attachments: SupportAttachment[];
    }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'get_my_ticket', ticketId });
        return {
            ticket: mapMyTicket(result.ticket),
            updates: rows(result.updates).map(mapUpdate),
            attachments: rows(result.attachments).map(mapAttachment),
        };
    },

    async replyToTicket(ticketId: string, message: string): Promise<{ status: string; updateId: string }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'reply_to_ticket', ticketId, message });
        return { status: text(result.status), updateId: text(record(result.update).id) };
    },

    /** `updateId` cuelga el archivo del mensaje indicado; sin él queda como adjunto suelto del ticket. */
    async uploadMyAttachment(ticketId: string, file: File, updateId?: string): Promise<void> {
        const upload = await invoke<BaseResponse & { storagePath: string; token: string }>({
            action: 'create_my_ticket_attachment_upload',
            ticketId,
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
        });
        const { error } = await supabase.storage.from('support-attachments').uploadToSignedUrl(upload.storagePath, upload.token, file, {
            contentType: file.type,
        });
        if (error) throw new Error(error.message);
        await invoke({
            action: 'register_my_ticket_attachment',
            ticketId,
            updateId,
            storagePath: upload.storagePath,
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
        });
    },

    async openMyAttachment(attachmentId: string): Promise<string> {
        const result = await invoke<BaseResponse & { url: string }>({ action: 'get_my_attachment_url', attachmentId });
        return result.url;
    },

    async getAdminWorkspace(range: SupportWorkspaceDateRange = {}): Promise<SupportAdminWorkspace> {
        const result = await invoke<BaseResponse & Raw>({ action: 'admin_get_support_workspace', ...range });
        const settings = record(result.settings);
        return {
            settings: {
                faqsEnabled: bool(settings.faqs_enabled),
                videosEnabled: bool(settings.videos_enabled),
                minimumPublishedVideos: number(settings.minimum_published_videos, 12),
                supportEmail: nullableText(settings.support_email),
            },
            videos: rows(result.videos).map(mapVideo),
            faqs: rows(result.faqs).map(mapFaq),
            tickets: rows(result.tickets).map(mapTicket),
            channels: rows(result.channels).map(mapChannel),
            updates: rows(result.updates).map(mapUpdate),
            attachments: rows(result.attachments).map(mapAttachment),
            organizations: rows(result.organizations).map((item) => ({ id: text(item.id), name: text(item.name) })),
            staff: rows(result.staff).map((item) => ({
                id: text(item.id),
                email: text(item.email),
                displayName: nullableText(item.display_name),
            })),
            metrics: mapMetrics(result.metrics),
        };
    },

    updateSettings(input: { faqsEnabled: boolean; videosEnabled: boolean; minimumPublishedVideos: number; supportEmail: string | null }) {
        return invoke({ action: 'admin_update_help_settings', ...input });
    },

    saveVideo(input: Partial<HelpVideo> & Pick<HelpVideo, 'slug' | 'title' | 'category' | 'status'>) {
        return invoke({ action: 'admin_save_help_video', ...input });
    },

    saveFaq(input: Partial<HelpFaqItem> & Pick<HelpFaqItem, 'slug' | 'question' | 'answer' | 'category' | 'status'>) {
        return invoke({ action: 'admin_save_help_faq', ...input });
    },

    saveChannel(input: Partial<SupportChannel> & Pick<SupportChannel, 'channelType' | 'label' | 'destination' | 'status'>) {
        return invoke({ action: 'admin_save_support_channel', ...input });
    },

    async createTicket(input: Record<string, unknown>): Promise<{ id: string }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'admin_create_support_ticket', ...input });
        return { id: text(record(result.item).id) };
    },

    /** Devuelve el id del mensaje creado (nota de resolución) para poder adjuntarle archivos. */
    async updateTicket(ticketId: string, input: Record<string, unknown>): Promise<{ updateId: string }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'admin_update_support_ticket', ticketId, ...input });
        return { updateId: text(record(result.item).update_id) };
    },

    addTicketNote(ticketId: string, note: string) {
        return invoke({ action: 'admin_add_ticket_note', ticketId, note });
    },

    async adminReplyToTicket(ticketId: string, message: string, waitForCustomer = true): Promise<{ emailSent: boolean; updateId: string }> {
        const result = await invoke<BaseResponse & Raw>({ action: 'admin_reply_ticket', ticketId, message, waitForCustomer });
        return { emailSent: bool(result.emailSent), updateId: text(record(result.update).id) };
    },

    /** `updateId` cuelga el archivo del mensaje indicado; sin él queda como adjunto suelto del ticket. */
    async uploadAttachment(ticketId: string, file: File, updateId?: string): Promise<void> {
        const upload = await invoke<BaseResponse & { storagePath: string; token: string }>({
            action: 'admin_create_attachment_upload',
            ticketId,
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
        });
        const { error } = await supabase.storage.from('support-attachments').uploadToSignedUrl(upload.storagePath, upload.token, file, {
            contentType: file.type,
        });
        if (error) throw new Error(error.message);
        await invoke({
            action: 'admin_register_ticket_attachment',
            ticketId,
            updateId,
            storagePath: upload.storagePath,
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
        });
    },

    async openAttachment(attachmentId: string): Promise<string> {
        const result = await invoke<BaseResponse & { url: string }>({ action: 'admin_get_attachment_url', attachmentId });
        return result.url;
    },

    /** Objeciones de SQL sin responder (SL-LEGAL-002 §9). Se leen aparte del workspace: cambian por su cuenta. */
    async listSqlObjections(): Promise<SqlObjection[]> {
        const result = await invoke<BaseResponse & { items: unknown }>({ action: 'admin_list_sql_objections' });
        const items: unknown[] = Array.isArray(result.items) ? result.items : [];
        return items.map((item) => {
            const row = record(item);
            return {
                id: text(row.id),
                organizationId: text(row.organization_id),
                organizationName: text(row.organization_name) || 'Negocio sin nombre',
                qualifiedLeadId: number(row.qualified_lead_id, 0),
                conversationId: number(row.chatwoot_conversation_id, 0),
                leadName: nullableText(row.lead_name),
                qualifiedAt: text(row.qualified_at),
                ruleSource: text(row.rule_source),
                reason: text(row.reason),
                createdAt: text(row.created_at),
                ticketNumber: nullableText(row.ticket_number),
            };
        });
    },

    /** Aceptar quita el SQL del cobro; no aceptar solo guarda el motivo. En los dos casos se cierra. */
    async resolveSqlObjection(objectionId: string, accept: boolean, note: string): Promise<void> {
        await invoke<BaseResponse>({ action: 'admin_resolve_sql_objection', objectionId, accept, note });
    },
};
