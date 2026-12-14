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
    // Decisión de contacto (partner_contact_decisions, proyecto principal):
    // ¿Simplia ya se reunió con el negocio referido y se suscribió? null =
    // pendiente (todavía no hubo esa reunión/decisión). Gate obligatorio
    // desde 2026-11-09: "Vincular" queda deshabilitado hasta "approved", y un
    // signup "rejected" nunca aparece en "Perfil público". Reemplaza el gate
    // anterior basado en el perfil público — ese es ahora independiente, solo
    // sobre la calidad de la ficha. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10.
    contactDecision: PartnerContactDecision | null;
}

export type PartnerContactDecision = "approved" | "rejected";

export type PartnerRewardStatus = "linked" | "flagged" | "pending_payment" | "paid" | "rejected";

export interface PartnerReferral {
    id: string;
    // Null cuando el negocio referido se borró: la llave es `on delete set null`
    // para que el pago al partner sobreviva al borrado (migración 20261214130000).
    organizationId: string | null;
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
    thirdPeriodFlaggedAt: string | null;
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

// Perfil público del partner (foto/descripción que se muestra en
// simpliaconsulting.com/partnernetwork) — asunto DISTINTO de PartnerSignup/
// PartnerReferral arriba, que son sobre vincular el partner a un negocio de
// SimpliaLeads. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8.
export type PartnerPublicProfileStatus = "pending_review" | "published" | "hidden" | "rejected";
export type PartnerPublicProfileDecision = "published" | "hidden" | "rejected";

export interface PartnerPublicProfile {
    id: string;
    partnerSignupId: string;
    displayName: string;
    description: string;
    logoContentType: string;
    logoSizeBytes: number;
    logoAlt: string;
    status: PartnerPublicProfileStatus;
    submittedAt: string;
    publishedAt: string | null;
    reviewedAt: string | null;
    reviewNotes: string | null;
    // Del signup asociado (partner_signup_id), traído por el backend en la
    // misma respuesta — para no obligar a la UI a cruzar con "Nuevos registros".
    partnerCompany: string | null;
    partnerContactName: string | null;
    partnerEmail: string | null;
}
