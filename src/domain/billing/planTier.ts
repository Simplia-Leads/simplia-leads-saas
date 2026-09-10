import type { OrganizationAccessStatus } from "./trialLifecycle";

// Single frontend-side vocabulary for "is this organization a free trial or
// a paying customer". The real answer comes from the backend
// (public.organization_plan_tier, resolved per-organization in AuthContext —
// see resolvePlanTierFromAccessStatus below for the fallback used only while
// that RPC hasn't resolved yet or was denied).
export type PlanTier = "trial" | "paid";

// The surfaces a free trial does not get (docs/business/SL-PMO-011):
// - Meta Ads Insights table (Tendencias)
// - Meta CAPI config panel (Seguimiento) + the CAPI events it would send
// - creating a Sitio web (web_widget) channel in /integraciones
// - Asistente de Ventas → "Configuración del asistente" (prompt editing/publish)
// - Conversaciones: replying to a lead, changing its label and toggling the
//   `agente` bot switch. A trial still SEES the whole history, read-only.
// - Cobros (SL-PMO-016): a trial cannot charge real money to a real consumer
//   — the real gate is the RLS write policy on organization_payment_settings
//   (organization_plan_tier = 'paid'), this is only the UI overlay.
export type TrialLockedFeature =
    | "meta_ads_insights"
    | "meta_capi"
    | "website_channel"
    | "assistant_config"
    | "conversation_panel"
    | "lead_payments";

export const isFeatureLockedForTier = (tier: PlanTier, _feature: TrialLockedFeature): boolean =>
    tier === "trial";

// Free trials may connect exactly one Telegram channel from /integraciones.
// Paid organizations have no cap (enforced only by Chatwoot itself).
export const MAX_TELEGRAM_CHANNELS_TRIAL = 1;

export const isChannelQuotaExceededForTrial = (
    tier: PlanTier,
    existingTelegramChannelCount: number,
): boolean => tier === "trial" && existingTelegramChannelCount >= MAX_TELEGRAM_CHANNELS_TRIAL;

// Fallback used only when the organization_plan_tier RPC hasn't resolved yet
// or returned null (e.g. transient auth state right after login — see the
// AuthContext gotcha for organizationId re-resolution documented in
// CLAUDE.md). Deliberately conservative in the paid direction: an org whose
// access status isn't recognizably "trial_active" is treated as paid, never
// degraded by a status the resolver doesn't understand.
export const resolvePlanTierFromAccessStatus = (
    status?: OrganizationAccessStatus | null,
): PlanTier => (status === "trial_active" ? "trial" : "paid");
