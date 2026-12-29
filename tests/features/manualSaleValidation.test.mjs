import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

// manualSaleValidation.ts importa con el alias "@/" (convención del repo, tsconfig paths): jiti no
// lo resuelve solo, hay que decirle a qué carpeta apunta.
const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { validateManualSaleRow, toManualSaleSubmitRow } = jiti("../../src/features/manual-sale/model/manualSaleValidation.ts");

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

// Equipo sintético: el responsable es obligatorio y tiene que ser una persona ACTIVA del equipo (fase 7, 2026-12-16).
const ADVISOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const members = [
    { userId: ADVISOR, displayName: "Asesor Uno", email: "uno@example.test", groupName: "Operador 1" },
    { userId: OTHER, displayName: "Asesor Dos", email: "dos@example.test", groupName: "Operador 2" },
];

const validRow = {
    nombre_completo: "Juan Pérez",
    cedula: "",
    celular: "",
    fecha_monto_operacion: "2026-11-20",
    monto_operacion: "15000",
    agencia: "",
    responsable: ADVISOR,
    sale_origin: "chat",
};

test("una fila completa y válida no da errores", () => {
    assert.deepEqual(validateManualSaleRow(validRow, members), []);
});

test("nombre con menos de 3 letras falla", () => {
    const errors = validateManualSaleRow({ ...validRow, nombre_completo: "Jo" }, members);
    assert.ok(errors.some((error) => error.includes("nombre completo")));
});

test("fecha vacía falla", () => {
    const errors = validateManualSaleRow({ ...validRow, fecha_monto_operacion: "" }, members);
    assert.ok(errors.some((error) => error.includes("fecha")));
});

test("monto en 0 falla", () => {
    const errors = validateManualSaleRow({ ...validRow, monto_operacion: "0" }, members);
    assert.ok(errors.some((error) => error.includes("monto")));
});

test("monto vacío falla", () => {
    const errors = validateManualSaleRow({ ...validRow, monto_operacion: "" }, members);
    assert.ok(errors.some((error) => error.includes("monto")));
});

test("sale_origin vacío falla", () => {
    const errors = validateManualSaleRow({ ...validRow, sale_origin: "" }, members);
    assert.ok(errors.some((error) => error.includes("dónde se concretó")));
});

test("sale_origin con un valor que no existe falla con mensaje específico", () => {
    const errors = validateManualSaleRow({ ...validRow, sale_origin: "telepatia" }, members);
    assert.ok(errors.some((error) => error.includes("no es un origen de venta válido")));
});

test("el responsable es obligatorio: vacío falla con su propio mensaje", () => {
    const errors = validateManualSaleRow({ ...validRow, responsable: "" }, members);
    assert.deepEqual(errors, ["Falta el responsable o asesor."]);
});

test("el responsable puede escribirse con el nombre, el correo o «grupo · nombre · correo»", () => {
    for (const written of ["Asesor Uno", "UNO@example.test", "Operador 1 · Asesor Uno · uno@example.test", ADVISOR]) {
        assert.deepEqual(validateManualSaleRow({ ...validRow, responsable: written }, members), [], written);
    }
});

test("un responsable que no es del equipo falla y dice que primero se invita", () => {
    const errors = validateManualSaleRow({ ...validRow, responsable: "Persona Inventada" }, members);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /no existe en el equipo/);
});

test("dos personas con el mismo nombre: pide escribir el correo", () => {
    const twins = [...members, { userId: "33333333-3333-4333-8333-333333333333", displayName: "Asesor Uno", email: "otro@example.test" }];
    const errors = validateManualSaleRow({ ...validRow, responsable: "Asesor Uno" }, twins);
    assert.match(errors[0], /dos personas con ese nombre/);
    assert.deepEqual(validateManualSaleRow({ ...validRow, responsable: "otro@example.test" }, twins), []);
});

test("sin equipo cargado nadie es válido como responsable", () => {
    assert.ok(validateManualSaleRow(validRow, []).length > 0);
});

test("toManualSaleSubmitRow lleva el monto a número y el responsable a su user_id", () => {
    const row = toManualSaleSubmitRow({ ...validRow, monto_operacion: "1.250,50", responsable: "uno@example.test" }, members);
    assert.equal(row.responsibleUserId, ADVISOR);
    assert.equal(row.saleOrigin, "chat");
    assert.equal(typeof row.amount, "number");
    assert.ok(row.amount > 0);
});

test("acumula varios errores a la vez, no se detiene en el primero", () => {
    const errors = validateManualSaleRow({ ...validRow, nombre_completo: "", monto_operacion: "0", sale_origin: "" }, members);
    assert.equal(errors.length, 3);
});
