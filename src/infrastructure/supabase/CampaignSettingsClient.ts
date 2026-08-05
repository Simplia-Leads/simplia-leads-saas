import { supabase } from '@/lib/supabase';
import {
    DEFAULT_CAMPAIGN_SETTINGS,
    PIPELINE_STAGES,
    validateCampaignSettings,
    type FollowUpCampaignSettings,
    type FollowUpDelivery,
    type FollowUpDeliveryStatus,
    type FollowUpStepKey,
    type PipelineStage,
} from '@/domain/campaigns/followUpCampaign';

/**
 * Adaptador del módulo Campañas → "Seguimiento automático" (/campanas).
 *
 * Habla directamente con PostgREST, sin Edge Function, igual que
 * OrganizationSettingsClient: es configuración de organización y las reglas de
 * acceso ya están donde no se pueden esquivar.
 *
 * `public.organization_campaign_settings` (migración 20260805120000):
 *   - lectura: cualquier miembro de la organización
 *   - escritura: solo company_owner/company_admin **y solo en plan pagado** —
 *     el candado de plan vive dentro de la propia policy, así que un negocio en
 *     prueba recibe un error de RLS aunque llame a la API desde la consola del
 *     navegador. La UI lo tapa antes con PlanLockedOverlay; esto es la red.
 *   - borrado: nadie desde el cliente (no hay GRANT).
 *
 * `public.n8n_followups_sent` es solo lectura para el negocio: la escribe n8n.
 */

interface CampaignSettingsRow {
    organization_id: string;
    enabled: boolean;
    eligible_stages: string[] | null;
    step_1_delay_minutes: number;
    step_1_message: string | null;
    step_2_delay_minutes: number;
    step_2_message: string | null;
    handoff_enabled: boolean;
    handoff_delay_minutes: number;
    grace_minutes: number;
    quiet_recent_minutes: number;
}

interface FollowUpRow {
    id: string;
    conversation_id: string;
    followup_key: string;
    status: string;
    channel: string | null;
    sent_at: string;
    skip_reason: string | null;
    error_message: string | null;
}

const SETTINGS_COLUMNS = [
    'organization_id',
    'enabled',
    'eligible_stages',
    'step_1_delay_minutes',
    'step_1_message',
    'step_2_delay_minutes',
    'step_2_message',
    'handoff_enabled',
    'handoff_delay_minutes',
    'grace_minutes',
    'quiet_recent_minutes',
].join(', ');

const toSettings = (row: CampaignSettingsRow): FollowUpCampaignSettings => ({
    enabled: row.enabled,
    // Una etapa que el frontend no conoce solo puede venir de una versión más
    // nueva del backend: se descarta en vez de romper el formulario.
    eligibleStages: (row.eligible_stages ?? [])
        .filter((stage): stage is PipelineStage => PIPELINE_STAGES.includes(stage as PipelineStage)),
    step1DelayMinutes: row.step_1_delay_minutes,
    step1Message: row.step_1_message ?? '',
    step2DelayMinutes: row.step_2_delay_minutes,
    step2Message: row.step_2_message ?? '',
    handoffEnabled: row.handoff_enabled,
    handoffDelayMinutes: row.handoff_delay_minutes,
    graceMinutes: row.grace_minutes,
    quietRecentMinutes: row.quiet_recent_minutes,
});

const STEP_KEYS: FollowUpStepKey[] = ['step_1', 'step_2', 'handoff'];
const STATUSES: FollowUpDeliveryStatus[] = ['claimed', 'sent', 'skipped', 'failed'];

const toDelivery = (row: FollowUpRow): FollowUpDelivery => ({
    id: row.id,
    conversationId: row.conversation_id,
    // Una clave o un estado que el frontend no conoce solo puede venir de una
    // versión más nueva del backend; se degrada al valor más conservador en vez
    // de romper la tabla entera.
    stepKey: STEP_KEYS.includes(row.followup_key as FollowUpStepKey)
        ? (row.followup_key as FollowUpStepKey)
        : 'step_1',
    status: STATUSES.includes(row.status as FollowUpDeliveryStatus)
        ? (row.status as FollowUpDeliveryStatus)
        : 'claimed',
    channel: row.channel,
    sentAt: row.sent_at,
    skipReason: row.skip_reason,
    errorMessage: row.error_message,
});

/**
 * Devuelve los valores por defecto cuando el negocio nunca guardó nada, para
 * que el formulario tenga siempre algo que mostrar. `enabled` es false ahí, así
 * que "sin fila" y "campaña apagada" se comportan igual.
 */
export async function fetchCampaignSettings(organizationId: string): Promise<FollowUpCampaignSettings> {
    const { data, error } = await supabase
        .from('organization_campaign_settings')
        .select(SETTINGS_COLUMNS)
        .eq('organization_id', organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ...DEFAULT_CAMPAIGN_SETTINGS };
    return toSettings(data as unknown as CampaignSettingsRow);
}

export async function saveCampaignSettings(
    organizationId: string,
    settings: FollowUpCampaignSettings,
): Promise<FollowUpCampaignSettings> {
    // Las mismas reglas están como CHECK en la tabla; validar aquí solo sirve
    // para dar un mensaje entendible en vez de un error de constraint.
    const errors = validateCampaignSettings(settings);
    const firstError = Object.values(errors)[0];
    if (firstError) throw new Error(firstError);

    const { data, error } = await supabase
        .from('organization_campaign_settings')
        .upsert(
            {
                organization_id: organizationId,
                enabled: settings.enabled,
                eligible_stages: settings.eligibleStages,
                step_1_delay_minutes: settings.step1DelayMinutes,
                step_1_message: settings.step1Message.trim() || null,
                step_2_delay_minutes: settings.step2DelayMinutes,
                step_2_message: settings.step2Message.trim() || null,
                handoff_enabled: settings.handoffEnabled,
                handoff_delay_minutes: settings.handoffDelayMinutes,
                grace_minutes: settings.graceMinutes,
                quiet_recent_minutes: settings.quietRecentMinutes,
            },
            { onConflict: 'organization_id' },
        )
        .select(SETTINGS_COLUMNS)
        .single();

    if (error) {
        // 42501 = la policy rechazó la escritura. En la práctica solo pasa por
        // el candado de plan, y el mensaje crudo de Postgres no le dice nada al
        // negocio.
        if (error.code === '42501') {
            throw new Error('Las campañas de seguimiento se habilitan en el plan completo.');
        }
        throw new Error(error.message);
    }
    return toSettings(data as unknown as CampaignSettingsRow);
}

export async function fetchFollowUpDeliveries(
    organizationId: string,
    limit = 50,
): Promise<FollowUpDelivery[]> {
    const { data, error } = await supabase
        .from('n8n_followups_sent')
        .select('id, conversation_id, followup_key, status, channel, sent_at, skip_reason, error_message')
        .eq('organization_id', organizationId)
        .order('sent_at', { ascending: false })
        .limit(limit);
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as FollowUpRow[]).map(toDelivery);
}
