import { supabase } from "@/lib/supabase";

/**
 * Public catalog reads used by the register page BEFORE login: RLS grants
 * `anon` SELECT on active subscription_plans and on billing_settings rows
 * flagged is_public (migration 20260706122000).
 */

export interface SubscriptionPlan {
    id: string;
    code: string;
    name: string;
    monthlyPriceUsd: number;
    ivaIncluded: boolean;
    includedQualifiedLeads: number;
    extraLeadPriceUsd: number;
    includedWhatsappMessages: number;
    extraWhatsappMessagePriceUsd: number;
    supportLevel: string;
    features: string[];
    isPopular: boolean;
    displayOrder: number;
}

export interface OnboardingFeeOption {
    code: string;
    payments: number;
    amountUsd: number;
    plusIva: boolean;
    label: string;
}

interface PlanRow {
    id: string;
    code: string;
    name: string;
    monthly_price_usd: number | string;
    iva_included: boolean;
    included_qualified_leads: number;
    extra_lead_price_usd: number | string;
    included_whatsapp_messages: number;
    extra_whatsapp_message_price_usd: number | string;
    support_level: string | null;
    features: unknown;
    is_popular: boolean;
    display_order: number;
}

const toStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const mapPlan = (row: PlanRow): SubscriptionPlan => ({
    id: row.id,
    code: row.code,
    name: row.name,
    monthlyPriceUsd: Number(row.monthly_price_usd),
    ivaIncluded: row.iva_included,
    includedQualifiedLeads: row.included_qualified_leads,
    extraLeadPriceUsd: Number(row.extra_lead_price_usd),
    includedWhatsappMessages: row.included_whatsapp_messages,
    extraWhatsappMessagePriceUsd: Number(row.extra_whatsapp_message_price_usd),
    supportLevel: row.support_level ?? "",
    features: toStringArray(row.features),
    isPopular: row.is_popular,
    displayOrder: row.display_order,
});

export const fetchActivePlans = async (): Promise<SubscriptionPlan[]> => {
    const { data, error } = await supabase
        .from("subscription_plans")
        .select("id, code, name, monthly_price_usd, iva_included, included_qualified_leads, extra_lead_price_usd, included_whatsapp_messages, extra_whatsapp_message_price_usd, support_level, features, is_popular, display_order")
        .eq("is_active", true)
        .order("display_order", { ascending: true });

    if (error) throw new Error(`No se pudieron cargar los planes: ${error.message}`);
    return ((data ?? []) as PlanRow[]).map(mapPlan);
};

export const fetchOnboardingFeeOptions = async (): Promise<OnboardingFeeOption[]> => {
    const { data, error } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "onboarding_fee_options")
        .maybeSingle();

    if (error || !data) return [];
    const raw = data.value;
    if (!Array.isArray(raw)) return [];

    return raw
        .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
        .map((item) => ({
            code: String(item.code ?? ""),
            payments: Number(item.payments ?? 1),
            amountUsd: Number(item.amount_usd ?? 0),
            plusIva: Boolean(item.plus_iva),
            label: String(item.label ?? ""),
        }))
        .filter((option) => option.code && option.label);
};
