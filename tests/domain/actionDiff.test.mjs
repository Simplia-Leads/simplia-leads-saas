import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { buildActionDiff } = jiti("../../src/domain/audit/actionDiff.ts");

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

test("detecta un campo cambiado entre dos objetos planos", () => {
    const diff = buildActionDiff({ accountId: "1" }, { accountId: "2" });
    assert.deepEqual(diff, [{ key: "accountId", previous: "1", next: "2", changed: true }]);
});

test("un campo nuevo aparece con previous undefined", () => {
    const diff = buildActionDiff({}, { name: "Telegram" });
    assert.deepEqual(diff, [{ key: "name", previous: undefined, next: "Telegram", changed: true }]);
});

test("campos iguales se marcan como no cambiados", () => {
    const diff = buildActionDiff({ configured: true }, { configured: true });
    assert.deepEqual(diff, [{ key: "configured", previous: true, next: true, changed: false }]);
});

test("previous/next null o no-objeto se tratan como vacíos, nunca lanzan", () => {
    assert.deepEqual(buildActionDiff(null, { a: 1 }), [{ key: "a", previous: undefined, next: 1, changed: true }]);
    assert.deepEqual(buildActionDiff(undefined, undefined), []);
    assert.deepEqual(buildActionDiff("texto", 5), []);
});

test("las claves salen ordenadas alfabéticamente", () => {
    const diff = buildActionDiff({ b: 1, a: 1 }, { b: 1, a: 1 });
    assert.deepEqual(diff.map((entry) => entry.key), ["a", "b"]);
});
