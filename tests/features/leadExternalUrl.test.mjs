/**
 * Guarda de la columna "URL" de las tablas de leads (getLeadExternalUrl).
 *
 * Qué significa esa columna: **cómo abro a esta persona en su canal** — su chat de
 * WhatsApp, su perfil de Instagram, etc. Los exports la llaman "URL Red Social" y
 * "URL comercial", que es justo eso.
 *
 * El bug (2026-11-26): antes la función buscaba PRIMERO "cualquier URL en el payload"
 * y solo después construía el enlace del canal. En las conversaciones de sitio web el
 * único valor con pinta de URL es `additional_attributes.referer`, o sea la página
 * donde el visitante tenía el chat embebido. En producción eso era
 * `https://cdpn.io/cpe/boomboom/...` (páginas de CodePen de prueba, ya muertas) y
 * `https://qa.simpliaconsulting.com`: el botón "Abrir URL" llevaba a un
 * "no available server". Y en cualquier canal, un `referer` suelto le ganaba al
 * wa.me/t.me del lead.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { getLeadExternalUrl } = jiti("../../src/lib/leadDisplay.ts");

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

// Tal cual llega una conversación del widget en producción (verificado en
// cw.conversations_current_v2: 246 de 259 filas traen `referer`).
const widgetLead = {
    id: 1,
    channel: "Sitio web",
    additional_attributes: {
        referer: "https://cdpn.io/cpe/boomboom/index.html?key=index.html-19ab7837",
        initiated_at: { timestamp: "2026-11-04", source_url: "https://qa.simpliaconsulting.com" },
        browser: { browser_name: "Chrome" },
    },
    meta: { sender: { id: 10, name: "lively-dream-565" } },
};

test("sitio web: no inventa URL — el `referer` es por dónde navegaba, no cómo contactarlo", () => {
    assert.equal(getLeadExternalUrl(widgetLead, "Sitio web"), "");
});

test("sitio web: tampoco la saca del source_url ni del browser", () => {
    const soloSourceUrl = {
        id: 2,
        channel: "Sitio web",
        additional_attributes: { initiated_at: { source_url: "https://qa.simpliaconsulting.com" } },
    };
    assert.equal(getLeadExternalUrl(soloSourceUrl, "Sitio web"), "");
});

test("WhatsApp: abre el chat de ese número aunque el payload traiga un referer", () => {
    const lead = {
        id: 3,
        channel: "WhatsApp",
        additional_attributes: { referer: "https://cdpn.io/cpe/boomboom/index.html" },
        meta: { sender: { id: 11, phone_number: "+593987654321" } },
    };
    assert.equal(getLeadExternalUrl(lead, "WhatsApp"), "https://wa.me/593987654321");
});

test("Telegram: abre t.me del usuario aunque el payload traiga un referer", () => {
    const lead = {
        id: 4,
        channel: "Telegram",
        additional_attributes: { referer: "https://qa.simpliaconsulting.com" },
        meta: { sender: { id: 12, username: "ana_perez" } },
    };
    assert.equal(getLeadExternalUrl(lead, "Telegram"), "https://t.me/ana_perez");
});

test("Instagram: abre el perfil, no el referer", () => {
    const lead = {
        id: 5,
        channel: "Instagram",
        additional_attributes: { referer: "https://qa.simpliaconsulting.com" },
        meta: { sender: { id: 13, identifier: "ana.perez" } },
    };
    assert.equal(getLeadExternalUrl(lead, "Instagram"), "https://www.instagram.com/ana.perez");
});

test("perfil_url explícito manda sobre todo lo demás", () => {
    const lead = { ...widgetLead, perfil_url: "https://www.instagram.com/ana.perez" };
    assert.equal(getLeadExternalUrl(lead, "Sitio web"), "https://www.instagram.com/ana.perez");
});

test("un canal sin enlace propio sí usa una URL de perfil que venga en los datos", () => {
    const importado = {
        id: 6,
        channel: "Correo",
        custom_attributes: { perfil: "https://www.linkedin.com/in/ana-perez" },
        meta: { sender: { id: 14 } },
    };
    assert.equal(getLeadExternalUrl(importado, "Correo"), "https://www.linkedin.com/in/ana-perez");
});

test("WhatsApp sin teléfono no inventa enlace", () => {
    const lead = { id: 7, channel: "WhatsApp", meta: { sender: { id: 15 } } };
    assert.equal(getLeadExternalUrl(lead, "WhatsApp"), "");
});
