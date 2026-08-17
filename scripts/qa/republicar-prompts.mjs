/**
 * Recompila y publica el prompt de cada negocio SIN cambiarle nada.
 *
 *   node scripts/qa/republicar-prompts.mjs --dry-run
 *   node scripts/qa/republicar-prompts.mjs --apply [--negocios test2,test3]
 *
 * POR QUÉ HACE FALTA
 * Un cambio en el compilador de prompt (`onboarding-bre-api`) NO llega solo a
 * ningún negocio: la versión publicada quedó compilada con las reglas viejas y
 * ahí se queda hasta que alguien vuelva a guardar y publicar. Es deliberado —
 * publicar es una decisión humana — pero significa que tras arreglar una regla
 * hay que recorrer los negocios uno a uno.
 *
 * Ya nos costó una vez: los 5 negocios estuvieron corriendo prompts sin el
 * catálogo ni el árbol de preguntas mucho después de que el código estuviera
 * desplegado.
 *
 * CÓMO recompila sin tocar nada: guarda el módulo `behavior` con exactamente
 * los mismos valores que ya tiene. La escritura es un no-op real (mismo tono,
 * mismo modo de emoji) pero `createSettingsCandidate` recompila el prompt
 * entero, así que la versión nueva sale con las reglas actuales del compilador.
 *
 * Se descartó `restrictions` para esto: su texto puede estar vacío y el módulo
 * exige 3 caracteres mínimo, así que fallaría justo en los negocios que no lo
 * han rellenado.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const envQa = path.join(raiz, ".env.qa");
if (existsSync(envQa)) {
    for (const linea of readFileSync(envQa, "utf8").split(/\r?\n/)) {
        const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
}

const { ADMINS, iniciarSesion, obtenerAjustes, guardarModulo, publicarVersion } =
    await import("./lib/ajustes.mjs");

const aplicar = process.argv.includes("--apply");
const i = process.argv.indexOf("--negocios");
const claves = i >= 0 && process.argv[i + 1]
    ? process.argv[i + 1].split(",").map((s) => s.trim())
    : Object.keys(ADMINS);

let fallos = 0;
for (const clave of claves) {
    try {
        const token = await iniciarSesion(ADMINS[clave]);
        const antes = (await obtenerAjustes(token)).settings;
        const publicadaAntes = antes.publishedVersion?.versionNumber ?? "?";

        if (!aplicar) {
            console.log(`${clave.padEnd(6)} publicada v${publicadaAntes} — recompilaría con tono ${JSON.stringify(antes.behavior.tone)}`);
            continue;
        }

        // No-op deliberado: se reescriben los MISMOS valores.
        const r = await guardarModulo(token, "behavior", {
            tone: antes.behavior.tone,
            emojiMode: antes.behavior.emojiMode,
        });

        const candidate = (r.settings.versions || []).find((v) => v.status === "candidate");
        if (!candidate) throw new Error("no se creó ninguna versión candidate");

        await publicarVersion(token, candidate.id);
        const despues = (await obtenerAjustes(token)).settings;

        const ok = despues.publishedVersion?.versionNumber === candidate.versionNumber;
        console.log(`${clave.padEnd(6)} v${publicadaAntes} -> v${candidate.versionNumber} ${ok ? "OK" : "MAL: la publicada no coincide"}`);
        if (!ok) fallos += 1;
        if (r.changedBlocks?.length) console.log(`       bloques que cambiaron: ${r.changedBlocks.join(", ")}`);
    } catch (error) {
        console.error(`${clave.padEnd(6)} ERROR: ${error.message}`);
        fallos += 1;
    }
}

process.exit(fallos ? 1 : 0);
