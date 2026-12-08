/**
 * Escribe en Chatwoot la etiqueta que decide la política (`label-policy.ts`) para un escritor
 * automático: el asistente (n8n → `qualification-runtime-api` `apply_bot_labels`) o el sistema
 * (fuera de horario).
 *
 * Lee las etiquetas y `en_historial` VIVOS justo antes de escribir. n8n decidía con las etiquetas
 * que traía el webhook y escribía ~90 s después (el buffer `Wait_0s`), así que podía pisar lo que una
 * persona acababa de cambiar en la app: devolver al Listado un lead que un asesor ya había cerrado.
 */
import { resolveOrganizationChatwootBaseUrl } from "./chatwoot-instance.ts";
import { decideBotLabels, readEnHistorial, type LabelDecision, type LabelIntent } from "./label-policy.ts";

// deno-lint-ignore no-explicit-any
type Client = any;

export interface ChatwootConversationAccess {
    baseUrl: string;
    accountId: number;
    apiToken: string;
}

export const resolveOrganizationChatwootAccess = async (
    db: Client,
    organizationId: string,
): Promise<ChatwootConversationAccess | null> => {
    const [{ data: mapping, error: mappingError }, { data: token, error: tokenError }] = await Promise.all([
        db.from("organization_chatwoot_accounts").select("chatwoot_account_id,chatwoot_base_url")
            .eq("organization_id", organizationId).maybeSingle(),
        db.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "chatwoot_api_token" }),
    ]);
    if (mappingError || tokenError || !mapping?.chatwoot_account_id || !token) return null;
    return {
        baseUrl: resolveOrganizationChatwootBaseUrl(mapping.chatwoot_base_url, Deno.env.get("CHATWOOT_BASE_URL")),
        accountId: Number(mapping.chatwoot_account_id),
        apiToken: String(token),
    };
};

export interface AppliedBotLabels extends LabelDecision {
    /** Las etiquetas que tenía la conversación al leerla. */
    previous: string[];
}

export const applyBotLabels = async (
    db: Client,
    organizationId: string,
    conversationId: string,
    intent: LabelIntent,
): Promise<AppliedBotLabels> => {
    const access = await resolveOrganizationChatwootAccess(db, organizationId);
    if (!access) throw new Error("Falta la conexión de Chatwoot para asignar la etiqueta.");
    const endpoint = `${access.baseUrl}/api/v1/accounts/${access.accountId}/conversations/${encodeURIComponent(conversationId)}`;
    const headers = { api_access_token: access.apiToken, "content-type": "application/json" };
    const read = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10000) });
    if (!read.ok) throw new Error(`Chatwoot rechazó la lectura de la conversación (HTTP ${read.status}).`);
    const conversation = await read.json() as { labels?: unknown; custom_attributes?: unknown };
    const previous = (Array.isArray(conversation.labels) ? conversation.labels : [])
        .filter((value: unknown): value is string => typeof value === "string");
    const decision = decideBotLabels({
        current: previous,
        enHistorial: readEnHistorial(conversation.custom_attributes),
        intent,
    });
    if (decision.changed) {
        const saved = await fetch(`${endpoint}/labels`, {
            method: "POST", headers, body: JSON.stringify({ labels: decision.labels }),
            signal: AbortSignal.timeout(10000),
        });
        if (!saved.ok) throw new Error(`Chatwoot rechazó la etiqueta (HTTP ${saved.status}).`);
    }
    return { ...decision, previous };
};
