// Aviso de protección de datos (LOPDP), 2026-12-15. El dueño pidió: (1) quitar de Ajustes → Restricciones el campo
// «Aviso de protección de datos», porque el que sale al cliente es la plantilla LOPDP del asistente; (2) que esa
// plantilla salga una sola vez, con el primer dato que el cliente comparta, no solo al final.
// Lo que se protege:
//   - el estándar de la pantalla y el de las funciones son el mismo texto, y el compilador lo usa en vez de un marcador;
//   - la regla «primer dato, una vez por lead» (`lopdNoticeDue`) y que el runtime la usa en cada camino de captura;
//   - Ajustes ya no pide ni envía el aviso, pero lo guardado en `lopdp_config` se conserva y sigue alimentando el prompt;
//   - la vista previa lo muestra justo después del primer dato y el texto de n8n sigue siendo el que ella imita.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (file) => readFile(path.join(root, file), "utf8");
const domain = jiti("../../src/domain/bre/lopdNotice.ts");
const shared = jiti("../../supabase/functions/_shared/lopd-notice.ts");
const preview = jiti("../../src/domain/bre/conversationPreview.ts");

const field = (fieldKey, label = fieldKey) => ({ fieldKey, label, enabled: true });
const bot = (messages) => messages.filter((message) => message.from === "bot").map((message) => message.text);

test("el texto estándar es el mismo en la pantalla y en las funciones, y no es un marcador", () => {
    assert.equal(domain.DEFAULT_LOPDP_TEXT, shared.DEFAULT_LOPDP_TEXT);
    assert.doesNotMatch(shared.DEFAULT_LOPDP_TEXT, /pendiente|debe ingresar/i, "al cliente nunca le llega un marcador");
    assert.match(shared.DEFAULT_LOPDP_TEXT, /protección de datos personales/);
});

test("el compilador usa el estándar cuando el negocio no tiene texto ni norma conocida", async () => {
    const api = await read("supabase/functions/onboarding-bre-api/index.ts");
    assert.match(api, /import \{ DEFAULT_LOPDP_TEXT \} from "\.\.\/_shared\/lopd-notice\.ts";/);
    assert.match(api, /\|\| DEFAULT_LOPDP_TEXT;/);
    assert.doesNotMatch(api, /Texto de proteccion de datos personales pendiente/);
});

test("la regla: primer dato, una sola vez por lead", () => {
    const due = (alreadyNotified, fieldKeys) => shared.lopdNoticeDue({ alreadyNotified, fieldKeys });
    assert.equal(due(false, []), false, "sin ningún dato no hay aviso");
    assert.equal(due(false, ["_contact_offered", "_invalid_phone", "_lopd_notified"]), false, "las marcas internas no son datos");
    for (const key of ["full_name", "phone", "email", "city", "placa_ramv_vehiculo"]) {
        assert.equal(due(false, [key]), true, `con ${key} ya se avisa`);
    }
    assert.equal(due(false, ["full_name_partial"]), true, "un nombre a medias ya es un dato personal");
    assert.equal(due(true, ["phone", "email"]), false, "ya salió: nunca otra vez");
    assert.equal(shared.LOPD_NOTIFIED_KEY, "_lopd_notified");
});

test("el runtime la aplica en cada camino donde el cliente comparte un dato", async () => {
    const runtime = await read("supabase/functions/qualification-runtime-api/index.ts");
    assert.match(runtime, /import \{ LOPD_NOTIFIED_KEY, lopdNoticeDue \} from "\.\.\/_shared\/lopd-notice\.ts";/);
    assert.doesNotMatch(runtime, /"_lopd_notified"/, "la marca sale de la constante, no de un texto repetido");
    // Etapa de datos: cualquier respuesta que pide el siguiente dato (presentLeadStep) y el nombre a medias.
    assert.match(runtime, /lopd: Boolean\(offerMessageId\) && !duplicate && await claimLopdWithFirstData\(request, offerMessageId as string\)/);
    assert.match(runtime, /lopd: await claimLopdWithFirstData\(request, messageId\) \? true : undefined/);
    // Captura temprana: cualquier dato (no solo el nombre) y el nombre a medias.
    assert.match(runtime, /const lopd = skip \? false : await claimLopdNotice\(request, messageId\);/);
    assert.match(runtime, /lopd: await claimLopdNotice\(request, messageId\) \? true : undefined/);
    // La transición a la etapa de datos no pisa el aviso que ya reservó presentLeadStep.
    assert.match(runtime, /lopd: lopd \|\| \("lopd" in next && next\.lopd === true\), transition: true/);
    // Todo junto: ready_to_book sigue con lopdPending, que pega n8n.
    assert.match(runtime, /lopdPending: !\(await lopdAlreadyNotified\(request\.id\)\)/);
});

test("n8n pega el aviso de ask_field cuando el runtime manda lopd (sin parche) y dedupe el de ready_to_book", async () => {
    for (const flow of ["citas", "reuniones"]) {
        const workflow = JSON.parse(await read(`n8n/workflows/${flow}.json`));
        const direct = workflow.nodes.find((node) => node.name === "QUALIFICATION_DIRECT_REPLY").parameters.jsCode;
        assert.match(direct, /const lopdLine = r\.lopd === true \? lopdText\(/, `${flow}: lopdLine`);
        assert.match(direct, /greet, lopdLine, r\.notice \|\| ''/, `${flow}: ask_field la pega antes de la pregunta`);
        const parse = workflow.nodes.find((node) => node.name === "BOT_PARSE_RESPONSE").parameters.jsCode;
        assert.match(parse, /runtime\.action === 'ready_to_book' && runtime\.lopdPending === true/, `${flow}: ready_to_book`);
    }
});

test("Ajustes ya no tiene el campo del aviso y lo guardado se conserva", async () => {
    const form = await read("src/features/sales-assistant/ui/BotTextForms.tsx");
    const restrictions = form.slice(form.indexOf("export const RestrictionsForm"), form.indexOf("export const TemplatesForm"));
    assert.doesNotMatch(restrictions, /lopdp|<Label[^>]*>Aviso de protección de datos|bot-lopdp/i, "ni campo, ni etiqueta, ni estado");
    assert.match(restrictions, /title="Restricciones"/);
    assert.match(restrictions, /onSave\('restrictions', \{ restrictions: serializeRestrictions\(items\) \}\)/);
    // El editor compartido (lista de campos) lleva el ejemplo concreto de qué NO debe hacer el asistente.
    const editor = await read("src/shared/ui/onboarding/RestrictionsEditor.tsx");
    assert.match(editor, /No dar precios que no estén en el catálogo/, "ejemplo concreto de qué NO debe hacer");
    assert.match(editor, /El aviso de protección de datos no va aquí/);
    const types = await read("src/features/sales-assistant/domain/botSettings.ts");
    assert.match(types, /restrictions: \{ general: string \};/);
    const client = await read("src/features/sales-assistant/infrastructure/BotSettingsClient.ts");
    assert.match(client, /\{ module: 'restrictions'; payload: \{ restrictions: string \} \}/);
    const api = await read("supabase/functions/onboarding-bre-api/index.ts");
    const saveRestrictions = api.slice(api.indexOf('if (moduleKey === "restrictions")'), api.indexOf('if (moduleKey === "filters")'));
    assert.doesNotMatch(saveRestrictions, /lopdp_config|payload\.lopdpText/, "guardar restricciones no toca el aviso");
    // Lo guardado sigue alimentando el prompt al recompilar: el recompilado lee `lopdp_config`, no la pantalla.
    assert.match(api, /lopdp: data\.lopdp\?\.legal_text/);
    assert.doesNotMatch(api, /lopdpText: data\.lopdp\?\.legal_text/, "la pantalla ya no recibe el texto");
});

test("vista previa: el aviso sale con la respuesta que sigue al primer dato, una sola vez", () => {
    const fields = [field("full_name"), field("phone"), field("email"), field("city"), field("national_id"), field("age"), field("placa")];
    // Todo en un mensaje: el aviso va con los horarios (n8n lo pega con lopdPending).
    const single = bot(preview.buildConversationPreview({ objective: "meetings", fields: fields.slice(0, 3), splitLeadRequest: false }));
    const withLopd = single.filter((text) => text.includes(domain.DEFAULT_LOPDP_TEXT));
    assert.equal(withLopd.length, 1);
    assert(withLopd[0].startsWith(`🔒 ${domain.DEFAULT_LOPDP_TEXT}\n\nGracias. Estos son los horarios`), withLopd[0]);
    // En varios mensajes: con la segunda tanda, no con los horarios.
    const split = bot(preview.buildConversationPreview({ objective: "meetings", fields, splitLeadRequest: true }));
    const lines = split.filter((text) => text.includes(domain.DEFAULT_LOPDP_TEXT));
    assert.equal(lines.length, 1, "una sola vez");
    assert(lines[0].includes("compártame") && !lines[0].includes("horarios"), lines[0]);
    assert(!split[0].includes(domain.DEFAULT_LOPDP_TEXT), "el primer mensaje que pide datos todavía no lo lleva");
    // Un texto propio del negocio manda; si ya trae su emoji no se le añade otro.
    const own = bot(preview.buildConversationPreview({ objective: "appointments", fields: fields.slice(0, 2), splitLeadRequest: false, lopdpText: "¡Recuerde! Sus datos se tratan según la LOPDP." }));
    assert(own.some((text) => text.startsWith("🔒 ¡Recuerde! Sus datos se tratan según la LOPDP.")));
    assert.equal(preview.previewLopdpLine("🔐 Texto propio"), "🔐 Texto propio");
    // Sin datos que pedir no hay primer dato y no se muestra.
    const none = bot(preview.buildConversationPreview({ objective: "meetings", fields: [], splitLeadRequest: false }));
    assert(none.every((text) => !text.includes(domain.DEFAULT_LOPDP_TEXT)));
});

test("la derivación con «Pedir datos antes de pasar al equipo» lleva el aviso, una sola vez (2026-12-15)", async () => {
    const runtime = await read("supabase/functions/qualification-runtime-api/index.ts");
    const handoff = runtime.slice(runtime.indexOf("const handoffAfterData = async"), runtime.indexOf("const presentLeadStep = async"));
    // Reserva la marca solo si la derivación se guardó ahora y solo si el aviso todavía no salió con un dato anterior.
    assert.match(handoff, /const lopdPending = committedNow && Boolean\(turnMessageId\) && await claimLopdWithFirstData\(request, turnMessageId as string\);/);
    assert.match(handoff, /lopdPending: lopdPending \? true : undefined/);
    const patch = await import("../../scripts/n8n_lopd_en_derivacion_2026-12-15.mjs");
    for (const flow of ["citas", "reuniones"]) {
        const workflow = JSON.parse(await read(`n8n/workflows/${flow}.json`));
        const direct = workflow.nodes.find((node) => node.name === "QUALIFICATION_DIRECT_REPLY").parameters.jsCode;
        assert(direct.includes(patch.MARK), `${flow}: el JSON versionado ya lleva el parche`);
        assert(direct.includes(patch.NEW_BRANCH), `${flow}: la rama final es la del parche`);
        assert.match(direct, /r\.handoffAfterData === true && r\.lopdPending === true/);
        // El parche es idempotente y solo toca ese nodo.
        const again = patch.patchWorkflow(structuredClone(workflow));
        assert.deepEqual(again, workflow, `${flow}: un segundo parche no cambia nada`);
        const before = structuredClone(workflow);
        const node = before.nodes.find((item) => item.name === "QUALIFICATION_DIRECT_REPLY");
        node.parameters.jsCode = node.parameters.jsCode.replace(patch.NEW_BRANCH, patch.OLD_BRANCH).replace(/\/\/ LOPD_EN_DERIVACION_2026_12_15[^\n]*\n/g, "");
        const patched = patch.patchWorkflow(structuredClone(before));
        assert.deepEqual(patched, workflow, `${flow}: viejo + parche = lo versionado`);
        const changed = patched.nodes.filter((item, index) => JSON.stringify(item) !== JSON.stringify(before.nodes[index])).map((item) => item.name);
        assert.deepEqual(changed, ["QUALIFICATION_DIRECT_REPLY"], `${flow}: el parche solo toca QUALIFICATION_DIRECT_REPLY`);
    }
});
