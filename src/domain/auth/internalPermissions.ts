// RBAC interno del portal /admin (staff de Simplia) — distinto del RBAC de
// negocio-cliente en permissions.ts/roleLabels.ts, que NO se toca aquí.
//
// `public.user_profiles.role === 'platform_admin'` sigue siendo el gate
// grueso ("es staff de Simplia"); los roles de este archivo son capacidades
// FINAS que se asignan por ENCIMA de ese gate (public.internal_role_assignments,
// migración 20260826120000). Un usuario puede tener varios roles internos.
//
// Espejo exacto en supabase/functions/_shared/internal-permissions.ts (Deno
// no puede importar de src/) — paridad verificada por
// tests/features/internalPermissionsParity.test.mjs. Roles y capacidades
// según PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §6/§7.

export type InternalRoleCode =
    | "platform_owner"
    | "security_admin"
    | "finance_admin"
    | "operations_admin"
    | "technical_admin"
    | "support_lead"
    | "support_agent"
    | "sales_onboarding_admin"
    | "marketing_admin"
    | "marketing_operator"
    | "auditor";

export const INTERNAL_ROLE_CODES: InternalRoleCode[] = [
    "platform_owner",
    "security_admin",
    "finance_admin",
    "operations_admin",
    "technical_admin",
    "support_lead",
    "support_agent",
    "sales_onboarding_admin",
    "marketing_admin",
    "marketing_operator",
    "auditor",
];

export const INTERNAL_ROLE_LABELS: Record<InternalRoleCode, string> = {
    platform_owner: "Propietario de plataforma",
    security_admin: "Administrador de seguridad",
    finance_admin: "Administrador financiero",
    operations_admin: "Administrador de operaciones",
    technical_admin: "Administrador técnico",
    support_lead: "Líder de soporte",
    support_agent: "Agente de soporte",
    sales_onboarding_admin: "Administrador comercial y onboarding",
    marketing_admin: "Administrador de marketing",
    marketing_operator: "Operador de marketing",
    auditor: "Auditor",
};

export const INTERNAL_ROLE_DESCRIPTIONS: Record<InternalRoleCode, string> = {
    platform_owner: "Gobierno general del producto y aprobación de acciones de máximo riesgo.",
    security_admin: "Identidad, accesos, sesiones, MFA y auditoría.",
    finance_admin: "Pagos, facturación y condiciones comerciales.",
    operations_admin: "Ciclo de vida operativo de cada cliente.",
    technical_admin: "Integraciones, automatizaciones y salud de servicios.",
    support_lead: "Calidad y administración del soporte.",
    support_agent: "Atención y resolución de tickets.",
    sales_onboarding_admin: "Conversión de pruebas y preparación del cliente.",
    marketing_admin: "Estrategia, configuración y aprobación operativa de campañas.",
    marketing_operator: "Preparación y ejecución cotidiana de comunicaciones.",
    auditor: "Revisión independiente de configuración, solicitudes y auditoría.",
};

export type InternalCapability =
    | "manage_internal_staff"
    | "view_audit_log"
    | "manage_clients"
    | "edit_clients_commercial"
    | "manage_finance"
    | "manage_plans"
    | "manage_discounts"
    | "manage_operations"
    | "manage_support"
    | "agent_support"
    | "manage_marketing"
    | "operate_marketing"
    | "approve_marketing_campaign"
    | "view_analytics"
    | "approve_critical_action"
    | "manage_partners"
    | "manage_legal_documents";

const ALL_CAPABILITIES: InternalCapability[] = [
    "manage_internal_staff",
    "view_audit_log",
    "manage_clients",
    "edit_clients_commercial",
    "manage_finance",
    "manage_plans",
    "manage_discounts",
    "manage_operations",
    "manage_support",
    "agent_support",
    "manage_marketing",
    "operate_marketing",
    "approve_marketing_campaign",
    "view_analytics",
    "approve_critical_action",
    "manage_partners",
    "manage_legal_documents",
];

/**
 * Matriz rol → capacidades. Fase A cubre solo lo necesario para gestión de
 * personal interno + auditoría de solo lectura; las capacidades financieras/
 * operativas/soporte/marketing se enganchan a cada pantalla real en la
 * Fase D, y "approve_critical_action" (aprobador de última instancia) se usa
 * recién en la Fase C (motor de aprobaciones maker/checker).
 */
export const ROLE_CAPABILITIES: Record<InternalRoleCode, InternalCapability[]> = {
    platform_owner: ALL_CAPABILITIES,
    security_admin: ["manage_internal_staff", "view_audit_log"],
    finance_admin: ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"],
    operations_admin: ["manage_clients", "view_analytics"],
    technical_admin: ["manage_operations", "view_analytics"],
    support_lead: ["manage_support", "view_analytics"],
    support_agent: ["agent_support"],
    sales_onboarding_admin: ["edit_clients_commercial", "manage_partners"],
    marketing_admin: ["manage_marketing", "approve_marketing_campaign", "view_analytics"],
    marketing_operator: ["operate_marketing"],
    auditor: ["view_audit_log", "view_analytics"],
};

const isInternalRoleCode = (value: string): value is InternalRoleCode =>
    (INTERNAL_ROLE_CODES as string[]).includes(value);

/** ¿Alguno de estos roles activos otorga la capacidad pedida? */
export function hasInternalCapability(
    roleCodes: readonly string[] | null | undefined,
    capability: InternalCapability,
): boolean {
    if (!roleCodes || roleCodes.length === 0) return false;
    return roleCodes.some((role) => isInternalRoleCode(role) && ROLE_CAPABILITIES[role].includes(capability));
}

/** Etiqueta en español de un rol interno. Devuelve el valor recibido si no se reconoce. */
export function internalRoleLabel(roleCode: string | null | undefined): string {
    if (!roleCode) return "Sin rol";
    return isInternalRoleCode(roleCode) ? INTERNAL_ROLE_LABELS[roleCode] : roleCode;
}

/** Descripción en español de un rol interno. Cadena vacía si no se reconoce. */
export function internalRoleDescription(roleCode: string | null | undefined): string {
    if (!roleCode || !isInternalRoleCode(roleCode)) return "";
    return INTERNAL_ROLE_DESCRIPTIONS[roleCode];
}
