/**
 * Grupos del equipo (P0 del 2026-12-08).
 *
 * La regla del dueño: cada persona pertenece a un grupo, hoy una sola persona activa por grupo; invitar exige grupo,
 * y «Actualizar contacto» pone a otra persona en el grupo, le pasa los «Leads por atender» del anterior y deja el
 * historial a nombre de quien lo hizo. Esta prueba fija las piezas que, rotas, no darían ningún error visible:
 *   - la llave «una persona activa por grupo»;
 *   - que la llave de grupo NO sea RESTRICT (rompería `purge_organization_data`);
 *   - que el reemplazo desactive al anterior ANTES de meter al nuevo (si no, choca con la llave);
 *   - que invitar sin grupo se rechace en el servidor, no solo en la pantalla.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");
const migration = readFileSync(path.join(migrationsDir, "20261208120000_team_member_groups.sql"), "utf8");
const inviteFn = readFileSync(
    path.join(root, "supabase", "functions", "invite-organization-member", "index.ts"),
    "utf8",
);
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const {
    memberOptionLabel,
    orderResponsableCandidates,
    groupNameError,
    freeGroups,
    isGroupFree,
} = jiti(path.join(root, "src", "domain", "team", "memberGroups.ts"));

const latestDefinition = (signature) => {
    const files = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();
    let found = null;
    for (const name of files) {
        const sql = readFileSync(path.join(migrationsDir, name), "utf8");
        const index = sql.search(new RegExp(`create (or replace )?function public\\.${signature}\\s*\\(`, "i"));
        if (index >= 0) found = { name, body: sql.slice(index) };
    }
    return found;
};

test("una sola persona activa por grupo, y un grupo espera a una sola invitación", () => {
    assert.match(
        migration,
        /create unique index organization_members_active_group_key\s+on public\.organization_members \(group_id\)\s+where status = 'active' and group_id is not null/i,
    );
    assert.match(
        migration,
        /create unique index organization_invitations_pending_group_key\s+on public\.organization_invitations \(group_id\)\s+where status = 'pending' and group_id is not null/i,
    );
});

test("el grupo de un miembro es de SU negocio y la llave no es RESTRICT", () => {
    const fk = migration.match(/add constraint organization_members_group_fkey[\s\S]*?;/i)?.[0] ?? "";
    assert.match(fk, /foreign key \(group_id, organization_id\)/i);
    assert.match(fk, /references public\.organization_member_groups \(id, organization_id\)/i);
    // RESTRICT se comprueba en el acto: al borrar un negocio, la cascada podría borrar el grupo antes que su miembro.
    assert.doesNotMatch(fk, /restrict|on delete cascade/i);
    assert.match(migration, /on delete set null \(group_id\)/i, "una invitación suelta su grupo, no la fila");
});

test("la tabla de grupos solo la toca el servidor", () => {
    assert.match(migration, /alter table public\.organization_member_groups enable row level security/i);
    assert.match(migration, /revoke all on table public\.organization_member_groups from anon, authenticated/i);
    assert.doesNotMatch(migration, /grant all/i);
});

test("replace_group_member: solo service_role, primero sale el anterior y nunca el propietario", () => {
    const def = latestDefinition("replace_group_member");
    assert.ok(def, "falta replace_group_member");
    const start = def.body.indexOf("$$");
    const body = def.body.slice(0, def.body.indexOf("$$;", start + 2));
    assert.match(body, /auth\.role\(\), ''\) <> 'service_role'/);
    assert.match(body, /company_owner/);
    const disableAt = body.search(/set status = 'disabled'/);
    const joinAt = body.search(/set group_id = v_old\.group_id/);
    assert.ok(disableAt > 0 && joinAt > disableAt, "el anterior debe desactivarse antes de meter al nuevo en el grupo");
    assert.match(body, /transfer_lead_assignments\(p_organization_id, p_old_user_id, p_new_user_id\)/);
    assert.match(migration, /revoke all on function public\.replace_group_member\(uuid, uuid, uuid, uuid\) from public, anon, authenticated/i);
});

test("organization_member_names devuelve el grupo y sigue cerrado a quien no es del negocio", () => {
    const def = latestDefinition("organization_member_names");
    assert.ok(def);
    assert.match(def.body, /group_name text/);
    assert.match(def.body, /is_organization_member\(p_organization_id\)/);
    assert.match(migration, /revoke all on function public\.organization_member_names\(uuid\) from public, anon/i);
});

test("invitar exige un grupo libre en el servidor y el reemplazo pasa por la RPC", () => {
    const invite = inviteFn.slice(inviteFn.indexOf('action === "invite"'), inviteFn.indexOf('action === "revoke_invitation"'));
    assert.match(invite, /groupId/);
    assert.match(invite, /Elige el grupo/);
    assert.match(invite, /group_id: groupId/);
    assert.match(inviteFn, /action === "replace_member"/);
    assert.match(inviteFn, /rpc\("replace_group_member"/);
    for (const action of ["create_group", "rename_group", "delete_group", "set_member_group"]) {
        assert.match(inviteFn, new RegExp(`action === "${action}"`), `falta la acción ${action}`);
    }
});

test("cómo se muestra a cada persona: grupo · nombre · correo", () => {
    assert.equal(
        memberOptionLabel({ groupName: "Operador 1", displayName: "Lukas", email: "lukas@negocio.com" }),
        "Operador 1 · Lukas · lukas@negocio.com",
    );
    assert.equal(memberOptionLabel({ groupName: null, displayName: null, email: "ana@negocio.com" }), "ana@negocio.com");
    assert.equal(memberOptionLabel({ groupName: "  ", displayName: "", email: "" }), "Miembro sin nombre");
});

test("responsables: solo activos, administradores primero y grupos en orden natural", () => {
    const ordered = orderResponsableCandidates([
        { userId: "op10", role: "operator", groupName: "Operador 10", displayName: "Diez" },
        { userId: "op2", role: "operator", groupName: "Operador 2", displayName: "Dos" },
        { userId: "gone", role: "operator", groupName: "Operador 3", status: "disabled" },
        { userId: "pa", role: "project_admin", groupName: "Administrador de proyecto 1" },
        { userId: "owner", role: "company_owner", groupName: "Propietario" },
        { userId: "mk", role: "marketing", groupName: null, displayName: "Mar" },
    ]);
    assert.deepEqual(ordered.map((member) => member.userId), ["pa", "owner", "op2", "op10", "mk"]);
});

test("nombres de grupo: obligatorio, sin repetir y con su propio nombre al renombrar", () => {
    const groups = [{ id: "a", name: "Operador 1" }, { id: "b", name: "Propietario" }];
    assert.equal(groupNameError("  ", groups), "Escribe el nombre del grupo.");
    assert.equal(groupNameError("operador 1 ", groups), "Ya hay un grupo con ese nombre.");
    assert.equal(groupNameError("Operador 1", groups, "a"), null);
    assert.equal(groupNameError("x".repeat(81), groups), "El nombre no puede pasar de 80 caracteres.");
    assert.equal(groupNameError("Operador 2", groups), null);
});

test("solo se invita a un grupo sin persona y sin invitación pendiente", () => {
    const groups = [
        { id: "a", memberUserId: "u1", pendingInvitationEmail: null },
        { id: "b", memberUserId: null, pendingInvitationEmail: "x@y.com" },
        { id: "c", memberUserId: null, pendingInvitationEmail: null },
    ];
    assert.deepEqual(freeGroups(groups).map((group) => group.id), ["c"]);
    assert.equal(isGroupFree(groups[2]), true);
});
