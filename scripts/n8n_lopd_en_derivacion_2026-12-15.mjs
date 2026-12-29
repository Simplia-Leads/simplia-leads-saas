// El aviso de protección de datos viaja con la derivación (citas y reuniones, 2026-12-15, decisión del dueño).
//
// QUÉ FALTABA. Con «Pedir datos antes de pasar al equipo», si el cliente da todos los datos en un solo mensaje, el
// runtime pasa directo a `action: handoff` y `QUALIFICATION_DIRECT_REPLY` armaba solo `handoffText + resumeLine`:
// ninguna respuesta anterior había llevado el aviso (`lopd`) y el cliente que compartió sus datos no lo recibía nunca.
// Ahora `qualification-runtime-api` (`handoffAfterData`) reserva la marca `_lopd_notified` y manda `lopdPending: true`
// solo si el aviso todavía no salió; este parche lo antepone, con el mismo `lopdText()` que ya usa `ask_field`.
//
// UN SOLO NODO: QUALIFICATION_DIRECT_REPLY, la rama final (`else`) que redacta `handoff`. Nada más cambia: ni las
// sticky notes, ni el texto de la derivación, ni lo que `lopdPending` hace en `BOT_PARSE_RESPONSE` (`ready_to_book`).
//
// Idempotente: si la marca ya está, no cambia nada. Sin `--apply` el despliegue es un ensayo.
//
// Uso: node scripts/n8n_lopd_en_derivacion_2026-12-15.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_lopd_en_derivacion_2026-12-15.mjs --env=pruebas [--apply]
//      Producción, solo con «a producción»: --env=produccion --confirmar-produccion --apply (rama main).
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "LOPD_EN_DERIVACION_2026_12_15";

export const OLD_BRANCH = "} else {\n  output = handoffText + resumeLine;\n}";

export const NEW_BRANCH = [
    "} else {",
    `  // ${MARK}: con «Pedir datos antes de pasar al equipo» y los datos completos en un solo mensaje, el aviso de`,
    "  // protección de datos aún no salió: el runtime lo pide con lopdPending (una sola vez por lead).",
    "  const handoffLopd = r.handoffAfterData === true && r.lopdPending === true",
    "    ? lopdText(firstName ? firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() : '') + '\\n\\n' : '';",
    "  output = handoffLopd + handoffText + resumeLine;",
    "}",
].join("\n");

export const patchWorkflow = (workflow) => {
    const reply = workflow.nodes.find((candidate) => candidate.name === "QUALIFICATION_DIRECT_REPLY");
    assert(reply, "QUALIFICATION_DIRECT_REPLY no encontrado");
    const code = String(reply.parameters.jsCode || "");
    if (code.includes(MARK)) return workflow;
    assert(code.includes("function lopdText(name)"), "QUALIFICATION_DIRECT_REPLY: ya no existe lopdText()");
    assert.equal(code.split(OLD_BRANCH).length, 2, "QUALIFICATION_DIRECT_REPLY: la rama final de la derivación cambió");
    reply.parameters.jsCode = code.replace(OLD_BRANCH, () => NEW_BRANCH);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_lopd_en_derivacion_2026-12-15.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
