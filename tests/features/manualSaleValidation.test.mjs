import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

// manualSaleValidation.ts importa con el alias "@/" (convención del repo, tsconfig paths): jiti no
// lo resuelve solo, hay que decirle a qué carpeta apunta.
const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { validateManualSaleRow } = jiti("../../src/features/manual-sale/model/manualSaleValidation.ts");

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

const validRow = {
    nombre_completo: "Juan Pérez",
    cedula: "",
    celular: "",
    fecha_monto_operacion: "2026-11-20",
    monto_operacion: "15000",
    agencia: "",
    responsable: "",
    sale_origin: "chat",
};

test("una fila completa y válida no da errores", () => {
    assert.deepEqual(validateManualSaleRow(validRow), []);
});

test("nombre con menos de 3 letras falla", () => {
    const errors = validateManualSaleRow({ ...validRow, nombre_completo: "Jo" });
    assert.ok(errors.some((error) => error.includes("nombre completo")));
});

test("fecha vacía falla", () => {
    const errors = validateManualSaleRow({ ...validRow, fecha_monto_operacion: "" });
    assert.ok(errors.some((error) => error.includes("fecha")));
});

test("monto en 0 falla", () => {
    const errors = validateManualSaleRow({ ...validRow, monto_operacion: "0" });
    assert.ok(errors.some((error) => error.includes("monto")));
});

test("monto vacío falla", () => {
    const errors = validateManualSaleRow({ ...validRow, monto_operacion: "" });
    assert.ok(errors.some((error) => error.includes("monto")));
});

test("sale_origin vacío falla", () => {
    const errors = validateManualSaleRow({ ...validRow, sale_origin: "" });
    assert.ok(errors.some((error) => error.includes("dónde se concretó")));
});

test("sale_origin con un valor que no existe falla con mensaje específico", () => {
    const errors = validateManualSaleRow({ ...validRow, sale_origin: "telepatia" });
    assert.ok(errors.some((error) => error.includes("no es un origen de venta válido")));
});

test("acumula varios errores a la vez, no se detiene en el primero", () => {
    const errors = validateManualSaleRow({ ...validRow, nombre_completo: "", monto_operacion: "0", sale_origin: "" });
    assert.equal(errors.length, 3);
});
