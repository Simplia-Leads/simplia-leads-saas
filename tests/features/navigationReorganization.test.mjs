import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    CUSTOMER_NAV_ITEMS,
    getCustomerNavItems,
    isCustomerNavItemActive,
} = jiti("../../src/features/navigation/model/customerNavigation.ts");
const {
    getDefaultSettingsPath,
    getVisibleSettingsSectionIds,
    settingsSectionFromPathname,
} = jiti("../../src/features/settings/model/settingsNavigation.ts");
const {
    ADMIN_PORTAL_TABS,
    COMPANIES_SUB_TABS,
    FINANCE_SUB_TABS,
} = jiti("../../src/features/admin/model/types.ts");

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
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

const context = (overrides = {}) => ({
    role: "company_admin",
    isAdminViewingAs: false,
    accessStatus: "active",
    subscriptionStatus: "active",
    planTier: "paid",
    ...overrides,
});

test("el sidebar administrativo conserva el orden exacto solicitado", () => {
    assert.deepEqual(
        CUSTOMER_NAV_ITEMS.map(({ label, href }) => [label, href]),
        [
            ["Dashboard", "/"],
            ["Aprobaciones", "/aprobaciones"],
            ["Ayuda", "/ayuda"],
            ["Ajustes", "/ajustes"],
            ["Asistente de Ventas", "/asistente-de-ventas"],
            ["Integraciones", "/integraciones"],
            ["Campañas", "/campanas"],
        ],
    );
    // Aprobaciones (2026-12-15) solo para administradores de leads: se pide aparte con `canApprove`.
    assert.equal(getCustomerNavItems(true).length, 6);
    assert.equal(getCustomerNavItems(true, true).length, 7);
    assert.deepEqual(getCustomerNavItems(false).map((item) => item.label), ["Dashboard", "Ayuda", "Ajustes"]);
    assert.equal(isCustomerNavItemActive("/ajustes/facturacion", "/ajustes"), true);
});

test("Ajustes muestra Elegir plan y oculta Facturación/Equipo durante trial y revisión", () => {
    for (const accessStatus of ["trial_active", "payment_due", "payment_review"]) {
        const ids = getVisibleSettingsSectionIds(context({ accessStatus, planTier: accessStatus === "trial_active" ? "trial" : "paid" }));
        assert.ok(ids.includes("elegir-plan"), accessStatus);
        assert.ok(!ids.includes("facturacion"), accessStatus);
        assert.ok(!ids.includes("equipo"), accessStatus);
    }
});

test("Ajustes oculta Elegir plan después de activar y conserva Facturación durante suspensión", () => {
    const active = getVisibleSettingsSectionIds(context());
    assert.ok(!active.includes("elegir-plan"));
    assert.ok(active.includes("facturacion"));
    assert.ok(active.includes("equipo"));
    assert.equal(
        getDefaultSettingsPath(context({ accessStatus: "suspended", subscriptionStatus: "suspended" })),
        "/ajustes/facturacion",
    );
});

test("operadores y view-as respetan permisos y tier efectivo", () => {
    assert.deepEqual(
        getVisibleSettingsSectionIds(context({ role: "operator" })),
        ["cuenta", "actividad"],
    );
    const trialViewAs = getVisibleSettingsSectionIds(context({
        role: "platform_admin",
        isAdminViewingAs: true,
        accessStatus: null,
        subscriptionStatus: null,
        planTier: "trial",
    }));
    assert.deepEqual(trialViewAs, ["cuenta", "actividad", "notificaciones", "elegir-plan"]);
    const paidViewAs = getVisibleSettingsSectionIds(context({
        role: "platform_admin",
        isAdminViewingAs: true,
        accessStatus: null,
        subscriptionStatus: null,
        planTier: "paid",
    }));
    assert.deepEqual(paidViewAs, ["cuenta", "actividad", "notificaciones", "facturacion", "equipo"]);
});

test("las subrutas de Ajustes son estables y el estado de pago decide la entrada", () => {
    assert.equal(settingsSectionFromPathname("/ajustes/notificaciones"), "notificaciones");
    assert.equal(settingsSectionFromPathname("/ajustes/desconocido"), null);
    assert.equal(getDefaultSettingsPath(context({ accessStatus: "trial_active", planTier: "trial" })), "/ajustes/cuenta");
    assert.equal(getDefaultSettingsPath(context({ accessStatus: "payment_due" })), "/ajustes/elegir-plan");
    assert.equal(getDefaultSettingsPath(context({ accessStatus: "payment_review" })), "/ajustes/elegir-plan");
});

test("las rutas antiguas redirigen conservando query y hash y PayPhone usa la ruta nueva", () => {
    const router = read("src/app/AppRouter.tsx");
    const redirect = read("src/app/PreservingRedirect.tsx");
    const settingsPage = read("src/features/settings/ui/SettingsPage.tsx");
    // El PayPhone-return cleanup vivía en FacturacionPage.tsx; se movió a
    // BillingPeriodsSection.tsx en la extracción de facturas (2026-08-06).
    const billing = read("src/features/billing/ui/BillingPeriodsSection.tsx");
    const paymentsApi = read("supabase/functions/payments-onboarding-api/index.ts");
    const billingEmails = read("supabase/functions/_shared/billing-emails.ts");
    const trialCleanup = read("supabase/functions/cleanup-expired-trials/index.ts");
    for (const [legacy, current] of [
        ["/facturacion", "/ajustes/facturacion"],
        ["/team", "/ajustes/equipo"],
        ["/activar-plan", "/ajustes/elegir-plan"],
    ]) {
        assert.ok(router.includes(`path=\"${legacy}\" element={<PreservingRedirect to=\"${current}\"`));
    }
    assert.ok(router.includes('path="bot" element={<PreservingRedirect to="/asistente-de-ventas"'));
    assert.match(settingsPage, /isLegacyBotRoute/);
    assert.match(redirect, /location\.search/);
    assert.match(redirect, /location\.hash/);
    assert.match(billing, /replaceState\(\{\}, '', '\/ajustes\/facturacion'\)/);
    assert.match(paymentsApi, /\/ajustes\/facturacion\?payphone_return=1/);
    assert.match(billingEmails, /\/ajustes\/facturacion/);
    assert.match(trialCleanup, /ctaPath: "\/ajustes\/elegir-plan"/);
});

test("el portal organiza Empresas y Finanzas, y Métricas ya no es un placeholder", () => {
    assert.deepEqual(ADMIN_PORTAL_TABS, ["overview", "companies", "finance", "support", "operations", "marketing", "partners", "legal", "security"]);
    assert.deepEqual(COMPANIES_SUB_TABS, ["subscriptions", "activations", "invoices"]);
    assert.deepEqual(FINANCE_SUB_TABS, ["plans", "metrics", "whatsapp_prices"]);
    const portal = read("src/features/admin/ui/AdminPortalPage.tsx");
    const detail = read("src/features/admin/ui/SubscriptionDetailSheet.tsx");
    const metrics = read("src/features/admin/ui/MetricsTab.tsx");
    for (const label of ["Empresas", "Finanzas", "Suscripciones", "Activaciones", "Facturas", "Planes", "Métricas", "Tarifas de WhatsApp"]) {
        assert.ok(portal.includes(`>${label}<`), label);
    }
    assert.match(detail, /onNavigateToOrg\("invoices", orgFilterForRow\)/);
    assert.match(detail, /onNavigateToOrg\("activations", orgFilterForRow, "payments"\)/);
    assert.match(detail, /onNavigateToOrg\("activations", orgFilterForRow, "chatwoot"\)/);
    assert.ok(portal.includes("<MetricsTab onNavigateToOrg={navigateToOrg} />"));
    // Métricas Financieras (docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md): ya no es
    // "Próximamente" — compone las 6 sub-pestañas reales sobre datos ya existentes.
    for (const panelImport of [
        "FinanceOverviewPanel",
        "FinanceRevenuePanel",
        "FinanceCollectionsPanel",
        "FinanceSubscriptionsPanel",
        "FinanceUsageDiscountsPanel",
        "FinanceTaxDocumentsPanel",
        "FinanceReportExportButton",
    ]) {
        assert.ok(metrics.includes(panelImport), panelImport);
    }
    assert.ok(!metrics.includes("Próximamente"), "MetricsTab ya no debe mostrar el placeholder viejo");
});

test("la UX del módulo y superficies relacionadas usa Asistente de Ventas", () => {
    const sources = [
        read("src/features/sales-assistant/ui/SalesAssistantPage.tsx"),
        read("src/features/sales-assistant/ui/ServiceHoursForm.tsx"),
        read("src/features/campaigns/ui/FollowUpCampaignForm.tsx"),
        read("src/shared/ui/conversation/ConversationComposer.tsx"),
    ].join("\n");
    assert.match(sources, /Asistente de Ventas/);
    for (const oldVisibleLabel of ["Disponibilidad del bot", "Bot activo", "Bot apagado", "Publicar versión del bot", "Apagar bot"]) {
        assert.ok(!sources.includes(oldVisibleLabel), oldVisibleLabel);
    }
    // El formulario de Telegram vive ahora en el diálogo genérico de conexión
    // (una sola tarjeta para los 6 canales), pero el vocabulario del bot de
    // Telegram sigue siendo el de BotFather y no el del Asistente de Ventas.
    const connectDialog = read("src/features/integrations/ui/ChannelConnectDialog.tsx");
    assert.match(connectDialog, /BotFather/);
    assert.match(connectDialog, /Token del bot/);
});
