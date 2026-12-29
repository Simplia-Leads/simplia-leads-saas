// Trinquete de tipado para las Edge Functions.
//
// El problema que resuelve: `deno check` sobre TODAS las funciones reportaba
// ~420 errores heredados, así que inicialmente no se pudo meter en el gate. La
// deuda quedó saldada el 2026-08-12; se conserva el mecanismo como ratchet para
// impedir que una función vuelva a salir del chequeo exhaustivo.
//
// Cómo funciona: `deno check` COMPLETO sobre todas las funciones que hoy están
// limpias. Si alguna se ensucia, el gate falla. Las que siguen con deuda están
// listadas abajo y solo se informan.
//
// Para saldar deuda: arregla una función, quítala de PENDIENTES y queda
// protegida para siempre. La lista solo puede encoger.
//
// Corre hasta 4 funciones a la vez (DENO_CHECK_CONCURRENCY lo cambia): una por
// una tardaba 55 s en la «Verificación» de GitHub (2026-12-27). Deno guarda en su
// caché (DENO_DIR) lo que ya revisó, por contenido: lo que no cambió no se vuelve
// a revisar, y la «Verificación» conserva esa caché entre corridas.

import { readdirSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import path from "node:path";

// No añadir nada aquí: si un cambio rompe el tipado, hay que arreglarlo.
const PENDIENTES = new Map();

const DIR = "supabase/functions";
const funciones = readdirSync(DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== "_shared")
    .map((e) => e.name)
    .filter((n) => existsSync(path.join(DIR, n, "index.ts")))
    .sort();

// deno es dependencia de desarrollo: se corre su lanzador (lo mismo que node_modules/.bin/deno) con este Node y sin
// shell, igual en Windows y en Linux. Con `deno.cmd` y `shell: true`, Node 24 avisa DEP0190 en cada corrida.
const DENO = path.join("node_modules", "deno", "bin.cjs");
const pedido = Number(process.env.DENO_CHECK_CONCURRENCY);
const aLaVez = Number.isInteger(pedido) && pedido > 0 ? pedido : Math.max(1, Math.min(4, availableParallelism()));

const revisar = (nombre) => new Promise((resolve) => {
    const salida = [];
    const hijo = spawn(process.execPath, [DENO, "check", path.join(DIR, nombre, "index.ts")]);
    hijo.stdout.on("data", (trozo) => salida.push(trozo));
    hijo.stderr.on("data", (trozo) => salida.push(trozo));
    hijo.on("error", (error) => resolve({ nombre, codigo: null, salida: String(error?.stack ?? error) }));
    hijo.on("close", (codigo) => resolve({ nombre, codigo, salida: Buffer.concat(salida).toString("utf8") }));
});

const contarErrores = ({ nombre, codigo, salida }) => {
    if (codigo === 0) return 0;
    // deno colorea la salida; sin quitar los códigos ANSI el contador no encuentra nada. El ESC va escrito como
    // \u001b: como carácter invisible se perdió una vez al reescribir este archivo (2026-12-27).
    // deno-lint-ignore no-control-regex
    const limpia = salida.replace(/\u001b\[[0-9;]*m/g, "");
    const n = (limpia.match(/TS\d+ \[ERROR\]/g) ?? []).length;
    if (n === 0) {
        console.error(`  No se pudo ejecutar deno check sobre ${nombre}:
${limpia.slice(0, 500)}`);
        process.exit(2);
    }
    return n;
};

const resultados = new Map();
let siguiente = 0;
const trabajador = async () => {
    while (siguiente < funciones.length) {
        const nombre = funciones[siguiente++];
        resultados.set(nombre, await revisar(nombre));
    }
};
await Promise.all(Array.from({ length: Math.min(aLaVez, funciones.length) }, trabajador));

let fallos = 0;
let protegidas = 0;
const mejoras = [];

// El informe sale en orden alfabético, igual que cuando se revisaban una por una.
for (const nombre of funciones) {
    const errores = contarErrores(resultados.get(nombre));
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

console.log(`\n  ${protegidas} de ${funciones.length} funciones con chequeo de tipos completo (${aLaVez} a la vez).`);
for (const m of mejoras) console.log(`  ${m}`);

if (fallos) {
    console.error(`\n${fallos} función(es) con tipado roto. Ejecuta: deno check supabase/functions/<nombre>/index.ts`);
    process.exit(1);
}
