/**
 * Lo que el motor de calificación lee de una versión y el texto del prompt no muestra.
 *
 * Los «Sinónimos» de una opción, «Pedir los datos en varios mensajes» y los «Datos generales para pasar al
 * equipo» solo los usa el código del runtime (`_shared/qualifying-runtime.ts`, `_shared/lead-field-grouping.ts`): no
 * entran al prompt. Comparando solo el texto, un borrador que cambiaba únicamente eso decía «idéntico
 * a la versión publicada», el negocio no lo publicaba y el cambio nunca llegaba a la instantánea
 * (`qualifying_tree_snapshot`) que lee el runtime. Este resumen es determinista y legible: decide si
 * hubo cambio y es el texto que muestra la comparación de versiones. Ignora los `id`, que cambian en
 * cada guardado, y trata una clave ausente de una versión vieja igual que un valor vacío.
 *
 * Las sedes de una respuesta (con su horario), el producto relacionado con cada salida al equipo y quién pasa a
 * dónde tampoco están en el texto de las preguntas: viajan en la instantánea y las lee el motor (2026-12-20).
 *
 * **Todo ajuste nuevo que solo lea el motor se agrega aquí.**
 */
import type { QualifyingTree } from "./qualifying-tree.ts";
import { LEAD_MESSAGE_MAX_FIELDS, splitsLeadRequest } from "./lead-field-grouping.ts";
import { contactOfferSettings } from "./contact-offer.ts";
import { hasLeadFieldCondition, leadFieldGeneralScope, leadFieldStorageKey, type LeadFieldCondition } from "./lead-field-conditions.ts";
import { normalizeHandoffFieldKeys } from "./qualifying-tree.ts";
import { formatLocationForCustomer, isCompleteQualifyingLocation } from "./qualifying-locations.ts";

/** No es un bloque de `bre.prompt_blocks`: solo existe en el diff de publicación. */
export const RUNTIME_RULES_BLOCK_KEY = "runtime_rules";

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const byDisplayOrder = <T extends { displayOrder?: number }>(items: T[] | undefined): T[] =>
    [...(items ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

type SnapshotLeadField = LeadFieldCondition & {
    fieldKey?: unknown; customKey?: unknown; label?: unknown; enabled?: unknown; required?: unknown; valueType?: unknown;
};

export const describeRuntimeRules = (
    tree: QualifyingTree | null | undefined,
    leadFields?: SnapshotLeadField[] | null,
): string => {
    const lines: string[] = [];
    // Salidas sin lista propia (guardadas antes del 2026-11-19): piden los datos generales para el equipo.
    let collectsBeforeHandoff = false;
    const labelOf = (key: string) => {
        const field = (leadFields ?? []).find((item) => leadFieldStorageKey(item) === key);
        return field ? `${clean(field.label) || key}${field.required === true ? " (obligatorio)" : ""}` : key;
    };
    // Cada salida que pasa al equipo pidiendo datos: con su lista propia, qué pide; sin ella, el texto de siempre.
    const handoffLine = (where: string, keys: unknown) => {
        const list = normalizeHandoffFieldKeys(keys);
        if (!list) {
            collectsBeforeHandoff = true;
            return `${where} pide los datos antes de pasar al equipo`;
        }
        return `${where} pide antes de pasar al equipo: ${list.length ? list.map(labelOf).join(", ") : "ningún dato"}`;
    };
    for (const question of byDisplayOrder(tree?.questions)) {
        for (const option of byDisplayOrder(question.options)) {
            const where = `«${clean(option.label)}» (en «${clean(question.question)}»)`;
            const aliases = (Array.isArray(option.aliases) ? option.aliases : []).map(clean).filter(Boolean);
            if (aliases.length) lines.push(`${where} también se reconoce como: ${aliases.join(", ")}`);
            // Una sede lleva todos sus datos en una línea: cualquier cambio de ubicación u horario cambia el resumen.
            if (isCompleteQualifyingLocation(option.location)) {
                lines.push(`${where} es una sede: ${clean(formatLocationForCustomer(option.location).replace(/\n/g, " | "))}`);
            }
            if (clean(option.relatedProductName)) {
                lines.push(`${where} pasa al equipo relacionada con el producto «${clean(option.relatedProductName)}»`);
            }
            if (option.outcome === "handoff" && option.collectDataBeforeHandoff === true) {
                lines.push(handoffLine(where, option.handoffFieldKeys));
            }
        }
        if (clean(question.fallbackRelatedProductName)) {
            lines.push(`Sin respuesta clara (en «${clean(question.question)}») pasa al equipo relacionada con el producto «${clean(question.fallbackRelatedProductName)}»`);
        }
        if (clean(question.completionRelatedProductName)) {
            lines.push(`Su respuesta (en «${clean(question.question)}») pasa al equipo relacionada con el producto «${clean(question.completionRelatedProductName)}»`);
        }
        if (question.fallbackCollectDataBeforeHandoff === true) {
            lines.push(handoffLine(`Sin respuesta clara (en «${clean(question.question)}»)`, question.fallbackHandoffFieldKeys));
        }
        if (question.completionCollectDataBeforeHandoff === true) {
            lines.push(handoffLine(`Su respuesta (en «${clean(question.question)}»)`, question.completionHandoffFieldKeys));
        }
    }

    // El reparto lo decide el código (leadMessageChunks): las claves viejas de grupos y encabezado no cuentan.
    if (splitsLeadRequest(tree?.config)) {
        lines.push(`Pide los datos en varios mensajes cuando son más de ${LEAD_MESSAGE_MAX_FIELDS}`);
    }
    // «Datos generales para pasar al equipo» (2026-11-19): la selección vive en general_scope de cada dato. Los de
    // ruta se ven en el prompt; esta línea muestra los generales que se piden antes de derivar.
    if (collectsBeforeHandoff && Array.isArray(leadFields)) {
        const toTeam = leadFields.filter((field) => field.enabled === true && field.valueType !== "file"
            && !hasLeadFieldCondition(field) && leadFieldGeneralScope(field) !== "booking")
            .map((field) => `${clean(field.label) || clean(field.customKey) || clean(field.fieldKey)}${field.required === true ? " (obligatorio)" : ""}`);
        lines.push(`Antes de pasar al equipo pide: ${toTeam.length ? toTeam.join(", ") : "ningún dato general"}`);
    }

    const offer = contactOfferSettings(tree?.config);
    if (offer.enabled) {
        const moment = offer.moment === "data" ? "al pedir los datos" : "al mostrar los horarios";
        lines.push(`Ofrece contacto con un asesor sin agendar, ${moment}: «${offer.text}»`);
    }
    return lines.join("\n");
};
