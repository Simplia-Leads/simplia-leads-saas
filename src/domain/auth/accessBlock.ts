import type { OrganizationAccessState } from "../billing/trialLifecycle";
import { canManageOrganization } from "./permissions";

/**
 * Qué pantalla de bloqueo ve una persona al entrar (2026-12-28, incidente de Metrovalores).
 *
 * Solo paga quien puede: el propietario y el administrador del negocio (el mismo criterio que `requireBillingManager`
 * en el servidor), y Simplia entrando como administrador. Ellos ven cómo pagar. Los demás —asesores, marketing,
 * administrador de proyecto, solo lectura— nunca ven un botón de pago ni el checkout: ven un mensaje simple que dice
 * qué pasa y quién lo resuelve.
 */
export const canPayForBusiness = (role: string | null | undefined, isAdminViewingAs: boolean): boolean =>
    isAdminViewingAs || canManageOrganization(role ?? null);

/** Por qué no entra alguien que no puede pagar (o que perdió su acceso, pague quien pague). */
export type TeamBlockReason =
    | "member_disabled"
    | "no_business"
    | "check_failed"
    | "payment_pending"
    | "canceled"
    | "trial_ended"
    | "payment_review";

export type BlockScreen =
    | { screen: "team"; reason: TeamBlockReason }
    /** Quien paga, con la suscripción suspendida o cancelada: «Ir a Facturación y pagar». */
    | { screen: "suspended"; status: "suspended" | "canceled" }
    /** Quien paga, con la prueba gratuita terminada o su pago en revisión: elegir plan y activar. */
    | { screen: "trial_payment" };

export interface AccessGateInput {
    role: string | null;
    isAdminViewingAs: boolean;
    organizationId: string | null;
    accessState: Pick<OrganizationAccessState, "status" | "reason"> | null;
    subscriptionStatus: "active" | "past_due" | "suspended" | "canceled" | null;
    paymentGateSatisfied: boolean;
    route: {
        isHelp: boolean;
        isBilling: boolean;
        isSettingsRoot: boolean;
        isActivationPlan: boolean;
    };
}

/** El bloqueo por haber perdido el acceso va antes que cualquier otro paso (roles, onboarding, pagos). */
export const isAccountAccessBlock = (block: BlockScreen | null): boolean =>
    block?.screen === "team" && (block.reason === "member_disabled" || block.reason === "no_business");

export const resolveBlockScreen = (input: AccessGateInput): BlockScreen | null => {
    const { accessState, route } = input;
    const payer = canPayForBusiness(input.role, input.isAdminViewingAs);

    // Sin acceso a su negocio: nadie ve pagos, tampoco un propietario desactivado (ese negocio ya no es suyo).
    if (accessState?.status === "no_access") {
        return { screen: "team", reason: accessState.reason === "member_disabled" ? "member_disabled" : "no_business" };
    }
    if (!accessState && !input.organizationId) return { screen: "team", reason: "no_business" };

    // Ayuda siempre queda abierta; Facturación, para quien paga, para que pueda regularizarse.
    const subscription = input.subscriptionStatus;
    if (subscription === "suspended" || subscription === "canceled") {
        if (route.isHelp) return null;
        if (!payer) return { screen: "team", reason: subscription === "suspended" ? "payment_pending" : "canceled" };
        if (route.isBilling || route.isSettingsRoot) return null;
        return { screen: "suspended", status: subscription };
    }

    if (accessState?.status === "payment_due" || accessState?.status === "payment_review") {
        if (route.isHelp) return null;
        if (!payer) return { screen: "team", reason: accessState.status === "payment_due" ? "trial_ended" : "payment_review" };
        if (route.isActivationPlan || route.isSettingsRoot) return null;
        return { screen: "trial_payment" };
    }

    // No se pudo leer el estado de acceso: nunca se adivina un pago pendiente.
    if (!accessState && !input.paymentGateSatisfied) return { screen: "team", reason: "check_failed" };
    return null;
};

export interface TeamBlockCopy {
    title: string;
    body: string;
    /** Botón para volver a comprobar (recarga). `null` si volver a intentar no cambia nada. */
    retryLabel: string | null;
}

const SUPPORT_EMAIL = "soporte@simplialeads.com";

/** Textos de la pantalla para quien no puede pagar. Ninguno manda a pagar: dicen quién lo resuelve. */
export const teamBlockCopy = (reason: TeamBlockReason, businessName?: string | null): TeamBlockCopy => {
    const name = (businessName ?? "").trim();
    const subject = name || "Tu negocio";
    const of = name ? `de ${name}` : "de tu negocio";
    switch (reason) {
        case "member_disabled":
            return {
                title: name ? `Tu acceso a ${name} está desactivado` : "Tu acceso está desactivado",
                body: "Pídele a un administrador de tu negocio que te lo devuelva en Ajustes → Equipo. Cuando lo haga, vuelve a entrar.",
                retryLabel: "Ya me lo devolvieron: volver a entrar",
            };
        case "no_business":
            return {
                title: "Tu cuenta no tiene acceso a ningún negocio",
                body: "Si trabajas en un negocio que usa SimpliaLeads, pide a su propietario o a un administrador que te invite.",
                retryLabel: null,
            };
        case "check_failed":
            return {
                title: "No pudimos comprobar tu acceso",
                body: `Puede ser un problema de conexión. Vuelve a intentarlo en un momento; si sigue igual, escríbenos a ${SUPPORT_EMAIL}.`,
                retryLabel: "Reintentar",
            };
        case "payment_pending":
            return {
                title: `${subject} tiene un pago pendiente`,
                body: "Para seguir usando SimpliaLeads, el propietario o un administrador debe pagarlo en Ajustes → Facturación. "
                    + "Cuando se confirme el pago, vuelves a entrar normal.",
                retryLabel: "Ya se pagó: volver a entrar",
            };
        case "canceled":
            return {
                title: `La suscripción ${of} está cancelada`,
                body: "Si necesitas seguir usando SimpliaLeads, habla con el propietario o con un administrador de tu negocio.",
                retryLabel: null,
            };
        case "trial_ended":
            return {
                title: `La prueba gratuita ${of} terminó`,
                body: "Para seguir usando SimpliaLeads, el propietario o un administrador debe activar un plan. "
                    + "Cuando se confirme el pago, vuelves a entrar normal.",
                retryLabel: "Ya se pagó: volver a entrar",
            };
        case "payment_review":
            return {
                title: `El pago ${of} está en revisión`,
                body: "Apenas Simplia lo confirme, vuelves a entrar normal.",
                retryLabel: "Volver a entrar",
            };
    }
};
