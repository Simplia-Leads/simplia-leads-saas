import type { DashboardSettingsRepository as DashboardSettingsPort } from "@/application/dashboard/ports";
import { normalizeTagConfig, type TagConfig } from "@/domain/dashboard";
import { supabase } from "@/lib/supabase";

const TAG_SETTINGS_STORAGE_KEY = "dashboard_tag_settings";

type DashboardTagSettingsRow = {
    settings?: Partial<TagConfig> | null;
};

const localStorageKey = (organizationId: string) => `${TAG_SETTINGS_STORAGE_KEY}:${organizationId}`;

const persistTagSettingsLocally = (organizationId: string, config: TagConfig) => {
    const serialized = JSON.stringify(normalizeTagConfig(config));

    try {
        localStorage.setItem(localStorageKey(organizationId), serialized);
    } catch (storageError) {
        try {
            localStorage.removeItem(localStorageKey(organizationId));
            localStorage.setItem(localStorageKey(organizationId), serialized);
        } catch (retryError) {
            console.warn("[Dashboard] Could not persist tag settings in localStorage:", retryError);
        }
    }
};

const readLocalTagSettings = (organizationId: string): TagConfig | null => {
    try {
        const saved = localStorage.getItem(localStorageKey(organizationId));
        if (!saved) return null;
        return normalizeTagConfig(JSON.parse(saved));
    } catch (storageError) {
        console.warn("[Dashboard] Could not read local tag settings:", storageError);
        return null;
    }
};

const normalizeRemoteSettings = (row: DashboardTagSettingsRow | null) => {
    if (!row?.settings) return null;
    return normalizeTagConfig(row.settings);
};

class SupabaseDashboardSettingsRepository implements DashboardSettingsPort {
    // accountId se conserva en la firma del puerto pero NO filtra: la tabla es
    // única por negocio y account_id solo es informativo. Filtrar por él dejó a
    // Test 3 sin su configuración al reconectarlo a otra cuenta (4 → 1).
    async loadTagSettings(organizationId: string, _accountId: number): Promise<TagConfig | null> {
        if (!organizationId) throw new Error("organizationId is required to load dashboard settings");
        try {
            const { data, error: cwError } = await supabase
                .schema("cw")
                .from("dashboard_tag_settings")
                .select("settings")
                .eq("organization_id", organizationId)
                .maybeSingle();

            if (cwError) throw cwError;

            const normalizedConfig = normalizeRemoteSettings(data as DashboardTagSettingsRow | null);
            if (normalizedConfig) {
                persistTagSettingsLocally(organizationId, normalizedConfig);
                return normalizedConfig;
            }
        } catch (cwError) {
            console.warn("[Dashboard] Could not load settings from cw schema:", cwError);
        }

        return readLocalTagSettings(organizationId);
    }

    async saveTagSettings(config: TagConfig, organizationId: string, accountId: number): Promise<void> {
        if (!organizationId) throw new Error("organizationId is required to save dashboard settings");
        const normalizedConfig = normalizeTagConfig(config);
        persistTagSettingsLocally(organizationId, normalizedConfig);

        try {
            const { error: cwError } = await supabase
                .schema("cw")
                .from("dashboard_tag_settings")
                .upsert(
                    { organization_id: organizationId, account_id: accountId, settings: normalizedConfig, updated_at: new Date().toISOString() },
                    { onConflict: "organization_id" },
                );

            if (cwError) throw cwError;
            return;
        } catch (cwError) {
            console.error("Failed to save dashboard tag settings in cw schema:", cwError);
            throw cwError;
        }
    }
}

export const dashboardSettingsRepository: DashboardSettingsPort = new SupabaseDashboardSettingsRepository();
