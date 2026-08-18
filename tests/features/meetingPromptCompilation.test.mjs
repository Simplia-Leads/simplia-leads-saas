/**
 * El prompt de REUNIONES debe salir de su compilador escrito a mano, igual que
 * el de citas.
 *
 * Por qué existe: `applyAiBrainOverrides` recompilaba el prompt solo en la rama
 * de `appointments`. Para `meetings` descartaba `buildMeetingCompiledPrompt()`
 * (~200 líneas escritas a mano) y devolvía `rebuildCompiledPrompt()`, un concat
 * de bloques que además filtraba `objective_config`. Como esa función corre en
 * CADA generación y en CADA guardado de Ajustes → Bot (`buildSettingsAssets`),
 * el prompt de reuniones que llegaba a producción no era el que escribe
 * `onboarding-bre-api`: le faltaban la REGLA SUPREMA DE PRIORIDAD, el orden
 * final obligatorio y todo el relato de reuniones. Su matcher tampoco se
 * refrescaba nunca.
 *
 * No se detectó antes porque nada compara el prompt compilado contra su
 * compilador: `typecheck`/`typecheck:functions` solo miran tipos, y el prompt
 * resultante solo se ve publicando una versión.
 *
 * La invariante que se protege: los dos objetivos recompilan con SU compilador
 * y refrescan matcher/plantillas con la misma lógica; no queda ningún camino
 * que arme el prompt concatenando bloques.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const apiSourcePath = path.join(root, "supabase", "functions", "onboarding-bre-api", "index.ts");
const source = readFileSync(apiSourcePath, "utf8");

/** El cuerpo de applyAiBrainOverrides, que es donde vivía el defecto. */
const readOverridesBody = () => {
    const start = source.indexOf("const applyAiBrainOverrides = (");
    assert.notEqual(
        start,
        -1,
        "No se encontró applyAiBrainOverrides; si se renombró, actualiza el anclaje de este test.",
    );
    const end = source.indexOf("const buildOperationalAssetsWithAi = ", start);
    assert.ok(end > start, "No se pudo delimitar el cuerpo de applyAiBrainOverrides.");
    return source.slice(start, end);
};

test("ningún camino arma el prompt concatenando bloques", () => {
    // `rebuildCompiledPrompt` era la única función que hacía eso. Se comprueba
    // sobre declaraciones/llamadas reales, no sobre el texto suelto, para que el
    // comentario que documenta el bug no haga fallar el test.
    assert.doesNotMatch(
        source,
        /(?:const|function)\s+rebuildCompiledPrompt\b/,
        "Volvió a declararse rebuildCompiledPrompt: el prompt de reuniones dejaría de ser el escrito a mano.",
    );
    assert.doesNotMatch(
        source,
        /=\s*rebuildCompiledPrompt\s*\(/,
        "Algo volvió a asignar el prompt compilado desde un concat de bloques.",
    );
});

test("applyAiBrainOverrides recompila los dos objetivos con su propio compilador", () => {
    const body = readOverridesBody();

    // Guarda anti-vacío: si el anclaje se rompe y el cuerpo sale minúsculo, el
    // resto de asserts pasaría trivialmente.
    assert.ok(
        body.length > 2000,
        `El cuerpo de applyAiBrainOverrides salió de ${body.length} caracteres; el anclaje de este test se rompió.`,
    );

    assert.match(
        body,
        /buildAppointmentCompiledPrompt\(/,
        "La rama de citas debe seguir recompilando con buildAppointmentCompiledPrompt.",
    );
    assert.match(
        body,
        /buildMeetingCompiledPrompt\(/,
        "La rama de reuniones debe recompilar con buildMeetingCompiledPrompt, no con un concat de bloques.",
    );
});

test("el matcher se refresca según el objetivo real, no siempre como citas", () => {
    const body = readOverridesBody();

    assert.match(
        body,
        /buildMatcherConfigFromTemplates\(\s*allTemplates\s*,\s*isAppointmentsObjective\s*\)/,
        "buildMatcherConfigFromTemplates debe recibir el objetivo real: con `true` fijo, "
        + "un negocio de reuniones obtendría el matcher de citas.",
    );
});

test("el compilador de reuniones sigue emitiendo sus secciones literales", () => {
    // Estas líneas viven SOLO dentro del compilador: no están en ningún bloque
    // persistido, así que eran exactamente lo que el concat se comía. Si
    // desaparecen de aquí, arreglar la rama no sirve de nada.
    const start = source.indexOf("const buildMeetingCompiledPrompt = (");
    assert.notEqual(start, -1, "No se encontró buildMeetingCompiledPrompt.");
    const end = source.indexOf("const buildOperationalAssets = ", start);
    assert.ok(end > start, "No se pudo delimitar buildMeetingCompiledPrompt.");
    const body = source.slice(start, end);

    assert.ok(
        body.length > 5000,
        `El compilador de reuniones salió de ${body.length} caracteres; el anclaje de este test se rompió.`,
    );
    assert.match(body, /ORDEN FINAL OBLIGATORIO DEL FLUJO/, "Falta el orden final obligatorio del flujo de reuniones.");
    assert.match(body, /buildNoHallucinationBlock\(/, "Falta la regla anti-alucinación en el prompt de reuniones.");
    assert.match(body, /business_timezone/, "Falta el modelo de husos horarios propio de reuniones.");
});

/**
 * MEDIDO EN PRODUCCION (2026-08-16, Muebles Valencia). Su agenda es
 * 08:00-18:00 de lunes a viernes, y el bot rechazo una reunion a las 08:30
 * diciendo que "la agenda comercial atiende unicamente dentro del horario
 * configurado", ofreciendo 09:00 — una hora que no sale de ninguna
 * configuracion. En otra corrida acepto esa misma hora.
 *
 * La causa no era el modelo: `08:00` aparecia CERO veces en el
 * `compiled_prompt`. El bloque `agenda_block` (con intervalo, cupos y horario
 * semanal) se construye y se guarda en `bre.prompt_blocks`, pero el prompt
 * compilado se arma aparte, en `buildMeetingCompiledPrompt`, y ese bloque nunca
 * se incorporo. n8n solo lee `compiled_prompt`, asi que el bot de reuniones
 * validaba "horario permitido" contra un dato que no tenia y se lo inventaba.
 *
 * Citas no lo sufria porque sus horarios viajan en el bloque de SEDES.
 */
test("el prompt de reuniones lleva el horario semanal de la agenda", () => {
    const fuente = readFileSync(apiSourcePath, "utf8");
    const inicio = fuente.indexOf("const buildMeetingCompiledPrompt");
    assert.ok(inicio > 0, "no se encontro buildMeetingCompiledPrompt");
    const fin = fuente.indexOf("\nconst ", inicio + 10);
    const compilador = fuente.slice(inicio, fin > 0 ? fin : undefined);

    assert.match(
        compilador,
        /buildAgendaHoursBlock\(/,
        "El compilador de reuniones no inyecta el horario de la agenda, asi que el bot "
        + "no sabe a que hora atiende y se lo inventa (Muebles Valencia rechazo un 08:30 valido).",
    );
});

test("el bloque de horario de agenda se construye desde weekly_hours", () => {
    const fuente = readFileSync(apiSourcePath, "utf8");
    const inicio = fuente.indexOf("const buildAgendaHoursBlock");
    assert.ok(inicio > 0, "falta buildAgendaHoursBlock");
    // Se extrae la funcion ENTERA y no un corte de N caracteres: el corte fijo
    // de 1400 se rompio en cuanto la funcion crecio, reportando en rojo un
    // compilador correcto (2026-08-18).
    const bloque = fuente.slice(inicio, fuente.indexOf("\n};", inicio) + 3);
    assert.match(bloque, /weekly_hours/, "debe leer weekly_hours de la agenda");
    assert.match(bloque, /startTime/, "debe emitir la hora de inicio");
    assert.match(bloque, /endTime/, "debe emitir la hora de fin");
});

/**
 * El ULTIMO INICIO VALIDO de cada dia.
 *
 * MEDIDO EN VIVO (2026-08-18, Muebles Valencia): un cliente en Quito pidio las
 * 15:00 —22:00 en Madrid, fuera de horario—, el bot lo rechazo correctamente y
 * entre las alternativas ofrecio "11:00 (equivale a las 18:00 en Madrid)".
 * Las 18:00 son la hora de CIERRE: una reunion de 30 minutos que empieza ahi
 * termina a las 18:30, fuera del horario. El ultimo inicio valido son las 17:30.
 *
 * El bloque decia "08:00 a 18:00" sin distinguir cierre de ultimo inicio, asi
 * que el modelo trataba las 18:00 como hora de comienzo. Se le da el dato ya
 * calculado en vez de pedirle que lo reste: es la misma leccion de §26 con el
 * dia de la semana.
 *
 * El test EJECUTA el compilador, no busca una cadena en el fuente: lo que
 * importa es el numero que sale, no que la funcion mencione la resta.
 */
const compilarBloqueAgenda = () => {
    const fuente = readFileSync(apiSourcePath, "utf8");
    const inicio = fuente.indexOf("const buildAgendaHoursBlock");
    assert.ok(inicio > 0, "falta buildAgendaHoursBlock");
    const fin = fuente.indexOf("\n};", inicio);
    const cuerpo = fuente.slice(inicio, fin + 3)
        // Se le quitan las anotaciones de tipo para poder ejecutarlo como JS.
        // La lista es explicita a proposito: un regex generico de ":" se comeria
        // los dos puntos de los literales de objeto y de las horas ("08:00").
        .replace(/: Record<string, string>/g, "")
        .replace(/: any/g, "")
        .replace(/\(([a-zA-Z]+): string\)/g, "($1)");
    return new Function(`${cuerpo}\nreturn buildAgendaHoursBlock;`)();
};

const AGENDA_VALENCIA = {
    timezone: "Europe/Madrid",
    duration_minutes: 30,
    start_interval_minutes: 30,
    capacity_per_slot: 3,
    weekly_hours: [
        { day: "monday", enabled: true, startTime: "08:00", endTime: "18:00" },
        { day: "saturday", enabled: false, startTime: "08:00", endTime: "18:00" },
    ],
};

test("el horario dice cual es el ultimo inicio valido, ya calculado", () => {
    const bloque = compilarBloqueAgenda()(AGENDA_VALENCIA);
    assert.match(bloque, /17:30/, "con cierre 18:00 y reuniones de 30 min, el ultimo inicio son las 17:30");
    assert.match(bloque, /lunes: 08:00 a 18:00/, "el rango sigue estando");
});

test("el ultimo inicio se calcula con la duracion real, no con 30 fijos", () => {
    const larga = { ...AGENDA_VALENCIA, duration_minutes: 60 };
    const bloque = compilarBloqueAgenda()(larga);
    assert.match(bloque, /17:00/, "con reuniones de 60 min el ultimo inicio son las 17:00");
});

test("un dia deshabilitado no aparece", () => {
    const bloque = compilarBloqueAgenda()(AGENDA_VALENCIA);
    assert.ok(!/sábado/.test(bloque), "el sabado esta deshabilitado y no debe listarse");
});
