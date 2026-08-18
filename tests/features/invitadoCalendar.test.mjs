/**
 * La guarda del correo del invitado (N8N_WORKFLOW.md §38).
 *
 * Existe por un fallo mio, y por eso el test es exactamente este: la primera
 * version usaba el patron /^[^@\s]+@[^@\s]+\.[^@\s]+$/ y llego al nodo como
 * /^[^@s]+@[^@s]+.[^@s]+$/ — las barras invertidas se degradaron por el camino.
 * La clase [^@s] excluye la LETRA "s", asi que "justingomezcoello@gmail.com" no
 * casaba, `invitados` quedaba vacio y el evento se creaba SIN invitado. La
 * verificacion del script daba verde porque solo miraba que la linea existiera.
 *
 * Es la segunda vez que las barras se degradan en silencio (la otra, §37). Por
 * eso la guarda ya no usa ninguna: se comprueba con indexOf.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { compilarGuardaCorreo } from "../../scripts/n8n_add_calendar_attendee.mjs";

const valido = compilarGuardaCorreo();

test("acepta el correo que fallaba, que lleva una ese", () => {
    assert.equal(valido("justingomezcoello@gmail.com"), true);
    assert.equal(valido("jose.moscoso@simpliaconsulting.com"), true);
});

test("acepta correos corrientes", () => {
    assert.equal(valido("a@b.co"), true);
    assert.equal(valido("qa+run@simplia.test"), true);
});

test("rechaza lo que haria que Google responda 400", () => {
    // Un correo invalido tumbaria la reunion entera, asi que ante la duda no se
    // invita: la reunion vale mas que el invitado.
    assert.equal(valido(""), false);
    assert.equal(valido("   "), false);
    assert.equal(valido("sin-arroba.com"), false);
    assert.equal(valido("@empieza.com"), false);
    assert.equal(valido("sin.punto@dominio"), false);
    assert.equal(valido("dos palabras@correo.com"), false);
    assert.equal(valido("termina.en.punto@dominio."), false);
});
