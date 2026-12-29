/**
 * Una persona a la que se le quitó el acceso y se invitó otra vez con el mismo correo (incidente de Metrovalores,
 * 2026-12-28, docs/operacion/INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md).
 *
 * Su usuario ya existía, así que `handle_new_user()` no volvió a correr: la membresía siguió `disabled` y la
 * invitación `pending`. Al entrar, `get_my_access_state()` lanzaba «No perteneces a esta organización» y la app
 * mostraba «Pago inicial pendiente». La migración 20261228130000 acepta esa invitación al entrar y, si la persona
 * sigue sin acceso, lo dice (`no_access`) en vez de lanzar un error.
 *
 * Se corre en PGlite: primero la función vieja (reproduce la falla) y después la migración nueva, sobre una copia
 * mínima de las columnas reales.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const readMigration = (name) =>
    readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${name}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");

const NEW_MIGRATION = readMigration("20261228130000_acceso_de_miembros_reinvitados.sql");
// Codex, PR #169: quitar el acceso revoca las invitaciones pendientes de esa persona.
const REVOKE_MIGRATION = readMigration("20261228145000_quitar_acceso_revoca_invitaciones.sql");

// La versión de `get_my_access_state()` que corría en producción el día del incidente.
const OLD_FUNCTION = (() => {
    const source = readMigration("20260808120000_tax_id_contract.sql");
    const start = source.indexOf("create or replace function public.get_my_access_state()");
    const end = source.indexOf("$function$;", start) + "$function$;".length;
    assert.ok(start >= 0 && end > start, "no encontré get_my_access_state en 20260808120000");
    return source.slice(start, end);
})();

const ORG = "00000000-0000-0000-0000-00000000000a";
const OTHER_ORG = "00000000-0000-0000-0000-00000000000b";
const OWNER = "00000000-0000-0000-0001-000000000001";
const GABRIELA = "00000000-0000-0000-0001-000000000002";
const COLLEAGUE = "00000000-0000-0000-0001-000000000003";
const GROUP_NEW = "00000000-0000-0000-0002-000000000001";
const GROUP_OLD = "00000000-0000-0000-0002-000000000002";
const GROUP_OTHER_ORG = "00000000-0000-0000-0002-000000000003";
const EMAIL = "persona@negocio.test";

const SCHEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
    select nullif(current_setting('request.jwt.claim.role', true), '')
$$;
create type public.app_role as enum (
    'platform_admin', 'company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer'
);
create table public.organizations (id uuid primary key, name text not null);
create table public.user_profiles (
    id uuid primary key, email text not null, display_name text,
    role public.app_role not null default 'operator', current_organization_id uuid
);
create table public.organization_member_groups (id uuid primary key, organization_id uuid not null, name text not null);
create table public.organization_members (
    organization_id uuid not null, user_id uuid not null,
    role public.app_role not null default 'operator',
    status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
    invited_by uuid, group_id uuid,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    primary key (organization_id, user_id)
);
create unique index organization_members_active_group_key
    on public.organization_members (group_id) where status = 'active' and group_id is not null;
create table public.organization_invitations (
    id uuid primary key default gen_random_uuid(), organization_id uuid not null, email text not null,
    role public.app_role not null default 'operator',
    status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
    invited_by uuid, invited_user_id uuid, token_hash text, expires_at timestamptz, accepted_at timestamptz,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    group_id uuid,
    unique (organization_id, email, status)
);
create unique index organization_invitations_pending_group_key
    on public.organization_invitations (group_id) where status = 'pending' and group_id is not null;
create table public.organization_action_log (
    id uuid primary key default gen_random_uuid(), organization_id uuid not null, actor_user_id uuid,
    actor_role text, source text not null, action text not null, resource_type text, resource_id text,
    previous_value jsonb, new_value jsonb,
    result text not null default 'success' check (result in ('success', 'failure', 'denied')),
    error_message text, created_at timestamptz not null default now()
);
create table public.organization_subscriptions (
    id uuid primary key default gen_random_uuid(), organization_id uuid not null, status text not null
);
create table public.organization_trials (organization_id uuid primary key, status text);
create function public.is_organization_member(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.organization_members
         where organization_id = target_organization_id and user_id = auth.uid() and status = 'active'
    );
$$;
create function public.check_is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.user_profiles where id = auth.uid() and role = 'platform_admin'::public.app_role);
$$;
`;

/** Metrovalores el 16 de diciembre: invitada, desactivada y reinvitada con el mismo correo y otro nombre. */
async function incidentDatabase({ confirmed = true, invitationEmail = EMAIL, invitationOrg = ORG, expiresAt = null } = {}) {
    const db = new PGlite();
    await db.exec(SCHEMA);
    await db.query("insert into organizations values ($1, 'Negocio de prueba'), ($2, 'Otro negocio')", [ORG, OTHER_ORG]);
    await db.query(
        "insert into organization_member_groups values ($1, $3, 'Operador 4'), ($2, $3, 'Operador 3'), ($4, $5, 'Operador 1')",
        [GROUP_NEW, GROUP_OLD, ORG, GROUP_OTHER_ORG, OTHER_ORG],
    );
    await db.query("insert into auth.users values ($1, 'duena@negocio.test', now())", [OWNER]);
    await db.query("insert into auth.users values ($1, $2, $3)", [GABRIELA, EMAIL, confirmed ? new Date().toISOString() : null]);
    await db.query("insert into user_profiles values ($1, 'duena@negocio.test', 'Dueña', 'company_owner', $2)", [OWNER, ORG]);
    // El primer alta (handle_new_user): el nombre que se escribió la primera vez.
    await db.query("insert into user_profiles values ($1, $2, 'Asesora 4', 'operator', $3)", [GABRIELA, EMAIL, ORG]);
    await db.query("insert into organization_members (organization_id, user_id, role, status, group_id) values ($1, $2, 'company_owner', 'active', null)", [ORG, OWNER]);
    await db.query(
        "insert into organization_members (organization_id, user_id, role, status, invited_by, group_id) values ($1, $2, 'operator', 'disabled', $3, $4)",
        [ORG, GABRIELA, OWNER, GROUP_NEW],
    );
    await db.query(
        `insert into organization_invitations (organization_id, email, role, status, invited_by, invited_user_id, accepted_at, metadata, group_id)
         values ($1, $2, 'operator', 'accepted', $3, $4, now() - interval '12 days', '{"display_name":"Asesora 4"}', $5)`,
        [ORG, EMAIL, OWNER, GABRIELA, GROUP_NEW],
    );
    // La segunda invitación, que quedó pendiente para siempre.
    await db.query(
        `insert into organization_invitations (organization_id, email, role, status, invited_by, metadata, group_id, expires_at)
         values ($1, $2, 'operator', 'pending', $3, '{"display_name":"Gabriela Sevilla"}', $4, $5)`,
        [invitationOrg, invitationEmail, OWNER, invitationOrg === ORG ? GROUP_NEW : GROUP_OTHER_ORG, expiresAt],
    );
    await db.query("insert into organization_subscriptions (organization_id, status) values ($1, 'past_due')", [ORG]);
    return db;
}

const signIn = (db, userId) => db.query(
    "select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false)",
    [userId],
);
/** Como la función de Equipo (`invite-organization-member`), que llama con la llave de servicio. */
const asService = (db) => db.query(
    "select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'service_role', false)",
);
const accessState = async (db) => (await db.query("select public.get_my_access_state() as state")).rows[0].state;
const membership = async (db, userId = GABRIELA) =>
    (await db.query("select role::text, status, group_id from organization_members where organization_id = $1 and user_id = $2", [ORG, userId])).rows[0];
const invitations = async (db) =>
    (await db.query("select status, invited_user_id, group_id, metadata from organization_invitations where lower(email) = lower($1) order by status", [EMAIL])).rows;
const accepted = async (db) =>
    (await db.query("select count(*)::int as n from organization_action_log where action = 'accept_pending_invitation'")).rows[0].n;

test("reproduce la falla: con la función vieja, la persona reinvitada recibe un error en vez de su acceso", async () => {
    const db = await incidentDatabase();
    await db.exec(OLD_FUNCTION);
    await signIn(db, GABRIELA);
    await assert.rejects(() => accessState(db), /No perteneces a esta organización/);
    assert.equal((await membership(db)).status, "disabled");
});

test("con la migración nueva entra normal: membresía activa, nombre nuevo y una sola invitación aceptada", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);

    const state = await accessState(db);
    assert.equal(state.status, "past_due");
    assert.equal(state.accessAllowed, true);
    // La app leyó lo demás en paralelo, antes de la membresía: la señal le dice que vuelva a leer una vez.
    assert.equal(state.invitationAccepted, true);
    assert.equal(state.acceptedRole, "operator");
    assert.deepEqual(await membership(db), { role: "operator", status: "active", group_id: GROUP_NEW });

    const profile = (await db.query("select role::text, display_name from user_profiles where id = $1", [GABRIELA])).rows[0];
    assert.deepEqual(profile, { role: "operator", display_name: "Gabriela Sevilla" });

    // La tabla admite una fila por (negocio, correo, estado): queda la aceptada, con los datos de la invitación nueva.
    const rows = await invitations(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "accepted");
    assert.equal(rows[0].invited_user_id, GABRIELA);
    assert.equal(rows[0].metadata.display_name, "Gabriela Sevilla");

    const log = (await db.query("select action, actor_user_id, source, previous_value, new_value, result from organization_action_log")).rows;
    assert.equal(log.length, 1);
    assert.equal(log[0].action, "accept_pending_invitation");
    assert.equal(log[0].source, "get_my_access_state");
    assert.equal(log[0].actor_user_id, GABRIELA);
    assert.equal(log[0].previous_value.status, "disabled");
    assert.equal(log[0].new_value.status, "active");
    assert.equal(log[0].result, "success");

    // Una segunda entrada no repite nada.
    const again = await accessState(db);
    assert.equal(again.invitationAccepted, undefined);
    assert.equal(await accepted(db), 1);
});

test("el nombre de la invitación queda a nombre de quien invitó, no como un cambio propio", async () => {
    // El historial de identidad (donde existe) lee estas dos claves de la transacción, como el cambio de nombre desde
    // Equipo. Aquí un disparador de prueba las captura al cambiar el nombre.
    const db = await incidentDatabase();
    await db.exec(`
        create table identity_log (source text, changed_by text);
        create function log_identity() returns trigger language plpgsql as $$
        begin
            insert into identity_log values (
                current_setting('simplia.identity_source', true),
                current_setting('simplia.identity_changed_by', true)
            );
            return new;
        end $$;
        create trigger log_identity after update of display_name on public.user_profiles
            for each row execute function log_identity();
    `);
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);
    await accessState(db);
    assert.deepEqual((await db.query("select source, changed_by from identity_log")).rows, [{ source: "admin", changed_by: OWNER }]);
});

test("sin invitación pendiente (le quitaron el acceso y no la invitaron otra vez) dice «acceso desactivado», sin error", async () => {
    const db = await incidentDatabase();
    await db.query("delete from organization_invitations where status = 'pending'");
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);

    const state = await accessState(db);
    assert.equal(state.status, "no_access");
    assert.equal(state.accessAllowed, false);
    assert.equal(state.reason, "member_disabled");
    assert.equal(state.businessName, "Negocio de prueba");
    assert.equal((await membership(db)).status, "disabled");
    assert.equal(await accepted(db), 0);
});

test("si otra persona ya ocupa el grupo, no se activa: una persona activa por grupo", async () => {
    const db = await incidentDatabase();
    await db.query("insert into auth.users values ($1, 'colega@negocio.test', now())", [COLLEAGUE]);
    await db.query("insert into user_profiles values ($1, 'colega@negocio.test', 'Colega', 'operator', $2)", [COLLEAGUE, ORG]);
    await db.query("insert into organization_members (organization_id, user_id, role, status, group_id) values ($1, $2, 'operator', 'active', $3)", [ORG, COLLEAGUE, GROUP_NEW]);
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);

    const state = await accessState(db);
    assert.equal(state.status, "no_access");
    assert.equal((await membership(db)).status, "disabled");
    assert.ok((await invitations(db)).some((row) => row.status === "pending"), "la invitación sigue esperando a un administrador");
});

test("con el correo sin confirmar no acepta nada", async () => {
    const db = await incidentDatabase({ confirmed: false });
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);

    assert.equal((await accessState(db)).status, "no_access");
    assert.equal((await membership(db)).status, "disabled");
});

test("una invitación de otro negocio, de otro correo o vencida no se acepta", async () => {
    for (const options of [
        { invitationOrg: OTHER_ORG },
        { invitationEmail: "otra.persona@negocio.test" },
        { expiresAt: "2026-12-01T00:00:00Z" },
    ]) {
        const db = await incidentDatabase(options);
        await db.exec(NEW_MIGRATION);
        await signIn(db, GABRIELA);
        assert.equal((await accessState(db)).status, "no_access", JSON.stringify(options));
        assert.equal((await membership(db)).status, "disabled", JSON.stringify(options));
        const otherOrgMember = await db.query("select 1 from organization_members where organization_id = $1", [OTHER_ORG]);
        assert.equal(otherOrgMember.rows.length, 0, JSON.stringify(options));
    }
});

test("el correo se compara sin mayúsculas ni espacios", async () => {
    const db = await incidentDatabase({ invitationEmail: ` ${EMAIL.toUpperCase()} ` });
    await db.exec(NEW_MIGRATION);
    await signIn(db, GABRIELA);
    assert.equal((await accessState(db)).status, "past_due");
});

test("quien apunta su negocio actual a uno ajeno no ve su nombre", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    await db.query("update user_profiles set current_organization_id = $1 where id = $2", [OTHER_ORG, GABRIELA]);
    await signIn(db, GABRIELA);

    const state = await accessState(db);
    assert.equal(state.status, "no_access");
    assert.equal(state.reason, "not_member");
    assert.equal(state.businessName, null);
});

test("un miembro activo entra igual que antes y no deja registros", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    await signIn(db, OWNER);

    const state = await accessState(db);
    assert.equal(state.status, "past_due");
    assert.equal(state.accessAllowed, true);
    assert.equal(await accepted(db), 0);
});

test("al reinvitar desde Equipo, la cuenta que ya existía recupera su acceso aunque nunca haya entrado", async () => {
    const db = await incidentDatabase({ confirmed: false });
    await db.exec(NEW_MIGRATION);
    await asService(db);
    const outcome = (await db.query("select public.accept_member_invitation($1, $2, $3) as result", [ORG, GABRIELA, OWNER])).rows[0].result;
    assert.equal(outcome.claimed, true);
    assert.deepEqual(await membership(db), { role: "operator", status: "active", group_id: GROUP_NEW });
    assert.equal((await invitations(db)).filter((row) => row.status === "pending").length, 0);
    const log = (await db.query("select action, source, actor_user_id, actor_role from organization_action_log")).rows;
    assert.deepEqual(log, [{
        action: "reinvite_member",
        source: "invite-organization-member",
        actor_user_id: OWNER,
        actor_role: "company_owner",
    }]);
});

test("aceptar por otra persona, a nombre de otra o en otro negocio se rechaza dentro de la función, no solo por permisos", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    const attempt = (organizationId, userId, actorId) =>
        db.query("select public.accept_member_invitation($1, $2, $3)", [organizationId, userId, actorId]);
    const rejected = { code: "42501" };

    await signIn(db, OWNER);
    await assert.rejects(attempt(ORG, GABRIELA, OWNER), rejected, "un miembro no acepta por otra persona");
    await signIn(db, GABRIELA);
    await assert.rejects(attempt(ORG, GABRIELA, OWNER), rejected, "ni a nombre de otro actor");
    await assert.rejects(attempt(OTHER_ORG, GABRIELA, GABRIELA), rejected, "ni en un negocio que no es el suyo");
    await db.query("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false)");
    await assert.rejects(attempt(ORG, GABRIELA, GABRIELA), rejected, "sin sesión tampoco");

    assert.deepEqual(await membership(db), { role: "operator", status: "disabled", group_id: GROUP_NEW });
    await signIn(db, GABRIELA);
    assert.equal((await attempt(ORG, GABRIELA, GABRIELA)).rows.length, 1, "la propia persona sí, en su negocio");
    assert.equal((await membership(db)).status, "active");
});

test("solo get_my_access_state se puede llamar desde la app; la aceptación es interna", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    const privilege = async (role, fn) =>
        (await db.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok;
    assert.equal(await privilege("authenticated", "public.get_my_access_state()"), true);
    assert.equal(await privilege("anon", "public.get_my_access_state()"), false);
    assert.equal(await privilege("authenticated", "public.claim_my_pending_invitation()"), false);
    assert.equal(await privilege("anon", "public.claim_my_pending_invitation()"), false);
    assert.equal(await privilege("authenticated", "public.accept_member_invitation(uuid, uuid, uuid)"), false);
    assert.equal(await privilege("anon", "public.accept_member_invitation(uuid, uuid, uuid)"), false);
    assert.equal(await privilege("service_role", "public.accept_member_invitation(uuid, uuid, uuid)"), true);
});

/** La persona está activa y le queda una invitación pendiente de antes (una duplicada histórica, que Equipo no muestra). */
async function activeWithLegacyInvitation() {
    const db = await incidentDatabase();
    await db.query("update organization_members set status = 'active' where organization_id = $1 and user_id = $2", [ORG, GABRIELA]);
    return db;
}

/** Como `remove_member` de Equipo: desactiva la membresía con la llave de servicio. */
const removeAccess = async (db) => {
    await asService(db);
    await db.query("update organization_members set status = 'disabled' where organization_id = $1 and user_id = $2", [ORG, GABRIELA]);
};

test("reproduce (Codex, PR #169): sin el disparador, a quien le quitaron el acceso lo recupera solo al entrar", async () => {
    const db = await activeWithLegacyInvitation();
    await db.exec(NEW_MIGRATION);
    await removeAccess(db);
    await signIn(db, GABRIELA);
    assert.equal((await accessState(db)).accessAllowed, true);
    assert.equal((await membership(db)).status, "active");
});

test("quitar el acceso revoca sus invitaciones pendientes: al volver a entrar sigue sin acceso", async () => {
    const db = await activeWithLegacyInvitation();
    await db.exec(NEW_MIGRATION);
    await db.exec(REVOKE_MIGRATION);
    await removeAccess(db);

    const rows = await invitations(db);
    assert.equal(rows.filter((row) => row.status === "pending").length, 0);
    assert.equal(rows.find((row) => row.status === "revoked").metadata.revoked_reason, "member_disabled");

    await signIn(db, GABRIELA);
    const state = await accessState(db);
    assert.equal(state.status, "no_access");
    assert.equal(state.reason, "member_disabled");
    assert.equal((await membership(db)).status, "disabled");
    assert.equal(await accepted(db), 0);
});

test("si ya había una invitación revocada con ese correo, la pendiente se borra y la revocada guarda la referencia", async () => {
    // La tabla admite una fila por (negocio, correo, estado): revocar la pendiente chocaría con la que ya estaba revocada.
    const db = await activeWithLegacyInvitation();
    await db.query(
        "insert into organization_invitations (organization_id, email, role, status, invited_by) values ($1, $2, 'operator', 'revoked', $3)",
        [ORG, EMAIL, OWNER],
    );
    await db.exec(NEW_MIGRATION);
    await db.exec(REVOKE_MIGRATION);
    const pendingId = (await db.query("select id from organization_invitations where status = 'pending'")).rows[0].id;
    await removeAccess(db);

    const rows = await invitations(db);
    assert.deepEqual(rows.map((row) => row.status).sort(), ["accepted", "revoked"]);
    assert.equal(rows.find((row) => row.status === "revoked").metadata.revoked_on_member_disable_invitation_id, pendingId);
});

test("volver a invitar después de quitar el acceso sigue funcionando, y las invitaciones de otro negocio no se tocan", async () => {
    const db = await activeWithLegacyInvitation();
    await db.query(
        "insert into organization_invitations (organization_id, email, role, status, invited_by, group_id) values ($1, $2, 'operator', 'pending', $3, $4)",
        [OTHER_ORG, EMAIL, OWNER, GROUP_OTHER_ORG],
    );
    await db.exec(NEW_MIGRATION);
    await db.exec(REVOKE_MIGRATION);
    await removeAccess(db);
    const otherOrg = (await db.query("select status from organization_invitations where organization_id = $1", [OTHER_ORG])).rows;
    assert.deepEqual(otherOrg, [{ status: "pending" }]);

    // Un administrador la vuelve a invitar (una invitación posterior a quitarle el acceso) y al entrar recupera el acceso.
    await db.query(
        `insert into organization_invitations (organization_id, email, role, status, invited_by, metadata, group_id)
         values ($1, $2, 'operator', 'pending', $3, '{"display_name":"Gabriela Sevilla"}', $4)`,
        [ORG, EMAIL, OWNER, GROUP_NEW],
    );
    await signIn(db, GABRIELA);
    const state = await accessState(db);
    assert.equal(state.accessAllowed, true);
    assert.equal(state.invitationAccepted, true);
    assert.equal((await membership(db)).status, "active");
});

test("el disparador es interno: nadie lo llama desde la app", async () => {
    const db = await incidentDatabase();
    await db.exec(NEW_MIGRATION);
    await db.exec(REVOKE_MIGRATION);
    const privilege = async (role) =>
        (await db.query("select has_function_privilege($1, 'public.revoke_invitations_on_member_disable()', 'execute') as ok", [role])).rows[0].ok;
    assert.equal(await privilege("authenticated"), false);
    assert.equal(await privilege("anon"), false);
});
