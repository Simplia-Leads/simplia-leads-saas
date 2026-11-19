/**
 * Lo que el motor de calificación lee de una versión y el texto del prompt no muestra.
 *
 * Las «Otras formas de decirlo» de una opción y la opción «Pedir los datos en dos mensajes» solo las
 * usa el código del runtime (`_shared/qualifying-runtime.ts`, `_shared/lead-field-grouping.ts`): no
 * entran al prompt. Comparando solo el texto, un borrador que cambiaba únicamente eso decía «idéntico
 * a la versión publicada», el negocio no lo publicaba y el cambio nunca llegaba a la instantánea
 * (`qualifying_tree_snapshot`) que lee el runtime. Este resumen es determinista y legible: decide si
 * hubo cambio y es el texto que muestra la comparación de versiones. Ignora los `id`, que cambian en
 * cada guardado, y trata una clave ausente de una versión vieja igual que un valor vacío.
 *
 * **Todo ajuste nuevo que solo lea el motor se agrega aquí.**
 */
import type { QualifyingTree } from "./qualifying-tree.ts";
import { DEFAULT_SECOND_MESSAGE_LEAD, leadMessageSettings } from "./lead-field-grouping.ts";
import { contactOfferSettings } from "./contact-offer.ts";

/** No es un bloque de `bre.prompt_blocks`: solo existe en el diff de publicación. */
export const RUNTIME_RULES_BLOCK_KEY = "runtime_rules";

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const byDisplayOrder = <T extends { displayOrder?: number }>(items: T[] | undefined): T[] =>
    [...(items ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

type SnapshotLeadField = { fieldKey?: unknown; customKey?: unknown; label?: unknown };

export const describeRuntimeRules = (
    tree: QualifyingTree | null | undefined,
    leadFields?: SnapshotLeadField[] | null,
): string => {
    const lines: string[] = [];
    for (const question of byDisplayOrder(tree?.questions)) {
        for (const option of byDisplayOrder(question.options)) {
            const where = `«${clean(option.label)}» (en «${clean(question.question)}»)`;
            const aliases = (Array.isArray(option.aliases) ? option.aliases : []).map(clean).filter(Boolean);
            if (aliases.length) lines.push(`${where} también se reconoce como: ${aliases.join(", ")}`);
            if (option.outcome === "handoff" && option.collectDataBeforeHandoff === true) {
                lines.push(`${where} pide los datos antes de pasar al equipo`);
            }
        }
    }

    const messages = leadMessageSettings(tree?.config);
    if (messages.split) {
        lines.push(`Pide los datos en dos mensajes. El segundo empieza con: «${clean(messages.secondLead) || DEFAULT_SECOND_MESSAGE_LEAD}»`);
        const labels = new Map<string, string>();
        for (const field of Array.isArray(leadFields) ? leadFields : []) {
            const key = clean(field.fieldKey === "custom" ? field.customKey : field.fieldKey);
            if (key) labels.set(key, clean(field.label) || key);
        }
        for (const group of [1, 2] as const) {
            const names = Object.entries(messages.groups)
                .filter(([, value]) => value === group)
                .map(([key]) => labels.get(key) ?? key)
                .sort((a, b) => a.localeCompare(b, "es"));
            if (names.length) lines.push(`En el ${group === 1 ? "primer" : "segundo"} mensaje: ${names.join(", ")}`);
        }
    }

    const offer = contactOfferSettings(tree?.config);
    if (offer.enabled) {
        const moment = offer.moment === "data" ? "al pedir los datos" : "al mostrar los horarios";
        lines.push(`Ofrece contacto con un asesor sin agendar, ${moment}: «${offer.text}»`);
    }
    return lines.join("\n");
};
