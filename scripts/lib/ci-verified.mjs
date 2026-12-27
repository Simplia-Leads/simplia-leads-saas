/**
 * ¿La «Verificación» de GitHub ya aprobó exactamente este código? (2026-12-27)
 *
 * Lo usan tres pasos para no repetir lo que GitHub ya probó:
 *   - el primer trabajo de la «Verificación» (`scripts/ci/ya-verificado.mjs`): el PR de `staging` a `main` trae el
 *     mismo árbol que el último PR a `staging`, así que pasa en segundos;
 *   - `deploy:staging`, que antes corría `npm run check` completo sobre el commit que GitHub acababa de aprobar;
 *   - `deploy:prod`, que solo compila y comprueba lo que Cloudflare ya publicó.
 *
 * La regla: valen las ejecuciones exitosas del propio commit y, mientras ese commit sea el merge de un PR que no
 * agregó nada (mismo árbol que la punta del PR, y la base ya estaba dentro de la punta), las de la punta del PR. Se
 * sigue la cadena: la punta del PR de `staging` a `main` es el merge del último PR a `staging`, cuya punta sí pasó la
 * «Verificación». GitHub probó cada punta unida a una base que ya estaba dentro de ella, o sea, ese mismo árbol; y el
 * archivo de la «Verificación» es parte del árbol. Cualquier duda (sin `gh`, sin historia, árboles distintos, sin
 * ejecución exitosa) devuelve `{ reason }` y se verifica completo.
 */
import { execFileSync } from "node:child_process";

/**
 * Los commits cuya «Verificación» exitosa cubre el árbol exacto de `head`, del más cercano al más lejano. Puro: recibe
 * git como funciones (`treeOf`, `parentsOf`, `isAncestor`), que pueden lanzar; quien llama trata eso como duda.
 */
export const ciCoverageChain = ({ head, treeOf, parentsOf, isAncestor, maxDepth = 6 }) => {
    const tree = treeOf(head);
    const candidates = [head];
    let current = head;
    for (let depth = 0; depth < maxDepth; depth += 1) {
        const parents = parentsOf(current);
        if (!Array.isArray(parents) || parents.length !== 2) break;
        const [base, pullRequestHead] = parents;
        if (treeOf(pullRequestHead) !== tree || !isAncestor(base, pullRequestHead)) break;
        candidates.push(pullRequestHead);
        current = pullRequestHead;
    }
    return candidates;
};

/** La primera ejecución exitosa de la lista que devuelve `gh run list --json conclusion,databaseId,headSha`. */
export const pickSuccessfulRun = (runs) =>
    (Array.isArray(runs) ? runs : []).find((run) => run && run.conclusion === "success") ?? null;

const firstLine = (error) => (error instanceof Error ? error.message.split("\n")[0] : String(error));

/**
 * Busca con `gh` una «Verificación» exitosa para algún candidato. `runGh(args)` devuelve el texto de `gh`, o lanza.
 * Devuelve `{ sha, runId }` o `{ reason }` si no se puede probar.
 */
export const findCiVerification = ({ candidates, runGh, workflow = "verificacion.yml" }) => {
    for (const sha of candidates) {
        let runs;
        try {
            runs = JSON.parse(runGh(["run", "list", "--workflow", workflow, "--commit", sha, "--limit", "20", "--json", "conclusion,databaseId,headSha"]));
        } catch (error) {
            return { reason: `no se pudo consultar GitHub (${firstLine(error)})` };
        }
        const run = pickSuccessfulRun(runs);
        if (run) return { sha, runId: run.databaseId };
    }
    return { reason: "GitHub no tiene una «Verificación» exitosa de este mismo código" };
};

/** La cadena y la búsqueda juntas; si leer la historia falla, es una duda y se verifica completo. */
export const findHeadVerification = ({ head, functions, runGh, workflow }) => {
    let candidates;
    try {
        candidates = ciCoverageChain({ head, ...functions });
    } catch (error) {
        return { reason: `no se pudo leer la historia (${firstLine(error)})` };
    }
    return findCiVerification({ candidates, runGh, workflow });
};

/** `gh` como función, en la carpeta `root`. */
export const ghRunner = (root) => (args) =>
    execFileSync("gh", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Las funciones de `ciCoverageChain` con el git local (los scripts de publicación, con la historia completa). */
export const gitCoverageFunctions = (root) => {
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    return {
        treeOf: (rev) => git("rev-parse", `${rev}^{tree}`),
        parentsOf: (rev) => git("rev-list", "--parents", "-n", "1", rev).split(/\s+/).slice(1),
        isAncestor: (ancestor, descendant) => {
            try {
                execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], { cwd: root, stdio: "ignore" });
                return true;
            } catch {
                return false;
            }
        },
    };
};

/**
 * Las mismas funciones contra la API de GitHub. El trabajo de GitHub clona un solo commit, y saber si `main` está
 * dentro de `staging` exige recorrer toda la subida (286 commits el 2026-12-27): la API lo responde en una consulta.
 */
export const githubCoverageFunctions = ({ repo, runGh }) => {
    const commits = new Map();
    const commit = (sha) => {
        if (!commits.has(sha)) commits.set(sha, JSON.parse(runGh(["api", `repos/${repo}/git/commits/${sha}`])));
        return commits.get(sha);
    };
    return {
        treeOf: (sha) => commit(sha).tree.sha,
        parentsOf: (sha) => commit(sha).parents.map((parent) => parent.sha),
        isAncestor: (ancestor, descendant) => {
            const status = runGh(["api", `repos/${repo}/compare/${ancestor}...${descendant}`, "--jq", ".status"]).trim();
            return status === "ahead" || status === "identical";
        },
    };
};
