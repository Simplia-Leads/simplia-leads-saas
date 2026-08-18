/**
 * Deteccion de la confirmacion de reuniones (N8N_WORKFLOW.md §36).
 *
 * Las tres transcripciones de aqui son REALES, copiadas de ejecuciones de
 * produccion del 2026-08-17, y esa es la mitad del valor del test: el fallo no
 * se puede reproducir escribiendo el texto "ideal" de la plantilla, porque lo
 * que se rompio fue justamente que el modelo no lo emite igual siempre.
 *
 * El nodo exigia las TRES marcas con AND, con este comentario: "las tres
 * señales son texto fijo de la plantilla, asi que exigirlas juntas es robusto".
 * En produccion no lo son. Muebles Valencia recibio "Su reunion ha sido
 * registrada correctamente" SIN la linea "Plataforma: Google Meet", y con eso
 * el flujo entero se detuvo en If6: sin evento de Calendar, sin correos, sin
 * fila, sin error. El cliente leyo que su reunion estaba confirmada.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { compilarDeteccion, normalizarParaDeteccion } from "../../scripts/n8n_fix_deteccion_confirmacion.mjs";

const detecta = compilarDeteccion();
const evaluar = (texto) => detecta(normalizarParaDeteccion(texto));

/** Ejecucion 11742 (Muebles Valencia). La que se perdio. */
const SIN_PLATAFORMA = `✅ 📅 Listo, Mariana Solis. Su reunión ha sido registrada correctamente.

📅 Reunión agendada:
2026-08-20 a las 08:30, hora de París, Francia

📅 Para el equipo:
2026-08-20 a las 08:30, hora del negocio (Europe/Madrid)

• Ciudad: París

📩 Invitación enviada a: qa+qa@simplia.test

Inicio del evento: 2026-08-20T08:30:00+02:00
Fin del evento: 2026-08-20T09:00:00+02:00

Descripción: Reunión online de 30 minutos para revisar su proyecto.`;

/** Ejecucion 11784 (Ciudaris). La forma completa, que siempre funciono. */
const COMPLETA = `Listo, Mariana Solis. Su reunión ha sido registrada correctamente.
Reunión agendada:
2026-08-20 a las 10:00, hora de Quito, Ecuador
Para el equipo:
2026-08-20 a las 10:00, hora del negocio
• Ciudad: Quito, Ecuador
• Producto de interés: Proyecto Vista Alameda - Surco
Plataforma: Google Meet
Invitación enviada a: qa+qa@simplia.test
Inicio del evento: 2026-08-20T10:00:00
Fin del evento: 2026-08-20T11:00:00`;

test("detecta la confirmacion aunque falte la linea de la plataforma", () => {
    assert.equal(evaluar(SIN_PLATAFORMA), true);
});

test("sigue detectando la confirmacion completa", () => {
    assert.equal(evaluar(COMPLETA), true);
});

test("una confirmacion sin la linea de la invitacion tambien vale", () => {
    // La otra cara: si lo que se cae es la linea del correo en vez de la de la
    // plataforma, tampoco puede perderse la reunion.
    assert.equal(evaluar(COMPLETA.replace(/Invitación enviada a:.*\n/, "")), true);
});

test("hablar de la reunion NO es confirmarla", () => {
    // La guarda contra el falso positivo, que es el riesgo de aflojar el AND:
    // el ancla sola no basta, hace falta una segunda marca de la plantilla.
    assert.equal(
        evaluar("Perfecto. Cuando confirme la fecha, su reunión ha sido registrada correctamente en el sistema y le avisaremos."),
        false,
    );
});

test("un mensaje corriente no dispara nada", () => {
    assert.equal(evaluar("Claro, le comparto el horario de atención: de 09:00 a 19:00."), false);
    assert.equal(evaluar("Nuestras reuniones son por Google Meet, duran 30 minutos."), false);
});
