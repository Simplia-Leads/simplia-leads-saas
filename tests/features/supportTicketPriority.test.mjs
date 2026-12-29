// Guarda: la prioridad de un ticket de soporte tiene que ser una de las del CHECK de la tabla.
//
// Por qué existe. `public.support_tickets.priority` acepta solo `p0|p1|p2|p3`, pero
// `billing_collection_cases.priority` acepta `normal|high|urgent` y los videos y las FAQ usan
// `critical|high|medium|low`. Tres tablas vecinas con tres vocabularios distintos, y la palabra
// «high» es válida en dos de ellas. El 2026-12-22 la objeción de un SQL insertó
// `priority: "high"` en `support_tickets`: el CHECK la rechaza (23514) y el error se descartaba
// sin avisar, así que la objeción se guardaba y **el ticket nunca llegaba a Soporte**. Eso rompía
// justo lo que el dueño pidió («esto llegaría a soporte, soporte SLA, cosa que se vea»), en verde
// y sin ningún síntoma.
//
// El mismo valor además degradaba el plazo: `FIRST_RESPONSE_HOURS` se indexa por `p0..p3`, así
// que «high» caía en el respaldo `?? 9` / `?? 27`, el plazo de un `p2`.
//
// La prueba lee la lista del CHECK de la migración, no una copia: si algún día se amplía, esto
// se entera solo.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

const ROOT = new URL("../../", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const MIGRATION = join(ROOT, "supabase/migrations/20260722120000_help_center_support.sql");
const FUNCTIONS = join(ROOT, "supabase/functions");

/** La lista viva del CHECK, leída de la migración que crea la tabla. */
const allowedPriorities = () => {
    const sql = readFileSync(MIGRATION, "utf8");
    const start = sql.indexOf("create table if not exists public.support_tickets");
    assert.notEqual(start, -1, "no se encontró la creación de public.support_tickets");
    const block = sql.slice(start, sql.indexOf("\n);", start));
    const line = block.split(/\r?\n/).find((l) => /^\s*priority\s+text/.test(l));
    assert.ok(line, "la tabla support_tickets ya no declara `priority`");
    const inList = /check\s*\(\s*priority\s+in\s*\(([^)]*)\)/i.exec(line);
    assert.ok(inList, `no se pudo leer el CHECK de priority: ${line}`);
    return inList[1].split(",").map((v) => v.trim().replace(/^'|'$/g, "")).filter(Boolean);
};

const tsFiles = (dir) => readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return tsFiles(full);
    return name.endsWith(".ts") ? [full] : [];
});

/**
 * Cada `from("support_tickets").insert({...})` con su `priority:` literal.
 * Se queda con el trozo que abre el insert, hasta su primer `priority:` — basta para el valor.
 */
const ticketInsertPriorities = (source, file) => {
    const found = [];
    const re = /from\(\s*"support_tickets"\s*\)\s*\.insert\(/g;
    let m;
    while ((m = re.exec(source)) !== null) {
        const chunk = source.slice(m.index, m.index + 2000);
        const prio = /\bpriority:\s*("([^"]*)"|'([^']*)'|[A-Za-z_$][\w$]*)/.exec(chunk);
        found.push({
            file,
            line: source.slice(0, m.index).split("\n").length,
            literal: prio ? (prio[2] ?? prio[3] ?? null) : null,
        });
    }
    return found;
};

test("todo ticket de soporte nace con una prioridad que el CHECK acepta", () => {
    const allowed = allowedPriorities();
    assert.deepEqual(allowed, ["p0", "p1", "p2", "p3"],
        "cambió el CHECK de support_tickets.priority: revisa los insert y los plazos de support-sla.ts");

    const inserts = tsFiles(FUNCTIONS).flatMap((f) => ticketInsertPriorities(readFileSync(f, "utf8"), f));
    assert.ok(inserts.length >= 2, `se esperaban al menos 2 insert a support_tickets, hay ${inserts.length}`);

    const malos = inserts.filter((i) => i.literal !== null && !allowed.includes(i.literal));
    assert.deepEqual(malos.map((i) => `${i.file.replace(ROOT, "")}:${i.line} → "${i.literal}"`), [],
        `una prioridad fuera del CHECK revienta el insert con 23514 y el ticket no llega a Soporte. Válidas: ${allowed.join(", ")}`);
});

test("el plazo del ticket se pide con la misma prioridad con la que se inserta", () => {
    // `ticketDueDates` indexa por `p0..p3`; cualquier otra palabra cae en el respaldo de `p2`
    // sin error, así que un ticket urgente terminaría con el plazo más laxo.
    const allowed = allowedPriorities();
    const malos = [];
    for (const file of tsFiles(FUNCTIONS)) {
        const source = readFileSync(file, "utf8");
        const re = /ticketDueDates\(\s*[^,]+,\s*("([^"]*)"|'([^']*)')/g;
        let m;
        while ((m = re.exec(source)) !== null) {
            const value = m[2] ?? m[3];
            if (!allowed.includes(value)) {
                malos.push(`${file.replace(ROOT, "")}:${source.slice(0, m.index).split("\n").length} → "${value}"`);
            }
        }
    }
    assert.deepEqual(malos, [], "un literal fuera de p0..p3 degrada el plazo al de un p2, en silencio");
});
