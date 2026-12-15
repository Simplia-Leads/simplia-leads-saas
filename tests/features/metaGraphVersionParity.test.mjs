/**
 * Paridad entre src/domain/meta/metaGraphVersion.ts (frontend) y
 * supabase/functions/_shared/meta-graph-version.ts (Deno), más las reglas de la versión.
 *
 * Por qué importa: hasta el 2026-12-14 la versión de la Graph API era texto libre en tres sitios
 * (`meta-capi`, `meta-campaign-insights`, `meta-capi-transport`) y el valor por defecto era
 * `v20.0`, que Meta retiró el 24/09/2026. Un negocio guardado ahí llamaba a una API muerta y lo
 * único que veía era un rechazo genérico. Ahora hay un solo resolver y una lista aprobada: si las
 * dos copias se separan, el navegador aceptaría una versión que el servidor rechaza, o al revés.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/meta/metaGraphVersion.ts");
const backend = jiti("../../supabase/functions/_shared/meta-graph-version.ts");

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

// El encabezado de cada archivo dice dónde vive su copia, así que el cuerpo es lo que se compara.
const bodyOf = (path) => readFileSync(new URL(path, import.meta.url), "utf8")
    .split("\n")
    .slice(4)
    .join("\n")
    .trim();

test("el cuerpo de las dos copias es idéntico", () => {
    assert.equal(
        bodyOf("../../src/domain/meta/metaGraphVersion.ts"),
        bodyOf("../../supabase/functions/_shared/meta-graph-version.ts"),
    );
});

test("la lista de versiones y el valor por defecto coinciden", () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(frontend.META_GRAPH_VERSIONS)),
        JSON.parse(JSON.stringify(backend.META_GRAPH_VERSIONS)),
    );
    assert.equal(frontend.DEFAULT_META_GRAPH_VERSION, backend.DEFAULT_META_GRAPH_VERSION);
    assert.equal(frontend.DEFAULT_META_GRAPH_VERSION, "v25.0");
    assert.deepEqual(
        [...frontend.RETIRED_META_GRAPH_VERSIONS],
        [...backend.RETIRED_META_GRAPH_VERSIONS],
    );
});

test("el valor por defecto está en la lista aprobada y no está retirado", () => {
    assert.ok(frontend.isSupportedMetaGraphVersion(frontend.DEFAULT_META_GRAPH_VERSION));
    assert.equal(frontend.isRetiredMetaGraphVersion(frontend.DEFAULT_META_GRAPH_VERSION), false);
});

for (const [input, expected] of [
    // Lo que de verdad había guardado en producción y en pruebas.
    ["v20.0", "v25.0"],
    ["v18.0", "v25.0"],
    ["v24.0", "v25.0"],
    // Vacío, basura o una versión que no conocemos: a la recomendada.
    ["", "v25.0"],
    ["   ", "v25.0"],
    ["cualquier-cosa", "v25.0"],
    ["v99.0", "v25.0"],
    [undefined, "v25.0"],
    [null, "v25.0"],
    // Las vigentes se respetan, con o sin la "v" y con espacios.
    ["v25.0", "v25.0"],
    ["v26.0", "v26.0"],
    ["v27.0", "v27.0"],
    ["25.0", "v25.0"],
    [" V26.0 ", "v26.0"],
]) {
    test(`normalizeMetaGraphVersion(${JSON.stringify(input)}) = ${expected}, igual en los dos lados`, () => {
        assert.equal(frontend.normalizeMetaGraphVersion(input), expected);
        assert.equal(backend.normalizeMetaGraphVersion(input), expected);
    });
}

test("una versión retirada se reconoce como retirada, no como desconocida", () => {
    for (const retired of frontend.RETIRED_META_GRAPH_VERSIONS) {
        assert.ok(frontend.isRetiredMetaGraphVersion(retired), retired);
        assert.ok(backend.isRetiredMetaGraphVersion(retired), retired);
        assert.equal(frontend.isSupportedMetaGraphVersion(retired), false, retired);
    }
});

test("describeMetaGraphVersionProblem rechaza lo que no está en la lista y acepta lo vigente", () => {
    for (const version of ["v25.0", "v26.0", "v27.0"]) {
        assert.equal(frontend.describeMetaGraphVersionProblem(version), "");
        assert.equal(backend.describeMetaGraphVersionProblem(version), "");
    }
    for (const version of ["v20.0", "v99.0", "no-es-version"]) {
        const problem = frontend.describeMetaGraphVersionProblem(version);
        assert.ok(problem, `${version} debería dar un problema`);
        assert.equal(backend.describeMetaGraphVersionProblem(version), problem);
        // El mensaje tiene que decir cuál usar, no solo que está mal.
        assert.match(problem, /v25\.0/);
    }
});

test("cada versión de la lista trae su fecha de retiro en formato AAAA-MM-DD", () => {
    for (const entry of frontend.META_GRAPH_VERSIONS) {
        assert.match(entry.retiresOn, /^\d{4}-\d{2}-\d{2}$/, entry.value);
        assert.equal(frontend.metaGraphVersionInfo(entry.value)?.retiresOn, entry.retiresOn);
    }
});
