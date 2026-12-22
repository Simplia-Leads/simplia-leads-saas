/**
 * A quién le llega el aviso de que un lead necesita una persona (2026-11-30).
 *
 * Decisiones del dueño que fija este test:
 *   · Le llega al asesor asignado y al negocio; nunca a los demás asesores.
 *   · «Enviar copia al negocio» apagada quita al negocio SOLO si hay un asesor. Sin asesor, el negocio lo
 *     recibe siempre: un «ya avisé al equipo» sin nadie avisado es lo peor que puede pasar.
 *   · Si el correo del asesor rebota, se reenvía al negocio aunque la copia esté apagada.
 *   · Sin preguntas filtro también hay producto: el que n8n detectó del catálogo.
 *   · Una promesa del modelo (`model_promised`) no se cobra como SQL.
 */
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    resolveHandoffRecipient,
    resolveHandoffRecipients,
    handoffSendPlan,
    handoffLabels,
    handoffAskedForPerson,
    buildTeamNoticeEmail,
} = jiti("../../supabase/functions/_shared/handoff-email.ts");
const { resolveHandoffProduct, treeRelatesProducts, relatedProductAttributePatch } = jiti("../../supabase/functions/_shared/lead-assignment.ts");

const settings = { doubts_email: "dudas@negocio.com" };

test("con asesor: le llega a él primero y al negocio", () => {
    assert.deepEqual(resolveHandoffRecipients(settings, null, "lukas@negocio.com"), ["lukas@negocio.com", "dudas@negocio.com"]);
});

test("copia al negocio apagada: solo el asesor", () => {
    assert.deepEqual(resolveHandoffRecipients(settings, null, "lukas@negocio.com", { copyBusiness: false }), ["lukas@negocio.com"]);
});

test("copia apagada pero SIN asesor: el negocio lo recibe igual", () => {
    for (const advisor of [null, "", "no-es-un-correo"]) {
        assert.deepEqual(resolveHandoffRecipients(settings, null, advisor, { copyBusiness: false }), ["dudas@negocio.com"],
            `asesor: ${JSON.stringify(advisor)}`);
    }
    assert.deepEqual(resolveHandoffRecipients(null, "dueno@negocio.com", null, { copyBusiness: false }), ["dueno@negocio.com"],
        "sin correos configurados, el dueño");
});

test("plan de envío: si el asesor rebota, se reenvía al negocio, aunque la copia esté apagada", () => {
    assert.deepEqual(handoffSendPlan(settings, null, "lukas@negocio.com"),
        { primary: ["lukas@negocio.com", "dudas@negocio.com"], fallback: ["dudas@negocio.com"] });
    assert.deepEqual(handoffSendPlan(settings, null, "lukas@negocio.com", { copyBusiness: false }),
        { primary: ["lukas@negocio.com"], fallback: ["dudas@negocio.com"] });
    assert.deepEqual(handoffSendPlan(settings, null, null),
        { primary: ["dudas@negocio.com"], fallback: [] }, "sin asesor no hay a quién quitar: el error se reintenta");
    assert.deepEqual(handoffSendPlan({ doubts_email: "lukas@negocio.com" }, null, "lukas@negocio.com"),
        { primary: ["lukas@negocio.com"], fallback: [] }, "si el asesor ES el correo del negocio, un solo correo");
});

// Venían de followupResponseMetrics.test.mjs, que se borró con su tarjeta el 2026-12-01.
test("el asesor asignado recibe el aviso, y además los correos configurados", () => {
    const configured = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(
        resolveHandoffRecipients(configured, "dueno@negocio.com", "asesor@negocio.com"),
        ["asesor@negocio.com", "dudas@negocio.com"],
    );
});

test("sin asesor asignado el destinatario es EXACTAMENTE el de antes", () => {
    const configured = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(resolveHandoffRecipients(configured, "dueno@negocio.com", null), ["dudas@negocio.com"]);
    assert.deepEqual(resolveHandoffRecipients(null, "dueno@negocio.com", null), ["dueno@negocio.com"]);
    assert.equal(resolveHandoffRecipient(configured, "dueno@negocio.com"), "dudas@negocio.com");
});

test("un asesor que además es el dueño recibe un solo correo", () => {
    assert.deepEqual(resolveHandoffRecipients(null, "Dueno@Negocio.com", "dueno@negocio.com"), ["dueno@negocio.com"]);
});

test("un asesor sin correo o con un correo inválido no rompe el aviso", () => {
    const configured = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(resolveHandoffRecipients(configured, null, ""), ["dudas@negocio.com"]);
    assert.deepEqual(resolveHandoffRecipients(configured, null, "no-es-un-correo"), ["dudas@negocio.com"]);
});

test("sin ninguna dirección válida la lista queda vacía, para que el llamador registre no_recipient", () => {
    assert.deepEqual(resolveHandoffRecipients(null, null, null), []);
    assert.deepEqual(resolveHandoffRecipients({ doubts_email: "  ", bot_events_email: null }, null, null), []);
});

test("una promesa del modelo es tiene_dudas, sola: la derivación nunca suma interesado", () => {
    assert.equal(handoffAskedForPerson("model_promised", "El asistente le indicó que una persona del equipo lo contactará."), false);
    assert.deepEqual(handoffLabels(["solicita_informacion"], "model_promised", "").labels, ["tiene_dudas"]);
    assert.deepEqual(handoffLabels(["interesado"], "model_promised", "").labels, ["tiene_dudas"],
        "una sola etiqueta: interesado ya no acompaña (SQL v2 cobra reservas)");
    assert.deepEqual(handoffLabels([], "human_request", "").labels, ["tiene_dudas"]);
});

test("producto de la derivación: capturas del motor, luego lo que n8n detectó del catálogo", () => {
    assert.equal(resolveHandoffProduct({
        captures: { producto_interes: "Seguro Vehicular" },
        contactAttributes: { producto: "Plan de Salud Prepagada" },
    }), "Seguro Vehicular", "lo que eligió en una pregunta filtro gana");
    // Sin preguntas filtro no hay capturas: antes esto daba null y el lead caía en «Sin asignar».
    assert.equal(resolveHandoffProduct({ captures: {}, contactAttributes: { producto: "Plan de Salud Prepagada" } }),
        "Plan de Salud Prepagada");
    assert.equal(resolveHandoffProduct({ captures: {}, contactAttributes: {}, conversationAttributes: { producto: "Seguro Educativo" } }),
        "Seguro Educativo");
    assert.equal(resolveHandoffProduct({ captures: {}, contactAttributes: { producto: "  " }, hint: "Seguro PYME" }), "Seguro PYME",
        "lo que n8n detectó en este mismo turno, si la sincronización va atrasada");
    assert.equal(resolveHandoffProduct({}), null);
});

test("con producto relacionado en el árbol, la salida manda y nada más: casilla apagada = sin producto", () => {
    const sources = { captures: { producto_interes: "Seguro Vehicular" }, contactAttributes: { producto: "Plan de Salud Prepagada" }, hint: "Seguro PYME" };
    assert.equal(resolveHandoffProduct({ ...sources, treeRelatesProducts: true, exit: { relatedProductName: "Seguro de Hogar" } }), "Seguro de Hogar");
    assert.equal(resolveHandoffProduct({ ...sources, treeRelatesProducts: true, exit: { relatedProductName: null } }), null,
        "casilla apagada en esa salida: ya no se adivina con el catálogo");
    assert.equal(resolveHandoffProduct({ ...sources, treeRelatesProducts: true }), null, "asesor pedido fuera de las preguntas: sin producto");
    assert.equal(resolveHandoffProduct({ ...sources, treeRelatesProducts: false, exit: { relatedProductName: "Seguro de Hogar" } }), "Seguro Vehicular",
        "un negocio que no volvió a publicar conserva la cadena de siempre");
});

test("el árbol relaciona productos solo si alguna salida nombra uno", () => {
    assert.equal(treeRelatesProducts(null), false);
    assert.equal(treeRelatesProducts({ questions: [{ options: [{ relatedProductName: null }, { relatedProductName: "  " }] }] }), false);
    assert.equal(treeRelatesProducts({ questions: [{ options: [{ relatedProductName: "Hogar" }] }] }), true);
    assert.equal(treeRelatesProducts({ questions: [{ options: [], fallbackRelatedProductName: "Hogar" }] }), true);
    assert.equal(treeRelatesProducts({ questions: [{ options: [], completionRelatedProductName: "Hogar" }] }), true);
});

test("producto_relacionado en Chatwoot: solo se escribe lo que cambió, y vacío en vez de borrar la clave", () => {
    assert.deepEqual(relatedProductAttributePatch({}, "Hogar"), { producto_relacionado: "Hogar" });
    assert.equal(relatedProductAttributePatch({ producto_relacionado: "Hogar" }, "Hogar"), null);
    assert.deepEqual(relatedProductAttributePatch({ producto_relacionado: "Hogar" }, null), { producto_relacionado: "" });
    assert.equal(relatedProductAttributePatch({}, null), null);
});

test("aviso al equipo: cada tipo dice qué pasó y qué hacer, y abre la conversación en la app", () => {
    for (const kind of ["handoff_no_engine", "booking_failed", "model_failed"]) {
        const email = buildTeamNoticeEmail({
            kind, businessName: "Coriesgos", conversationId: "47", dashboardUrl: "https://simplialeads.com/",
            leadName: "Ana Pérez", contact: "0991234567", product: "Seguro Vehicular",
        });
        assert.match(email.subject, /Coriesgos/, kind);
        assert.match(email.subject, /conversación 47/, kind);
        assert.equal(email.link, "https://simplialeads.com/?tab=chats&view=atender&conversation=47", kind);
        assert.match(email.html, /BOT-TEAM-NOTICE/, kind);
        assert.doesNotMatch(email.html, /<script/i, kind);
    }
    const escaped = buildTeamNoticeEmail({
        kind: "model_failed", businessName: "X", conversationId: "1", dashboardUrl: "https://x", leadName: "<b>hack</b>",
    });
    assert.doesNotMatch(escaped.html, /<b>hack<\/b>/, "el nombre del cliente se escapa");
});
