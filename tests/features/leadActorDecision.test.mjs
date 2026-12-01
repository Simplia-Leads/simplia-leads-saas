/**
 * Quién hizo una acción sobre un lead y a nombre de quién cuenta (fase 2 del rediseño, 2026-12-01).
 *
 * Decisiones del dueño que fija este test:
 *   · Toda acción importante sobre un lead queda con nombre.
 *   · Simplia en «Entrar como administrador» no es del equipo: registra a nombre de un miembro, y sin elegirlo
 *     no puede tocar un lead (409). Las lecturas nunca se bloquean.
 *   · Un miembro normal no puede atribuirle una acción a otro.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { decideLeadActor, parseActingForHeader } = jiti("../../supabase/functions/_shared/lead-actor.ts");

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

const SIMPLIA = "11111111-1111-4111-8111-111111111111";
const PAOLO = "22222222-2222-4222-8222-222222222222";
const base = {
    realUserId: PAOLO,
    isPlatformAdmin: false,
    viewingAs: false,
    actingForHeader: null,
    actingForIsActiveMember: false,
    isLeadWrite: true,
};

test("un miembro actúa a su propio nombre", () => {
    assert.deepEqual(decideLeadActor(base), { ok: true, actorUserId: PAOLO, creditedUserId: PAOLO, onBehalfOfUserId: null });
});

test("Simplia mirando el negocio sin elegir miembro no puede tocar un lead (409)", () => {
    const decision = decideLeadActor({ ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 409);
    assert.match(decision.error, /a nombre de qué miembro/);
});

test("pero sí puede leer sin elegir: las lecturas no se bloquean", () => {
    const decision = decideLeadActor({ ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true, isLeadWrite: false });
    assert.equal(decision.ok, true);
});

test("Simplia a nombre de un miembro activo: cuenta para el miembro y se guardan los dos", () => {
    const decision = decideLeadActor({
        ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true,
        actingForHeader: PAOLO.toUpperCase(), actingForIsActiveMember: true,
    });
    assert.deepEqual(decision, { ok: true, actorUserId: SIMPLIA, creditedUserId: PAOLO, onBehalfOfUserId: PAOLO });
});

test("un miembro que no está activo en el negocio no acredita nada (403)", () => {
    const decision = decideLeadActor({
        ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true,
        actingForHeader: PAOLO, actingForIsActiveMember: false,
    });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 403);
});

test("un miembro normal no puede atribuirle una acción a otro (403)", () => {
    const decision = decideLeadActor({ ...base, actingForHeader: SIMPLIA, actingForIsActiveMember: true });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 403);
});

test("un encabezado que no es un uuid se ignora", () => {
    assert.equal(parseActingForHeader("Paolo"), null);
    assert.equal(parseActingForHeader(""), null);
    assert.equal(parseActingForHeader(null), null);
    assert.equal(parseActingForHeader(` ${PAOLO} `), PAOLO);
});
