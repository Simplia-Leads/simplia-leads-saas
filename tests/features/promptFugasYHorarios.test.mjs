/**
 * Dos reglas del prompt de CITAS que salieron de la batería del 2026-08-16 y que
 * nada más vigila: no recitar instrucciones internas, y no inventarse
 * restricciones de horario.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fuente = readFileSync(path.join(root, "supabase/functions/onboarding-bre-api/index.ts"), "utf8");

test("la estrategia de sedes va marcada como instrucción interna", () => {
    // MEDIDO: el bot se lo dijo al cliente palabra por palabra — "No preguntes
    // ciudad ni sector para iniciar el agendamiento. Invita directamente a
    // agendar en esa sede...". El texto que produce el AI Brain está en
    // imperativo y segunda persona, así que sin marcarlo es indistinguible de
    // un mensaje a enviar. La regla genérica de "no menciones términos
    // internos" no lo cubre: aquí no hay ningún término técnico, solo una orden.
    const i = fuente.indexOf("locationStrategy.instruction");
    assert.ok(i > 0, "no se encontró la inserción de la estrategia de sedes");
    const alrededor = fuente.slice(Math.max(0, i - 600), i + 200);
    assert.match(
        alrededor,
        /INSTRUCCIÓN INTERNA/,
        "La estrategia de sedes se inyecta sin marcarla como interna: el bot la recita al cliente.",
    );
});

test("el horario de sede declara que lo que cae dentro es válido", () => {
    // Con "Lunes a viernes 08:00-18:00" el bot rechazó un lunes a las 08:30.
    // CALENDARIO_OFICIAL le da el día; faltaba decirle que lo que entra en el
    // rango NO se rechaza — que es justo lo que cerró el mismo fallo en
    // reuniones (N8N_WORKFLOW.md §28).
    assert.match(fuente, /REGLA DURA DEL HORARIO DE SEDE/);
    assert.match(fuente, /la fecha es VÁLIDA/);
});

test("no se lee weekly_hours de una sede: esa columna no existe", () => {
    // `bre.locations` NO tiene columna `weekly_hours` (verificado contra la
    // base). Una rama que la leyera es código muerto que nunca se activa y que
    // hace creer que las sedes tienen horario estructurado cuando solo tienen
    // el texto libre de `hours`.
    assert.ok(
        !/location\.weekly_hours/.test(fuente),
        "Hay código leyendo `location.weekly_hours`, una columna que no existe en bre.locations.",
    );
});

/**
 * MEDIDO (2026-08-17, memoria/nombre-en-saludo turno 2): el bot dijo
 * "Encantados de atenderle Mariana Solis" —o sea, sabia el nombre— y en el mismo
 * mensaje pidio "• Nombre y Apellido".
 *
 * La regla ya existia y estaba bien escrita DOS veces: "pide unicamente datos
 * faltantes" y la plantilla completa condicionada a "cuando NINGUN dato fue
 * entregado". El modelo la incumplio igual, de forma intermitente.
 *
 * Misma leccion que N8N_WORKFLOW.md §27: no basta con pedirle al modelo que no
 * use una plantilla; hay que no darsela. Si el negocio pide datos en la
 * bienvenida, "ningun dato entregado" ya no puede ser cierto al llegar a
 * DATOS PARA AGENDAR, asi que la plantilla completa sobra y solo sirve para que
 * el modelo la escoja por error.
 */
test("con datos pedidos en la bienvenida no se ofrece la plantilla de TODOS los datos", () => {
    // lastIndexOf: "4. DATOS PARA AGENDAR" aparece dos veces y la primera es el
    // indice de plantillas, no el bloque del flujo.
    const i = fuente.lastIndexOf("4. DATOS PARA AGENDAR");
    assert.ok(i > 0, "no se encontro el bloque de datos para agendar");
    const bloque = fuente.slice(i, i + 3200);
    assert.match(
        bloque,
        /earlyLeadFields[\s\S]*?PLANTILLA_DATOS_CITA/,
        "PLANTILLA_DATOS_CITA debe emitirse solo cuando la bienvenida NO pide datos",
    );
});
