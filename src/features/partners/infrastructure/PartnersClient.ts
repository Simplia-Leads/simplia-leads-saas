import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import { supabase } from "@/lib/supabase";
import type {
    OrganizationSearchResult,
    PartnerContactDecision,
    PartnerPublicProfile,
    PartnerPublicProfileDecision,
    PartnerReferral,
    PartnerRewardDecision,
    PartnerSignup,
} from "../model/types";

const FUNCTION_NAME = "partners-api";
const REWARD_PROOF_BUCKET = "partner-reward-proofs";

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
    linked_organization_id: string | null;
    linked_organization_name: string | null;
    assets_status: string | null;
    assets_uploaded_at: string | null;
    contract_accepted_at: string | null;
    contract_email_status: string | null;
    payout_bank: string | null;
    payout_account_number: string | null;
    payout_payment_link: string | null;
    contact_decision: string | null;
}

interface RawPartnerReferral {
    id: string;
    organization_id: string | null;
    organizations: { name: string } | null;
    // Nombre congelado en la fila. Es la única fuente cuando el negocio se borró
    // (`organization_id` queda null y el embed `organizations(name)` no devuelve nada).
    organization_name: string | null;
    partner_signup_id: string;
    partner_company: string;
    partner_contact_name: string;
    partner_email: string;
    partner_whatsapp: string | null;
    partner_city: string | null;
    partner_type: string | null;
    partner_active_clients: string | null;
    partner_fit: string | null;
    partner_web_profile: string | null;
    partner_potential_client: string | null;
    partner_source_page: string | null;
    partner_signup_created_at: string | null;
    partner_payout_bank: string | null;
    partner_payout_account_number: string | null;
    partner_payout_payment_link: string | null;
    reward_status: PartnerReferral["rewardStatus"];
    reward_amount_usd: number | string | null;
    reward_proof_path: string | null;
    third_period_flagged_at: string | null;
    decided_at: string | null;
    decision_note: string | null;
    linked_note: string | null;
    created_at: string;
    updated_at: string;
    pending_approval_request_id: string | null;
    pending_approval_reward_status: string | null;
}

interface RawPartnerPublicProfile {
    id: string;
    partner_signup_id: string;
    display_name: string;
    description: string;
    logo_content_type: string;
    logo_size_bytes: number;
    logo_alt: string;
    status: PartnerPublicProfile["status"];
    submitted_at: string;
    published_at: string | null;
    reviewed_at: string | null;
    review_notes: string | null;
    partner_company: string | null;
    partner_contact_name: string | null;
    partner_email: string | null;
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
    linkedOrganizationId: row.linked_organization_id,
    linkedOrganizationName: row.linked_organization_name,
    assetsStatus: row.assets_status,
    assetsUploadedAt: row.assets_uploaded_at,
    contractAcceptedAt: row.contract_accepted_at,
    contractEmailStatus: row.contract_email_status,
    payoutBank: row.payout_bank,
    payoutAccountNumber: row.payout_account_number,
    payoutPaymentLink: row.payout_payment_link,
    contactDecision: (row.contact_decision as PartnerContactDecision | null) ?? null,
});

const mapReferral = (row: RawPartnerReferral): PartnerReferral => ({
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organizations?.name ?? row.organization_name ?? null,
    partnerSignupId: row.partner_signup_id,
    partnerCompany: row.partner_company,
    partnerContactName: row.partner_contact_name,
    partnerEmail: row.partner_email,
    partnerWhatsapp: row.partner_whatsapp,
    partnerCity: row.partner_city,
    partnerType: row.partner_type,
    partnerActiveClients: row.partner_active_clients,
    partnerFit: row.partner_fit,
    partnerWebProfile: row.partner_web_profile,
    partnerPotentialClient: row.partner_potential_client,
    partnerSourcePage: row.partner_source_page,
    partnerSignupCreatedAt: row.partner_signup_created_at,
    partnerPayoutBank: row.partner_payout_bank,
    partnerPayoutAccountNumber: row.partner_payout_account_number,
    partnerPayoutPaymentLink: row.partner_payout_payment_link,
    rewardStatus: row.reward_status,
    rewardAmountUsd: toNumberOrNull(row.reward_amount_usd),
    rewardProofPath: row.reward_proof_path,
    thirdPeriodFlaggedAt: row.third_period_flagged_at,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    linkedNote: row.linked_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pendingApprovalRequestId: row.pending_approval_request_id,
    pendingApprovalRewardStatus: (row.pending_approval_reward_status as PartnerRewardDecision | null) ?? null,
});

const mapPartnerPublicProfile = (row: RawPartnerPublicProfile): PartnerPublicProfile => ({
    id: row.id,
    partnerSignupId: row.partner_signup_id,
    displayName: row.display_name,
    description: row.description,
    logoContentType: row.logo_content_type,
    logoSizeBytes: row.logo_size_bytes,
    logoAlt: row.logo_alt,
    status: row.status,
    submittedAt: row.submitted_at,
    publishedAt: row.published_at,
    reviewedAt: row.reviewed_at,
    reviewNotes: row.review_notes,
    partnerCompany: row.partner_company,
    partnerContactName: row.partner_contact_name,
    partnerEmail: row.partner_email,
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

    // Re-lee el signup del proyecto externo y sobrescribe el snapshot local —
    // para cuando el partner llenó datos (p. ej. de cobro) DESPUÉS de haber
    // quedado vinculado, que de otro modo se quedan en null para siempre
    // (el snapshot es deliberadamente de una sola vez, ver el comentario en
    // partners-api/index.ts).
    async adminRefreshPartnerReferralSnapshot(referralId: string): Promise<PartnerReferral> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { referral: RawPartnerReferral }>(FUNCTION_NAME, {
            action: "admin_refresh_partner_referral_snapshot",
            referralId,
        }).then(ensureOk);
        return mapReferral(response.referral);
    },

    // ¿Simplia ya se reunió con el negocio referido y se suscribió? Gate
    // previo a vincular y a revisar la ficha pública — ver
    // docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10. Un solo admin decide,
    // sin step-up ni maker/checker (no mueve dinero por sí misma).
    async adminDecidePartnerContact(input: {
        partnerSignupId: string;
        decision: PartnerContactDecision;
        decisionNote?: string;
    }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_decide_partner_contact",
            partnerSignupId: input.partnerSignupId,
            decision: input.decision,
            decisionNote: input.decisionNote ?? "",
        }).then(ensureOk);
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
        rewardProofPath: string | null;
        stepUpChallengeId: string;
        reason: string;
    }): Promise<{ approvalRequestId: string; expiresAt: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; expiresAt: string }>(FUNCTION_NAME, {
            action: "admin_request_partner_reward_decision",
            referralId: input.referralId,
            rewardStatus: input.rewardStatus,
            rewardAmountUsd: input.rewardAmountUsd,
            decisionNote: input.decisionNote,
            rewardProofPath: input.rewardProofPath,
            stepUpChallengeId: input.stepUpChallengeId,
            reason: input.reason,
        }).then(ensureOk);
    },

    // Sube el comprobante de la transferencia (PNG/JPG/PDF, hasta 5 MB) antes
    // de solicitar la decisión "pagado" — mismo patrón de dos pasos que
    // SupportClient.uploadAttachment: signed URL vía la Edge Function, el
    // archivo sube directo a Storage y nunca pasa por el backend.
    async adminUploadPartnerRewardProof(referralId: string, file: File): Promise<string> {
        const upload = await invokeAuthenticatedFunction<ApiBaseResponse & { storagePath: string; token: string }>(FUNCTION_NAME, {
            action: "admin_create_partner_reward_proof_upload",
            referralId,
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
        }).then(ensureOk);
        const { error } = await supabase.storage.from(REWARD_PROOF_BUCKET).uploadToSignedUrl(upload.storagePath, upload.token, file, {
            contentType: file.type,
        });
        if (error) throw new Error(error.message);
        return upload.storagePath;
    },

    async adminGetPartnerRewardProofUrl(referralId: string): Promise<string> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { url: string }>(FUNCTION_NAME, {
            action: "admin_get_partner_reward_proof_url",
            referralId,
        }).then(ensureOk);
        return response.url;
    },

    // Para cuando solo se tiene el storagePath CONGELADO en el payload de una
    // approval_request aún pendiente (Seguridad → Aprobaciones) — antes de
    // aprobarla, partner_referrals.reward_proof_path todavía es null, así
    // que adminGetPartnerRewardProofUrl(referralId) fallaba con "todavía no
    // tiene comprobante" aunque el archivo sí existiera en Storage.
    async adminGetPartnerRewardProofUrlByPath(storagePath: string): Promise<string> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { url: string }>(FUNCTION_NAME, {
            action: "admin_get_partner_reward_proof_url",
            storagePath,
        }).then(ensureOk);
        return response.url;
    },

    // Perfil público (foto/descripción en simpliaconsulting.com/partnernetwork)
    // — asunto distinto de "Nuevos registros"/"Vinculados" arriba. Ver
    // docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8.
    async adminListPartnerPublicProfiles(): Promise<PartnerPublicProfile[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { profiles: RawPartnerPublicProfile[] }>(FUNCTION_NAME, {
            action: "admin_list_partner_public_profiles",
        }).then(ensureOk);
        return response.profiles.map(mapPartnerPublicProfile);
    },

    async adminDecidePartnerPublicProfile(input: {
        partnerPublicProfileId: string;
        decision: PartnerPublicProfileDecision;
        reviewNotes?: string;
    }): Promise<PartnerPublicProfile> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { profile: RawPartnerPublicProfile }>(FUNCTION_NAME, {
            action: "admin_decide_partner_public_profile",
            partnerPublicProfileId: input.partnerPublicProfileId,
            decision: input.decision,
            reviewNotes: input.reviewNotes ?? "",
        }).then(ensureOk);
        return mapPartnerPublicProfile(response.profile);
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
