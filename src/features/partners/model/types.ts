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
    // A qué negocio quedó vinculado este signup (null si linked=false). Un
    // mismo signup solo puede vincularse a UN negocio (partner_signup_id es
    // unique en partner_referrals) — si el mismo partner refirió más de un
    // negocio, aparece como filas distintas en esta lista, cada una con su
    // propio linkedOrganizationName.
    linkedOrganizationId: string | null;
    linkedOrganizationName: string | null;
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
    // Snapshot completo del signup al vincular — "toda la info que se
    // recogió" del partner, para no tener que volver a leer el proyecto
    // externo una vez vinculado.
    partnerCity: string | null;
    partnerType: string | null;
    partnerActiveClients: string | null;
    partnerFit: string | null;
    partnerWebProfile: string | null;
    partnerPotentialClient: string | null;
    partnerSourcePage: string | null;
    partnerSignupCreatedAt: string | null;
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
    // Si YA existe una decisión pedida y esperando aprobación de otra
    // persona (maker/checker) — sin esto, "Vinculados" seguía mostrando el
    // mismo badge de siempre después de pedir "Marcar pagado", sin ninguna
    // señal de que la solicitud está en /admin → Seguridad → Aprobaciones.
    pendingApprovalRequestId: string | null;
    pendingApprovalRewardStatus: PartnerRewardDecision | null;
}

export interface OrganizationSearchResult {
    id: string;
    name: string;
    status: string;
}

export type PartnerRewardDecision = "pending_payment" | "paid" | "rejected";
