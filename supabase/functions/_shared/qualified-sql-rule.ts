/**
 * Qué salida de «Qué preguntar antes» es un SQL calificado (SL-LEGAL-002, regla v3).
 *
 * Solo cuenta lo que el cliente respondió: una opción (con su número, con sus palabras, por mención, deducida o leída
 * por el modelo, todas valen igual) o una respuesta libre, y solo hacia la cita, la reunión o el equipo. «Si no
 * responde ninguna opción clara», «No aplica», pasar a otra pregunta o pedir una persona fuera de las preguntas
 * nunca cuentan, aunque después haya datos.
 *
 * ESPEJO EXACTO de src/domain/bre/qualifiedSqlRule.ts (Deno no puede importar de src/). La misma regla está en SQL
 * (`public.qualification_sql_rule`, migración 20261220130000): tests/features/qualificationSqlV3.test.mjs compara los
 * tres caso por caso.
 */
import type { QualifyingExit } from "./qualifying-runtime.ts";

export type QualifiedSqlRule =
    | "option_to_booking"
    | "option_to_team_with_data"
    | "option_to_team"
    | "free_text_to_booking"
    | "free_text_to_team_with_data"
    | "free_text_to_team";

/**
 * La regla que cumple esa salida, o null si no es un SQL (todavía). Hacia la cita, la reunión o el equipo con «Pedir
 * datos» hace falta un dato del cliente; hacia el equipo sin pedirlos, basta con la respuesta.
 */
export const sqlRuleForExit = (
    exit: Pick<QualifyingExit, "kind" | "outcome" | "collectData"> | null | undefined,
    hasAnyDatum: boolean,
): QualifiedSqlRule | null => {
    if (!exit || (exit.kind !== "option" && exit.kind !== "completion")) return null;
    const from = exit.kind === "option" ? "option" : "free_text";
    if (exit.outcome === "qualify") return hasAnyDatum ? `${from}_to_booking` : null;
    if (exit.outcome !== "handoff") return null;
    if (!exit.collectData) return `${from}_to_team`;
    return hasAnyDatum ? `${from}_to_team_with_data` : null;
};

/**
 * ¿Este valor es un dato que el cliente compartió? Las claves con «_» son internas del motor. El número con el que
 * escribe por WhatsApp lo da el canal (`integration`) y lo que anota una persona del equipo (`human`) no lo dijo él.
 */
export const countsAsLeadDatum = (value: { fieldKey: string; value: string | null; source?: string | null }): boolean =>
    !value.fieldKey.startsWith("_") && Boolean(value.value?.trim())
    && (value.source == null || value.source === "chat" || value.source === "secure_link");
