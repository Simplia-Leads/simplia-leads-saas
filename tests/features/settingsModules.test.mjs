// Ajustes por módulos (pedido del dueño, 2026-12-28): cada sección de Ajustes muestra un tema a la vez, con el módulo
// en la dirección (`?modulo=`). Estas pruebas fijan qué módulos hay, quién los ve, cuál abre primero, que cada pantalla
// los usa de verdad y que todo enlace a Facturación (de la app y de los correos) abre un módulo que existe.
import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");

const settings = jiti("../../src/features/settings/model/settingsModules.ts");
const { resolveModuleId, MODULE_PARAM } = jiti("../../src/shared/navigation/moduleParam.ts");
const { buildServerPageState, serverPageOffset } = jiti("../../src/lib/windowedList.ts");
const storage = jiti("../../src/features/payments-onboarding/model/payphoneCajitaStorage.ts");
const categories = jiti("../../src/domain/audit/organizationActionCategories.ts");
const ids = (list) => list.map((module) => module.id);

test("cada sección tiene sus módulos, sin repetidos, y un valor desconocido abre el primero", () => {
    assert.deepEqual(ids(settings.ACCOUNT_MODULES), ["perfil", "negocio", "contrasena", "correo"]);
    assert.deepEqual(ids(settings.accountModules({ canManageBusiness: false })), ["perfil", "contrasena", "correo"]);
    assert.deepEqual(ids(settings.accountModules({ canManageBusiness: true })), ids(settings.ACCOUNT_MODULES));
    assert.deepEqual(ids(settings.NOTIFICATION_MODULES), ["avisos", "recordatorio", "aviso-asesor", "reportes"]);
    assert.deepEqual(ids(settings.BILLING_MODULES), ["plan", "pagos", "facturas", "datos"]);
    assert.deepEqual(ids(settings.TEAM_MODULES), ["miembros", "invitar", "grupos"]);
    for (const list of [settings.ACCOUNT_MODULES, settings.NOTIFICATION_MODULES, settings.BILLING_MODULES, settings.TEAM_MODULES]) {
        assert.equal(new Set(ids(list)).size, list.length);
        for (const module of list) assert.ok(module.label.trim().length > 2, module.id);
    }

    assert.equal(MODULE_PARAM, "modulo");
    assert.equal(resolveModuleId(["a", "b"], "b"), "b");
    assert.equal(resolveModuleId(["a", "b"], "filters"), "a", "un ?modulo= viejo o inventado nunca rompe la pantalla");
    assert.equal(resolveModuleId(["a", "b"], null, "b"), "b", "sin ?modulo= manda el preferido");
    assert.equal(resolveModuleId(["a", "b"], "b", "a"), "b", "lo que eligió la persona gana al preferido");
    assert.equal(resolveModuleId(["a", "b"], null, "zzz"), "a", "un preferido que no existe no cuenta");
    assert.equal(resolveModuleId([], "a"), "");
});

test("Actividad: un módulo por tema, y quien no ve todo solo tiene los temas que la base le entrega", () => {
    const all = ["todo", ...categories.ORGANIZATION_ACTION_CATEGORIES.map((category) => category.id)];
    assert.deepEqual(ids(settings.activityModules({ fullAccess: true })), all);
    assert.deepEqual(ids(settings.activityModules({ fullAccess: false })), ["todo", "leads", "equipo"]);

    for (const role of ["company_owner", "company_admin", "project_admin", "platform_admin"]) {
        assert.equal(settings.hasFullActivityAccess(role, false), true, role);
    }
    for (const role of ["operator", "marketing", "viewer", null, undefined]) {
        assert.equal(settings.hasFullActivityAccess(role, false), false, String(role));
    }
    assert.equal(settings.hasFullActivityAccess("operator", true), true, "Simplia dentro de un negocio ve todo");

    // La pantalla repite lo que decide la RLS: si la política cambia de roles, esta prueba lo avisa.
    const migrations = readdirSync(path.join(root, "supabase", "migrations"))
        .filter((name) => name.endsWith(".sql"))
        .sort()
        .filter((name) => read(`supabase/migrations/${name}`).includes("create policy organization_action_log_read"));
    const latest = read(`supabase/migrations/${migrations.at(-1)}`);
    const policy = latest.slice(latest.lastIndexOf("create policy organization_action_log_read"));
    const rlsRoles = [...policy.slice(0, policy.indexOf(");\n")).match(/array\[([^\]]+)\]/)[1].matchAll(/'([a-z_]+)'/g)]
        .map((match) => match[1])
        .sort();
    const screenRoles = ["company_owner", "company_admin", "project_admin", "marketing", "operator", "viewer"]
        .filter((role) => settings.hasFullActivityAccess(role, false))
        .sort();
    assert.deepEqual(screenRoles, rlsRoles);

    assert.equal(settings.activityModuleDescription("leads"), categories.ORGANIZATION_ACTION_CATEGORIES[0].description);
    assert.match(settings.activityModuleDescription("todo"), /Todas las acciones/);
});

test("Facturación abre en «Pagos» cuando ahí hay algo que hacer, y en «Plan y consumo» si no", () => {
    const base = { outstandingTotal: 0, openCharges: 0, subscriptionStatus: "active", returningFromPayment: false };
    assert.equal(settings.billingPreferredModule(base), "plan");
    assert.equal(settings.billingPreferredModule({ ...base, outstandingTotal: 126.65 }), "pagos");
    assert.equal(settings.billingPreferredModule({ ...base, openCharges: 1 }), "pagos");
    assert.equal(settings.billingPreferredModule({ ...base, subscriptionStatus: "past_due" }), "pagos");
    assert.equal(settings.billingPreferredModule({ ...base, subscriptionStatus: "suspended" }), "pagos");
    assert.equal(settings.billingPreferredModule({ ...base, returningFromPayment: true }), "pagos");

    // Los dos regresos de PayPhone se reconocen: la Cajita de un cobro y el Botón de Pago.
    const cajita = storage.memberCajitaReturnPath("12", "ref-1");
    assert.equal(settings.isPaymentReturnSearch(new URL(cajita, "https://app.test").search), true);
    assert.match(read("supabase/functions/payments-onboarding-api/index.ts"), /\/ajustes\/facturacion\?payphone_return=1/);
    assert.equal(settings.isPaymentReturnSearch("?payphone_return=1&billingPeriodId=9"), true);
    assert.equal(settings.isPaymentReturnSearch("?id=12&clientTxId=ref-1"), true);
    assert.equal(settings.isPaymentReturnSearch("?id=12"), false);
    assert.equal(settings.isPaymentReturnSearch("?modulo=pagos"), false);
    assert.equal(settings.isPaymentReturnSearch(""), false);

    const charges = [{ status: "pending" }, { status: "in_review" }, { status: "paid" }, { status: "void" }];
    assert.equal(settings.openChargesCount(charges), 2, "por pagar o en revisión");
    assert.equal(settings.payableItemsCount({
        periods: [{ payment_status: "pending" }, { payment_status: "paid" }, { payment_status: "waived" }],
        charges,
    }), 2, "el número de «Pagos» cuenta solo lo que falta pagar, no lo que está en revisión");
});

test("la paginación contra el servidor: 20 por página y una página fuera de rango se ajusta", () => {
    assert.deepEqual(buildServerPageState(45, 1), {
        total: 45, page: 1, pageSize: 20, pageCount: 3, startIndex: 0, endIndex: 20, canPreviousPage: false, canNextPage: true,
    });
    assert.deepEqual(buildServerPageState(45, 3), {
        total: 45, page: 3, pageSize: 20, pageCount: 3, startIndex: 40, endIndex: 45, canPreviousPage: true, canNextPage: false,
    });
    assert.equal(buildServerPageState(45, 9).page, 3, "si el total bajó, la última página");
    assert.deepEqual(buildServerPageState(0, 1), {
        total: 0, page: 1, pageSize: 20, pageCount: 1, startIndex: 0, endIndex: 0, canPreviousPage: false, canNextPage: false,
    });
    assert.equal(buildServerPageState(Number.NaN, 1).total, 0);
    assert.equal(buildServerPageState(-5, 1).total, 0);
    assert.equal(serverPageOffset(1), 0);
    assert.equal(serverPageOffset(3), 40);
    assert.equal(serverPageOffset(0), 0);
    assert.equal(serverPageOffset(2, 50), 50);
});

test("cada pantalla de Ajustes pinta sus módulos y nada se pierde al cambiar de uno a otro", () => {
    const modulesUi = read("src/shared/ui/navigation/SectionModules.tsx");
    assert.match(modulesUi, /forceMount/, "los módulos quedan montados: lo escrito sin guardar y el regreso de PayPhone siguen vivos");
    assert.match(modulesUi, /data-\[state=inactive\]:hidden/);

    const screens = [
        ["src/features/settings/ui/sections/AccountSection.tsx", settings.ACCOUNT_MODULES],
        ["src/features/settings/ui/sections/NotificationsSection.tsx", settings.NOTIFICATION_MODULES],
        ["src/pages/FacturacionPage.tsx", settings.BILLING_MODULES],
        ["src/pages/Team.tsx", settings.TEAM_MODULES],
    ];
    for (const [file, list] of screens) {
        const source = read(file);
        assert.match(source, /<SectionModules\b/, file);
        assert.match(source, /useModuleParam\(/, file);
        for (const module of list) {
            assert.ok(source.includes(`<SectionModuleContent value="${module.id}"`), `${file}: falta el módulo ${module.id}`);
        }
    }

    // Facturación: lo que confirma una tarjeta y el resumen de lo pendiente quedan arriba, a la vista desde cualquier módulo.
    const billing = read("src/pages/FacturacionPage.tsx");
    const modulesStart = billing.indexOf("<SectionModules");
    assert.ok(billing.indexOf("Confirmando tu pago con tarjeta") < modulesStart);
    assert.ok(billing.indexOf("Reintentar el registro del pago") < modulesStart);
    assert.ok(billing.indexOf("Saldo pendiente:") < modulesStart);
    assert.match(billing, /onClick=\{\(\) => setActiveModule\('pagos'\)\}/, "«Ir a pagar» abre «Pagos»");
    assert.doesNotMatch(billing, /href="#pagos"/, "un ancla no sirve con el módulo oculto");
    assert.match(billing, /isPaymentReturnSearch\(window\.location\.search\)/);
    assert.match(billing, /badge: payableCount/);

    // Equipo: los mensajes de cada acción, arriba de los módulos.
    const team = read("src/pages/Team.tsx");
    assert.ok(team.indexOf("{error && (") < team.indexOf("<SectionModules"));
    assert.ok(team.indexOf("{success && (") < team.indexOf("<SectionModules"));
    assert.match(team, /badge: pendingInvitations\.length/);
    assert.match(team, /onClick=\{\(\) => setActiveModule\('grupos'\)\}/, "«crea su grupo en Grupos» lleva a «Grupos»");
    // El hook va antes del corte para quien no administra el equipo (regla de los hooks de React).
    assert.ok(team.indexOf("useModuleParam(") < team.indexOf("if (!canManageTeam) {"));

    // Actividad: un tema filtra en el servidor, 20 por página, y cambiar de tema vuelve a la página 1.
    const activity = read("src/features/settings/ui/sections/ActivityLogSection.tsx");
    assert.match(activity, /const PAGE_SIZE = WINDOWED_LIST_PAGE_SIZE;/);
    assert.match(activity, /actionCodesForCategory\(activeModule\)/);
    assert.match(activity, /offset: serverPageOffset\(page, PAGE_SIZE\)/);
    assert.match(activity, /useEffect\(\(\) => \{\s*setPage\(1\);\s*\}, \[activeModule\]\);/);
    assert.match(activity, /<TablePaginationControls pageState=\{pageState\} onPageChange=\{setPage\} \/>/);
    assert.match(read("src/infrastructure/supabase/OrganizationActionLogClient.ts"), /query = query\.in\('action', \[\.\.\.params\.actions\]\)/);

    assert.match(read("src/components/CustomerAppShell.tsx"), /'\/ajustes\/actividad': 'Ajustes · Actividad'/);
});

test("todo enlace a Facturación abre un módulo que existe, y el de cada correo es el de lo que dice", () => {
    const billingIds = ids(settings.BILLING_MODULES);
    const sources = [
        "src/components/PendingPaymentBanner.tsx",
        "src/pages/SubscriptionSuspended.tsx",
        "src/features/billing/ui/UsageAlertsBanner.tsx",
        "supabase/functions/_shared/billing-emails.ts",
        "scripts/docs_generation/email_catalog_source.mjs",
    ];
    for (const file of sources) {
        const found = [...read(file).matchAll(/\/ajustes\/facturacion\?modulo=([a-z-]+)/g)].map((match) => match[1]);
        assert.ok(found.length > 0, `${file} enlaza a un módulo`);
        for (const id of found) assert.ok(billingIds.includes(id), `${file}: ?modulo=${id} no existe`);
    }
    assert.match(read("src/components/PendingPaymentBanner.tsx"), /to="\/ajustes\/facturacion\?modulo=pagos"/);
    assert.match(read("src/pages/SubscriptionSuspended.tsx"), /to="\/ajustes\/facturacion\?modulo=pagos"/);
    assert.match(read("src/features/billing/ui/UsageAlertsBanner.tsx"), /to="\/ajustes\/facturacion\?modulo=plan"/);

    const emails = read("supabase/functions/_shared/billing-emails.ts");
    const linkOf = (name) => {
        const start = emails.indexOf(`export const ${name} = `);
        assert.ok(start >= 0, name);
        const end = emails.indexOf("\nexport const ", start + 10);
        return emails.slice(start, end === -1 ? undefined : end).match(/\/ajustes\/facturacion\?modulo=([a-z-]+)/)?.[1];
    };
    assert.equal(linkOf("renderBillingDunningEmail"), "pagos");
    assert.equal(linkOf("renderBillingTransactionalEmail"), "pagos");
    assert.equal(linkOf("renderOneTimeChargeEmail"), "pagos");
    assert.equal(linkOf("renderUsageAlertEmail"), "plan");
    assert.equal(linkOf("renderInvoiceAvailableEmail"), "facturas");

    // El catálogo de correos dice lo mismo que los correos.
    const byId = new Map(JSON.parse(read("docs/email/email-catalog.json")).entries.map((entry) => [entry.id, entry]));
    assert.equal(byId.get("COB-04")?.cta?.url, "/ajustes/facturacion?modulo=pagos");
    assert.equal(byId.get("COB-14")?.cta?.url, "/ajustes/facturacion?modulo=facturas");
    assert.equal(byId.get("CON-01")?.cta?.url, "/ajustes/facturacion?modulo=plan");
    assert.equal(byId.get("COB-15")?.cta?.label, "Pagar en Facturación");
});
