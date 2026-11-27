import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    canAccessCriticalReportProfile,
    canManageOrganization,
    canConfigureMetaCapi,
    canConfigureMetaAds,
    canConfigureReportContext,
    canScheduleReports,
    getDefaultTab,
    getVisibleTabs,
    isAdmin,
} = jiti("../../src/domain/auth/permissions.ts");
const {
    canAccessCriticalReportProfile: canAccessCriticalReportProfileAtEdge,
} = jiti("../../supabase/functions/_shared/report-permissions.ts");
const {
    INVITABLE_ROLES,
    roleDescription,
    roleLabel,
} = jiti("../../src/domain/auth/roleLabels.ts");

const ALL_ROLES = [
    "platform_admin",
    "company_owner",
    "company_admin",
    "project_admin",
    "marketing",
    "operator",
    "viewer",
];

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

test("company and platform admins can configure report context", () => {
    assert.equal(isAdmin("platform_admin"), true);
    assert.equal(isAdmin("company_admin"), true);
    assert.equal(isAdmin("company_owner"), true);
    assert.equal(isAdmin("operator"), false);
    assert.equal(canConfigureReportContext("platform_admin"), true);
    assert.equal(canConfigureReportContext("company_admin"), true);
    assert.equal(canConfigureReportContext("operator"), false);
    assert.equal(canConfigureReportContext("marketing"), false);
});

test("only customer owners and company admins manage billing and team", () => {
    assert.equal(canManageOrganization("company_owner"), true);
    assert.equal(canManageOrganization("company_admin"), true);
    assert.equal(canManageOrganization("platform_admin"), false);
    assert.equal(canManageOrganization("project_admin"), false);
    assert.equal(canManageOrganization("marketing"), false);
    assert.equal(canManageOrganization("operator"), false);
    assert.equal(canManageOrganization("viewer"), false);
});

test("company and platform admins can configure Meta Ads", () => {
    assert.equal(canConfigureMetaAds("platform_admin"), true);
    assert.equal(canConfigureMetaAds("company_admin"), true);
    assert.equal(canConfigureMetaAds("operator"), false);
    assert.equal(canConfigureMetaAds("marketing"), false);
});

// Mismos roles que Meta Ads: los dos formularios viven juntos en la pestaña
// Meta de /integraciones (SL-PMO-014), abierta a company_owner/company_admin, y
// el backend (supabase/functions/meta-capi/index.ts) ya admitía company_admin.
// El dominio decía otra cosa y era la parte desalineada.
test("company and platform admins can configure Meta CAPI", () => {
    assert.equal(canConfigureMetaCapi("platform_admin"), true);
    assert.equal(canConfigureMetaCapi("company_owner"), true);
    assert.equal(canConfigureMetaCapi("company_admin"), true);
    assert.equal(canConfigureMetaCapi("project_admin"), false);
    assert.equal(canConfigureMetaCapi("operator"), false);
    assert.equal(canConfigureMetaCapi("marketing"), false);
});

test("operator sees reporting tab but only daily operations profile", () => {
    // Conversaciones entró el 2026-11-27: el asesor necesitaba un sitio donde atender al lead con el
    // historial delante. Entra en SUS leads y puede cambiar de asesor, quedando registrado quién
    // hizo qué. `marketing` NO lo tiene: si algún día alguien "unifica" los predicados de
    // `canUseConversationPanel`, esta línea es la que debe romperse antes que producción.
    assert.deepEqual(getVisibleTabs("operator"), ["followup", "chats", "performance", "reporting"]);
    assert.equal(getVisibleTabs("marketing").includes("chats"), false);
    // Sigue aterrizando en Seguimiento, que es su cola de trabajo.
    assert.equal(getDefaultTab("operator"), "followup");
    assert.equal(canAccessCriticalReportProfile("operator", "daily_operations"), true);
    assert.equal(canAccessCriticalReportProfile("operator", "management"), false);
    assert.equal(canAccessCriticalReportProfile("operator", "team_performance"), false);
    assert.equal(canAccessCriticalReportProfile("operator", "marketing_quality"), false);
});

test("marketing sees only funnel, trends, quality and reporting", () => {
    assert.deepEqual(getVisibleTabs("marketing"), ["funnel", "trends", "scoring", "reporting"]);
    assert.equal(getDefaultTab("marketing"), "funnel");
});

test("marketing sees only operations and lead-quality critical reports", () => {
    [canAccessCriticalReportProfile, canAccessCriticalReportProfileAtEdge].forEach((canAccess) => {
        assert.equal(canAccess("marketing", "daily_operations"), true);
        assert.equal(canAccess("marketing", "marketing_quality"), true);
        assert.equal(canAccess("marketing", "management"), false);
        assert.equal(canAccess("marketing", "team_performance"), false);
    });
    assert.equal(canScheduleReports("marketing"), true);
});

test("admins can access every critical report profile", () => {
    ["management", "daily_operations", "team_performance", "marketing_quality"].forEach((profileKey) => {
        assert.equal(canAccessCriticalReportProfile("platform_admin", profileKey), true);
        assert.equal(canAccessCriticalReportProfile("company_admin", profileKey), true);
    });
});

test("every role has a Spanish label and description, and no slug ever leaks", () => {
    ALL_ROLES.forEach((role) => {
        const label = roleLabel(role);
        assert.notEqual(label, role, `${role} muestra el slug crudo`);
        assert.ok(!label.includes("_"), `${role} muestra guiones bajos`);
        assert.ok(roleDescription(role).length > 20, `${role} no tiene descripción útil`);
    });
    assert.equal(roleLabel(null), "Sin rol");
    assert.equal(roleDescription(null), "");
    // Un rol desconocido se devuelve tal cual en vez de romper la pantalla.
    assert.equal(roleLabel("rol_inventado"), "rol_inventado");
    assert.equal(roleDescription("rol_inventado"), "");
});

test("the invitable roles offered in the UI are exactly the ones the backend accepts", () => {
    const source = readFileSync(
        fileURLToPath(new URL("../../supabase/functions/invite-organization-member/index.ts", import.meta.url)),
        "utf8",
    );
    const match = source.match(/const INVITABLE_ROLES\s*=\s*\[([^\]]*)\]/);
    assert.ok(match, "no se encontró INVITABLE_ROLES en invite-organization-member");
    const backendRoles = match[1]
        .split(",")
        .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    assert.deepEqual([...INVITABLE_ROLES].sort(), [...backendRoles].sort());
    // El propietario no se invita: se crea con el negocio.
    assert.ok(!INVITABLE_ROLES.includes("company_owner"));
    assert.ok(!INVITABLE_ROLES.includes("platform_admin"));
});

test("each role sees a distinct, non-empty slice of the dashboard", () => {
    const seen = new Map();
    ALL_ROLES.forEach((role) => {
        const tabs = getVisibleTabs(role);
        assert.ok(tabs.length > 0, `${role} no ve ninguna pestaña`);
        assert.ok(tabs.includes(getDefaultTab(role)), `${role} aterriza en una pestaña que no ve`);
        seen.set(role, tabs.join(","));
    });
    // Los roles restringidos no pueden coincidir entre sí ni con el set completo.
    assert.notEqual(seen.get("operator"), seen.get("marketing"));
    assert.notEqual(seen.get("viewer"), seen.get("company_admin"));
    assert.notEqual(seen.get("operator"), seen.get("company_admin"));
});

test("viewer is read-only: no management, no scheduling, no integrations", () => {
    assert.equal(canManageOrganization("viewer"), false);
    assert.equal(canScheduleReports("viewer"), false);
    assert.equal(canConfigureReportContext("viewer"), false);
    assert.equal(canConfigureMetaAds("viewer"), false);
    assert.equal(canConfigureMetaCapi("viewer"), false);
    assert.equal(isAdmin("viewer"), false);
});

test("project_admin configures the assistant but never billing or team", () => {
    assert.equal(canScheduleReports("project_admin"), true);
    assert.deepEqual(getVisibleTabs("project_admin"), getVisibleTabs("company_admin"));
    assert.equal(canManageOrganization("project_admin"), false);
    assert.equal(isAdmin("project_admin"), false);
});
