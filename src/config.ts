export const config = {
    supabase: {
        url: import.meta.env.VITE_SUPABASE_URL,
        anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY
    },
    chatwoot: {
        // Legacy/default URL only. Self-hosted businesses resolve their own
        // base URL at runtime from organization_chatwoot_accounts.
        publicUrl: import.meta.env.VITE_CHATWOOT_BASE_URL
    }
};
