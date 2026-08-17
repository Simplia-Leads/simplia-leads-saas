/**
 * Concordancia de número del término de ubicación en las plantillas.
 *
 * `location_term` guarda el PLURAL ("sedes"). Interpolarlo detrás de un
 * determinante singular produce texto roto que el cliente LEE:
 *
 *   "Le esperamos el 2026-08-17 a las 10:00 en la sedes Sede Quito - La Vozandes."
 *   "la sedes más cercana sería:"
 *   "la sedes Sede Quito atiende únicamente en el horario de..."
 *
 * Las tres salieron en pruebas reales del 2026-08-14, una de ellas en la
 * confirmación de la cita — el mensaje más visible del flujo.
 *
 * La invariante: detrás de un determinante SINGULAR va `locationTermOne`; el
 * plural solo se usa tras determinante plural ("nuestras sedes", "estas sedes").
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourceRaw = readFileSync(path.join(root, "supabase/functions/onboarding-bre-api/index.ts"), "utf8");

/**
 * Los saltos de línea de las plantillas viajan ESCAPADOS en el fuente (`\n` son
 * dos caracteres), así que en `...\nLa ${locationTerm}` el determinante viene
 * precedido por una `n` literal y `\b` no ve frontera de palabra ahí.
 *
 * Por eso la primera versión de este test daba verde teniendo delante
 * `PLANTILLA_DIA_NO_HABIL`, que decía "La sedes [agencia] no atiende…" — el
 * mensaje con el que el bot rechaza una cita. Se normaliza el escape a espacio
 * para mirar el texto como lo lee el cliente, no como está escrito.
 */
const source = sourceRaw.replace(/\\n/g, " ");

/** Determinantes singulares en español que exigen sustantivo en singular. */
const DETERMINANTES_SINGULARES = ["la", "una", "esta", "esa", "cada", "su", "cuál", "nuestra"];

test("ningún determinante singular precede al término en plural", () => {
    // Cubre `${locationTerm}` Y `${input.locationTerm}` (o cualquier objeto que
    // lo lleve). La primera versión solo miraba la forma pelada, y por eso se
    // le escapó "menciona una ${input.locationTerm}" en el bloque del flujo de
    // citas, que salió al prompt como "menciona una sedes" el 2026-08-15.
    // La forma envuelta `${locationTermSingular(...)}` no casa: termina en ")}".
    const patron = new RegExp(
        `\\b(${DETERMINANTES_SINGULARES.join("|")})\\s+\\$\\{\\s*(?:[A-Za-z_$][\\w$]*\\.)*locationTerm\\s*\\}`,
        "gi",
    );
    const hallazgos = [...source.matchAll(patron)].map((m) => {
        const linea = source.slice(0, m.index).split("\n").length;
        return `  index.ts:${linea}  "${m[0]}"`;
    });

    assert.deepEqual(
        hallazgos,
        [],
        "Estas plantillas interpolan el término en PLURAL detrás de un determinante singular,\n"
        + "así que el cliente leerá cosas como \"la sedes Sede Quito\":\n"
        + `${hallazgos.join("\n")}\n`
        + "Usa `${locationTermOne}` en esas frases.",
    );
});

test("el plural sigue usándose donde corresponde", () => {
    // Guarda anti-vacío: si alguien sustituyera TODO por el singular, las frases
    // en plural ("nuestras sedes") quedarían igual de mal.
    assert.match(
        source,
        /nuestras \$\{locationTerm\}/,
        "Ya no queda ninguna frase en plural; probablemente se sustituyó de más.",
    );
});

test("las plantillas de citas derivan el singular", () => {
    assert.match(
        source,
        /const locationTermOne = locationTermSingular\(locationTerm\)/,
        "buildAppointmentTemplates debe derivar el singular del término configurado.",
    );
});
