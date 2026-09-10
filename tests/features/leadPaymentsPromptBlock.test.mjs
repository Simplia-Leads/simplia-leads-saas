/**
 * supabase/functions/_shared/lead-payments-prompt-block.ts — el bloque
 * "payment_block" del prompt (SL-PMO-016 §5.5). La invariante que más importa:
 * un negocio SIN Cobros activo no debe recibir el bloque en absoluto.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { buildPaymentBlock } = jiti("../../supabase/functions/_shared/lead-payments-prompt-block.ts");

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

test("sin settings, o enabled=false, o sin métodos: no se emite nada (null)", () => {
    assert.equal(buildPaymentBlock(null), null);
    assert.equal(buildPaymentBlock(undefined), null);
    assert.equal(buildPaymentBlock({ enabled: false, methods: ["payphone_link"] }), null);
    assert.equal(buildPaymentBlock({ enabled: true, methods: [] }), null);
});

test("con un solo método, el bloque lo menciona y trae las once plantillas", () => {
    const block = buildPaymentBlock({ enabled: true, methods: ["payphone_link"] });
    assert.ok(block, "debía emitir el bloque");
    assert.match(block, /link de pago/);
    assert.doesNotMatch(block, /transferencia bancaria/);
    const templateNames = [
        "PLANTILLA_PAGO_METODO",
        "PLANTILLA_PAGO_DATOS_TRANSFERENCIA",
        "PLANTILLA_PAGO_LINK",
        "PLANTILLA_PAGO_COMPROBANTE_RECIBIDO",
        "PLANTILLA_PAGO_COMPROBANTE_ILEGIBLE",
        "PLANTILLA_PAGO_EN_REVISION",
        "PLANTILLA_PAGO_CONFIRMADO",
        "PLANTILLA_PAGO_PARCIAL",
        "PLANTILLA_PAGO_RECHAZADO",
        "PLANTILLA_PAGO_EXPIRADO",
        "PLANTILLA_PAGO_RECORDATORIO",
    ];
    for (const name of templateNames) {
        assert.ok(block.includes(name), `falta ${name} en el bloque`);
    }
});

test("con dos métodos, el bloque menciona ambos con 'o'", () => {
    const block = buildPaymentBlock({ enabled: true, methods: ["bank_transfer", "payphone_link"] });
    assert.match(block, /transferencia bancaria o link de pago/);
});

test("nunca hornea una cuenta bancaria o un link real — solo placeholders del sistema", () => {
    const block = buildPaymentBlock({ enabled: true, methods: ["bank_transfer", "payphone_link"] });
    assert.match(block, /\[datos_del_sistema\]/);
    assert.match(block, /\[link_del_sistema\]/);
});

test("el texto de comprobante ilegible/parcial coincide con el ya verificado en el documento de diseño (§5.7-bis)", () => {
    const block = buildPaymentBlock({ enabled: true, methods: ["bank_transfer"] });
    assert.ok(block.includes(
        "Esa imagen no parece ser un comprobante de pago. Para que podamos verificarlo, por favor abre la app de tu banco, busca la transacción y usa la opción **Compartir** o **Enviar comprobante** — así nos llega el comprobante oficial, no una captura de pantalla.",
    ));
    assert.ok(block.includes("Recibimos tu pago de $[monto_detectado]. El total es $[monto_esperado], así que quedan $[diferencia] pendientes."));
});
