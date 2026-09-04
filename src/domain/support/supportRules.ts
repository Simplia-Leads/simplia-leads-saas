import type { UserRole } from '@/context/authContextValue';
import type { HelpCategory, HelpFaqItem, HelpVideo, SupportTicketCategory, SupportTicketPriority, SupportTicketStatus } from './types';

export const HELP_CATEGORY_LABELS: Record<HelpCategory, string> = {
    start: 'Empieza aquí',
    onboarding: 'Onboarding',
    integrations: 'Integraciones',
    dashboard: 'Dashboard',
    zero_data: 'Datos en cero',
    sql: 'SQL y calificación',
    billing: 'Facturación',
    team: 'Equipo',
    settings: 'Ajustes',
    support: 'Soporte',
    campaigns: 'Campañas',
};

// Categorías con cobertura mínima obligatoria (C08) antes de poder encender
// FAQs — debe reflejar HELP_FAQ_MINIMUM_CATEGORIES en support-api/index.ts.
export const HELP_FAQ_MINIMUM_CATEGORIES: HelpCategory[] = ['start', 'dashboard', 'zero_data', 'sql', 'billing', 'support'];
export const HELP_FAQ_MINIMUM_PER_CATEGORY = 2;

export const SUPPORT_PRIORITY_LABELS: Record<SupportTicketPriority, string> = {
    p0: 'P0 - Crítico',
    p1: 'P1 - Alto',
    p2: 'P2 - Medio',
    p3: 'P3 - Bajo',
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
    new: 'Nuevo',
    in_review: 'En revisión',
    waiting_customer: 'Esperando cliente',
    escalated_technical: 'Escalado técnico',
    escalated_commercial: 'Escalado comercial',
    resolved: 'Resuelto',
    closed: 'Cerrado',
};

// Misma tabla de estados, en segunda persona — para "Mis solicitudes" en el
// Centro de Ayuda. "Esperando cliente" (la redacción usada en /admin) suena
// a tercera persona cuando el propio cliente lee su ticket.
export const MY_TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
    ...SUPPORT_STATUS_LABELS,
    waiting_customer: 'Esperando tu respuesta',
};

export const SUPPORT_CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
    platform_usage: 'Uso de plataforma',
    data_metrics: 'Datos y métricas',
    reports: 'Reportes',
    conversations: 'Conversaciones',
    followup: 'Seguimiento',
    billing: 'Datos de facturación',
    payments: 'Pagos y comprobantes',
    plan_change: 'Cambio de plan',
    cancellation: 'Cancelación',
    technical_error: 'Error técnico',
    configuration: 'Configuración',
    feature_request: 'Mejora solicitada',
};

export const supportTicketRequiresInitialAttachment = (category: SupportTicketCategory): boolean =>
    category === 'technical_error';

export const canViewHelpContent = (
    audienceRoles: UserRole[],
    role: UserRole | null,
): boolean => Boolean(role && audienceRoles.includes(role));

const normalizeSearch = (value: string) => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const filterHelpVideos = (
    videos: HelpVideo[],
    query: string,
    category: HelpCategory | 'all',
): HelpVideo[] => {
    const search = normalizeSearch(query);
    return videos.filter((video) => {
        if (category !== 'all' && video.category !== category) return false;
        if (!search) return true;
        return normalizeSearch(`${video.title} ${video.description} ${HELP_CATEGORY_LABELS[video.category]}`).includes(search);
    });
};

export const filterHelpFaqs = (
    faqs: HelpFaqItem[],
    query: string,
    category: HelpCategory | 'all',
): HelpFaqItem[] => {
    const search = normalizeSearch(query);
    return faqs.filter((faq) => {
        if (category !== 'all' && faq.category !== category) return false;
        if (!search) return true;
        return normalizeSearch(`${faq.question} ${faq.answer} ${HELP_CATEGORY_LABELS[faq.category]}`).includes(search);
    });
};

export const formatVideoDuration = (seconds: number | null): string => {
    if (!seconds || seconds <= 0) return 'Duración por confirmar';
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return remainder ? `${minutes}:${String(remainder).padStart(2, '0')} min` : `${minutes} min`;
};

// Horas hábiles objetivo de RESOLUCIÓN por prioridad (1 día hábil = 9h,
// ventana 09:00-18:00 América/Guayaquil). Mantener sincronizado con
// RESOLUTION_HOURS de supabase/functions/support-api/index.ts — antes p0
// tenía 0 aquí y en el backend, lo que hacía que la prioridad más crítica
// tuviera el plazo de resolución más laxo de las cuatro; ver SL-PMO-009 C04.
export const getSlaBusinessHours = (priority: SupportTicketPriority): number => ({
    p0: 4,
    p1: 9,
    p2: 27,
    p3: 45,
})[priority];
