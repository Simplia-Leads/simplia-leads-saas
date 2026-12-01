/**
 * La vista «Leads para atender» de Conversaciones vive en la URL (`?view=atender`) y la abren enlaces que
 * circulan: el correo de derivación al asesor y al negocio (Deno, `_shared/handoff-email.ts`) y los botones
 * de la app (`src/shared/conversation/conversationsView.ts`). Los dos arman el enlace por separado, así que
 * este test los obliga a coincidir: si uno cambia y el otro no, el correo abriría otra vista.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const {
    CONVERSATIONS_VIEW_LABEL,
    allowedConversationsViews,
    leadsToAttendHref,
    parseConversationsView,
    resolveConversationsView,
    withConversationsView,
} = jiti("../../src/shared/conversation/conversationsView.ts");
const { leadsToAttendLink } = jiti("../../supabase/functions/_shared/handoff-email.ts");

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

test("el correo y la app arman el mismo enlace", () => {
    for (const id of ["47", "1203", "a b"]) {
        assert.equal(leadsToAttendLink("https://simplialeads.com/", id), `https://simplialeads.com${leadsToAttendHref(id)}`, id);
        assert.equal(leadsToAttendLink("https://simplialeads.com", id), `https://simplialeads.com${leadsToAttendHref(id)}`, id);
    }
});

test("el enlace lleva tab=chats, la vista y la conversación", () => {
    assert.equal(leadsToAttendHref("47"), "/?tab=chats&view=atender&conversation=47");
    assert.equal(leadsToAttendHref(), "/?tab=chats&view=atender");
    assert.equal(leadsToAttendHref("  "), "/?tab=chats&view=atender");
});

test("sin vista, o con una desconocida, se abre el listado: un enlace viejo nunca se rompe", () => {
    assert.equal(parseConversationsView(null), "listado");
    assert.equal(parseConversationsView(""), "listado");
    assert.equal(parseConversationsView("otra"), "listado");
    assert.equal(parseConversationsView("atender"), "atender");
});

test("cambiar de vista conserva lo demás de la URL, y el listado quita el parámetro", () => {
    assert.equal(withConversationsView("tab=chats&conversation=9", "atender"), "tab=chats&conversation=9&view=atender");
    assert.equal(withConversationsView("?tab=chats&view=atender", "listado"), "tab=chats");
    assert.equal(withConversationsView("tab=chats", "historial"), "tab=chats&view=historial");
    assert.equal(parseConversationsView("historial"), "historial");
});

// Decisión del dueño (2026-12-01): el administrador ve el Listado, «Leads por atender» e «Historial de leads»; el
// asesor solo su bandeja y su historial. Un enlace al Listado (o sin vista) lleva al asesor a su bandeja.
test("el administrador tiene las tres vistas; el asesor no tiene el Listado", () => {
    assert.deepEqual([...allowedConversationsViews(true)], ["listado", "atender", "historial"]);
    assert.deepEqual([...allowedConversationsViews(false)], ["atender", "historial"]);
    assert.equal(CONVERSATIONS_VIEW_LABEL.atender, "Leads por atender");
    assert.equal(CONVERSATIONS_VIEW_LABEL.historial, "Historial de leads");
});

test("la URL pide una vista y cada quien abre la que tiene", () => {
    assert.equal(resolveConversationsView(null, true), "listado");
    assert.equal(resolveConversationsView("historial", true), "historial");
    assert.equal(resolveConversationsView(null, false), "atender", "el asesor arranca en su bandeja");
    assert.equal(resolveConversationsView("listado", false), "atender", "el asesor nunca abre el Listado");
    assert.equal(resolveConversationsView("atender", false), "atender", "el correo de derivación sigue funcionando");
    assert.equal(resolveConversationsView("historial", false), "historial");
    assert.equal(resolveConversationsView("otra", false), "atender");
});
