import type { UserRole } from '@/context/authContextValue';

export type HelpCategory = 'start' | 'onboarding' | 'integrations' | 'dashboard' | 'zero_data' | 'sql' | 'billing' | 'team' | 'settings' | 'support' | 'campaigns';
export type HelpContentStatus = 'draft' | 'published' | 'future' | 'archived';
export type HelpPriority = 'critical' | 'high' | 'medium' | 'low';
export type HelpEventName = 'help_center_viewed' | 'tutorial_video_clicked' | 'faq_category_opened' | 'faq_item_opened' | 'support_contact_clicked';

export interface HelpVideo {
    id: string;
    slug: string;
    title: string;
    description: string;
    category: HelpCategory;
    priority: HelpPriority;
    durationSeconds: number | null;
    videoUrl: string | null;
    thumbnailUrl: string | null;
    transcript: string | null;
    audienceRoles: UserRole[];
    displayOrder: number;
    isStartHere: boolean;
    status: HelpContentStatus;
    contentVersion: number;
    lastReviewedAt: string | null;
    publishedAt: string | null;
}

export interface HelpFaqItem {
    id: string;
    slug: string;
    category: HelpCategory;
    question: string;
    answer: string;
    relatedVideoId: string | null;
    audienceRoles: UserRole[];
    displayOrder: number;
    status: HelpContentStatus;
    contentVersion: number;
    lastReviewedAt: string | null;
    publishedAt: string | null;
}

export interface HelpCenterPayload {
    /** @deprecated usar faqsEnabled/videosEnabled — se conserva por compatibilidad. */
    enabled: boolean;
    faqsEnabled: boolean;
    videosEnabled: boolean;
    minimumPublishedVideos: number;
    organizationName: string;
    videos: HelpVideo[];
    faqs: HelpFaqItem[];
    channel: SupportChannelResolution;
}

export type SupportChannelType = 'whatsapp_group' | 'whatsapp_general' | 'email';
export type SupportChannelStatus = 'active' | 'migrated' | 'archived';

export interface SupportChannel {
    id: string;
    organizationId: string | null;
    organizationName: string | null;
    channelType: SupportChannelType;
    label: string;
    destination: string;
    status: SupportChannelStatus;
    assignedOwnerId: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface SupportChannelResolution {
    whatsapp: SupportChannel | null;
    email: SupportChannel | null;
}

export type SupportTicketPriority = 'p0' | 'p1' | 'p2' | 'p3';
export type SupportTicketStatus = 'new' | 'in_review' | 'waiting_customer' | 'escalated_technical' | 'escalated_commercial' | 'resolved' | 'closed';
export type SupportTicketCategory = 'platform_usage' | 'data_metrics' | 'reports' | 'conversations' | 'followup' | 'billing' | 'payments' | 'plan_change' | 'cancellation' | 'technical_error' | 'configuration' | 'feature_request';

export interface SupportTicket {
    id: string;
    ticketNumber: string;
    organizationId: string;
    organizationName: string;
    requesterUserId: string | null;
    contactName: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    sourceChannel: string;
    module: string;
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    status: SupportTicketStatus;
    title: string;
    description: string;
    assignedTo: string | null;
    firstResponseDueAt: string | null;
    resolutionDueAt: string | null;
    firstRespondedAt: string | null;
    resolutionNotes: string | null;
    shouldBeFaq: boolean;
    shouldBeVideo: boolean;
    shouldBeBug: boolean;
    shouldBeImprovement: boolean;
    createdAt: string;
    updatedAt: string;
    resolvedAt: string | null;
    closedAt: string | null;
}

export interface SupportTicketUpdate {
    id: string;
    ticketId: string;
    actorUserId: string | null;
    updateType: string;
    body: string | null;
    metadata: Record<string, unknown>;
    isInternal: boolean;
    createdAt: string;
}

/**
 * Lo que ve el negocio de su propio ticket — subconjunto de SupportTicket sin
 * `assignedTo`, `resolutionNotes` ni los `should_be_*` de triage interno
 * (esos campos ni siquiera viaja desde support-api para las acciones de
 * cliente, ver `toCustomerTicket` en el edge function).
 */
export interface MySupportTicket {
    id: string;
    ticketNumber: string;
    organizationId: string;
    requesterUserId: string | null;
    contactName: string | null;
    contactEmail: string | null;
    sourceChannel: string;
    module: string;
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    status: SupportTicketStatus;
    title: string;
    description: string;
    firstResponseDueAt: string | null;
    resolutionDueAt: string | null;
    firstRespondedAt: string | null;
    reopenedCount: number;
    createdAt: string;
    updatedAt: string;
    resolvedAt: string | null;
    closedAt: string | null;
    closureReason: string | null;
}

export interface SupportAttachment {
    id: string;
    ticketId: string;
    /** Mensaje de la conversación que acompaña; null = adjunto de la solicitud original. */
    updateId: string | null;
    storagePath: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    createdAt: string;
}

export interface SupportMetrics {
    openTickets: number;
    overdueTickets: number;
    criticalTickets: number;
    resolvedTickets: number;
    averageFirstResponseHours: number | null;
    averageResolutionHours: number | null;
    helpEventsLast30Days: Record<HelpEventName, number>;
}

export interface HelpCenterSettings {
    faqsEnabled: boolean;
    videosEnabled: boolean;
    minimumPublishedVideos: number;
    supportEmail: string | null;
}

export interface SupportOrganizationOption {
    id: string;
    name: string;
}

export interface SupportStaffOption {
    id: string;
    email: string;
    displayName: string | null;
}

export interface SupportAdminWorkspace {
    settings: HelpCenterSettings;
    videos: HelpVideo[];
    faqs: HelpFaqItem[];
    tickets: SupportTicket[];
    channels: SupportChannel[];
    updates: SupportTicketUpdate[];
    attachments: SupportAttachment[];
    organizations: SupportOrganizationOption[];
    staff: SupportStaffOption[];
    metrics: SupportMetrics;
}

export interface SupportWorkspaceDateRange {
    dateFrom?: string;
    dateTo?: string;
}

/**
 * Una objeción de SQL calificado sin responder (SL-LEGAL-002 §9), como la ve Simplia en `/admin` → Soporte.
 * Trae el negocio y el lead para poder revisar la conversación antes de decidir.
 */
export interface SqlObjection {
    id: string;
    organizationId: string;
    organizationName: string;
    qualifiedLeadId: number;
    conversationId: number;
    leadName: string | null;
    qualifiedAt: string;
    ruleSource: string;
    reason: string;
    createdAt: string;
    ticketNumber: string | null;
}
