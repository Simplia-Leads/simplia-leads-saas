/**
 * Nota de publicación a producción: un correo por publicación, en español y sin marcas de IA
 * (docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");
const notes = await import("../../scripts/release-notes.mjs");

const LOG = [
    "Merge pull request #131 from Simplia-Leads/fix/grupos-mismo-formato\x1ffix(equipo): todos los grupos con el mismo formato «<Rol> N»\n\x1e",
    "\nMerge pull request #132 from Simplia-Leads/main\x1fIntegrar main en staging\n\x1e",
    "\nMerge pull request #133 from Simplia-Leads/feat/nombres-de-grupo\x1f\nfeat(equipo): todo con el nombre del grupo\n\nDetalle largo.\x1e",
    "\nMerge branch 'main' into staging\x1f\x1e",
    "\nMerge pull request #123 from Simplia-Leads/chore/n8n-export\x1fchore(n8n): exportar citas y reuniones\x1e",
].join("");

test("lee número, rama y título de cada merge de PR, y nada más", () => {
    const prs = notes.parseMergedPullRequests(LOG);
    assert.deepEqual(prs.map((pr) => [pr.number, pr.branch]), [[131, "fix/grupos-mismo-formato"], [132, "main"], [133, "feat/nombres-de-grupo"], [123, "chore/n8n-export"]]);
    assert.equal(prs[2].title, "feat(equipo): todo con el nombre del grupo", "el título es la primera línea con texto del cuerpo");
});

test("el título del PR se vuelve una línea en español: tipo → grupo, ámbito → prefijo", () => {
    assert.deepEqual(notes.describePullRequest("feat(equipo): todo con el nombre del grupo"), { group: "feat", text: "Equipo: todo con el nombre del grupo" });
    assert.deepEqual(notes.describePullRequest("fix(acceso): un enlace vencido"), { group: "fix", text: "Acceso: un enlace vencido" });
    assert.deepEqual(notes.describePullRequest("chore(n8n): exportar"), { group: "other", text: "n8n: exportar" });
    assert.deepEqual(notes.describePullRequest("docs(motor-sql): regla"), { group: "other", text: "Motor SQL: regla" });
    assert.deepEqual(notes.describePullRequest("sin prefijo convencional"), { group: "other", text: "Sin prefijo convencional" });
});

test("la nota: hora de Ecuador, agrupada, sin PR entre entornos ni repetidos, y sin marcas de IA", () => {
    const note = notes.buildReleaseNote({
        pullRequests: [...notes.parseMergedPullRequests(LOG), { number: 131, branch: "fix/grupos-mismo-formato", title: "fix(equipo): repetido" }],
        commit: "a3824cc1deadbeef",
        date: new Date("2026-12-23T18:18:41Z"),
        previousTag: "produccion/2026-12-22-0900-148ed6a",
        repositoryUrl: "https://github.com/org/repo",
    });
    assert.equal(note.title, "Producción · 23 dic 2026, 13:18");
    assert.equal(note.tag, "produccion/2026-12-23-1318-a3824cc");
    assert.deepEqual(note.pullRequests, [123, 131, 133], "sin el #132 (main → staging) y sin repetir el #131");
    assert.match(note.body, /^Se publicó en producción el 23 de diciembre de 2026 a las 13:18 \(hora de Ecuador\)\./);
    assert.ok(note.body.indexOf("### Nuevo") < note.body.indexOf("### Arreglos"));
    assert.ok(note.body.indexOf("### Arreglos") < note.body.indexOf("### Mantenimiento"));
    assert.match(note.body, /- Equipo: todo con el nombre del grupo \(#133\)/);
    assert.match(note.body, /\[Todos los cambios\]\(https:\/\/github\.com\/org\/repo\/compare\/produccion%2F2026-12-22-0900-148ed6a\.\.\.a3824cc\)/);
    assert.doesNotMatch(note.body, /claude|chatgpt|codex|openai|generated with|co-authored/i);
});

test("una publicación sin PR nuevos lo dice, en vez de mandar una lista vacía", () => {
    const note = notes.buildReleaseNote({ pullRequests: [], commit: "abcdef0123", date: new Date("2026-12-24T05:00:00Z") });
    assert.equal(note.title, "Producción · 24 dic 2026, 00:00");
    assert.match(note.body, /no trae cambios nuevos registrados en un PR/);
});

test("la nota sale solo si Cloudflare publicó ese commit, y con la hora en que quedó viva", () => {
    const check = (over) => ({
        name: notes.PRODUCTION_DEPLOY_CHECK,
        status: "completed",
        conclusion: "success",
        started_at: "2026-12-23T18:19:00Z",
        completed_at: "2026-12-23T18:22:44Z",
        ...over,
    });
    assert.deepEqual(notes.productionDeployState([check()]), { state: "success", completedAt: "2026-12-23T18:22:44Z" });
    assert.equal(notes.productionDeployState([check({ status: "in_progress", conclusion: null })]).state, "pending");
    assert.equal(notes.productionDeployState([check({ conclusion: "failure" })]).state, "failure", "si Cloudflare falla, no se anuncia");
    assert.equal(notes.productionDeployState([{ name: "Verificación", status: "completed", conclusion: "success" }]).state, "missing");
    assert.equal(notes.productionDeployState(undefined).state, "missing");
    // Si Cloudflare reintentó, manda el intento más reciente.
    const retried = [
        check({ conclusion: "failure" }),
        check({ started_at: "2026-12-23T18:30:00Z", completed_at: "2026-12-23T18:34:00Z" }),
    ];
    assert.deepEqual(notes.productionDeployState(retried), { state: "success", completedAt: "2026-12-23T18:34:00Z" });
});

test("el flujo: solo en main, solo con el token de GitHub y sin acciones de terceros; el ensayo no publica", () => {
    const flow = read(".github/workflows/nota-de-publicacion.yml");
    assert.match(flow, /on:\n {2}push:\n {4}branches: \[main\]/);
    assert.match(flow, /workflow_dispatch:/);
    assert.match(flow, /node scripts\/release-notes\.mjs/);
    assert.match(flow, /gh release create/);
    assert.match(flow, /if: github\.event_name == 'push'/, "el ensayo manual no crea la Release");
    assert.match(flow, /--wait-deploy/, "en un push espera a que Cloudflare publique antes de anunciar");
    assert.match(flow, /checks: read/);
    // La Release va después de esperar a Cloudflare, nunca antes.
    assert.ok(flow.indexOf("--wait-deploy") < flow.indexOf("gh release create"));
    assert.doesNotMatch(flow, /secrets\./, "sin secretos: solo GITHUB_TOKEN");
    for (const [, action] of flow.matchAll(/uses: ([^\s@]+)@/g)) assert.match(action, /^actions\//, `${action} no es una acción oficial`);
});

test("la verificación corre en cada PR a staging y a main, sin secretos ni acciones de terceros", () => {
    const flow = read(".github/workflows/verificacion.yml");
    assert.match(flow, /pull_request:\n {4}branches: \[staging, main\]/);
    assert.match(flow, /name: Verificación/);
    // Qué corre (lo mismo que npm run check, repartido) lo fija tests/features/ciVerifiedSkip.test.mjs.
    assert.match(read(".github/actions/preparar-node/action.yml"), /run: npm ci/);
    for (const file of [".github/workflows/verificacion.yml", ".github/workflows/cache-verificacion.yml", ".github/actions/preparar-node/action.yml"]) {
        const text = read(file);
        assert.doesNotMatch(text, /secrets\./, file);
        for (const [, action] of text.matchAll(/uses: (\S+)/g)) {
            assert.match(action, /^(actions\/[\w-]+(\/[\w-]+)?@v\d+|\.\/\.github\/actions\/[\w-]+)$/, `${file}: ${action} no es una acción oficial ni del repo`);
        }
    }
});
