/**
 * ¿La «Verificación» de GitHub ya aprobó exactamente este código? (2026-12-27)
 *
 * `deploy:staging` corría `npm run check` completo (~6 min) sobre el commit de `staging` que GitHub acababa de
 * aprobar en el PR. Ahora lo salta solo si puede probar que el código es el mismo:
 *   - HEAD mismo tiene una «Verificación» exitosa, o
 *   - HEAD es el merge de un PR (dos padres), el PR ya contenía la base (`staging` antes del merge es ancestro de la
 *     punta del PR) y el árbol de HEAD es idéntico al de la punta del PR: el merge no agregó nada, y GitHub probó la
 *     punta del PR unida a una base que ya estaba dentro de ella, o sea, ese mismo árbol.
 * Cualquier duda (sin `gh`, sin ejecución, árboles distintos) devuelve null y se verifica como siempre.
 */

/** Los commits cuya «Verificación» exitosa cubre el árbol exacto de HEAD. Puro: recibe git como funciones. */
export const ciCoverageCandidates = ({ head, headTree, parents, treeOf, isAncestor }) => {
    const candidates = [head];
    if (Array.isArray(parents) && parents.length === 2) {
        const [base, pullRequestHead] = parents;
        if (treeOf(pullRequestHead) === headTree && isAncestor(base, pullRequestHead)) candidates.push(pullRequestHead);
    }
    return candidates;
};

/** La primera ejecución exitosa de la lista que devuelve `gh run list --json conclusion,databaseId,headSha`. */
export const pickSuccessfulRun = (runs) =>
    (Array.isArray(runs) ? runs : []).find((run) => run && run.conclusion === "success") ?? null;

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
            return { reason: `no se pudo consultar GitHub (${error instanceof Error ? error.message.split("\n")[0] : String(error)})` };
        }
        const run = pickSuccessfulRun(runs);
        if (run) return { sha, runId: run.databaseId };
    }
    return { reason: "GitHub no tiene una «Verificación» exitosa de este mismo código" };
};
