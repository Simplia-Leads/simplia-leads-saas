/**
 * Reglas puras del corredor de pruebas en paralelo (`scripts/run-tests.mjs`).
 *
 * Las listas de pruebas siguen viviendo en los scripts de `package.json` (`test:domain`, `test:features:1`…), como
 * cadenas `node archivo && npm run otro`. El corredor las lee de ahí, así que agregar una prueba sigue siendo lo de
 * siempre, y cada lista se puede seguir corriendo sola y en orden con `npm run`.
 */

/**
 * Los archivos de prueba de un script, en orden, siguiendo `npm run otro-script`. Cualquier otra forma de comando
 * se rechaza: el corredor no sabría correrla en paralelo y la prueba se perdería sin aviso.
 */
export const collectTestFiles = (scripts, entry) => {
    const files = [];
    const visiting = new Set();
    const walk = (name) => {
        const command = scripts?.[name];
        if (typeof command !== "string" || !command.trim()) throw new Error(`No existe el script «${name}» en package.json.`);
        if (visiting.has(name)) throw new Error(`El script «${name}» se llama a sí mismo.`);
        visiting.add(name);
        for (const part of command.split("&&").map((piece) => piece.trim()).filter(Boolean)) {
            const nested = part.match(/^npm run ([\w:.-]+)$/);
            const file = part.match(/^node ([^\s"'&|;]+\.m?js)$/);
            if (nested) walk(nested[1]);
            else if (file) files.push(file[1]);
            else throw new Error(`«${part}» (en ${name}) no es «node archivo» ni «npm run script»: el corredor no sabe correrlo.`);
        }
        visiting.delete(name);
    };
    walk(entry);
    const repeated = files.filter((file, index) => files.indexOf(file) !== index);
    if (repeated.length) throw new Error(`Pruebas repetidas en ${entry}: ${[...new Set(repeated)].join(", ")}`);
    return files;
};

/**
 * Cuántas a la vez: lo que pida quien corre; si no, los núcleos de la máquina, hasta 4. Medido el 2026-12-27 en
 * Windows con 8 núcleos lógicos: 28 min de a 1, 6 min de a 4 y 8 min 36 s de a 8 (las pruebas con PGlite compiten
 * por el procesador). GitHub tiene 4.
 */
export const MAX_DEFAULT_CONCURRENCY = 4;
export const resolveConcurrency = (requested, cores) => {
    const asked = Number(requested);
    if (Number.isInteger(asked) && asked > 0) return Math.min(asked, 16);
    const available = Number.isInteger(cores) && cores > 0 ? cores : 2;
    return Math.max(1, Math.min(available, MAX_DEFAULT_CONCURRENCY));
};

/** «12,3 s» o «2 min 05 s». */
export const formatSeconds = (ms) => {
    const seconds = Math.max(0, ms) / 1000;
    if (seconds < 60) return `${seconds.toFixed(1).replace(".", ",")} s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes} min ${String(Math.round(seconds - minutes * 60)).padStart(2, "0")} s`;
};
