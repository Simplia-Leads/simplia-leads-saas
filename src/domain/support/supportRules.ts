import type { UserRole } from '@/context/authContextValue';
import type { HelpCategory, HelpFaqItem, HelpVideo, SupportTicketPriority } from './types';

export const HELP_CATEGORY_LABELS: Record<HelpCategory, string> = {
    start: 'Empieza aquí',
    onboarding: 'Onboarding',
    integrations: 'Integraciones',
    dashboard: 'Dashboard',
    billing: 'Facturación',
    team: 'Equipo',
    settings: 'Ajustes',
    support: 'Soporte',
};

export const SUPPORT_PRIORITY_LABELS: Record<SupportTicketPriority, string> = {
    p0: 'P0 - Crítico',
    p1: 'P1 - Alto',
    p2: 'P2 - Medio',
    p3: 'P3 - Bajo',
};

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

export const getSlaBusinessHours = (priority: SupportTicketPriority): number => ({
    p0: 0,
    p1: 9,
    p2: 18,
    p3: 27,
})[priority];

export const buildSupportMessage = (input: {
    organizationName: string;
    module: string;
    problem: string;
    urgency: string;
}): string => [
    'Hola, necesito soporte con SimpliaLeads.',
    `Empresa: ${input.organizationName || 'Sin identificar'}.`,
    `Módulo: ${input.module}.`,
    `Problema: ${input.problem.trim()}.`,
    `Urgencia: ${input.urgency}.`,
    'Adjunto captura si aplica.',
].join(' ');

