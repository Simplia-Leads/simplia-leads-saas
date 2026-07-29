import type {
    ActiveCustomerServiceNotice,
    ProviderStatusDashboard,
    ProviderStatusRecipient,
} from "@/features/provider-status/model/types";
import { invokeAuthenticatedFunction } from "./EdgeFunctionClient";

const FUNCTION_NAME = "provider-status-api";

export const getProviderStatusDashboard = async (): Promise<ProviderStatusDashboard> => {
    const response = await invokeAuthenticatedFunction<{ ok: boolean; dashboard: ProviderStatusDashboard }>(
        FUNCTION_NAME,
        { action: "admin_get_dashboard" },
    );
    return response.dashboard;
};

export const manualSyncProviderStatus = async (): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, { action: "admin_manual_sync" });
};

export const updateProviderStatusSettings = async (params: {
    isEnabled: boolean;
    emailNotificationsEnabled: boolean;
    recipients: ProviderStatusRecipient[];
}): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, { action: "admin_update_settings", ...params });
};

export const acknowledgeProviderIncident = async (
    incidentId: string,
    internalNote: string,
): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, {
        action: "admin_acknowledge_incident",
        incidentId,
        internalNote,
    });
};

export const assignProviderIncident = async (
    incidentId: string,
    assignedTo: string | null,
): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, {
        action: "admin_assign_incident",
        incidentId,
        assignedTo,
    });
};

export const publishCustomerServiceNotice = async (params: {
    incidentId: string | null;
    title: string;
    message: string;
    scope: "all" | "selected";
    targetOrganizationIds: string[];
}): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, {
        action: "admin_publish_customer_notice",
        ...params,
    });
};

export const closeCustomerServiceNotice = async (params: {
    noticeId: string;
    publishResolution: boolean;
    finalTitle: string;
    finalMessage: string;
}): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, {
        action: "admin_close_customer_notice",
        ...params,
    });
};

export const sendProviderStatusTestEmail = async (): Promise<void> => {
    await invokeAuthenticatedFunction(FUNCTION_NAME, { action: "admin_send_test_email" });
};

export const getActiveCustomerServiceNotice = async (): Promise<ActiveCustomerServiceNotice | null> => {
    const response = await invokeAuthenticatedFunction<{ ok: boolean; notice: ActiveCustomerServiceNotice | null }>(
        FUNCTION_NAME,
        { action: "get_active_customer_notice" },
    );
    return response.notice;
};
