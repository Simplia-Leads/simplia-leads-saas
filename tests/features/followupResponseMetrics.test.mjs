/**
 * Guarda de las dos tarjetas de tiempo de respuesta de Seguimiento y del destinatario del aviso de
 * derivación.
 *
 * La regresión que existe para evitar: medir el tiempo de respuesta con «el primer mensaje saliente
 * después de derivar» da números falsos. Comprobado en producción el 2026-11-26 sobre Prodeseg Test:
 * 22 leads derivados, 5 con saliente posterior, mediana **1,5 min**. Ese mensaje es el del propio
 * asistente («Gracias por contarnos. Ya le avisé a nuestro equipo…»), no una persona: todas las
 * respuestas salen con el único token de Chatwoot del negocio, así que `sender_type` viene NULL y hay
 * un solo `sender_id` por negocio. Descontar lo del bot cruzando con `n8n_chat_histories` tampoco
 * sirve: solo identifica 5 de 27, porque las líneas de plantilla las pega n8n y nunca entran a ese
 * historial.
 *
 * Por eso el tiempo solo se mide sobre `public.lead_human_replies`, y por eso una tarjeta sin
 * muestras tiene que decir «Sin datos» y nunca «0 s».
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const {
    responseMixShares,
    sortAdvisorRows,
    advisorLabel,
    describeEmptyClock,
    findTotalRow,
    advisorRowsOf,
    hasAnyResponseSample,
} = jiti("../../src/domain/followup/responseMetrics.ts");
const { formatDuration } = jiti("../../src/domain/dashboard/durations.ts");
const { resolveHandoffRecipients, resolveHandoffRecipient } = jiti("../../supabase/functions/_shared/handoff-email.ts");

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

const clock = (averageSeconds = null, medianSeconds = null, samples = 0) => ({ averageSeconds, medianSeconds, samples });

// El estado real de Prodeseg Test el 2026-11-26, medido contra la base: 24 leads necesitaron a una
// persona, ninguno tiene respuesta humana registrada, 8 recibieron algo del asistente y 16 nada.
const prodesegTestTotal = {
    scope: "total", advisorUserId: null, advisorName: null,
    leads: 24, answered: 0, assistantOnly: 8, waiting: 16, neverQueued: 0, withAdvisor: 0,
    customerWait: clock(), advisorTime: clock(),
};

test("sin ninguna respuesta humana el tiempo es «Sin datos», nunca «0 s»", () => {
    // Esta es LA regresión: un 0 aquí afirmaría que el equipo respondió al instante.
    assert.equal(formatDuration(prodesegTestTotal.customerWait.averageSeconds), "Sin datos");
    assert.equal(formatDuration(null), "Sin datos");
    assert.equal(formatDuration(undefined), "Sin datos");
    assert.equal(hasAnyResponseSample([prodesegTestTotal]), false);
});

test("y la tarjeta explica por qué no hay dato, con el conteo real", () => {
    assert.equal(
        describeEmptyClock(prodesegTestTotal),
        "24 leads necesitaron a una persona y ninguno fue respondido desde la app todavía.",
    );
    assert.equal(
        describeEmptyClock({ leads: 1, answered: 0 }),
        "1 lead necesitó a una persona y ninguno fue respondido desde la app todavía.",
    );
    assert.equal(describeEmptyClock({ leads: 0, answered: 0 }), "Ningún lead necesitó a una persona en este período.");
    assert.equal(describeEmptyClock({ leads: 10, answered: 3 }), "");
    assert.equal(describeEmptyClock(null), "Ningún lead necesitó a una persona en este período.");
});

test("los porcentajes del caso real suman 100 y respetan los conteos", () => {
    const shares = responseMixShares(prodesegTestTotal);
    assert.equal(shares.answeredPct + shares.assistantOnlyPct + shares.waitingPct, 100);
    assert.equal(shares.answeredPct, 0);
    assert.equal(shares.assistantOnlyPct, 33);
    assert.equal(shares.waitingPct, 67);
});

test("tres tercios iguales nunca se leen 33/33/33", () => {
    // Redondeando cada parte por separado saldría 99 %, y un usuario que ve eso deja de confiar
    // en el resto de la tarjeta.
    const shares = responseMixShares({ leads: 3, answered: 1, assistantOnly: 1, waiting: 1 });
    assert.equal(shares.answeredPct + shares.assistantOnlyPct + shares.waitingPct, 100);
});

test("sin leads no se inventan porcentajes", () => {
    assert.deepEqual(
        responseMixShares({ leads: 0, answered: 0, assistantOnly: 0, waiting: 0 }),
        { answeredPct: 0, assistantOnlyPct: 0, waitingPct: 0 },
    );
});

test("formatDuration dice lo mismo que Operación, y pasa a horas cuando toca", () => {
    assert.equal(formatDuration(0), "0 s");
    assert.equal(formatDuration(45), "45 s");
    assert.equal(formatDuration(60), "1 min");
    assert.equal(formatDuration(303), "5 min 3 s");
    // Mejora deliberada: antes Operación decía «90 min», que obliga a dividir mentalmente.
    assert.equal(formatDuration(5400), "1 h 30 min");
    assert.equal(formatDuration(7200), "2 h");
});

test("«Sin asignar» va al final y NUNCA se esconde: son leads que nadie cubre", () => {
    const rows = [
        { advisorUserId: null, advisorName: null, waiting: 99, leads: 99 },
        { advisorUserId: "u1", advisorName: "Ana", waiting: 1, leads: 5 },
        { advisorUserId: "u2", advisorName: "Beto", waiting: 4, leads: 4 },
    ];
    const sorted = sortAdvisorRows(rows);
    assert.deepEqual(sorted.map((row) => advisorLabel(row)), ["Beto", "Ana", "Sin asignar"]);
    assert.equal(sorted.length, 3);
});

test("primero quien tiene más leads sin respuesta, porque ahí hay que actuar", () => {
    const rows = [
        { advisorUserId: "u1", advisorName: "Ana", waiting: 0, leads: 50 },
        { advisorUserId: "u2", advisorName: "Beto", waiting: 3, leads: 3 },
    ];
    assert.deepEqual(sortAdvisorRows(rows).map((row) => row.advisorName), ["Beto", "Ana"]);
});

test("un asesor sin nombre no se pinta en blanco", () => {
    assert.equal(advisorLabel({ advisorUserId: "u1", advisorName: "   " }), "Asesor sin nombre");
    assert.equal(advisorLabel({ advisorUserId: null, advisorName: null }), "Sin asignar");
});

test("se separan la fila total y las de asesor", () => {
    const rows = [prodesegTestTotal,
        { ...prodesegTestTotal, scope: "advisor", advisorUserId: "u1", advisorName: "Ana", leads: 3, waiting: 3 }];
    assert.equal(findTotalRow(rows)?.scope, "total");
    assert.deepEqual(advisorRowsOf(rows).map((row) => row.advisorName), ["Ana"]);
});

// --- El destinatario del aviso de derivación -------------------------------------------------------

test("el asesor asignado recibe el aviso, y además los correos configurados", () => {
    const settings = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(
        resolveHandoffRecipients(settings, "dueno@negocio.com", "asesor@negocio.com"),
        ["asesor@negocio.com", "dudas@negocio.com"],
    );
});

test("sin asesor asignado el destinatario es EXACTAMENTE el de antes", () => {
    const settings = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(resolveHandoffRecipients(settings, "dueno@negocio.com", null), ["dudas@negocio.com"]);
    assert.deepEqual(resolveHandoffRecipients(null, "dueno@negocio.com", null), ["dueno@negocio.com"]);
    // La regla vieja sigue intacta: se conserva para no mover el comportamiento existente.
    assert.equal(resolveHandoffRecipient(settings, "dueno@negocio.com"), "dudas@negocio.com");
});

test("un asesor que además es el dueño recibe un solo correo", () => {
    assert.deepEqual(
        resolveHandoffRecipients(null, "Dueno@Negocio.com", "dueno@negocio.com"),
        ["dueno@negocio.com"],
    );
});

test("un asesor sin correo o con un correo inválido no rompe el aviso", () => {
    const settings = { doubts_email: "dudas@negocio.com", bot_events_email: null };
    assert.deepEqual(resolveHandoffRecipients(settings, null, ""), ["dudas@negocio.com"]);
    assert.deepEqual(resolveHandoffRecipients(settings, null, "no-es-un-correo"), ["dudas@negocio.com"]);
});

test("sin ninguna dirección válida la lista queda vacía, para que el llamador registre no_recipient", () => {
    assert.deepEqual(resolveHandoffRecipients(null, null, null), []);
    assert.deepEqual(resolveHandoffRecipients({ doubts_email: "  ", bot_events_email: null }, null, null), []);
});
