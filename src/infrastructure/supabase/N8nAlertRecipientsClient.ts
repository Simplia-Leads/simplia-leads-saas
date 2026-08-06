import { supabase } from '@/lib/supabase';
import {
    normalizeAlertDestination,
    validateAlertDestination,
    type AlertChannel,
    type N8nAlertRecipient,
} from '@/domain/alerts/n8nAlertRecipients';

/**
 * Destinatarios de los avisos técnicos de n8n (`public.n8n_alert_recipients`).
 *
 * PostgREST directo, sin Edge Function: la tabla tiene una policy `for all`
 * restringida a `check_is_platform_admin()`, así que el permiso se aplica donde
 * no se puede esquivar. Un usuario de negocio no ve ni una fila.
 *
 * Quien las consume es el workflow de n8n, por su conexión Postgres directa, a
 * través de `public.n8n_alert_targets()`.
 */

interface RecipientRow {
    id: string;
    channel: string;
    destination: string;
    label: string | null;
    enabled: boolean;
}

const COLUMNS = 'id, channel, destination, label, enabled';

const toRecipient = (row: RecipientRow): N8nAlertRecipient => ({
    id: row.id,
    channel: row.channel === 'whatsapp' ? 'whatsapp' : 'email',
    destination: row.destination,
    label: row.label,
    enabled: row.enabled,
});

export async function fetchAlertRecipients(): Promise<N8nAlertRecipient[]> {
    const { data, error } = await supabase
        .from('n8n_alert_recipients')
        .select(COLUMNS)
        .order('channel')
        .order('destination');
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as RecipientRow[]).map(toRecipient);
}

export async function addAlertRecipient(
    channel: AlertChannel,
    destination: string,
    label: string,
): Promise<N8nAlertRecipient> {
    const normalized = normalizeAlertDestination(channel, destination);
    const problem = validateAlertDestination(channel, normalized);
    if (problem) throw new Error(problem);

    const { data, error } = await supabase
        .from('n8n_alert_recipients')
        .insert({ channel, destination: normalized, label: label.trim() || null })
        .select(COLUMNS)
        .single();

    if (error) {
        // 23505 = ya existe ese destino en ese canal. El mensaje crudo de
        // Postgres no le dice nada a quien está en la pantalla.
        if (error.code === '23505') throw new Error('Ese destinatario ya está en la lista.');
        throw new Error(error.message);
    }
    return toRecipient(data as unknown as RecipientRow);
}

export async function setAlertRecipientEnabled(id: string, enabled: boolean): Promise<void> {
    const { error } = await supabase.from('n8n_alert_recipients').update({ enabled }).eq('id', id);
    if (error) throw new Error(error.message);
}

export async function deleteAlertRecipient(id: string): Promise<void> {
    const { error } = await supabase.from('n8n_alert_recipients').delete().eq('id', id);
    if (error) throw new Error(error.message);
}
