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

export interface SaveMetaAdsCampaignConfigParams {
    adAccountId: string;
    /** Vacío conserva el token ya guardado; solo se manda al rotarlo. */
    accessToken?: string;
    graphApiVersion?: string;
    accountId?: number;
}
