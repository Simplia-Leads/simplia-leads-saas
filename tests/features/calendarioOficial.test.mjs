/**
 * El día de la semana lo calcula n8n, nunca el modelo.
 *
 * D5, medido en producción el 2026-08-15: Dentalgreen rechazó una cita el lunes
 * 2026-08-24 a las 08:30 con *"no atiende el día seleccionado según su horario
 * confirmado"*, teniendo la sede horario "Lunes a viernes 08:00-18:00". El
 * prompt compilado llevaba el horario BIEN — el fallo fue del modelo.
 *
 * Causa raíz: el prompt entregaba la fecha de hoy como `yyyy-MM-dd` pelado, sin
 * día de la semana, y a la vez exigía "valida día hábil de la sede". Es decir,
 * le pedía al modelo deducir por aritmética que el 2026-08-24 era lunes. Se
 * equivocó en UN día: ofreció "desde 2026-08-25", que es justo el siguiente día
 * hábil si crees que el 24 fue domingo.
 *
 * Es la misma clase que §15 de N8N_WORKFLOW.md ("nunca dejes que el formato del
 * LLM decida si el evento se crea"): lo determinista se calcula fuera del
 * modelo. Aquí la invariante es que el prompt SIEMPRE trae el calendario ya
 * resuelto y prohíbe deducir el día de la semana.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = readFileSync(path.join(root, "supabase/functions/onboarding-bre-api/index.ts"), "utf8");

test("existe un constructor de calendario oficial", () => {
    assert.match(
        source,
        /const buildOfficialCalendarBlock\s*=/,
        "Hace falta un bloque que resuelva el día de la semana fuera del modelo.",
    );
});

test("el calendario se calcula con Luxon en n8n, no lo deduce el modelo", () => {
    // `cccc` es el nombre del día en Luxon; `setLocale('es')` lo da en español.
    // Si esto desaparece, el prompt vuelve a entregar fechas peladas.
    assert.match(source, /setLocale\('es'\)/, "el nombre del día debe venir en español");
    assert.match(source, /toFormat\('cccc'\)/, "falta el nombre del día de la semana");
    assert.match(source, /plus\(\{\s*days:/, "el calendario debe recorrer días futuros");
});

test("el prompt PROHÍBE deducir el día de la semana", () => {
    // Sin la prohibición explícita el modelo puede seguir calculándolo por su
    // cuenta aunque tenga la tabla delante — que es exactamente lo que hizo.
    assert.match(
        source,
        /CALENDARIO_OFICIAL/,
        "el bloque debe tener un nombre citable desde las reglas",
    );
    assert.match(
        source,
        /[Nn]unca (lo )?(deduzcas|calcules)/,
        "debe existir una regla dura que prohíba calcular el día de la semana",
    );
});

test("los dos objetivos reciben el calendario", () => {
    // citas valida el día hábil de la SEDE y reuniones el de la agenda del
    // negocio: los dos hacen la misma pregunta y los dos la hacían a ojo.
    const usos = [...source.matchAll(/buildOfficialCalendarBlock\(/g)];
    assert.ok(
        usos.length >= 2,
        `el calendario debe inyectarse en citas y en reuniones (encontrados ${usos.length} usos)`,
    );
});
