import type { CatalogItem } from "@/domain/bre/catalog";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import type { InternalBusinessData } from '@/domain/business/internalBusinessData';
import type {
    BotAgendaConfig,
    BotFilterRule,
    BotLeadField,
    BotLocation,
    BotServiceHours,
    BotSettings,
    BotSettingsModuleKey,
    BotSettingsUpdateResult,
    BotVersionComparison,
} from '../domain/botSettings';

type ApiResponse<T> = T & { error?: string };

const invoke = async <T>(body: Record<string, unknown>): Promise<T> => {
    const data = await invokeAuthenticatedFunction<ApiResponse<T>>('onboarding-bre-api', body);
    if (data?.error) throw new Error(data.error);
    return data as T;
};

export async function getBotSettings(): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({ action: 'get_bot_settings' });
    return settings;
}

export type BotSettingsModulePayload =
    | { module: 'internal_data'; payload: { data: InternalBusinessData } }
    | { module: 'behavior'; payload: { tone: string; emojiMode: string } }
    | { module: 'faqs'; payload: { faqs: string } }
    | { module: 'restrictions'; payload: { restrictions: string; lopdpText?: string } }
    | { module: 'filters'; payload: { filters: BotFilterRule[] } }
    | { module: 'catalog'; payload: { items: CatalogItem[] } }
    | { module: 'qualifying'; payload: { qualifying: QualifyingTree } }
    | { module: 'lead_fields'; payload: { fields: BotLeadField[] } }
    | { module: 'locations'; payload: { locations: Array<Omit<BotLocation, 'id'>> } }
    | { module: 'agenda'; payload: { agenda: BotAgendaConfig } }
    | { module: 'templates'; payload: { overrides: Array<{ templateKey: string; content: string; reset?: boolean }> } };

export async function updateBotSettingsModule(
    moduleKey: BotSettingsModuleKey,
    payload: Record<string, unknown>,
): Promise<BotSettingsUpdateResult> {
    return invoke<BotSettingsUpdateResult>({
        action: 'update_bot_settings_module',
        module: moduleKey,
        payload,
    });
}

export async function publishPromptVersion(promptVersionId: string): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({
        action: 'publish_prompt_version',
        promptVersionId,
    });
    return settings;
}

export async function rollbackPromptVersion(promptVersionId: string): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({
        action: 'rollback_prompt_version',
        promptVersionId,
    });
    return settings;
}

/** Compara una versión contra la publicada. Solo lectura: no cambia nada. */
export async function comparePromptVersions(promptVersionId: string): Promise<BotVersionComparison> {
    return invoke<BotVersionComparison>({
        action: 'compare_prompt_versions',
        promptVersionId,
    });
}

export async function toggleBotEnabled(enabled: boolean): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({
        action: 'toggle_bot_enabled',
        enabled,
    });
    return settings;
}

export async function updateServiceHours(
    payload: Omit<BotServiceHours, 'configured'>,
): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({
        action: 'update_service_hours',
        payload,
    });
    return settings;
}
