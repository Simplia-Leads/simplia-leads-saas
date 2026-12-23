/**
 * Ajustes → Equipo (pedido del dueño, 2026-12-23):
 * - «Miembros activos» por secciones de rol, en orden: Propietario y administradores → Administradores de proyecto →
 *   Marketing → Operadores → Solo lectura;
 * - «Reparto»: «Disponible» en verde, «No disponible» en rojo (y la palabra «Ausente» ya no se muestra en la app);
 * - «Acciones»: un botón por fila, con color y una ayuda que dice qué hace y qué pasa.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");
const jiti = createJiti(import.meta.url);
const { TEAM_ROLE_SECTIONS, TEAM_MEMBER_ACTION_HELP, availabilityBadge, sectionMembersByRole } = jiti("../../src/features/team/model/memberSections.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const members = [
    { role: "operator", groupName: "Operador 10", displayName: "Diez", email: "o10@example.com" },
    { role: "viewer", groupName: "Consulta", displayName: "Vera", email: "v@example.com" },
    { role: "company_admin", groupName: "Administración", displayName: "Ana", email: "a@example.com" },
    { role: "operator", groupName: "Operador 2", displayName: "Dos", email: "o2@example.com" },
    { role: "marketing", groupName: "Marketing", displayName: "Mara", email: "m@example.com" },
    { role: "company_owner", groupName: null, displayName: "Dueña", email: "d@example.com" },
    { role: "project_admin", groupName: "Proyecto", displayName: "Pablo", email: "p@example.com" },
    { role: "platform_admin", groupName: null, displayName: "Simplia", email: "s@example.com" },
];

test("las secciones salen en el orden que pidió el dueño, y un rol desconocido va al final", () => {
    const sections = sectionMembersByRole(members);
    assert.deepEqual(sections.map(({ section }) => section.key), ["admins", "project_admins", "marketing", "operators", "viewers", "others"]);
    assert.deepEqual(TEAM_ROLE_SECTIONS.map((section) => section.title), [
        "Propietario y administradores", "Administradores de proyecto", "Marketing", "Operadores", "Solo lectura",
    ]);
});

test("dentro de una sección: el propietario primero, y «Operador 2» antes que «Operador 10»", () => {
    const sections = Object.fromEntries(sectionMembersByRole(members).map(({ section, members: list }) => [section.key, list]));
    assert.deepEqual(sections.admins.map((member) => member.role), ["company_owner", "company_admin"]);
    assert.deepEqual(sections.operators.map((member) => member.groupName), ["Operador 2", "Operador 10"]);
});

test("una sección sin personas no se pinta", () => {
    const onlyOperators = sectionMembersByRole(members.filter((member) => member.role === "operator"));
    assert.deepEqual(onlyOperators.map(({ section }) => section.key), ["operators"]);
    assert.deepEqual(sectionMembersByRole([]), []);
});

test("disponible es verde y no disponible es rojo, cada uno con su explicación", () => {
    assert.deepEqual([availabilityBadge(true).label, availabilityBadge(true).tone], ["Disponible", "available"]);
    assert.deepEqual([availabilityBadge(false).label, availabilityBadge(false).tone], ["No disponible", "unavailable"]);
    assert.ok(availabilityBadge(true).help && availabilityBadge(false).help);
    const page = read("src/pages/Team.tsx");
    assert.match(page, /availabilityBadge\(member\.leadSettings\.available\)/);
    assert.match(page, /bg-emerald-50/);
    assert.match(page, /bg-red-50/);
});

test("cada acción de la fila tiene su texto de ayuda y la pantalla la pinta con MemberActionButton", () => {
    const page = read("src/pages/Team.tsx");
    for (const [action, { label, help }] of Object.entries(TEAM_MEMBER_ACTION_HELP)) {
        assert.ok(label.length > 2, action);
        assert.ok(help.length > 40, `${action}: la ayuda debe decir qué hace y qué pasa`);
        assert.match(page, new RegExp(`action="${action}"`), `${action} debe ser un botón de la fila`);
    }
    assert.match(page, /sectionMembersByRole\(members\.filter\(\(member\) => member\.status === 'active'\)\)/);
    assert.match(page, /flex min-w-\[190px\] flex-col gap-1\.5/, "las acciones van una debajo de otra");
});

test("la tabla de miembros cabe en 1366 px: 3 columnas, rol dentro de «Persona» y secciones del mismo ancho", () => {
    const page = read("src/pages/Team.tsx");
    // Con 7 columnas «Acciones» quedaba cortada a la derecha; con 4 seguía cortada en 1366 px (medido en pruebas).
    const membersTable = page.slice(page.indexOf("<TableHead>Persona y rol</TableHead>"), page.indexOf("{/* Secciones por rol"));
    const heads = membersTable.match(/<TableHead[ >]/g) ?? [];
    assert.equal(heads.length, 3, "Persona y rol · Reparto y productos · Acciones");
    assert.match(page, /<TableCell colSpan=\{3\} className="py-2\.5">/, "el encabezado de cada sección abarca las 3 columnas");
    const personCell = page.slice(page.indexOf('<TableCell className="min-w-[200px]">'), page.indexOf('<TableCell className="min-w-[170px]">'));
    assert.match(personCell, /handleRoleChange\(member\.user_id, next\)/, "el selector de rol vive en la celda de la persona");
});

test("la app ya no muestra «Ausente»: dice «No disponible»", () => {
    const files = [
        "src/pages/Team.tsx",
        "src/features/team/components/MemberLeadSettingsDialog.tsx",
        "src/features/conversations/components/MyAvailabilityToggle.tsx",
        "src/shared/ui/lead-redistribution/RedistributeLeadsDialog.tsx",
        "src/domain/lead/inboxDescriptions.ts",
        "supabase/functions/lead-availability-api/index.ts",
        "supabase/functions/invite-organization-member/index.ts",
    ];
    for (const file of files) {
        const visible = read(file).split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
        const offenders = visible.filter((line) => /(['"`>]|como )\s*Ausente\b|Ausente:/.test(line));
        assert.deepEqual(offenders, [], file);
    }
});
