// Tipos del módulo "Partners" (programa de referidos) en /admin. Ver el plan
// aprobado y docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md.

export interface PartnerSignup {
    id: string;
    company: string;
    contactName: string;
    city: string;
    email: string;
    whatsapp: string;
    partnerType: string;
    activeClients: string | null;
    fit: string;
    webProfile: string | null;
    potentialClient: string | null;
    acceptedPrivacy: boolean;
    sourcePage: string;
    createdAt: string;
    linked: boolean;
    // Onboarding del partner en la landing externa — solo llegan aquí signups
    // con assetsStatus === "uploaded" (el backend ya filtra), pero se
    // exponen igual por si el admin quiere ver cuándo se completó.
    assetsStatus: string | null;
    assetsUploadedAt: string | null;
    contractAcceptedAt: string | null;
    contractEmailStatus: string | null;
    payoutBank: string | null;
    payoutAccountNumber: string | null;
    payoutPaymentLink: string | null;
}

export type PartnerRewardStatus = "linked" | "flagged" | "pending_payment" | "paid" | "rejected";

export interface PartnerReferral {
    id: string;
    organizationId: string;
    organizationName: string | null;
    partnerSignupId: string;
    partnerCompany: string;
    partnerContactName: string;
    partnerEmail: string;
    partnerWhatsapp: string | null;
    rewardStatus: PartnerRewardStatus;
    rewardAmountUsd: number | null;
    secondPeriodFlaggedAt: string | null;
    decidedAt: string | null;
    decisionNote: string | null;
    rewardProofPath: string | null;
    partnerPayoutBank: string | null;
    partnerPayoutAccountNumber: string | null;
    partnerPayoutPaymentLink: string | null;
    linkedNote: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface OrganizationSearchResult {
    id: string;
    name: string;
    status: string;
}

export type PartnerRewardDecision = "pending_payment" | "paid" | "rejected";
