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

// Correos a los que llega cada tipo de aviso del bot. Pueden ser el mismo.
// Los consumen los nodos Code de los workflows de n8n (ver N8N_WORKFLOW.md §10).
export interface OrganizationNotificationSettings {
    /** Aviso cuando un lead pide asesor / tiene dudas. */
    doubtsEmail: string | null;
    /** Aviso cuando el bot no pudo atender un mensaje (error). */
    errorEmail: string | null;
    /** Aviso cuando el cliente cancela una cita/reunión. */
    cancellationEmail: string | null;
    /**
     * «Enviar copia al negocio» (2026-11-30). Apagada, el aviso de un lead que necesita una persona va solo al
     * asesor asignado. Sin asesor, el negocio lo recibe siempre: el servidor no deja a nadie sin avisar.
     *
     * Opcional al guardar a propósito: el paso de correos del onboarding (ConnectStep) también guarda esta
     * fila y no conoce la casilla. Sin el campo, el upsert no toca la columna y no pisa lo que eligió el dueño.
     */
    copyBusinessOnHandoff?: boolean;
}

interface NotificationSettingsRow {
    organization_id: string;
    doubts_email: string | null;
    error_email: string | null;
    cancellation_email: string | null;
    copy_business_on_handoff: boolean | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanEmail = (value: string | null | undefined) => value?.trim() || null;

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
        .select('organization_id, doubts_email, error_email, cancellation_email, copy_business_on_handoff')
        .eq('organization_id', organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as NotificationSettingsRow;
    return {
        doubtsEmail: row.doubts_email,
        errorEmail: row.error_email,
        cancellationEmail: row.cancellation_email,
        copyBusinessOnHandoff: row.copy_business_on_handoff !== false,
    };
}

export async function saveNotificationSettings(
    organizationId: string,
    settings: OrganizationNotificationSettings,
): Promise<void> {
    const doubts = cleanEmail(settings.doubtsEmail);
    const err = cleanEmail(settings.errorEmail);
    const cancellation = cleanEmail(settings.cancellationEmail);
    for (const value of [doubts, err, cancellation]) {
        if (value && !EMAIL_RE.test(value)) {
            throw new Error('Ingresa un correo válido para las notificaciones.');
        }
    }
    const { error } = await supabase
        .from('organization_notification_settings')
        .upsert(
            {
                organization_id: organizationId,
                doubts_email: doubts,
                error_email: err,
                cancellation_email: cancellation,
                ...(settings.copyBusinessOnHandoff === undefined
                    ? {}
                    : { copy_business_on_handoff: settings.copyBusinessOnHandoff }),
                // Fallback legacy para el coalesce de "Resolve Business" en n8n.
                bot_events_email: err || doubts || cancellation,
            },
            { onConflict: 'organization_id' },
        );
    if (error) throw new Error(error.message);
}
