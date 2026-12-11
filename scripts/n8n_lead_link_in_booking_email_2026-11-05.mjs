// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Mapa de la conversación, fase 3 (citas y reuniones). El correo que avisa al negocio de una reserva gana un
// botón «Ver datos del lead», que abre esa conversación en la app con la ficha a la derecha. Sin correos nuevos.
//
//   Business Meeting Email (reuniones)      enlace debajo del botón «Abrir reunión»
//   Business Appointment Email (citas)      botón antes del pie
//
// Uso: node scripts/n8n_lead_link_in_booking_email_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_lead_link_in_booking_email_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "tab=chats&conversation=";

const LINK = "https://simplialeads.com/?tab=chats&conversation={{ $('Variables').first().json.conversation_id }}";
const BUTTON = (label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 8px;"><tr><td style="border-radius:12px;background:#FFFFFF;border:1px solid #773AFB;"><a href="${LINK}" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:12px 22px;color:#773AFB;text-decoration:none;font-weight:700;border-radius:12px;">${label}</a></td></tr></table>`;

const MEETING_ANCHOR = '<p style="margin:22px 0 0;padding:13px 15px;background:#FBFAFF;border:1px solid #DFDDED;border-radius:10px;color:#5F6F8C;font-size:13px;line-height:1.55;">El cliente recibió su propia confirmación';
const APPOINTMENT_ANCHOR = '</table></td></tr><tr><td class="sl-p" style="padding:18px 34px;border-top:1px solid #DFDDED;background:#FBFAFF;"><p style="margin:0;color:#5F6F8C;font-size:12px;">Gestionado con SimpliaLeads</p>';

const replaceOnce = (holder, oldText, newText, name) => {
    assert.equal(holder.value.split(oldText).length, 2, `${name}: el ancla no aparece exactamente una vez: ${oldText.slice(0, 70)}`);
    holder.value = holder.value.replace(oldText, () => newText);
};

const htmlOf = (workflow, name) => {
    const node = workflow.nodes.find((item) => item.name === name);
    if (!node) return null;
    const html = node.parameters.assignments.assignments.find((item) => item.name === "html");
    assert(html, `${name}: sin campo html`);
    return html;
};

export const patchWorkflow = (workflow) => {
    const meeting = htmlOf(workflow, "Business Meeting Email");
    if (meeting && !meeting.value.includes(MARKER)) {
        replaceOnce(meeting, MEETING_ANCHOR, BUTTON("Ver datos del lead") + MEETING_ANCHOR, "Business Meeting Email");
    }
    const appointment = htmlOf(workflow, "Business Appointment Email");
    if (appointment && !appointment.value.includes(MARKER)) {
        replaceOnce(appointment, APPOINTMENT_ANCHOR,
            `</table>${BUTTON("Ver datos del lead")}</td></tr><tr><td class="sl-p" style="padding:18px 34px;border-top:1px solid #DFDDED;background:#FBFAFF;"><p style="margin:0;color:#5F6F8C;font-size:12px;">Gestionado con SimpliaLeads</p>`,
            "Business Appointment Email");
    }
    assert(meeting || appointment, "Este flujo no tiene correo de reserva para el negocio");
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_lead_link_in_booking_email_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
