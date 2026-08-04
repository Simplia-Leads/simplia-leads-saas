// Trinquete de tipado para las Edge Functions.
//
// El problema que resuelve: `deno check` sobre TODAS las funciones reportaba
// ~420 errores heredados, así que nunca se pudo meter en el gate — y un gate
// siempre en rojo se ignora, con lo que no protege de nada. La alternativa que
// se usaba (`deno lint` con no-undef) atrapa identificadores inexistentes pero
// no comprueba tipos.
//
// Cómo funciona: `deno check` COMPLETO sobre todas las funciones que hoy están
// limpias. Si alguna se ensucia, el gate falla. Las que siguen con deuda están
// listadas abajo y solo se informan.
//
// Para saldar deuda: arregla una función, quítala de PENDIENTES y queda
// protegida para siempre. La lista solo puede encoger.

import { readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { platform } from "node:process";
import path from "node:path";

// Funciones con errores de tipado heredados. NO añadir nada aquí: si tu cambio
// rompe el tipado, arréglalo. Esta lista existe solo para lo que ya venía roto.
const PENDIENTES = new Map([
    ["payments-onboarding-api", 92],
    ["billing-email-webhook", 27],
]);

const DIR = "supabase/functions";
const funciones = readdirSync(DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== "_shared")
    .map((e) => e.name)
    .filter((n) => existsSync(path.join(DIR, n, "index.ts")))
    .sort();

// deno es dependencia de desarrollo: se invoca desde node_modules/.bin, no del PATH.
const DENO = path.join("node_modules", ".bin", platform === "win32" ? "deno.cmd" : "deno");

const contarErrores = (nombre) => {
    try {
        execFileSync(DENO, ["check", path.join(DIR, nombre, "index.ts")], { stdio: "pipe", shell: platform === "win32" });
        return 0;
    } catch (e) {
        // deno colorea la salida; sin quitar los códigos ANSI el contador no encuentra nada.
        // deno-lint-ignore no-control-regex
        const salida = `${e.stdout ?? ""}${e.stderr ?? ""}`.replace(/\[[0-9;]*m/g, "");
        const n = (salida.match(/TS\d+ \[ERROR\]/g) ?? []).length;
        if (n === 0) {
            console.error(`  No se pudo ejecutar deno check sobre ${nombre}:
${salida.slice(0, 500)}`);
            process.exit(2);
        }
        return n;
    }
};

let fallos = 0;
let protegidas = 0;
const mejoras = [];

for (const nombre of funciones) {
    const errores = contarErrores(nombre);
    if (PENDIENTES.has(nombre)) {
        const referencia = PENDIENTES.get(nombre);
        if (errores === 0) mejoras.push(`${nombre} ya está limpia: quítala de PENDIENTES en este script.`);
        else if (errores > referencia) {
            console.error(`  EMPEORÓ  ${nombre}: ${errores} errores (la referencia era ${referencia})`);
            fallos += 1;
        } else {
            const nota = errores < referencia ? ` (mejoró desde ${referencia})` : "";
            console.log(`  deuda    ${nombre}: ${errores}${nota}`);
        }
        continue;
    }
    if (errores > 0) {
        console.error(`  FALLA    ${nombre}: ${errores} errores de tipado`);
        fallos += 1;
    } else {
        protegidas += 1;
    }
}

console.log(`\n  ${protegidas} de ${funciones.length} funciones con chequeo de tipos completo.`);
for (const m of mejoras) console.log(`  ${m}`);

if (fallos) {
    console.error(`\n${fallos} función(es) con tipado roto. Ejecuta: deno check supabase/functions/<nombre>/index.ts`);
    process.exit(1);
}
