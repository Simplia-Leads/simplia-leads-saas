// Selector «Consultar ctwa_clid» de la prueba «WhatsApp con anuncio» (dueño, 2026-12-15).
// Reglas puras del servidor y del dominio + pruebas de fuente (la pantalla no se monta en Node).
// Todos los datos son sintéticos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { cache: false, alias: { "@": path.resolve("src") } });
const server = jiti("../../supabase/functions/_shared/meta-ad-click-list.ts");
const picker = jiti("../../src/domain/meta/adClickPicker.ts");
const { CONVERSATIONS_VIEWS, leadsToAttendHref } = jiti("../../src/shared/conversation/conversationsView.ts");
const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

// --- parseAdClickListQuery ---------------------------------------------------------------------
{
    const q = server.parseAdClickListQuery({ limit: 500, offset: -4, sinceDays: 7, from: "2026-12-01", to: "2026-12-10", search: "  Ana  " });
    assert.equal(q.limit, 20, "nunca más de 20 por página");
    assert.equal(q.offset, 0);
    assert.equal(q.sinceDays, 7);
    assert.equal(q.search, "Ana");
    assert.equal(q.fromMs, Date.parse("2026-12-01T00:00:00.000Z"));
    assert.equal(q.toMs, Date.parse("2026-12-10T23:59:59.999Z"), "«hasta» incluye el día completo");
    const open = server.parseAdClickListQuery({ sinceDays: null, from: "no-es-fecha" });
    assert.equal(open.sinceDays, null, "null = todos");
    assert.equal(open.fromMs, null, "una fecha inválida no filtra ni falla");
}

// --- una fila por conversación, la del PRIMER mensaje con ctwa_clid -----------------------------
{
    const rows = [
        { conversationId: "10", ctwaClid: "CLID-B-late", clickedAt: iso(1) },
        { conversationId: "10", ctwaClid: "CLID-B-first", clickedAt: iso(3) },
        { conversationId: "11", ctwaClid: "CLID-C", clickedAt: iso(0.5) },
        { conversationId: "12", ctwaClid: "CLID-D", clickedAt: iso(20) },
        { conversationId: "13", ctwaClid: "", clickedAt: iso(2) },
    ];
    const collapsed = server.collapseToFirstClicks(rows);
    assert.deepEqual(collapsed.map((r) => r.conversationId), ["11", "10", "12"], "más reciente primero, sin filas sin clic");
    assert.equal(collapsed.find((r) => r.conversationId === "10").ctwaClid, "CLID-B-first", "el clic es el del primer mensaje");

    const recent = server.filterByClickWindow(collapsed, { sinceDays: 7, fromMs: null, toMs: null }, NOW);
    assert.deepEqual(recent.map((r) => r.conversationId), ["11", "10"], "«Últimos 7 días» quita el de hace 20");
    const ranged = server.filterByClickWindow(
        collapsed,
        { sinceDays: null, fromMs: Date.parse(iso(25)), toMs: Date.parse(iso(10)) },
        NOW,
    );
    assert.deepEqual(ranged.map((r) => r.conversationId), ["12"], "el rango de fechas filtra por el momento del clic");
}

// --- días desde el clic ------------------------------------------------------------------------
assert.equal(server.daysSinceClick(iso(0.2), NOW), 0);
assert.equal(server.daysSinceClick(iso(1), NOW), 1);
assert.equal(server.daysSinceClick(iso(6.9), NOW), 6);
assert.equal(server.daysSinceClick(iso(-2), NOW), 0, "un reloj adelantado nunca da días negativos");
assert.equal(server.daysSinceClick("basura", NOW), 0);

// --- búsqueda por nombre o teléfono ------------------------------------------------------------
assert.ok(server.matchesAdClickSearch("", "Ana", "593990000001"));
assert.ok(server.matchesAdClickSearch("ana", "ANA Pérez", ""), "sin mayúsculas");
assert.ok(server.matchesAdClickSearch("perez", "Ana Pérez", ""), "sin tildes");
assert.ok(server.matchesAdClickSearch("+593 99 000", "Ana", "593990000001"), "teléfono con símbolos");
assert.ok(server.matchesAdClickSearch("0001", "Ana", "593990000001"), "teléfono: en cualquier parte");
assert.ok(!server.matchesAdClickSearch("luis", "Ana", "593990000001"));
assert.ok(!server.matchesAdClickSearch("0009", "Ana", "593990000001"));

// --- vista donde está el lead ------------------------------------------------------------------
{
    const attend = new Set(["1", "2"]);
    const history = new Set(["2", "3"]);
    assert.equal(server.resolveAdClickLeadView("1", attend, history), "atender");
    assert.equal(server.resolveAdClickLeadView("2", attend, history), "atender", "si volvió a entrar a la bandeja, atender gana");
    assert.equal(server.resolveAdClickLeadView("3", attend, history), "historial");
    assert.equal(server.resolveAdClickLeadView("4", attend, history), "listado");
    assert.deepEqual([...picker.AD_CLICK_LEAD_VIEWS].sort(), [...CONVERSATIONS_VIEWS].sort(), "mismas tres vistas que Conversaciones");
}

// --- dominio de la pantalla --------------------------------------------------------------------
assert.equal(picker.shortenCtwaClid("AbCdEfGh0123456789XyZuvw"), "AbCdEfGh…XyZuvw");
assert.equal(picker.shortenCtwaClid("corto"), "corto");
assert.equal(picker.formatClickAge(0), "hoy");
assert.equal(picker.formatClickAge(1), "hace 1 día");
assert.equal(picker.formatClickAge(5), "hace 5 días");
assert.ok(picker.isClickTooOldForMeta(7) && !picker.isClickTooOldForMeta(6));
assert.equal(picker.buildAdClickLeadHref("atender", "115"), leadsToAttendHref("115"), "mismo enlace que el correo de derivación");
assert.equal(picker.buildAdClickLeadHref("historial", "115"), "/?tab=chats&view=historial&conversation=115");
assert.equal(picker.buildAdClickLeadHref("listado", "115"), "/?tab=chats&conversation=115", "el Listado es la vista por omisión");
{
    const meta = picker.buildServerPageMeta(45, 3);
    assert.deepEqual([meta.pageCount, meta.startIndex, meta.endIndex, meta.canNextPage], [3, 40, 45, false]);
    const empty = picker.buildServerPageMeta(0, 5);
    assert.deepEqual([empty.total, empty.page, empty.pageCount], [0, 1, 1]);
}

// --- la acción del servidor --------------------------------------------------------------------
const fn = read("../../supabase/functions/meta-capi/index.ts");
const actionAt = fn.indexOf('action === "list_ad_clicks"');
assert.ok(actionAt > 0, "meta-capi tiene la acción list_ad_clicks");
const actionBlock = fn.slice(actionAt, actionAt + 700);
assert.match(actionBlock, /canConfigureMetaCapi\(authProfile\.role\)/, "solo administradores (los mismos que configuran CAPI)");
assert.match(actionBlock, /status: 403/);
assert.ok(actionAt > fn.indexOf("hasOperationalOrganizationAccess(supabase, authProfile)"), "después de resolver negocio y acceso");
// El negocio sale de la sesión: toda lectura filtra por organization_id.
const listBlock = fn.slice(fn.indexOf("const readAdClickReferrals"), fn.indexOf("const buildCapiPayload"));
for (const part of ["readAdClickReferrals", "readAdClickConversations"]) {
    const start = listBlock.indexOf(`const ${part}`);
    assert.match(listBlock.slice(start, start + 1400), /\.eq\("organization_id", organizationId\)/, `${part} filtra por negocio`);
}
// Ningún console.* de esa parte imprime un ctwa_clid, un teléfono o filas.
const logCalls = listBlock.match(/console\.(?:log|error|warn|info)\([^;]*\);/g) ?? [];
assert.ok(logCalls.length > 0, "las lecturas degradadas dejan un log");
for (const call of logCalls) {
    assert.ok(!/ctwa|phone|celular|clid|\.name|items|rows|data\b/i.test(call), `un log expone un dato: ${call}`);
}

// --- la migración del índice -------------------------------------------------------------------
const migration = read("../../supabase/migrations/20261215130000_messages_ad_click_index.sql");
assert.match(migration, /create index if not exists messages_v2_ad_click_idx/i, "reproducible: if not exists");
assert.match(migration, /\(content_attributes -> 'referral' ->> 'ctwa_clid'\) is not null/i, "índice parcial con el filtro de PostgREST");
assert.ok(!/drop |truncate|delete /i.test(migration.replace(/^--.*$/gm, "")), "solo crea el índice");

// --- la pantalla -------------------------------------------------------------------------------
const panel = read("../../src/features/integrations/ui/meta/MetaCapiTestPanel.tsx");
assert.match(panel, /Consultar ctwa_clid/, "el panel tiene el botón");
assert.ok(panel.indexOf("Consultar ctwa_clid") > panel.indexOf("meta-capi-test-ctwa"), "junto al campo del clic");
assert.match(panel, /<AdClickPickerDialog/);
const dialog = read("../../src/features/integrations/ui/meta/AdClickPickerDialog.tsx");
for (const text of ["Ver información del lead", "Usar este clic", "Últimos {AD_CLICK_RECENT_DAYS} días", "Todos"]) {
    assert.ok(dialog.includes(text), `el diálogo dice «${text}»`);
}
assert.match(dialog, /TablePaginationControls/, "20 por página con el control global");
assert.match(dialog, /navigate\(buildAdClickLeadHref/, "navega dentro de la app");
assert.ok(!/window\.open|chatwoot/i.test(dialog), "nunca abre Chatwoot ni una pestaña nueva");
assert.match(dialog, /type="date"/, "rango de fechas");
assert.match(dialog, /nombre o número de teléfono/, "búsqueda por nombre o teléfono");
assert.match(read("../../src/infrastructure/supabase/MetaCapiClient.ts"), /action: "list_ad_clicks"/);

console.log("ok - metaAdClickPicker: selector de clics de anuncio (reglas, acción, índice y pantalla)");
