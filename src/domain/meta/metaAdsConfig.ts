/**
 * Configuración de Meta Ads Insights: la cuenta publicitaria y el token con los
 * que el backend consulta campañas. Vive en domain/ porque la consumen tres
 * capas — el formulario de /integraciones, la tabla de Tendencias y el cliente
 * de infraestructura — y ninguna puede importar de otra feature.
 * El token completo nunca viaja al navegador: solo `tokenLast4`.
 */
export interface MetaAdsCampaignConfig {
    configured: boolean;
    source?: "database" | "secrets";
    accountId: number;
    adAccountId: string;
    tokenLast4: string;
    graphApiVersion: string;
    configuredAt?: string;
    updatedAt?: string;
}

export interface MetaAdsCampaignConfigResponse {
    ok: boolean;
    config: MetaAdsCampaignConfig;
}

/**
 * Lo que guarda la tarjeta de Meta Ads Insights: **solo la cuenta publicitaria**. El token y la
 * versión de la Graph API son la credencial compartida de Meta, que se guarda una sola vez arriba
 * (decisión del dueño, 2026-12-14); el backend los lee de ahí.
 */
export interface SaveMetaAdsCampaignConfigParams {
    adAccountId: string;
    accountId?: number;
}
