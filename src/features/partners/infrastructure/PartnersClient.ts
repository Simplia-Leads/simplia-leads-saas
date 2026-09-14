import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type {
    OrganizationSearchResult,
    PartnerReferral,
    PartnerRewardDecision,
    PartnerSignup,
} from "../model/types";

const FUNCTION_NAME = "partners-api";

interface ApiBaseResponse {
    ok: boolean;
    error?: string;
}

interface RawPartnerSignup {
    id: string;
    company: string;
    contact_name: string;
    city: string;
    email: string;
    whatsapp: string;
    partner_type: string;
    active_clients: string | null;
    fit: string;
    web_profile: string | null;
    potential_client: string | null;
    accepted_privacy: boolean;
    source_page: string;
    created_at: string;
    linked: boolean;
}

interface RawPartnerReferral {
    id: string;
    organization_id: string;
    organizations: { name: string } | null;
    partner_signup_id: string;
    partner_company: string;
    partner_contact_name: string;
    partner_email: string;
    partner_whatsapp: string | null;
    reward_status: PartnerReferral["rewardStatus"];
    reward_amount_usd: number | string | null;
    second_period_flagged_at: string | null;
    decided_at: string | null;
    decision_note: string | null;
    linked_note: string | null;
    created_at: string;
    updated_at: string;
}

const ensureOk = <T extends ApiBaseResponse>(response: T): T => {
    if (!response.ok) throw new Error(response.error || "No se pudo ejecutar la acción solicitada.");
    return response;
};

const toNumberOrNull = (value: number | string | null): number | null => {
    if (value === null || value === undefined) return null;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
};

const mapSignup = (row: RawPartnerSignup): PartnerSignup => ({
    id: row.id,
    company: row.company,
    contactName: row.contact_name,
    city: row.city,
    email: row.email,
    whatsapp: row.whatsapp,
    partnerType: row.partner_type,
    activeClients: row.active_clients,
    fit: row.fit,
    webProfile: row.web_profile,
    potentialClient: row.potential_client,
    acceptedPrivacy: row.accepted_privacy,
    sourcePage: row.source_page,
    createdAt: row.created_at,
    linked: row.linked,
});

const mapReferral = (row: RawPartnerReferral): PartnerReferral => ({
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organizations?.name ?? null,
    partnerSignupId: row.partner_signup_id,
    partnerCompany: row.partner_company,
    partnerContactName: row.partner_contact_name,
    partnerEmail: row.partner_email,
    partnerWhatsapp: row.partner_whatsapp,
    rewardStatus: row.reward_status,
    rewardAmountUsd: toNumberOrNull(row.reward_amount_usd),
    secondPeriodFlaggedAt: row.second_period_flagged_at,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    linkedNote: row.linked_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

export const partnersClient = {
    async adminListPartnerSignups(): Promise<PartnerSignup[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { signups: RawPartnerSignup[] }>(FUNCTION_NAME, {
            action: "admin_list_partner_signups",
        }).then(ensureOk);
        return response.signups.map(mapSignup);
    },

    async adminListPartnerReferrals(): Promise<PartnerReferral[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { referrals: RawPartnerReferral[] }>(FUNCTION_NAME, {
            action: "admin_list_partner_referrals",
        }).then(ensureOk);
        return response.referrals.map(mapReferral);
    },

    async adminSearchOrganizations(query: string): Promise<OrganizationSearchResult[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { organizations: OrganizationSearchResult[] }>(FUNCTION_NAME, {
            action: "admin_search_organizations",
            query,
        }).then(ensureOk);
        return response.organizations;
    },

    async adminLinkPartnerReferral(input: {
        organizationId: string;
        partnerSignupId: string;
        linkedNote?: string;
    }): Promise<PartnerReferral> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { referral: RawPartnerReferral }>(FUNCTION_NAME, {
            action: "admin_link_partner_referral",
            organizationId: input.organizationId,
            partnerSignupId: input.partnerSignupId,
            linkedNote: input.linkedNote ?? "",
        }).then(ensureOk);
        return mapReferral(response.referral);
    },

    // Ya no ejecuta la decisión al llamarla: pasa por maker/checker — crea una
    // solicitud de aprobación pendiente que otra persona debe aprobar desde
    // /admin → Seguridad → Aprobaciones.
    async adminRequestPartnerRewardDecision(input: {
        referralId: string;
        rewardStatus: PartnerRewardDecision;
        rewardAmountUsd: number | null;
        decisionNote: string;
        stepUpChallengeId: string;
        reason: string;
    }): Promise<{ approvalRequestId: string; expiresAt: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; expiresAt: string }>(FUNCTION_NAME, {
            action: "admin_request_partner_reward_decision",
            referralId: input.referralId,
            rewardStatus: input.rewardStatus,
            rewardAmountUsd: input.rewardAmountUsd,
            decisionNote: input.decisionNote,
            stepUpChallengeId: input.stepUpChallengeId,
            reason: input.reason,
        }).then(ensureOk);
    },

    async adminDecidePartnerRewardApprovalRequest(
        approvalRequestId: string,
        decision: "approved" | "rejected",
        stepUpChallengeId: string,
    ): Promise<{ approvalRequestId: string; status: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; status: string }>(FUNCTION_NAME, {
            action: "admin_decide_approval_request",
            approvalRequestId,
            decision,
            stepUpChallengeId,
        }).then(ensureOk);
    },
};
