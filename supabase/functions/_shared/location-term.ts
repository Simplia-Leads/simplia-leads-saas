/**
 * Singular del término de ubicación que configuró el negocio.
 *
 * `bre.operational_objectives.location_term` guarda el PLURAL ("sedes",
 * "agencias", "sucursales") porque la mayoría de frases lo usan así ("nuestras
 * sedes"). Pero varias plantillas necesitan el singular, y al interpolar el
 * plural el cliente leía literalmente:
 *
 *   "Le esperamos el 2026-08-17 a las 10:00 en la sedes Sede Quito - La Vozandes."
 *   "Ahora puedo ayudarle a elegir la sedes y revisar una fecha..."
 *
 * Apareció en la confirmación de una cita real durante las pruebas del
 * 2026-08-14, es decir, en el mensaje más visible de todo el flujo.
 *
 * Por qué una tabla y no solo una regla: la morfología del español NO permite
 * deducirlo. "sedes" es "sede"+s y "sucursales" es "sucursal"+es; quitar "es" da
 * "sed" en el primer caso y quitar "s" da "sucursale" en el segundo. Ambas
 * formas terminan en consonante tras quitar "es", así que ninguna regla
 * mecánica las separa sin diccionario.
 *
 * Y no hace falta: el campo es un conjunto CERRADO (LOCATION_TERM_OPTIONS en
 * src/features/onboarding-bre/model/onboardingBreModel.ts). La tabla cubre esas
 * opciones y la regla genérica queda como red para un valor escrito a mano.
 */

/** Las opciones reales que ofrece el onboarding, más sus singulares. */
const SINGULARES: Record<string, string> = {
    sedes: "sede",
    agencias: "agencia",
    sucursales: "sucursal",
    locales: "local",
    oficinas: "oficina",
    "puntos de atención": "punto de atención",
    "puntos de atencion": "punto de atencion",
    consultorios: "consultorio",
    tiendas: "tienda",
    clinicas: "clínica",
    clínicas: "clínica",
};

/**
 * Regla de respaldo para un término libre: en español, una palabra terminada en
 * vocal hace el plural con "-s". Es la única inferencia segura sin diccionario.
 */
const singularGenerico = (term: string): string => {
    if (!term.toLowerCase().endsWith("s")) return term;
    const sinS = term.slice(0, -1);
    return /[aeiouáéíóú]$/i.test(sinS) ? sinS : term;
};

export const locationTermSingular = (plural: string): string => {
    const term = String(plural || "").trim();
    if (!term) return "";

    const conocido = SINGULARES[term.toLowerCase()];
    if (!conocido) return singularGenerico(term);

    // Se respeta la capitalización de entrada ("Sedes" -> "Sede").
    return /^[A-ZÁÉÍÓÚÑ]/.test(term)
        ? conocido.charAt(0).toUpperCase() + conocido.slice(1)
        : conocido;
};
