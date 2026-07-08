import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { OrganizationIntegrationsStatus } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type {
    AdminSubscriptionRow,
    PendingActivationRow,
} from "@/features/admin/model/types";

const FUNCTION_NAME = "organization-integrations-api";

interface BaseResponse {
    ok: boolean;
    error?: string;
    warning?: string;
}

export const listPendingActivations = async (): Promise<PendingActivationRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: PendingActivationRow[] }>(FUNCTION_NAME, {
        action: "admin_list_pending_activations",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar las activaciones pendientes.");
    return result.items ?? [];
};

export const getOrganizationStatus = async (targetOrganizationId: string): Promise<OrganizationIntegrationsStatus> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { status: OrganizationIntegrationsStatus }>(FUNCTION_NAME, {
        action: "admin_get_status",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo obtener el estado de la organización.");
    return result.status;
};

export const adminSaveChatwootCredentials = async (
    targetOrganizationId: string,
    apiToken: string,
    accountId: number,
): Promise<{ warning: string | null }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_save_chatwoot_credentials",
        targetOrganizationId,
        apiToken,
        accountId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las credenciales de Chatwoot.");
    return { warning: result.warning ?? null };
};

/** Borra COMPLETAMENTE un negocio (BDD + storage). Irreversible. */
export const adminDeleteOrganization = async (
    targetOrganizationId: string,
    confirmName: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_delete_organization",
        targetOrganizationId,
        confirmName,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo eliminar la organización.");
};

export const listSubscriptions = async (): Promise<AdminSubscriptionRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: AdminSubscriptionRow[] }>(FUNCTION_NAME, {
        action: "admin_list_subscriptions",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar las suscripciones.");
    return result.items ?? [];
};

export const adminUpdateSubscription = async (
    targetOrganizationId: string,
    updates: { planCode?: string; status?: string },
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_update_subscription",
        targetOrganizationId,
        ...updates,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo actualizar la suscripción.");
};
