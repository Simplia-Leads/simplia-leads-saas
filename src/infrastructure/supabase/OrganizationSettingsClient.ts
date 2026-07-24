import { supabase } from '@/lib/supabase';

/**
 * Client for the customer-facing settings module (/ajustes).
 * Organization profile relies on the existing RLS policies of public.organizations
 * (members read, company_owner/company_admin write); notification settings live in
 * public.organization_notification_settings (migration 20260723150000).
 */

export interface OrganizationProfile {
    id: string;
    name: string;
}

export interface OrganizationNotificationSettings {
    botEventsEmail: string | null;
    notifyAppointments: boolean;
    notifyDoubts: boolean;
}

interface NotificationSettingsRow {
    organization_id: string;
    bot_events_email: string | null;
    notify_appointments: boolean;
    notify_doubts: boolean;
}

export async function fetchOrganizationProfile(organizationId: string): Promise<OrganizationProfile> {
    const { data, error } = await supabase
        .from('organizations')
        .select('id, name')
        .eq('id', organizationId)
        .single();
    if (error) throw new Error(error.message);
    return { id: String(data.id), name: String(data.name ?? '') };
}

export async function updateOrganizationName(organizationId: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
        throw new Error('El nombre del negocio debe tener al menos 2 caracteres.');
    }
    const { error } = await supabase
        .from('organizations')
        .update({ name: trimmed })
        .eq('id', organizationId);
    if (error) throw new Error(error.message);
}

export async function fetchNotificationSettings(
    organizationId: string,
): Promise<OrganizationNotificationSettings | null> {
    const { data, error } = await supabase
        .from('organization_notification_settings')
        .select('organization_id, bot_events_email, notify_appointments, notify_doubts')
        .eq('organization_id', organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as NotificationSettingsRow;
    return {
        botEventsEmail: row.bot_events_email,
        notifyAppointments: Boolean(row.notify_appointments),
        notifyDoubts: Boolean(row.notify_doubts),
    };
}

export async function saveNotificationSettings(
    organizationId: string,
    settings: OrganizationNotificationSettings,
): Promise<void> {
    const email = settings.botEventsEmail?.trim() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('Ingresa un correo válido para las notificaciones.');
    }
    const { error } = await supabase
        .from('organization_notification_settings')
        .upsert(
            {
                organization_id: organizationId,
                bot_events_email: email,
                notify_appointments: settings.notifyAppointments,
                notify_doubts: settings.notifyDoubts,
            },
            { onConflict: 'organization_id' },
        );
    if (error) throw new Error(error.message);
}
