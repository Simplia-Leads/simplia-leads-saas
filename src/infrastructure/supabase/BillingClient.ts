import { supabase } from "@/lib/supabase";

/**
 * Organization-scoped billing reads (RLS: organization members and
 * platform_admin, migration 20260706122000).
 */

export type SubscriptionStatus = "active" | "past_due" | "suspended" | "canceled";

export interface OrganizationSubscription {
    id: string;
    organizationId: string;
    status: SubscriptionStatus;
    subscribedAt: string;
    currentPeriodStart: string;
    nextRenewalAt: string;
    planCode: string;
    planName: string;
    includedQualifiedLeads: number;
    extraLeadPriceUsd: number;
    monthlyPriceUsd: number;
}

interface SubscriptionRow {
    id: string;
    organization_id: string;
    status: SubscriptionStatus;
    subscribed_at: string;
    current_period_start: string;
    next_renewal_at: string;
    subscription_plans: {
        code: string;
        name: string;
        included_qualified_leads: number;
        extra_lead_price_usd: number | string;
        monthly_price_usd: number | string;
    } | null;
}

export const fetchMySubscription = async (organizationId: string): Promise<OrganizationSubscription | null> => {
    const { data, error } = await supabase
        .from("organization_subscriptions")
        .select("id, organization_id, status, subscribed_at, current_period_start, next_renewal_at, subscription_plans(code, name, included_qualified_leads, extra_lead_price_usd, monthly_price_usd)")
        .eq("organization_id", organizationId)
        .maybeSingle();

    if (error) throw new Error(`No se pudo cargar la suscripción: ${error.message}`);
    if (!data) return null;

    const row = data as unknown as SubscriptionRow;
    return {
        id: row.id,
        organizationId: row.organization_id,
        status: row.status,
        subscribedAt: row.subscribed_at,
        currentPeriodStart: row.current_period_start,
        nextRenewalAt: row.next_renewal_at,
        planCode: row.subscription_plans?.code ?? "",
        planName: row.subscription_plans?.name ?? "",
        includedQualifiedLeads: row.subscription_plans?.included_qualified_leads ?? 0,
        extraLeadPriceUsd: Number(row.subscription_plans?.extra_lead_price_usd ?? 0),
        monthlyPriceUsd: Number(row.subscription_plans?.monthly_price_usd ?? 0),
    };
};

/** Qualified leads counted for billing in the current period (monotonic). */
export const fetchCurrentPeriodUsage = async (
    organizationId: string,
    currentPeriodStart: string,
): Promise<number> => {
    const { count, error } = await supabase
        .from("billing_qualified_leads")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .gte("first_qualified_at", currentPeriodStart);

    if (error) throw new Error(`No se pudo cargar el uso de leads: ${error.message}`);
    return count ?? 0;
};
