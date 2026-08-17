/**
 * `save data1` debe escapar los valores que mete en su JSON Body.
 *
 * ERROR REAL en `public.n8n_error_logs` (2026-08-16, reuniones):
 *   The value in the "JSON Body" field is not valid JSON
 *   Expected ',' or '}' after property value at position 412  ← el campo `producto`
 *
 * Los 11 campos se interpolaban CRUDOS dentro de una cadena JSON, así que una
 * comilla doble en cualquier valor rompía el cuerpo entero y tiraba el nodo: sin
 * atributos en Chatwoot y con alerta de soporte. No es un caso de laboratorio —
 * `nombre_completo` lo escribe el cliente y `producto` lo redactaba el modelo.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { blindarCuerpo } = await import("../../scripts/n8n_fix_save_data_json.mjs");

const cuerpoCrudo = `={
  "custom_attributes": {
    "nombre_completo": "{{ $('X').first().json.full_name }}",
    "producto": "{{ $('X').first().json.product }}"
  }
}`;

/** Simula lo que hace n8n: sustituye cada expresión por el valor y parsea. */
const renderizar = (cuerpo, valores) => {
    let i = 0;
    const texto = cuerpo.replace(/^=/, "").replace(/\{\{([\s\S]*?)\}\}/g, (_todo, expr) => {
        const valor = valores[i += 1 - 1] ?? "";
        i += 1;
        return /JSON\.stringify/.test(expr) ? JSON.stringify(valor) : valor;
    });
    return JSON.parse(texto);
};

test("un valor con comillas rompe el cuerpo SIN blindar", () => {
    assert.throws(
        () => renderizar(cuerpoCrudo, ['O"Brien', "Silla"]),
        "el cuerpo crudo deberia romperse: es el fallo que se esta corrigiendo",
    );
});

test("blindado, ese mismo valor pasa y llega intacto", () => {
    const { salida } = blindarCuerpo(cuerpoCrudo);
    const json = renderizar(salida, ['O"Brien', "Silla"]);
    assert.equal(json.custom_attributes.nombre_completo, 'O"Brien');
    assert.equal(json.custom_attributes.producto, "Silla");
});

test("un salto de línea tampoco rompe", () => {
    const { salida } = blindarCuerpo(cuerpoCrudo);
    const json = renderizar(salida, ["Ana\nMaria", "Mesa"]);
    assert.equal(json.custom_attributes.nombre_completo, "Ana\nMaria");
});

test("blinda todos los campos y no deja ninguno crudo", () => {
    const { salida, tocados } = blindarCuerpo(cuerpoCrudo);
    assert.equal(tocados, 2);
    assert.ok(!/"[a-z_]+":\s*"\{\{/.test(salida), "quedo algun campo crudo");
});

test("es idempotente: no vuelve a envolver lo ya blindado", () => {
    const { salida } = blindarCuerpo(cuerpoCrudo);
    const { tocados } = blindarCuerpo(salida);
    assert.equal(tocados, 0);
});

test("un valor nulo se convierte en cadena vacia, no en 'null'", () => {
    // Sin el `?? ''` el atributo de Chatwoot acabaria con el texto "null".
    const { salida } = blindarCuerpo(cuerpoCrudo);
    assert.match(salida, /\?\? ''/);
});
