export const config = {
    supabase: {
        url: import.meta.env.VITE_SUPABASE_URL,
        anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY
    },
    chatwoot: {
        // Same for every business, forever — safe to bake into the build.
        // The per-business API token and account id are NOT here: they live
        // in Supabase Vault and are resolved server-side (chatwoot-proxy)
        // or read at runtime per-organization (src/lib/chatwootRuntimeConfig.ts).
        publicUrl: import.meta.env.VITE_CHATWOOT_BASE_URL
    }
};
