// Verificar según lo que toca el cambio (decisión del dueño, 2026-12-29): scripts/lib/change-risk.mjs clasifica el
// cambio y elige las pruebas que lo tocan; scripts/test-afectadas.mjs las corre con scripts/run-tests.mjs --archivos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
    ALWAYS_WITH_CODE,
    CHANGE_KIND_ADVICE,
    MIGRATION_GUARDS,
    classifyChange,
    isCorePath,
    mentionsFor,
    selectAffectedTests,
} from "../../scripts/lib/change-risk.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("un color, un logo o un texto de una pantalla es «pantalla»; datos, dinero y publicación son «núcleo»", () => {
    assert.equal(classifyChange(["src/features/scoring/components/ScoringLeadsTable.tsx"]), "pantalla");
    assert.equal(classifyChange(["public/logos/whatsapp.svg", "src/shared/ui/lead-table/LeadTableCells.tsx"]), "pantalla");
    for (const core of [
        "supabase/migrations/20261229180000_x.sql",
        "supabase/functions/lead-workflow-api/index.ts",
        "n8n/workflows/citas.json",
        "scripts/publicar.mjs",
        ".github/workflows/verificacion.yml",
        "src/domain/lead/leadBulkRules.ts",
        "src/infrastructure/supabase/readAllPages.ts",
        "src/context/DashboardDataContext.tsx",
        "src/lib/supabase.ts",
        "src/components/ProtectedRoute.tsx",
        "src/features/payments-onboarding/infrastructure/payphoneCajitaReturn.ts",
        "src/pages/CheckoutPage.tsx",
        "package.json",
    ]) {
        assert.equal(isCorePath(core), true, core);
        assert.equal(classifyChange(["src/features/scoring/components/ScoringLeadsTable.tsx", core]), "nucleo", core);
    }
});

test("solo documentos es «documentacion», aunque sean CLAUDE.md o PROJECT_STATUS.md", () => {
    assert.equal(classifyChange(["docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md", "CLAUDE.md", "PROJECT_STATUS.md"]), "documentacion");
    assert.equal(classifyChange([]), "documentacion");
    assert.equal(isCorePath("docs/operacion/x.md"), false);
});

test("elige las pruebas que nombran el archivo, las que cambiaron y las guardas que tocan", () => {
    const tests = [
        { file: "tests/features/scoringTable.test.mjs", text: 'read("src/features/scoring/components/ScoringLeadsTable.tsx")' },
        { file: "tests/features/byName.test.mjs", text: "busca ScoringLeadsTable en la pantalla" },
        { file: "tests/features/other.test.mjs", text: "nada que ver" },
        { file: "tests/features/changed.test.mjs", text: "" },
        ...ALWAYS_WITH_CODE.map((file) => ({ file, text: "" })),
        ...MIGRATION_GUARDS.map((file) => ({ file, text: "" })),
    ];
    const screen = selectAffectedTests({ changed: ["src/features/scoring/components/ScoringLeadsTable.tsx"], tests });
    assert.deepEqual(screen, [...ALWAYS_WITH_CODE, "tests/features/byName.test.mjs", "tests/features/scoringTable.test.mjs"].sort());

    const withMigration = selectAffectedTests({ changed: ["supabase/migrations/20261229180000_x.sql", "tests/features/changed.test.mjs"], tests });
    for (const file of [...MIGRATION_GUARDS, "tests/features/changed.test.mjs"]) assert.ok(withMigration.includes(file), file);
    assert.ok(!withMigration.includes("tests/features/other.test.mjs"));

    // Solo documentos: ninguna prueba en local (la «Verificación» del PR corre igual).
    assert.deepEqual(selectAffectedTests({ changed: ["docs/README.md"], tests }), []);
});

test("un nombre corto o «index» no arrastra pruebas por casualidad", () => {
    assert.deepEqual(mentionsFor("src/lib/utils.ts").sort(), ["lib/utils", "src/lib/utils"].sort());
    assert.ok(!mentionsFor("supabase/functions/lead-workflow-api/index.ts").includes("index"));
    assert.ok(mentionsFor("src/features/import/model/leadImportTemplate.ts").includes("leadImportTemplate"));
});

test("cada tipo dice qué hacer, y el corredor acepta una lista de archivos", () => {
    assert.deepEqual(Object.keys(CHANGE_KIND_ADVICE).sort(), ["documentacion", "nucleo", "pantalla"]);
    assert.match(CHANGE_KIND_ADVICE.nucleo, /Se espera a Codex/);
    assert.match(CHANGE_KIND_ADVICE.pantalla, /No se espera a Codex/);
    const runner = read("scripts/run-tests.mjs");
    assert.match(runner, /--archivos=a,b/);
    assert.match(runner, /no son pruebas de tests\//);
    const afectadas = read("scripts/test-afectadas.mjs");
    assert.match(afectadas, /run-tests\.mjs"\), `--archivos=/);
    assert.match(afectadas, /origin\/staging/);
    assert.match(read("package.json"), /"test:afectadas": "node scripts\/test-afectadas\.mjs"/);
});
