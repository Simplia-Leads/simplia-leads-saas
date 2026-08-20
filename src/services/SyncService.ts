import { supabase } from '@/lib/supabase';

const invokeSync = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('chatwoot-sync', { body });
    if (error) throw error;
    if (!data?.success) {
        throw new Error(data?.error || 'La sincronización de Chatwoot no terminó correctamente.');
    }
    return data;
};

/**
 * Compatibility facade for the manual bootstrap entrypoint. All privileged
 * Chatwoot writes now run server-side, where organization_id is mandatory and
 * credentials never reach the browser.
 */
export const SyncService = {
    async bootstrap() {
        return invokeSync({
            mode: 'full',
            sync_messages: 'all',
            purpose: 'manual_bootstrap',
        });
    },

    async runDailySync() {
        return invokeSync({
            mode: 'delta',
            window_hours: 24,
            sync_messages: 'recent',
            purpose: 'manual_delta',
        });
    },
};
