/**
 * La arquitectura es ley (decisión del dueño, 2026-12-27): «las mejores arquitecturas, clean code, patrones… una
 * ley que sí o sí se debe de cumplir». Esta prueba la hace cumplir sola, en cada PR:
 *
 *   1. Capas de src/ (`scripts/lib/architecture.mjs`, `LAYER_RULES`): `domain` no importa nada de arriba,
 *      `application` solo `domain`, `infrastructure` nunca una pantalla, `shared` recibe lo que necesita por props,
 *      un módulo de `features` no importa otro, y `domain`/`application` no importan paquetes (ni React ni Supabase).
 *   2. Solo los adaptadores usan el cliente de Supabase: una pantalla o un hook llama a un cliente de
 *      `infrastructure/`, nunca a la base (la regla «`supabase.from` nunca en una pantalla» de CLAUDE.md).
 *   3. Tamaño: ningún archivo nuevo pasa de MAX_FILE_LINES líneas, y los que ya pasaban solo pueden achicarse.
 *
 * Las excepciones de hoy quedan abajo, en listas que solo se achican, igual que `PENDIENTES` de
 * `typecheck-functions.mjs`: una dependencia nueva que rompe una capa falla, y una excepción arreglada también
 * falla hasta que se borra de la lista (así nadie la puede reintroducir). El plan para vaciarlas, después de
 * «a producción», está en PROJECT_STATUS.md §«Pendiente y planeado».
 *
 * Por qué así: docs/architecture/Manual_Arquitectura_Contrato.md y docs/architecture/REVISION_ARQUITECTURA_2026-12-27.md.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
    importGraph,
    importSpecifiers,
    layerOf,
    layerViolations,
    lineCount,
    MAX_FILE_LINES,
    oversizedFiles,
    packageViolations,
    supabaseClientViolations,
} from "../../scripts/lib/architecture.mjs";
import { moduleImports } from "../../scripts/lib/module-imports.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Las dependencias que hoy rompen una capa. Solo se borran: nunca se agrega una. */
const KNOWN_EXCEPTIONS = Object.freeze([
    // --- Entre módulos de features (60). Se resuelven por grupo después de «a producción» ---------------------
    // El cliente y los tipos de cobro viven dentro de payments-onboarding y los usan admin, billing y AuthContext:
    // van a src/infrastructure/payments/ y src/domain/billing/.
    "features/admin/model/statusLabels.ts -> features/payments-onboarding/model/types.ts",
    "features/admin/ui/InvoicesTab.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/admin/ui/InvoicesTab.tsx -> features/payments-onboarding/model/types.ts",
    "features/admin/ui/OnboardingSecondInstallmentSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/admin/ui/PaymentReviewDialog.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/admin/ui/PaymentReviewDialog.tsx -> features/payments-onboarding/model/types.ts",
    "features/admin/ui/PaymentsReviewTab.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/admin/ui/PaymentsReviewTab.tsx -> features/payments-onboarding/model/types.ts",
    "features/admin/ui/security/ApprovalsPanel.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/model/oneTimeChargeState.ts -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/BillingPeriodsSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/InvoiceDetailDialog.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/InvoicesSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/MemberPaymentBlock.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/MemberPaymentBlock.tsx -> features/payments-onboarding/infrastructure/payphoneCajitaReturn.ts",
    "features/billing/ui/PendingChargesSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/PlanUsageSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/QualifiedLeadsEvidenceSection.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/billing/ui/UsageAlertsBanner.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    "features/admin/ui/OnboardingSecondInstallmentSection.tsx -> features/billing/model/oneTimeChargeState.ts",
    // El cliente y los tipos de partners: a src/infrastructure/partners/ y src/domain/partners/.
    "features/admin/model/statusLabels.ts -> features/partners/model/types.ts",
    "features/admin/ui/partners/OrganizationPicker.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/OrganizationPicker.tsx -> features/partners/model/types.ts",
    "features/admin/ui/partners/PartnerContactDecisionDialog.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/PartnerContactDecisionDialog.tsx -> features/partners/model/types.ts",
    "features/admin/ui/partners/PartnerLinkDialog.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/PartnerLinkDialog.tsx -> features/partners/model/types.ts",
    "features/admin/ui/partners/PartnerPublicProfileReviewDialog.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/PartnerPublicProfileReviewDialog.tsx -> features/partners/model/types.ts",
    "features/admin/ui/partners/PartnerReferralDialog.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/PartnerReferralDialog.tsx -> features/partners/model/types.ts",
    "features/admin/ui/partners/PartnersTab.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/partners/PartnersTab.tsx -> features/partners/model/types.ts",
    "features/admin/ui/security/ApprovalRequestDetailDialog.tsx -> features/partners/infrastructure/PartnersClient.ts",
    "features/admin/ui/security/ApprovalRequestDetailDialog.tsx -> features/partners/model/types.ts",
    "features/admin/ui/security/ApprovalsPanel.tsx -> features/partners/infrastructure/PartnersClient.ts",
    // La configuración del asistente reutiliza el modelo, los tipos y el cliente del onboarding: lo común va a
    // src/domain/bre/, src/infrastructure/ y src/shared/.
    "features/followup/hooks/useAppointmentStatusEvent.ts -> features/onboarding-bre/infrastructure/OnboardingBreApiClient.ts",
    "features/integrations/ui/EmailCalendarIntegrationsTab.tsx -> features/onboarding-bre/model/onboardingBreModel.ts",
    "features/sales-assistant/domain/botSettings.ts -> features/onboarding-bre/domain/types.ts",
    "features/sales-assistant/ui/BotStructuredForms.tsx -> features/onboarding-bre/model/onboardingBreModel.ts",
    "features/sales-assistant/ui/BotTextForms.tsx -> features/onboarding-bre/model/onboardingBreModel.ts",
    "features/sales-assistant/ui/BusinessContextForm.tsx -> features/onboarding-bre/ui/shared/wizardShared.tsx",
    "features/sales-assistant/ui/BusinessDataForm.tsx -> features/onboarding-bre/model/onboardingBreModel.ts",
    "features/sales-assistant/ui/ObjectiveSwitchCard.tsx -> features/onboarding-bre/infrastructure/OnboardingBreApiClient.ts",
    // Los lectores de Excel de la importación los usan la venta manual y Marketing: a src/domain/import/.
    "features/admin/ui/marketing/ContactImportDialog.tsx -> features/import/model/importParser.ts",
    "features/manual-sale/components/ManualSaleDialog.tsx -> features/import/model/importNormalizers.ts",
    "features/manual-sale/model/manualSaleBulkParser.ts -> features/import/model/importNormalizers.ts",
    "features/manual-sale/model/manualSaleBulkParser.ts -> features/import/model/importParser.ts",
    "features/manual-sale/model/manualSaleValidation.ts -> features/import/model/importNormalizers.ts",
    // Pantallas que montan piezas de otro módulo: la composición va en components/ o pages/, o la pieza a shared/.
    "features/admin/ui/finance/FinanceReportExportButton.tsx -> features/reporting/model/financeReportWorkbookBuilder.ts",
    "features/conversations/components/AvailabilityRequestsBanner.tsx -> features/approvals/model/approvalsModel.ts",
    "features/conversations/components/ConversationsLayer.tsx -> features/followup/hooks/useLeadWorkflowUpdate.ts",
    "features/conversations/components/ConversationsLayer.tsx -> features/import/index.ts",
    "features/conversations/components/ConversationsLayer.tsx -> features/manual-sale/components/ManualSaleDialog.tsx",
    "features/dashboard/components/TabExportMenu.tsx -> features/meta-ads/hooks/useMetaCampaignInsights.ts",
    "features/dashboard/components/TrendLayer.tsx -> features/meta-ads/components/MetaCampaignInsightsTable.tsx",
    "features/followup/components/LeadActionQueue.tsx -> features/dashboard/components/TabExportMenu.tsx",
    "features/followup/components/LeadActionQueue.tsx -> features/dashboard/hooks/useDashboardData.ts",
    "features/reporting/components/CriticalReportProfiles.tsx -> features/dashboard/components/TabExportMenu.tsx",
    "features/scoring/components/LeadScoringLayer.tsx -> features/followup/hooks/useLeadWorkflowUpdate.ts",

    // --- Capas de transición que importan hacia arriba (10) ------------------------------------------------------
    // Fachadas viejas de lib/ que reexportan la importación y los reportes: se van cuando sus lectores importen
    // el módulo directo o cuando esos lectores bajen a domain/.
    "lib/leadImport.ts -> features/import/domain/importTypes.ts",
    "lib/leadImport.ts -> features/import/model/importNormalizers.ts",
    "lib/leadImport.ts -> features/import/model/importParser.ts",
    "lib/reportExport.ts -> features/reporting/domain/reportTypes.ts",
    "lib/reportExport.ts -> features/reporting/model/reportExportModel.ts",
    "lib/reportExport.ts -> features/reporting/model/reportRowBuilders.ts",
    "lib/reportExport.ts -> features/reporting/model/reportWorkbookBuilders.ts",
    // approvalsModel usa lib/windowedList y los puertos de application: no cabe ni en domain ni en application.
    "hooks/useApprovals.ts -> features/approvals/model/approvalsModel.ts",
    // AuthContext lee el estado del cobro: se va con el cliente de cobros (primer grupo).
    "context/AuthContext.tsx -> features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts",
    // La vista de Simplia dentro de un negocio precarga el panel: lazyRoutes importa components/, no puede bajar.
    "features/admin/ui/AdminOrgDashboardView.tsx -> app/lazyRoutes.ts",

    // --- Infraestructura que usa shared (1) -------------------------------------------------------------------
    // messageTraffic cuenta el tráfico por día con lib/guayaquilTime (huso fijo de Ecuador). Baja a domain/ cuando
    // use el huso del negocio (bre.agenda_configs.timezone): habrá clientes fuera de Ecuador.
    "infrastructure/supabase/SupabaseDashboardReadClient.ts -> shared/conversation/messageTraffic.ts",
]);

/** Los que hoy usan el cliente de Supabase sin ser adaptadores. Solo se borran. */
const KNOWN_SUPABASE_CLIENT_USERS = Object.freeze([
    // Los pasos de seguridad de /admin hablan directo con supabase.auth.mfa: van a un cliente de autenticación.
    "features/admin/ui/security/MfaGate.tsx",
    "features/admin/ui/security/SessionsPanel.tsx",
    "features/admin/ui/security/StepUpDialog.tsx",
    // Hooks que consultan la base sin pasar por un cliente.
    "features/followup/hooks/useFollowupAttributeDefinitions.ts",
    "features/followup/hooks/useLeadWorkflowUpdate.ts",
    "features/reporting/hooks/useReportingState.ts",
    // Páginas públicas y de contraseña: supabase.auth y functions.invoke directos.
    "pages/ConfirmEmailChangePage.tsx",
    "pages/ResetPassword.tsx",
    "pages/UnsubscribePage.tsx",
]);

/**
 * Los archivos escritos a mano que hoy pasan de MAX_FILE_LINES líneas, con su tope: el tamaño de hoy. Solo pueden
 * achicarse; al achicarse, su tope baja al tamaño nuevo, y al bajar de MAX_FILE_LINES salen de la lista.
 */
const OVERSIZED = Object.freeze({
    "supabase/functions/onboarding-bre-api/index.ts": 9369,
    "supabase/functions/organization-integrations-api/index.ts": 5637,
    "supabase/functions/payments-onboarding-api/index.ts": 5142,
    "supabase/functions/_shared/ai-reporting.ts": 2267,
    "supabase/functions/send-scheduled-reports/index.ts": 1952,
    "supabase/functions/qualification-runtime-api/index.ts": 1875,
    "supabase/functions/invite-organization-member/index.ts": 1441,
    "supabase/functions/support-api/index.ts": 1489,
    "scripts/verify-n8n.mjs": 1380,
    "supabase/functions/chatwoot-sync/index.ts": 1344,
    "supabase/functions/meta-capi/index.ts": 1336,
    "supabase/functions/campaigns-api/index.ts": 1237,
    "supabase/functions/lead-payments-api/index.ts": 1151,
    "src/features/conversations/components/ConversationsLayer.tsx": 1150,
    "supabase/functions/chatwoot-label-webhook/index.ts": 1136,
    "supabase/functions/partners-api/index.ts": 1127,
    "src/features/admin/ui/operations/OperationsTab.tsx": 1115,
    // El motor de calificación del navegador y el de Deno: mismo cuerpo, solo cambian las rutas de import. Se parten juntos.
    "src/domain/bre/qualifyingRuntime.ts": 1098,
    "supabase/functions/_shared/qualifying-runtime.ts": 1098,
    "src/infrastructure/supabase/CampaignsClient.ts": 1090,
    "src/features/onboarding-bre/model/onboardingBreModel.ts": 1078,
    "supabase/functions/lead-workflow-api/index.ts": 1064,
    "supabase/functions/marketing-api/index.ts": 1061,
    "src/pages/CheckoutPage.tsx": 1030,
    "scripts/qualification/fix-welcome-labels-all-businesses-2026-10-14.mjs": 1027,
});

const edges = importGraph(ROOT);
const violations = layerViolations(edges);

test("ninguna dependencia nueva rompe una capa", () => {
    const known = new Set(KNOWN_EXCEPTIONS);
    const added = violations.filter((violation) => !known.has(violation));
    assert.deepEqual(added, [], [
        "Estas dependencias rompen la regla de capas (scripts/lib/architecture.mjs, LAYER_RULES):",
        ...added.map((violation) => `  ${violation}`),
        "No las agregues a KNOWN_EXCEPTIONS: mueve lo compartido a domain/ o shared/, pasa el dato o el cliente por",
        "props, o compón las piezas en app/, pages/ o components/. Explicación: docs/architecture/Manual_Arquitectura_Contrato.md.",
    ].join("\n"));
});

test("una excepción arreglada sale de la lista, para que nadie la reintroduzca", () => {
    const current = new Set(violations);
    const fixed = KNOWN_EXCEPTIONS.filter((exception) => !current.has(exception));
    assert.deepEqual(fixed, [], `Ya no existen: bórralas de KNOWN_EXCEPTIONS.\n${fixed.join("\n")}`);
    assert.equal(new Set(KNOWN_EXCEPTIONS).size, KNOWN_EXCEPTIONS.length, "KNOWN_EXCEPTIONS tiene repetidas");
});

test("solo los adaptadores usan el cliente de Supabase: una pantalla o un hook llama a un cliente", () => {
    const users = supabaseClientViolations(edges);
    const known = new Set(KNOWN_SUPABASE_CLIENT_USERS);
    assert.deepEqual(users.filter((file) => !known.has(file)), [],
        "Estos archivos importan lib/supabase sin ser adaptadores. Pon la consulta en un cliente de infrastructure/ y llámalo.");
    const fixed = KNOWN_SUPABASE_CLIENT_USERS.filter((file) => !users.includes(file));
    assert.deepEqual(fixed, [], `Ya no lo usan: bórralos de KNOWN_SUPABASE_CLIENT_USERS.\n${fixed.join("\n")}`);
});

test("domain y application son TypeScript puro: no importan paquetes", () => {
    assert.deepEqual(packageViolations(edges), []);
});

test("el grafo ve todo src/ (si un cambio de carpetas lo dejara ciego, esta prueba no serviría)", () => {
    const layers = new Set(edges.map((edge) => layerOf(edge.from)));
    for (const layer of ["domain", "application", "infrastructure", "shared", "features", "ui-kit", "app", "pages"]) {
        assert.ok(layers.has(layer), `no encontré imports en la capa ${layer}`);
    }
    assert.ok(edges.length > 3000, `solo ${edges.length} imports: ¿cambió la forma de importar?`);
});

test("las reglas atrapan lo que dicen", () => {
    const breaks = (from, to) => layerViolations([{ from, to }]).length === 1;
    // domain y application
    assert.ok(breaks("domain/a.ts", "features/x/b.ts"));
    assert.ok(breaks("domain/a.ts", "lib/b.ts"));
    assert.ok(!breaks("domain/a.ts", "domain/b.ts"));
    assert.ok(breaks("application/a.ts", "infrastructure/b.ts"));
    assert.ok(breaks("application/a.ts", "context/b.tsx"));
    assert.ok(!breaks("application/a.ts", "domain/b.ts"));
    // infrastructure: nunca una pantalla ni shared
    assert.ok(breaks("infrastructure/a.ts", "features/x/b.ts"));
    assert.ok(breaks("infrastructure/a.ts", "shared/b.ts"));
    assert.ok(breaks("infrastructure/a.ts", "context/b.tsx"));
    assert.ok(!breaks("infrastructure/a.ts", "lib/supabase.ts"));
    assert.ok(!breaks("infrastructure/a.ts", "config.ts"));
    // shared: recibe por props, no llama a la infraestructura ni lee un contexto
    assert.ok(breaks("shared/a.tsx", "infrastructure/b.ts"));
    assert.ok(breaks("shared/a.tsx", "context/b.tsx"));
    assert.ok(breaks("shared/a.tsx", "hooks/b.ts"));
    assert.ok(breaks("shared/a.tsx", "features/x/b.ts"));
    assert.ok(!breaks("shared/a.tsx", "domain/b.ts"));
    assert.ok(!breaks("shared/a.tsx", "components/ui/button.tsx"));
    // el kit base solo sus tres utilidades
    assert.ok(!breaks("components/ui/a.tsx", "lib/utils.ts"));
    assert.ok(breaks("components/ui/a.tsx", "lib/leadDisplay.ts"));
    assert.ok(breaks("components/ui/a.tsx", "domain/b.ts"));
    // features: dentro del mismo módulo sí, otro módulo o app/pages no
    assert.ok(!breaks("features/a/x.ts", "features/a/y.ts"));
    assert.ok(breaks("features/a/x.ts", "features/b/y.ts"));
    assert.ok(breaks("features/a/x.ts", "app/lazyRoutes.ts"));
    assert.ok(breaks("features/a/x.ts", "pages/P.tsx"));
    // las capas de transición no importan hacia arriba
    assert.ok(breaks("lib/a.ts", "features/b/y.ts"));
    assert.ok(breaks("hooks/a.ts", "app/b.ts"));
    assert.ok(breaks("context/a.tsx", "pages/b.tsx"));
    assert.ok(breaks("services/a.ts", "features/b/y.ts"));
    // las que componen pueden usar todo
    assert.ok(!breaks("app/a.tsx", "features/b/y.ts"));
    assert.ok(!breaks("pages/a.tsx", "features/b/y.ts"));
    assert.ok(!breaks("components/DashboardLayout.tsx", "features/b/y.ts"));
    // paquetes
    assert.deepEqual(packageViolations([{ from: "domain/a.ts", pkg: "react" }]), ["domain/a.ts -> react"]);
    assert.deepEqual(packageViolations([{ from: "application/a.ts", pkg: "@supabase/supabase-js" }]).length, 1);
    assert.deepEqual(packageViolations([{ from: "shared/a.tsx", pkg: "react" }]), []);
    // el cliente de Supabase
    const usesClient = (from) => supabaseClientViolations([{ from, to: "lib/supabase.ts" }]).length === 1;
    assert.ok(usesClient("features/x/ui/A.tsx"));
    assert.ok(usesClient("features/x/hooks/useA.ts"));
    assert.ok(usesClient("pages/P.tsx"));
    assert.ok(usesClient("shared/ui/A.tsx"));
    assert.ok(!usesClient("features/x/infrastructure/AClient.ts"));
    assert.ok(!usesClient("infrastructure/supabase/AClient.ts"));
    assert.ok(!usesClient("context/AuthContext.tsx"));
    // capas especiales
    assert.equal(layerOf("config.ts"), "config");
    assert.equal(layerOf("components/ui/button.tsx"), "ui-kit");
    assert.equal(layerOf("components/DashboardLayout.tsx"), "components");
});

test("el lector de imports ve todas las formas y nunca un comentario o un texto", () => {
    const sample = [
        'import a from "@/x/a";',
        "import type { B } from '../b';",
        'import {\n    c,\n    d,\n} from "@/x/c";',
        'export * from "./e";',
        'export { f } from "./f";',
        'export type { G } from "./g";',
        'import "./h.css";',
        'const I = lazy(() => import("@/x/i"));',
        '// import j from "@/x/j";',
        '/**\n * import k from "@/x/k";\n */',
        "const text = \"import l from '@/x/l'\";",
        'export const m = "@/x/m";',
        // Lo que mostró Codex en el PR #163: con la expresión regular de antes, estos tres contaban como dependencias y
        // `import ("@/x/q")` con espacio no contaba.
        '// ejemplo: import("react")',
        '/*\n import n from "@/x/n";\n*/',
        '/** @type {import("@/x/o").O} */',
        'const p = `import("@/x/p")`;',
        'const Q = lazy(() => import ("@/x/q"));',
        'type R = import("@/x/r").R;',
    ].join("\n");
    assert.deepEqual(importSpecifiers(sample), ["@/x/a", "../b", "@/x/c", "./e", "./f", "./g", "./h.css", "@/x/i", "@/x/q", "@/x/r"]);
    // Un .tsx se lee como JSX: un apóstrofo en el texto no se come lo que sigue.
    const tsx = 'import a from "@/x/a";\nexport const C = () => <p>Don\'t import("@/x/fake")</p>;\nconst L = lazy(() => import("@/x/l"));';
    assert.deepEqual(importSpecifiers(tsx, "C.tsx"), ["@/x/a", "@/x/l"]);
    // Las dos lecturas salen del mismo lector: la de capas cuenta los tipos y la de publicación no.
    assert.deepEqual(moduleImports('import type { T } from "./t";\nimport { type U, v } from "./u";\ntype W = import("./w").W;'), [
        { specifier: "./t", typeOnly: true },
        { specifier: "./u", typeOnly: false },
        { specifier: "./w", typeOnly: true },
    ]);
});

test(`ningún archivo nuevo pasa de ${MAX_FILE_LINES} líneas y los que ya pasaban solo se achican`, () => {
    const current = new Map(oversizedFiles(ROOT).map(({ file, lines }) => [file, lines]));
    const problems = [];
    for (const [file, lines] of current) {
        const cap = OVERSIZED[file];
        if (cap === undefined) {
            problems.push(`${file}: ${lines} líneas. Ningún archivo nuevo pasa de ${MAX_FILE_LINES}: pártelo en módulos.`);
        } else if (lines > cap) {
            problems.push(`${file}: creció a ${lines} (tope ${cap}). Lo que agregues, sácalo a un módulo aparte para que no crezca.`);
        } else if (lines < cap) {
            problems.push(`${file}: se achicó a ${lines}. Baja su tope en OVERSIZED a ${lines} para que no vuelva a crecer.`);
        }
    }
    for (const file of Object.keys(OVERSIZED)) {
        if (!current.has(file)) problems.push(`${file}: ya no pasa de ${MAX_FILE_LINES} líneas (o no existe). Bórralo de OVERSIZED.`);
    }
    assert.deepEqual(problems, []);
});

test("el conteo de líneas no depende de los finales de línea", () => {
    assert.equal(lineCount(""), 0);
    assert.equal(lineCount("a"), 1);
    assert.equal(lineCount("a\n"), 1);
    assert.equal(lineCount("a\r\nb\r\n"), 2);
    assert.equal(lineCount("a\nb"), 2);
});
