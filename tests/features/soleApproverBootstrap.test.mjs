/**
 * Verifica la excepción de arranque de la Fase C (isSoleActiveApprover,
 * supabase/functions/_shared/approvals.ts) contra un cliente Supabase
 * simulado — nunca contra producción: el único platform_owner real hoy es
 * la cuenta del usuario, y esta prueba no debe tocarla ni remotamente.
 *
 * El camino "bloqueado con 2+ aprobadores" SÍ se verificó en vivo con
 * cuentas de prueba desechables (ver la sesión que introdujo este arreglo);
 * esta prueba cubre el camino "permitido con exactamente 1", que requeriría
 * manipular el rol real del propietario para probarse en vivo.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { isSoleActiveApprover } = jiti("../../supabase/functions/_shared/approvals.ts");

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

/** Cliente Supabase falso: solo implementa la cadena que isSoleActiveApprover usa. */
const fakeSupabase = (rows) => ({
    from() {
        return {
            select() {
                return {
                    in() {
                        return {
                            is() {
                                return Promise.resolve({ data: rows, error: null });
                            },
                        };
                    },
                };
            },
        };
    },
});

const fakeSupabaseWithError = (message) => ({
    from() {
        return {
            select() {
                return {
                    in() {
                        return {
                            is() {
                                return Promise.resolve({ data: null, error: { message } });
                            },
                        };
                    },
                };
            },
        };
    },
});

await test("exactamente un aprobador activo, y es quien pregunta -> true", async () => {
    const supabase = fakeSupabase([{ user_id: "owner-1" }]);
    assert.equal(await isSoleActiveApprover(supabase, "owner-1"), true);
});

await test("exactamente un aprobador activo, pero es OTRA persona -> false", async () => {
    const supabase = fakeSupabase([{ user_id: "owner-1" }]);
    assert.equal(await isSoleActiveApprover(supabase, "owner-2"), false);
});

await test("dos aprobadores activos (aunque uno sea quien pregunta) -> false", async () => {
    const supabase = fakeSupabase([{ user_id: "owner-1" }, { user_id: "owner-2" }]);
    assert.equal(await isSoleActiveApprover(supabase, "owner-1"), false);
});

await test("filas duplicadas del mismo usuario (varios roles de aprobador) cuentan como una sola persona", async () => {
    const supabase = fakeSupabase([{ user_id: "owner-1" }, { user_id: "owner-1" }]);
    assert.equal(await isSoleActiveApprover(supabase, "owner-1"), true);
});

await test("sin ningún aprobador activo -> false (nunca revienta)", async () => {
    const supabase = fakeSupabase([]);
    assert.equal(await isSoleActiveApprover(supabase, "owner-1"), false);
});

await test("un error de la base propaga como excepción, no como false silencioso", async () => {
    const supabase = fakeSupabaseWithError("boom");
    await assert.rejects(() => isSoleActiveApprover(supabase, "owner-1"), /boom/);
});
