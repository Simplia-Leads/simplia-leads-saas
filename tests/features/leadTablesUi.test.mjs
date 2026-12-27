/**
 * Tablas de leads con logos y colores (decisión del dueño, 2026-12-26; docs/conversaciones/PANEL_DE_CONVERSACION.md).
 *   1. El canal se ve como logo, nunca como texto, y cada nombre que da `getLeadChannelName` tiene su logo: un canal
 *      nuevo en `leadDisplay.ts` sin logo haría caer la prueba, no la tabla en «Otro».
 *   2. Un solo mapa de colores para el resultado: cita verde, venta verde intenso, venta perdida rojo suave… el mismo en
 *      el botón, en la ficha, en el Historial y en el Estado del Listado.
 *   3. Las cinco tablas usan las mismas celdas (nombre con «ID · contacto», logo, historial y URL).
 *   4. Parte 2: una sola barra de filtros para las tres vistas y Seguimiento, la campaña solo del anuncio, el punto
 *      verde por persona (se apaga al abrir y al cerrar la conversación) y la columna «Ventana».
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { channelSlugFromName, CHANNEL_DISPLAY_NAME } = jiti("../../src/domain/channels/leadChannel.ts");
const { CHANNEL_CATALOG, UNKNOWN_CHANNEL_ENTRY } = jiti("../../src/domain/channels/channelCatalog.ts");
const styles = jiti("../../src/shared/ui/lead-outcome/outcomeStyles.ts");
const { LEAD_HISTORY_OUTCOME_LABEL } = jiti("../../src/domain/lead/leadCard.ts");
const { RESOLVE_LABELS } = jiti("../../src/domain/lead/leadWorkflowRules.ts");

const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8").replace(/\r\n/g, "\n");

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

test("cada canal que reconoce `getLeadChannelName` tiene su logo; lo demás cae en «otro»", () => {
    const names = [...read("src", "lib", "leadDisplay.ts").matchAll(/\{ label: "([^"]+)", tokens:/g)].map((match) => match[1]);
    assert.ok(names.length >= 6, "se leyeron los nombres de canal de leadDisplay.ts");
    for (const name of names) assert.notEqual(channelSlugFromName(name), "otro", name);
    assert.equal(channelSlugFromName("Sitio web"), "web_widget");
    assert.equal(channelSlugFromName("  WHATSAPP "), "whatsapp");
    for (const value of ["Otro", "", null, undefined, "Correo"]) assert.equal(channelSlugFromName(value), "otro", String(value));
});

test("el logo cubre todos los canales del catálogo, con su nombre visible", () => {
    const logo = read("src", "shared", "ui", "channel", "ChannelLogo.tsx");
    const slugs = [...CHANNEL_CATALOG.map((entry) => entry.slug), UNKNOWN_CHANNEL_ENTRY.slug];
    for (const slug of slugs) {
        assert.ok(CHANNEL_DISPLAY_NAME[slug], `${slug}: nombre visible`);
        if (slug !== "otro") assert.match(logo, new RegExp(`case "${slug}":`), `${slug}: dibujo propio`);
    }
    assert.match(logo, /role="img"/);
    assert.match(logo, /aria-label=\{label\}/);
});

test("un solo mapa de colores: cita verde, venta verde intenso, venta perdida rojo suave, dudas ámbar", () => {
    assert.equal(styles.labelTone("cita_agendada"), "appointment");
    assert.equal(styles.labelTone("cita_agendada_humano"), "appointment");
    assert.equal(styles.labelTone("venta_exitosa"), "sale");
    assert.equal(styles.labelTone("venta_perdida"), "lost");
    assert.equal(styles.labelTone("desinteresado"), "uninterested");
    assert.equal(styles.labelTone("interesado"), "interested");
    assert.equal(styles.labelTone("solicita_informacion"), "info");
    for (const label of ["tiene_dudas", "gestion_humana", "seguimiento_humano"]) assert.equal(styles.labelTone(label), "human", label);
    assert.equal(styles.labelTone("bienvenida"), "neutral");
    assert.match(styles.TONE_BADGE_CLASS.appointment, /emerald/);
    assert.match(styles.TONE_BADGE_CLASS.sale, /bg-emerald-6/, "la venta va rellena, más fuerte que la cita");
    assert.match(styles.TONE_BADGE_CLASS.lost, /rose-(50|100|200)/, "rojo suave, no rojo fuerte");
    assert.doesNotMatch(styles.TONE_BADGE_CLASS.lost, /bg-(rose|red)-(5|6|7)00/);
});

test("cada opción de «Resuelto» y cada resultado del Historial tienen color", () => {
    for (const label of RESOLVE_LABELS) {
        const tone = styles.labelTone(label);
        assert.notEqual(tone, "neutral", label);
        assert.ok(styles.RESOLVE_CHOICE_CLASS[tone] && styles.TONE_DOT_CLASS[tone], label);
    }
    for (const outcome of Object.keys(LEAD_HISTORY_OUTCOME_LABEL)) {
        assert.ok(styles.TONE_BADGE_CLASS[styles.historyOutcomeTone(outcome, null)], outcome);
    }
    assert.equal(styles.historyOutcomeTone("resolved", "desinteresado"), "uninterested", "«Resuelto» toma el color de su etiqueta");
    for (const tone of ["resolve", "sale", "lost", "to_listado", "to_advisor", "return", "assign", "request"]) {
        assert.ok(styles.ACTION_BUTTON_CLASS[tone], tone);
    }
});

test("las cinco tablas usan las mismas celdas: nombre, logo, historial y URL", () => {
    const tables = [
        ["src", "features", "followup", "components", "FollowupQueueTable.tsx"],
        ["src", "features", "conversations", "components", "ConversationsLayer.tsx"],
        ["src", "features", "conversations", "components", "LeadsToAttendTable.tsx"],
        ["src", "features", "conversations", "components", "LeadHistoryTable.tsx"],
    ];
    for (const parts of tables) {
        const source = read(...parts);
        for (const cell of ["LeadNameCell", "LeadChannelCell", "LeadHistoryCell", "LeadUrlCell"]) {
            assert.match(source, new RegExp(`<${cell}\\b`), `${parts.at(-1)}: ${cell}`);
        }
    }
    // La columna «Numero» del Listado se fue: el teléfono va debajo del nombre.
    assert.doesNotMatch(read("src", "features", "conversations", "components", "ConversationsLayer.tsx"), />Numero</);
    // «Acciones» al final en Seguimiento.
    const followup = jiti("../../src/features/followup/model/followupActionsModel.ts");
    assert.equal(followup.FOLLOWUP_QUEUE_COLUMNS.at(-1), "Acciones");
});

test("la ficha y los botones usan el mapa de colores, y «Resuelto» se elige con botones de color", () => {
    const card = read("src", "shared", "ui", "lead-card", "LeadCardPanel.tsx");
    assert.match(card, /TONE_BADGE_CLASS\[STATUS_TONE\[card\.statusTone\]\]/);
    for (const block of ["Lo que respondió", "Datos del cliente", "Recorrido", "Qué hacer"]) assert.match(card, new RegExp(block), block);
    assert.match(card, /data-testid="lead-card-related-product"/);
    const panel = read("src", "features", "conversations", "components", "LeadWorkflowActionsPanel.tsx");
    assert.match(panel, /title="Cerrar la gestión"/);
    assert.match(panel, /title="Mover el lead"/);
    assert.match(panel, /ACTION_BUTTON_CLASS\[tone\]/);
    const dialogs = read("src", "features", "conversations", "components", "LeadActionDialogs.tsx");
    assert.match(dialogs, /role="radiogroup"/);
    assert.match(dialogs, /resolveLabelOptions\(\)\.map/);
    assert.match(dialogs, /RESOLVE_CHOICE_CLASS\[tone\]/);
});

test("las piezas compartidas no importan domain/ ni features/: el canal llega resuelto por la pantalla", () => {
    // Regla de capas de CLAUDE.md (`shared/` no importa `domain`/`features`), comentario de Codex en el PR #150.
    for (const parts of [
        ["src", "shared", "ui", "channel", "ChannelLogo.tsx"],
        ["src", "shared", "ui", "lead-table", "LeadTableCells.tsx"],
        ["src", "shared", "ui", "lead-outcome", "outcomeStyles.ts"],
    ]) {
        assert.doesNotMatch(read(...parts), /from "@\/(domain|features)\//, parts.at(-1));
    }
    // El tipo propio del logo es el mismo conjunto que el catálogo de canales.
    const logo = read("src", "shared", "ui", "channel", "ChannelLogo.tsx");
    const logoSlugs = [...logo.match(/export type ChannelLogoSlug =([^;]+);/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(logoSlugs, Object.keys(CHANNEL_DISPLAY_NAME).sort());
    const { describeLeadChannel } = jiti("../../src/domain/channels/leadChannel.ts");
    assert.deepEqual(describeLeadChannel("WhatsApp"), { slug: "whatsapp", label: "WhatsApp" });
    assert.deepEqual(describeLeadChannel(""), { slug: "otro", label: CHANNEL_DISPLAY_NAME.otro });
});

test("«Qué hacer» se ve aunque el lead no tenga ficha del asistente", () => {
    const dialog = read("src", "features", "conversations", "components", "LeadConversationDialog.tsx");
    const noCard = dialog.slice(dialog.indexOf("Este lead no tiene ficha del asistente") - 400, dialog.indexOf("Este lead no tiene ficha del asistente"));
    assert.match(noCard, /\{suggestion && <LeadSuggestion text=\{suggestion\} \/>\}/);
});

test("una sola barra de filtros, presentacional, en las tres vistas y en Seguimiento; sin filtro de Estado", () => {
    const bar = read("src", "shared", "ui", "lead-filters", "LeadFilterBar.tsx");
    assert.doesNotMatch(bar, /from "@\/(domain|features)\//, "la barra recibe las opciones ya armadas");
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    for (const view of ["listado", "atender", "historial"]) {
        assert.match(layer, new RegExp(`view === '${view}' && renderFilterBar\\(`), view);
    }
    const followup = read("src", "features", "followup", "components", "FollowupQueueTable.tsx");
    assert.match(followup, /<LeadFilterBar[\s\S]*?showListadoChecks=\{false\}[\s\S]*?showLabels=\{false\}/, "Seguimiento: canal, campaña y producto");
    assert.equal(fs.existsSync(path.join(root, "src", "features", "conversations", "components", "ConversationListFilterBar.tsx")), false);
    assert.doesNotMatch(read("src", "domain", "conversation", "conversationListFilters.ts"), /CONVERSATION_STATUS_OPTIONS/);
});

test("la campaña sale solo de la atribución del anuncio, nunca de `campana` ni de `origen`", () => {
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    const followup = read("src", "features", "followup", "components", "FollowupQueueTable.tsx");
    // Se relee cuando llegan leads (Codex, PR #151), con la foto de la pantalla como llave.
    assert.match(layer, /useLeadAdCampaigns\(conversations\)/);
    assert.match(followup, /useLeadAdCampaigns\(leads\)/);
    for (const source of [layer, followup]) assert.match(source, /campaignOf\(/);
    const hook = read("src", "hooks", "useLeadAdCampaigns.ts");
    assert.match(hook, /RELOAD_MIN_GAP_MS = 30_000/);
    assert.match(hook, /document\.visibilityState === "visible"/);
    assert.match(hook, /cancelRefetch: false/);
    // El rango de leads usa la misma zona que el gasto de Meta, no la del navegador (Codex, PR #151).
    const results = read("src", "features", "meta-ads", "components", "CampaignLeadResults.tsx");
    assert.match(results, /guayaquilStartOfDayIso\(/);
    assert.doesNotMatch(results, /T00:00:00`\)/);
    // Un fallo no se pinta como cero leads, y «Actualizar» refresca gasto y conteos juntos (Codex, PR #151).
    assert.match(results, /const \{ data: outcomes, isLoading, isError \} = useLeadAdCampaignOutcomes\(from, to\);/);
    assert.match(results, /if \(isError\) \{[\s\S]*No pudimos leer los leads, citas y ventas de cada campaña/);
    assert.doesNotMatch(results, /data: outcomes = \[\]/, "sin datos no es «ninguno»");
    const insights = read("src", "features", "meta-ads", "components", "MetaCampaignInsightsTable.tsx");
    assert.match(insights, /queryClient\.invalidateQueries\(\{ queryKey: \[LEAD_AD_CAMPAIGN_OUTCOMES_QUERY_KEY\] \}\)/);
    assert.match(insights, /onClick=\{refreshAll\}/);
    assert.doesNotMatch(read("src", "domain", "conversation", "conversationListFilters.ts"), /utm_campaign|conversationCampaign/);
    // El cruce con Meta Ads, en Tendencias, antes del detalle por conjunto de anuncios.
    assert.match(read("src", "features", "meta-ads", "components", "MetaCampaignInsightsTable.tsx"), /<CampaignLeadResults rows=\{rows\}/);
});

test("punto verde por persona: la fila, la pestaña, y se apaga al abrir y al cerrar la conversación", () => {
    const cells = read("src", "shared", "ui", "lead-table", "LeadTableCells.tsx");
    assert.match(cells, /unread\?: number/);
    const table = read("src", "features", "conversations", "components", "LeadsToAttendTable.tsx");
    assert.match(table, /unread=\{lead\.unreadCount \?\? 0\}/);
    const layer = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    assert.match(layer, /option === 'atender' && leadsToAttendUnread > 0/);
    assert.equal((layer.match(/leadsToAttend\.markRead\(/g) ?? []).length, 2, "al abrir y al cerrar");
    // Solo hasta lo que se le mostró (Codex, PR #151): lo que llegó con la ventana abierta sigue sin leer.
    assert.equal((layer.match(/leadsToAttend\.markRead\(String\([\w.]+\), latestShownMessageAt\(/g) ?? []).length, 2);
    // Una carga que termina después de cerrar (o de abrir otra) no se muestra ni marca nada (Codex, PR #151).
    const open = layer.slice(layer.indexOf("const handleOpenHistory = async"), layer.indexOf("const stopViewing = () =>"));
    assert.match(open, /const request = \+\+historyRequestRef\.current;/);
    const awaitAt = open.indexOf("await loadConversationMessages(lead)");
    const guardAt = open.indexOf("if (request !== historyRequestRef.current) return;", awaitAt);
    assert.ok(awaitAt > 0 && guardAt > awaitAt && guardAt < open.indexOf("leadsToAttend.markRead("), "la guarda va antes de marcar");
    assert.match(layer, /const stopViewing = \(\) => \{\s*historyRequestRef\.current \+= 1;/);
    assert.equal((layer.match(/setViewingConv\(null\)/g) ?? []).length, 1, "toda salida pasa por stopViewing");
    // La atribución se pide por páginas con orden fijo: más de mil leads de anuncio no quedan «Sin campaña».
    const attribution = read("src", "infrastructure", "supabase", "LeadAdAttributionClient.ts");
    assert.match(attribution, /\.rpc\("lead_ad_attribution_list", \{ p_organization_id: organizationId \}\)\s*\.order\("conversation_id", \{ ascending: true \}\)\s*\.range\(offset, offset \+ PAGE_SIZE - 1\)/);
    assert.match(attribution, /if \(page\.length < PAGE_SIZE\) break;/);
    const client = read("src", "infrastructure", "supabase", "LeadCardClient.ts");
    assert.match(client, /rpc\("mark_lead_read"/);
    // La bandeja no se recarga más de una vez cada 20 s, y nunca con la pestaña oculta (incidente 2026-12-01).
    const hook = read("src", "features", "conversations", "hooks", "useLeadsToAttend.ts");
    assert.match(hook, /RELOAD_MIN_GAP_MS = 20_000/);
    assert.match(hook, /document\.visibilityState === "visible"/);
});

test("columna «Ventana» en Leads por atender, con el orden por cierre y el filtro «Ventana por cerrar»", () => {
    const table = read("src", "features", "conversations", "components", "LeadsToAttendTable.tsx");
    assert.match(table, />Ventana<\/th>/);
    assert.match(table, /sortLeadsToAttendByWindow\(/);
    assert.match(table, /Ventana por cerrar/);
    // La regla de canales es la de Campañas: una sola fuente.
    assert.match(read("src", "domain", "lead", "attendWindow.ts"), /from "\.\.\/campaigns\/channelWindows"/);
});
