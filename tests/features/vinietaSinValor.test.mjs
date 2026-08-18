/**
 * Viñetas sin valor en lo que se entrega al cliente (N8N_WORKFLOW.md §37).
 *
 * El prompt ya prohibe emitir "• Campo:" sin valor — literalmente: "nunca
 * escribas '• Campo:' seguido de nada, de un espacio vacio o de un placeholder
 * sin resolver". Y aun asi el modelo lo hace: medido el 2026-08-18 en
 * `reuniones/camino-feliz-con-arbol`, que emitio "• Número celular:" en la
 * confirmacion de un negocio donde el telefono es campo activo y el cliente
 * nunca lo dio.
 *
 * Ahi no se vio porque el camino de la confirmacion ya limpia lineas internas,
 * pero en CUALQUIER otra plantilla habria llegado tal cual. La leccion de esta
 * ronda aplicada: no basta con pedirselo al modelo, hay que quitarselo.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { compilarFiltro } from "../../scripts/n8n_fix_vinietas_sin_valor.mjs";

const sinValor = compilarFiltro();

test("quita la viñeta que el modelo dejo sin valor", () => {
    // La linea REAL de la ejecucion que lo destapo.
    assert.equal(sinValor("• Número celular:"), true);
    assert.equal(sinValor("• Correo:  "), true);
});

test("un placeholder sin resolver tampoco es un valor", () => {
    assert.equal(sinValor("• Edad: N/A"), true);
    assert.equal(sinValor("• Identificación: no registrado"), true);
    assert.equal(sinValor("• Ciudad: null"), true);
});

test("una viñeta CON valor se queda", () => {
    assert.equal(sinValor("• Ciudad: Quito"), false);
    assert.equal(sinValor("• Producto de interés: Proyecto Vista Alameda - Surco"), false);
    // Una hora lleva dos puntos dentro y no puede confundir al filtro.
    assert.equal(sinValor("• Hora: 10:00"), false);
});

test("una viñeta sin dos puntos NUNCA se toca", () => {
    // Es el caso de las listas de datos que el bot pide: "• Nombre y Apellido".
    // Quitarlas dejaria al cliente sin saber que le estan pidiendo.
    assert.equal(sinValor("• Nombre y Apellido"), false);
    assert.equal(sinValor("• Hela Spa Polanco"), false);
});

test("una linea normal no es una viñeta", () => {
    assert.equal(sinValor("Reunión agendada:"), false);
    assert.equal(sinValor("Para el equipo:"), false);
    assert.equal(sinValor(""), false);
});
