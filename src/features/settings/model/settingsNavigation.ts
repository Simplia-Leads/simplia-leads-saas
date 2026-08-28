import type { UserRole } from '../../../context/authContextValue';
import type { OrganizationAccessStatus } from '../../../domain/billing/trialLifecycle';
import type { PlanTier } from '../../../domain/billing/planTier';
import { canManageOrganization } from '../../../domain/auth/permissions';

export type SettingsSectionId =
    | 'cuenta'
    | 'actividad'
    | 'notificaciones'
    | 'elegir-plan'
    | 'facturacion'
    | 'equipo';

export interface SettingsSectionDefinition {
    id: SettingsSectionId;
    label: string;
    description: string;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionDefinition[] = [
    { id: 'cuenta', label: 'Cuenta', description: 'Perfil, negocio y contraseña' },
    { id: 'actividad', label: 'Actividad', description: 'Historial de acciones de tu negocio' },
    { id: 'notificaciones', label: 'Notificaciones', description: 'Avisos del asistente y reportes' },
    { id: 'elegir-plan', label: 'Elegir plan', description: 'Activa el plan de tu negocio' },
    { id: 'facturacion', label: 'Facturación', description: 'Plan, consumo, pagos y datos fiscales' },
    { id: 'equipo', label: 'Equipo', description: 'Integrantes, invitaciones y permisos' },
] as const;

interface SettingsNavigationContext {
    role: UserRole | null;
    isAdminViewingAs: boolean;
    accessStatus?: OrganizationAccessStatus | null;
    subscriptionStatus?: 'active' | 'past_due' | 'suspended' | 'canceled' | null;
    planTier: PlanTier;
}

const PLAN_SELECTION_STATUSES: readonly OrganizationAccessStatus[] = [
    'trial_active',
    'payment_due',
    'payment_review',
];

export const settingsPath = (section: SettingsSectionId) => `/ajustes/${section}`;

export const getVisibleSettingsSectionIds = ({
    role,
    isAdminViewingAs,
    accessStatus,
    planTier,
}: SettingsNavigationContext): SettingsSectionId[] => {
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    const isPlanSelectionStage = isAdminViewingAs
        ? planTier === 'trial'
        : Boolean(accessStatus && PLAN_SELECTION_STATUSES.includes(accessStatus));
    const isPaidBusiness = isAdminViewingAs
        ? planTier === 'paid'
        : !isPlanSelectionStage && planTier === 'paid';

    return SETTINGS_SECTIONS
        .filter((section) => {
            if (section.id === 'cuenta') return true;
            if (section.id === 'actividad') return true;
            if (section.id === 'notificaciones') return canManage;
            if (section.id === 'elegir-plan') return canManage && isPlanSelectionStage;
            if (section.id === 'facturacion' || section.id === 'equipo') {
                return canManage && isPaidBusiness;
            }
            return false;
        })
        .map((section) => section.id);
};

export const getDefaultSettingsPath = (context: SettingsNavigationContext): string => {
    const visible = getVisibleSettingsSectionIds(context);
    if (
        (context.accessStatus === 'payment_due' || context.accessStatus === 'payment_review')
        && visible.includes('elegir-plan')
    ) {
        return settingsPath('elegir-plan');
    }
    if (
        (context.subscriptionStatus === 'suspended'
            || context.subscriptionStatus === 'canceled'
            || context.accessStatus === 'suspended'
            || context.accessStatus === 'canceled')
        && visible.includes('facturacion')
    ) {
        return settingsPath('facturacion');
    }
    return settingsPath('cuenta');
};

export const settingsSectionFromPathname = (pathname: string): SettingsSectionId | null => {
    const match = pathname.match(/^\/ajustes\/([^/]+)\/?$/);
    const candidate = match?.[1] as SettingsSectionId | undefined;
    return candidate && SETTINGS_SECTIONS.some((section) => section.id === candidate)
        ? candidate
        : null;
};
