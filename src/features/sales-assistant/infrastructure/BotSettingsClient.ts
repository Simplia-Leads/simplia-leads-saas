import type { CatalogItem } from "@/domain/bre/catalog";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import { supabase } from '@/lib/supabase';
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

const CATALOG_CONTENT_TYPES: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    txt: 'text/plain',
    md: 'text/markdown',
};

/** El navegador deja `type` vacío en .md (y a veces .csv) y el bucket lo rechazaría. */
const inferCatalogContentType = (fileName: string): string =>
    CATALOG_CONTENT_TYPES[fileName.split('.').pop()?.toLowerCase() || ''] || 'text/plain';

export async function getBotSettings(): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({ action: 'get_bot_settings' });
    return settings;
}

export type BotSettingsModulePayload =
    | { module: 'internal_data'; payload: { data: InternalBusinessData } }
    | { module: 'behavior'; payload: { tone: string; emojiMode: string } }
    | { module: 'faqs'; payload: { faqs: string } }
    | { module: 'restrictions'; payload: { restrictions: string } }
    | { module: 'business_context'; payload: { fields: Array<{ fieldKey: string; value: unknown }> } }
    | { module: 'filters'; payload: { filters: BotFilterRule[] } }
    | { module: 'catalog'; payload: { items: CatalogItem[] } }
    | { module: 'qualifying'; payload: { qualifying: QualifyingTree } }
    | { module: 'lead_fields'; payload: { fields: BotLeadField[] } }
    | { module: 'lead_messages'; payload: { splitLeadRequest: boolean } }
    | { module: 'contact_offer'; payload: { offerContactEnabled: boolean; offerContactText: string | null; offerContactMoment: 'booking' | 'data' } }
    | { module: 'locations'; payload: { locations: Array<Omit<BotLocation, 'id'>> } }
    | { module: 'agenda'; payload: { agenda: BotAgendaConfig } }
    | { module: 'templates'; payload: { overrides: Array<{ templateKey: string; content: string; reset?: boolean }> } };

/**
 * Sube un documento del catálogo desde Ajustes.
 *
 * Reproduce el mismo flujo de tres pasos del onboarding (validar límites y
 * emitir URL firmada → subir directo a Storage → registrar la fila, que encola
 * la indexación) llamando a las mismas acciones de `onboarding-bre-api`.
 *
 * Se declara aquí y no se importa del cliente de onboarding porque una feature
 * no debe depender de otra: lo compartido es la Edge Function, no el módulo.
 */
export async function uploadCatalogDocumentFromSettings(projectId: string, file: File): Promise<void> {
    const contentType = file.type || inferCatalogContentType(file.name);

    const upload = await invoke<{ storagePath: string; token: string }>({
        action: 'create_catalog_upload',
        projectId,
        fileName: file.name,
        sizeBytes: file.size,
        contentType,
    });

    const { error } = await supabase.storage
        .from('bre-catalog')
        .uploadToSignedUrl(upload.storagePath, upload.token, file, { contentType });
    if (error) throw error;

    await invoke({
        action: 'register_catalog_document',
        projectId,
        storagePath: upload.storagePath,
        fileName: file.name,
        sizeBytes: file.size,
        contentType,
    });
}

export async function deleteCatalogDocumentFromSettings(projectId: string, documentId: string): Promise<void> {
    await invoke({ action: 'delete_catalog_document', projectId, documentId });
}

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

export async function updateResponseWait(seconds: number): Promise<BotSettings> {
    const { settings } = await invoke<{ settings: BotSettings }>({
        action: 'update_response_wait',
        seconds,
    });
    return settings;
}
