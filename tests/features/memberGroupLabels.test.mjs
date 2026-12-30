/**
 * Todo con el nombre del grupo (decisión del dueño, 2026-12-23: «para que esté todo con el nombre del grupo, más no
 * con el nombre de la persona»).
 *
 * La app nombra a cada miembro por su grupo («Operador 1») en las pastillas, Leads por atender, Historial,
 * Aprobaciones, Rendimiento, el reparto, los desplegables de responsable y lo que se escribe en `responsable`. Sin grupo,
 * su nombre. Dos excepciones: Ajustes → Equipo (persona y correo) y Ajustes → Actividad («Operador 1 · persona»).
 *
 * Lo que esta prueba fija, y que roto no daría ningún error visible:
 *   - el orden grupo → nombre de la lista (el de su momento) → nombre de hoy;
 *   - que lo guardado antes con el nombre de la persona se siga reconociendo, y que el grupo sea de quien lo ocupa hoy
 *     (quien salió con «Actualizar contacto» conserva el suyo);
 *   - que una celda de Excel con «Operador 2» encuentre a esa persona;
 *   - que el servidor escriba el grupo, filtrando por negocio.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const { memberGroupLabel, memberLabelFor, memberOptionLabel } = jiti(path.join(root, "src/domain/team/memberGroups.ts"));
const { responsibleNameOf, findResponsibleMember } = jiti(
    path.join(root, "src/features/followup/model/followupActionsModel.ts"),
);
const { resolveResponsible } = jiti(path.join(root, "src/domain/lead/leadBulkRules.ts"));

const lukas = { userId: "u-lukas", displayName: "Lukas", email: "lukas@example.com", groupName: "Operador 1", status: "active" };
const paolo = { userId: "u-paolo", displayName: "Paolo", email: "paolo@example.com", groupName: "Operador 1", status: "inactive" };
const ana = { userId: "u-ana", displayName: "Ana", email: "ana@example.com", groupName: null, status: "active" };

test("a cada miembro se le nombra por su grupo; sin grupo, por su nombre o su correo", () => {
    assert.equal(memberGroupLabel(lukas), "Operador 1");
    assert.equal(memberGroupLabel({ ...ana, groupName: "   " }), "Ana");
    assert.equal(memberGroupLabel({ groupName: null, displayName: "", email: "ana@example.com" }), "ana@example.com");
    assert.equal(memberGroupLabel({ groupName: null, displayName: null, email: null }), null);
    // Actividad sigue diciendo quién fue: el grupo pasa de una persona a otra.
    assert.equal(memberOptionLabel(lukas), "Operador 1 · Lukas · lukas@example.com");
});

test("una lista del servidor: grupo, luego el nombre que trajo (el de su momento), luego el de hoy", () => {
    assert.equal(memberLabelFor(lukas, "Lukas Viejo"), "Operador 1");
    assert.equal(memberLabelFor(ana, "Ana de Antes"), "Ana de Antes");
    assert.equal(memberLabelFor(ana, null), "Ana");
    // Ya no está en el equipo: vale lo que dijo el servidor.
    assert.equal(memberLabelFor(undefined, "Alguien"), "Alguien");
    assert.equal(memberLabelFor(undefined, "  "), null);
});

test("«Responsable» se guarda con el grupo y reconoce lo que se guardó antes con el nombre", () => {
    const members = [paolo, lukas, ana];
    assert.equal(responsibleNameOf(lukas), "Operador 1");
    assert.equal(responsibleNameOf(ana), "Ana");
    // El grupo es de quien lo ocupa hoy, aunque quien salió aparezca antes en la lista.
    assert.equal(findResponsibleMember(members, "operador 1")?.userId, "u-lukas");
    // Citas y ventas registradas antes del 2026-12-23 guardaron el nombre o el correo.
    assert.equal(findResponsibleMember(members, "Lukas")?.userId, "u-lukas");
    assert.equal(findResponsibleMember(members, "paolo@example.com")?.userId, "u-paolo");
    assert.equal(findResponsibleMember(members, "Texto libre de antes"), null);
});

test("Excel: el grupo solo identifica al responsable, igual que el nombre o el correo", () => {
    const members = [
        { userId: "u1", displayName: "Lukas", email: "lukas@example.com", groupName: "Operador 1" },
        { userId: "u2", displayName: "Ana", email: "ana@example.com", groupName: "Operador 2" },
    ];
    assert.deepEqual(resolveResponsible("Operador 2", members), { ok: true, userId: "u2" });
    assert.deepEqual(resolveResponsible("operador 1", members), { ok: true, userId: "u1" });
    assert.deepEqual(resolveResponsible("Lukas", members), { ok: true, userId: "u1" });
    assert.deepEqual(resolveResponsible("Operador 3", members), { ok: false, reason: "unknown" });
    assert.match(read("src/features/manual-sale/model/manualSaleBulkTemplate.ts"), /memberGroupLabel\(/, "la hoja del equipo de la venta manual muestra el grupo");
    // «Importar leads» ya no trae asesor ni hoja «Equipo» (2026-12-29): el reparto se elige en la pantalla, antes de subir.
    const leadTemplate = read("src/features/import/model/leadImportTemplate.ts");
    assert.doesNotMatch(leadTemplate, /memberGroupLabel\(|"Equipo"/, "la plantilla de importar leads no lista al equipo");
});

test("las pantallas nombran por grupo", () => {
    const hook = read("src/hooks/useOrganizationMembers.ts");
    assert.match(hook, /label: memberGroupLabel\(member\)/, "los desplegables de responsable muestran el grupo");
    assert.doesNotMatch(hook, /memberOptionLabel/, "los desplegables ya no muestran «grupo · nombre · correo»");
    assert.match(hook, /member \? memberGroupLabel\(member\) : null/, "memberDisplayName empieza por el grupo");
    const screens = [
        ["src/features/conversations/hooks/useLeadsToAttend.ts", /assignedUserName: memberLabel\(lead\.assignedUserId/],
        ["src/features/conversations/components/LeadHistoryTable.tsx", /memberLabel\(\s*entry\.creditedUserId/],
        ["src/features/dashboard/hooks/useTeamPerformance.ts", /name: memberLabel\(row\.userId/],
        ["src/hooks/useLeadAvailabilityRequests.ts", /name: memberLabel\(request\.userId/],
        ["src/hooks/useLeadAvailabilityRequests.ts", /name: memberLabel\(candidate\.userId/],
        ["src/features/conversations/components/OtherAdvisorAppointmentsPanel.tsx", /ownerLabel\(item\.ownerUserId/],
        ["src/features/followup/components/WorkflowField.tsx", /findResponsibleMember\(activeMembers, value\)/],
    ];
    for (const [file, pattern] of screens) assert.match(read(file), pattern, file);
});

test("Actividad dice grupo y persona; Equipo sigue con la persona", () => {
    assert.match(read("src/features/settings/ui/sections/ActivityLogSection.tsx"), /`\$\{group\} · \$\{person\}`/);
    assert.match(read("src/pages/Team.tsx"), /member\.displayName/);
});

test("el servidor escribe y muestra el grupo, siempre dentro del negocio", () => {
    const helper = read("supabase/functions/_shared/member-group-names.ts");
    assert.match(helper, /from\("organization_member_groups"\)/);
    assert.equal(helper.match(/\.eq\("organization_id", organizationId\)/g)?.length, 2, "las dos lecturas filtran por negocio");
    assert.doesNotMatch(helper, /\.eq\("status"/, "quien salió conserva su grupo: no se filtra por estado");
    const writers = [
        ["supabase/functions/_shared/lead-workflow-executor.ts", /memberGroupNames\(supabase, organizationId\)\)\.get\(userId\)/],
        ["supabase/functions/_shared/lead-bulk-executor.ts", /memberGroupNames\(supabase, organizationId\)/],
        ["supabase/functions/lead-workflow-api/index.ts", /groupNames\.get\(userId as string\) \?\? memberNameAt/],
        ["supabase/functions/lead-availability-api/index.ts", /groups\.get\(row\.id\) \|\|/],
        ["supabase/functions/_shared/lead-assignment.ts", /memberGroupNames\(supabase, organizationId\)\)\.get\(assignedUserId\)/],
    ];
    for (const [file, pattern] of writers) assert.match(read(file), pattern, file);
    const workflowApi = read("supabase/functions/lead-workflow-api/index.ts");
    assert.doesNotMatch(workflowApi, /memberDisplayName\(supabase, (requesterId|responsibleId)\)/, "memberDisplayName pide el negocio");
});
