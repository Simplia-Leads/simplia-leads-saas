// «Pedir los datos en varios mensajes»: lo que muestra la vista previa (src/domain/bre/leadMessages.ts) debe ser
// lo que hace el runtime (supabase/functions/_shared/lead-field-grouping.ts). Si difieren, el negocio vería un
// reparto en la vista previa y el asistente pediría otro.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/leadMessages.ts");
const runtime = jiti("../../supabase/functions/_shared/lead-field-grouping.ts");

const fields = (general, route) => [
    ...Array.from({ length: general }, (_, index) => ({ key: `g${index}`, route: false })),
    ...Array.from({ length: route }, (_, index) => ({ key: `r${index}`, route: true })),
];
const keys = (chunks) => chunks.map((chunk) => chunk.map((field) => field.key));

test("mismo tope, mismo encabezado tras guardar y mismo reparto en TS y Deno", () => {
    assert.equal(frontend.LEAD_MESSAGE_MAX_FIELDS, runtime.LEAD_MESSAGE_MAX_FIELDS);
    assert.equal(frontend.AFTER_CAPTURE_LEAD, runtime.AFTER_CAPTURE_LEAD);
    for (const [general, route] of [[0, 0], [3, 0], [5, 0], [5, 3], [5, 1], [6, 0], [3, 4], [8, 3], [2, 11], [11, 0]]) {
        for (const split of [true, false]) {
            const list = fields(general, route);
            assert.deepEqual(
                keys(frontend.leadMessageChunks(list, split, (field) => field.route)),
                keys(runtime.leadMessageChunks(list, split, (field) => field.route)),
                `${general} generales + ${route} de ruta, ${split ? "encendida" : "apagada"}`,
            );
        }
    }
});

test("los encabezados coinciden en todos los casos", () => {
    for (const afterCapture of [true, false]) {
        for (const overlapsPrevious of [true, false]) {
            for (const routeOnly of [true, false]) {
                for (const product of [null, "Seguro Vehicular", "Seguro Médico, Seguro de Vida"]) {
                    const input = { afterCapture, overlapsPrevious, routeOnly, product };
                    assert.equal(frontend.leadChunkHeading(input), runtime.leadChunkHeading(input), JSON.stringify(input));
                }
            }
        }
    }
});
