/**
 * Módulo «Aprobaciones» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 8): pestañas, quién lo ve, quién decide,
 * paginación contra el servidor, el encabezado de «Entrar como administrador» y que las solicitudes de apagarse ya
 * no mandan correo. El contrato de la función (`list_approvals`, `decide_approval`…) lo prueban
 * `leadWorkflowRules.test.mjs` y `leadWorkflowApiGuards.test.mjs`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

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

const model = jiti("../../src/features/approvals/model/approvalsModel.ts");
const { APPROVAL_CATEGORIES, approvalCategoryLabel } = jiti("../../src/domain/lead/leadWorkflowRules.ts");
const nav = jiti("../../src/features/navigation/model/customerNavigation.ts");
const adminView = jiti("../../src/lib/adminViewContext.ts");

const sourcesOf = (dir) => fs.readdirSync(path.join(root, dir)).filter((file) => /\.tsx?$/.test(file)).map((file) => read(`${dir}/${file}`));

test("hay una pestaña por categoría, en el orden del dueño", () => {
    assert.deepEqual([...model.APPROVAL_TABS].map(approvalCategoryLabel), [
        "Listado", "Leads por atender", "Historial", "Cola de Trabajo", "Citas Agendadas", "Venta manual", "Importar leads", "Disponibilidad",
    ]);
    assert.deepEqual([...model.APPROVAL_TABS], [...APPROVAL_CATEGORIES]);
    assert.equal(model.parseApprovalTab("cola"), "cola");
    assert.equal(model.parseApprovalTab("desconocida"), "listado", "un enlace viejo abre la primera pestaña");
    assert.equal(model.parseApprovalTab(null), "listado");
});

test("el filtro de estado es Pendientes o Todas y solo «todas» va a la URL", () => {
    assert.deepEqual(model.APPROVAL_STATUS_FILTERS.map((filter) => filter.label), ["Pendientes", "Todas"]);
    assert.equal(model.parseApprovalStatusFilter(null), "pending");
    assert.equal(model.parseApprovalStatusFilter("todas"), "all");
    assert.equal(model.approvalStatusParam("pending"), null);
    assert.equal(model.approvalStatusParam("all"), "todas");
    assert.equal(model.approvalStatusLabel("obsolete"), "Ya no aplica");
});

test("cada solicitud dice en español qué pide, con el destino, el monto y la fecha", () => {
    const base = { requesterName: "Paolo", detail: { targetUserId: null, targetName: null, amount: null, eventDate: null, note: null } };
    assert.equal(model.describeApprovalRequest({ ...base, type: "send_to_listado" }), "Paolo quiere enviar este lead al Listado.");
    assert.equal(
        model.describeApprovalRequest({ ...base, type: "send_to_advisor", detail: { ...base.detail, targetName: "Lukas" } }),
        "Paolo quiere enviar este lead a Lukas.",
    );
    assert.match(
        model.describeApprovalRequest({ ...base, type: "sale_won", detail: { ...base.detail, amount: 250, eventDate: "2026-12-05" } }),
        /venta exitosa por 250,00 del 5 dic 2026/,
    );
    assert.equal(model.describeApprovalRequest({ ...base, requesterName: null, type: "availability" }), "Un asesor quiere dejar de recibir leads.");
    assert.equal(model.describeApprovalRequest({ ...base, type: "tipo_futuro" }), "Paolo envió una solicitud.");
    // Todos los tipos conocidos tienen frase propia (ninguno cae en el genérico).
    const { APPROVAL_TYPES } = jiti("../../src/domain/lead/leadWorkflowRules.ts");
    for (const type of APPROVAL_TYPES) {
        assert.notEqual(model.describeApprovalRequest({ ...base, type }), "Paolo envió una solicitud.", type);
    }
});

test("«Ver conversación» va a la app, con la vista de su categoría, y nunca a Chatwoot", () => {
    assert.equal(model.approvalConversationHref("leads_por_atender", "115"), "/?tab=chats&view=atender&conversation=115");
    assert.equal(model.approvalConversationHref("historial", "115"), "/?tab=chats&view=historial&conversation=115");
    assert.equal(model.approvalConversationHref("listado", "115"), "/?tab=chats&conversation=115");
    assert.equal(model.approvalConversationHref("cola", "115"), "/?tab=chats&conversation=115");
    // Venta manual e importación no tienen conversación real.
    assert.equal(model.approvalConversationHref("venta_manual", "-4"), null);
    assert.equal(model.approvalConversationHref("importar_leads", null), null);
    const list = read("src/features/approvals/ui/ApprovalsList.tsx");
    assert.match(list, /<Link to=\{href\}/);
    assert.ok(!/chatwoot/i.test(stripComments(list)), "la pantalla nunca menciona Chatwoot");
});

test("la paginación son 20 filas y sale del total del servidor", () => {
    assert.equal(model.APPROVALS_PAGE_SIZE, 20);
    assert.equal(model.approvalsOffsetForPage(1), 0);
    assert.equal(model.approvalsOffsetForPage(3), 40);
    const state = model.buildApprovalsPageState(45, 3, 5);
    assert.deepEqual(
        [state.pageCount, state.startIndex, state.endIndex, state.canNextPage, state.canPreviousPage],
        [3, 40, 45, false, true],
    );
    assert.equal(model.buildApprovalsPageState(0, 1, 0).pageCount, 1);
    assert.equal(model.buildApprovalsPageState(45, 99, 5).page, 3, "una página fuera de rango se acota");
});

test("la lista pide cada página al servidor (limit/offset), usa la barra común y vuelve a la 1 al cambiar de filtro", () => {
    const hook = stripComments(read("src/hooks/useApprovals.ts"));
    assert.match(hook, /limit:\s*APPROVALS_PAGE_SIZE/);
    assert.match(hook, /offset:\s*approvalsOffsetForPage\(page\)/);
    assert.match(hook, /queryKey:\s*\[APPROVALS_QUERY_KEY,\s*'list',\s*organizationId,\s*category,\s*status,\s*page\]/);
    const list = stripComments(read("src/features/approvals/ui/ApprovalsList.tsx"));
    assert.match(list, /TablePaginationControls/);
    assert.ok(!/\.slice\(/.test(list), "no se recorta en el navegador: el servidor ya entrega la página");
    const page = stripComments(read("src/features/approvals/ui/ApprovalsPage.tsx"));
    // `key` con pestaña y filtro: al cambiar cualquiera de los dos la lista se monta de nuevo en la página 1.
    assert.match(page, /key=\{`\$\{tab\}:\$\{status\}`\}/g);
});

test("el contador se refresca con moderación y nunca con la pestaña oculta", () => {
    const hook = stripComments(read("src/hooks/useApprovals.ts"));
    assert.match(hook, /COUNTS_REFRESH_MS = 2 \* 60 \* 1000/);
    assert.match(hook, /document\.visibilityState === 'visible'/);
    assert.match(hook, /refetchIntervalInBackground:\s*false/);
    assert.match(hook, /staleTime:\s*COUNTS_STALE_MS/);
});

test("el módulo va justo después del Dashboard y solo lo ven los administradores de leads", () => {
    assert.deepEqual(nav.CUSTOMER_NAV_ITEMS.map((item) => item.label), [
        "Dashboard", "Aprobaciones", "Ayuda", "Ajustes", "Asistente de Ventas", "Integraciones", "Campañas",
    ]);
    const labels = (canManage, canApprove) => nav.getCustomerNavItems(canManage, canApprove).map((item) => item.label);
    assert.deepEqual(labels(false, false), ["Dashboard", "Ayuda", "Ajustes"], "el asesor no lo ve");
    assert.deepEqual(labels(false, true), ["Dashboard", "Aprobaciones", "Ayuda", "Ajustes"], "el Administrador de proyecto lo ve sin ver Integraciones");
    assert.equal(labels(true, true).length, 7);
    assert.equal(nav.isCustomerNavItemActive("/aprobaciones", "/aprobaciones"), true);

    const shell = stripComments(read("src/components/CustomerAppShell.tsx"));
    assert.match(shell, /const canApprove = isLeadAdminRole\(role\) \|\| isAdminViewingAs;/);
    assert.match(shell, /getCustomerNavItems\(canManage, canApprove\)/);
    assert.match(shell, /useApprovalCounts\(canApprove\)/, "el contador solo se consulta para quien ve el módulo");
    const { isLeadAdminRole } = jiti("../../src/domain/auth/permissions.ts");
    for (const role of ["operator", "viewer", "marketing", null]) assert.equal(isLeadAdminRole(role), false, String(role));
    for (const role of ["company_owner", "company_admin", "project_admin"]) assert.equal(isLeadAdminRole(role), true, role);
});

test("la ruta está protegida por rol: ni el asesor, ni marketing, ni el lector", () => {
    const router = read("src/app/AppRouter.tsx");
    const route = router.slice(router.indexOf('path="/aprobaciones"'));
    const roles = route.slice(0, route.indexOf("</ProtectedRoute>")).match(/allowedRoles=\{\[([^\]]+)\]\}/)?.[1] ?? "";
    assert.deepEqual(roles.split(",").map((role) => role.trim().replace(/'/g, "")), ["company_owner", "company_admin", "project_admin"]);
    assert.match(read("src/shared/navigation/routes.ts") + read("src/features/approvals/model/approvalsModel.ts"), /APPROVALS_PATH = '\/aprobaciones'/);
});

test("decide_approval solo lo usa el administrador: en el servidor y en la única pantalla que lo llama", () => {
    const api = read("supabase/functions/lead-workflow-api/index.ts");
    const decide = api.slice(api.indexOf('if (action === "decide_approval")'));
    assert.match(decide.slice(0, 200), /if \(!caller\.isLeadAdmin\) return fail\(403/);
    // En el navegador solo lo llama el módulo (que solo ven los administradores).
    const callers = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const relative = `${dir}/${entry.name}`;
            if (entry.isDirectory()) walk(relative);
            else if (/\.tsx?$/.test(entry.name) && /\.decideApproval\(/.test(read(relative))) callers.push(relative);
        }
    };
    walk("src");
    assert.deepEqual(callers, ["src/hooks/useApprovals.ts"], "solo el hook del módulo decide solicitudes");
});

test("«Disponibilidad» no pasa por decide_approval: usa el reparto de siempre", () => {
    const panel = read("src/features/approvals/ui/AvailabilityApprovalsPanel.tsx");
    assert.match(panel, /RedistributeLeadsDialog/);
    assert.match(panel, /useLeadRedistribution/);
    assert.ok(!/decideApproval|useDecideApproval/.test(panel));
    assert.equal(model.approvalTabUsesServerDecision("disponibilidad"), false);
    assert.equal(model.approvalTabUsesServerDecision("cola"), true);
    const page = read("src/features/approvals/ui/ApprovalsPage.tsx");
    assert.match(page, /tab === 'disponibilidad'/);
});

test("las pestañas sin solicitudes dicen «Todavía no hay solicitudes de este tipo»", () => {
    const list = read("src/features/approvals/ui/ApprovalsList.tsx");
    // Fase 7: venta manual e importar leads ya se aprueban aquí, así que su pestaña vacía dice lo mismo que las demás.
    assert.ok(!/category === 'venta_manual' \|\| category === 'importar_leads'/.test(list));
    assert.match(list, /Todavía no hay solicitudes de este tipo\./);
    assert.match(list, /Cargando solicitudes/);
    assert.match(list, /role="alert"/);
    assert.match(list, /Reintentar/);
    // «Ya no aplica» llega con su motivo.
    assert.match(list, /Ya no aplica: \$\{result\.reason\}/);
});

test("la UI no usa supabase.from: todo va por el cliente de lead-workflow-api", () => {
    const files = [...sourcesOf("src/features/approvals/ui"), ...sourcesOf("src/features/approvals/model"), read("src/hooks/useApprovals.ts")];
    for (const source of files) {
        assert.ok(!/supabase\s*\.\s*(from|rpc|schema)\(/.test(source), "sin supabase.from/rpc en la UI");
        assert.ok(!/from ['"]@\/lib\/supabase['"]/.test(source), "la UI no importa el cliente de Supabase");
    }
    assert.match(read("src/hooks/useApprovals.ts"), /leadWorkflowClient\.listApprovals/);
    assert.match(read("src/hooks/useApprovals.ts"), /leadWorkflowClient\.getApprovalCounts/);
    assert.match(read("src/hooks/useApprovals.ts"), /leadWorkflowClient\.decideApproval/);
});

test("x-acting-for-user va a lead-workflow-api y solo a las funciones permitidas", () => {
    const base = "https://x.supabase.co";
    assert.equal(adminView.shouldAttachActingForHeader(`${base}/functions/v1/lead-workflow-api`), true);
    // La de disponibilidad no lo admite en su CORS: mandárselo rompería su preflight.
    assert.equal(adminView.shouldAttachActingForHeader(`${base}/functions/v1/lead-availability-api`), false);
    assert.equal(adminView.shouldAttachActingForHeader(`${base}/functions/v1/campaigns-api`), false);
    const supabaseSource = read("src/lib/supabase.ts");
    const adminList = supabaseSource.slice(supabaseSource.indexOf("const ADMIN_VIEW_EDGE_FUNCTIONS"), supabaseSource.indexOf("];", supabaseSource.indexOf("const ADMIN_VIEW_EDGE_FUNCTIONS")));
    assert.match(adminList, /"lead-workflow-api"/);
    assert.match(adminList, /"lead-availability-api"/);
    const cors = read("supabase/functions/lead-workflow-api/index.ts").match(/"Access-Control-Allow-Headers":\s*[`"]([^`"]+)[`"]/)?.[1] ?? "";
    assert.ok(cors.includes("x-acting-for-user") || cors.includes("${ACTING_FOR_HEADER}"), cors);
    assert.ok(cors.includes("x-admin-view-organization"));
});

test("Simplia elige a nombre de quién actúa en la banda, que cubre también esta pantalla", () => {
    assert.match(read("src/components/AdminViewBanner.tsx"), /<ActingForMemberSelect \/>/);
    assert.match(read("src/components/CustomerAppShell.tsx"), /<AdminViewBanner \/>/);
    assert.match(read("src/app/AppRouter.tsx"), /<CustomerAppShell><ApprovalsPage \/><\/CustomerAppShell>/);
});

test("las solicitudes de apagarse ya no mandan correo", () => {
    const api = stripComments(read("supabase/functions/lead-availability-api/index.ts"));
    for (const forbidden of ["sendSimpliaEmail", "ses-email", "notifyManagers", "buildAvailabilityRequestEmail", "availability-request-email"]) {
        assert.ok(!api.includes(forbidden), `lead-availability-api ya no usa ${forbidden}`);
    }
    // El único correo es otro (2026-12-26): «Avisarles por correo» a los asesores que RECIBEN los leads, al aprobar el
    // reparto. Pedir apagarse sigue sin correo a nadie.
    assert.equal((api.match(/sendLeadAssignedNotice\(/g) ?? []).length, 1, "solo dentro de notifyRedistribution");
    assert.equal((api.match(/await notifyRedistribution\(/g) ?? []).length, 1, "solo al aprobar");
    const approveRpcAt = api.indexOf('supabase.rpc("approve_lead_availability_request"');
    assert.ok(approveRpcAt > 0 && api.indexOf("await notifyRedistribution(") > approveRpcAt, "después de repartir");
    // El aviso sigue siendo la propia solicitud: se guarda.
    assert.match(api, /from\("lead_availability_requests"\)\s*\.insert\(/);
    assert.ok(!fs.existsSync(path.join(root, "supabase/functions/_shared/availability-request-email.ts")), "la plantilla se borró");
    // Nada más la referencia: ni funciones, ni la app, ni los catálogos de correo.
    const scan = (dir) => {
        for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const relative = `${dir}/${entry.name}`;
            if (entry.isDirectory()) scan(relative);
            else if (/\.(ts|tsx|json)$/.test(entry.name)) {
                assert.ok(!read(relative).includes("TEAM-AVAILABILITY-REQUEST"), `${relative} aún menciona la plantilla`);
            }
        }
    };
    for (const dir of ["supabase/functions", "src", "docs/email"]) scan(dir);
});
