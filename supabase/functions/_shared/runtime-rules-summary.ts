/**
 * Lo que el motor de calificación lee de una versión y el texto del prompt no muestra.
 *
 * Las «Otras formas de decirlo» de una opción solo las usa el código que lee la respuesta
 * (`_shared/qualifying-runtime.ts`): no entran al prompt. Comparando solo el texto, un borrador
 * que cambiaba únicamente alias decía «idéntico a la versión publicada», el negocio no lo
 * publicaba y el alias nunca llegaba a la instantánea (`qualifying_tree_snapshot`) que lee el
 * runtime. Este resumen es determinista y legible: decide si hubo cambio y es el texto que
 * muestra la comparación de versiones. Ignora los `id`, que cambian en cada guardado, y trata
 * una clave ausente de una versión vieja igual que un valor vacío.
 */
import type { QualifyingTree } from "./qualifying-tree.ts";

/** No es un bloque de `bre.prompt_blocks`: solo existe en el diff de publicación. */
export const RUNTIME_RULES_BLOCK_KEY = "runtime_rules";

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const byDisplayOrder = <T extends { displayOrder?: number }>(items: T[] | undefined): T[] =>
    [...(items ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

export const describeRuntimeRules = (tree: QualifyingTree | null | undefined): string => {
    const lines: string[] = [];
    for (const question of byDisplayOrder(tree?.questions)) {
        for (const option of byDisplayOrder(question.options)) {
            const aliases = (Array.isArray(option.aliases) ? option.aliases : []).map(clean).filter(Boolean);
            if (!aliases.length) continue;
            lines.push(`«${clean(option.label)}» (en «${clean(question.question)}») también se reconoce como: ${aliases.join(", ")}`);
        }
    }
    return lines.join("\n");
};
