// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-06). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Los avisos del asistente son del negocio (citas y reuniones).
//
//   Resolve Business
//       Sin correos configurados, «un lead solicita ayuda», «una cita fue cancelada» y «necesita revisión manual» salían
//       del buzón del negocio hacia un Gmail de Simplia. Ahora van a su dueño, y a Simplia solo si no tuviera ninguno, para
//       que el aviso no se pierda. En citas, el aviso de reserva no le llegaba a nadie: notification_email también usa al
//       dueño. Lo que el negocio configuró sigue yendo primero. handoff_email no cambia: lo resuelve el dispatcher.
//
// Requiere la migración 20261106120000: sin public.organization_owner_email, este nodo falla en cada mensaje.
// Uso: node scripts/n8n_owner_email_fallback_2026-11-06.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_owner_email_fallback_2026-11-06.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "public.organization_owner_email(oca.organization_id)";

const REPLACEMENTS = [
    [
        "  ons.bot_events_email                     as notification_email,",
        `  coalesce(nullif(ons.bot_events_email, ''), ${MARKER}) as notification_email,`,
    ],
    [
        "  coalesce(ons.error_email, ons.bot_events_email, 'justin.gomezcoello@gmail.com')        as error_email,",
        `  coalesce(nullif(ons.error_email, ''), nullif(ons.bot_events_email, ''), ${MARKER}, 'justin.gomezcoello@gmail.com') as error_email,`,
    ],
    [
        "  coalesce(ons.doubts_email, ons.bot_events_email, 'justin.gomezcoello@gmail.com')       as doubts_email,",
        `  coalesce(nullif(ons.doubts_email, ''), nullif(ons.bot_events_email, ''), ${MARKER}, 'justin.gomezcoello@gmail.com') as doubts_email,`,
    ],
    [
        "  coalesce(ons.cancellation_email, ons.bot_events_email, 'justin.gomezcoello@gmail.com') as cancellation_email,",
        `  coalesce(nullif(ons.cancellation_email, ''), nullif(ons.bot_events_email, ''), ${MARKER}, 'justin.gomezcoello@gmail.com') as cancellation_email,`,
    ],
];

export const patchWorkflow = (workflow) => {
    const node = workflow.nodes.find((item) => item.name === "Resolve Business");
    assert(node, "Resolve Business no encontrado");
    if (node.parameters.query.includes(MARKER)) return workflow;
    for (const [oldText, newText] of REPLACEMENTS) {
        assert.equal(node.parameters.query.split(oldText).length, 2, `el ancla no aparece exactamente una vez: ${oldText.trim().slice(0, 60)}`);
        node.parameters.query = node.parameters.query.replace(oldText, () => newText);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_owner_email_fallback_2026-11-06.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
