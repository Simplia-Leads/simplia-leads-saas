/**
 * Cobertura del borrado de negocio (`public.purge_organization_data`).
 *
 * Por qué existe: la función sólo borraba lo que el grafo de FKs lleva en
 * CASCADE. Diez tablas cuelgan de `public.organizations` con `on delete set
 * null`, así que al eliminar un negocio sus filas se quedaban con
 * `organization_id = null` — sin dueño, sin trazabilidad y sin forma de saber a
 * quién pertenecieron. Se confirmó en producción el 2026-08-12 al borrar dos
 * negocios de prueba: quedaron huérfanas 2 filas de `trial_identity_registry`,
 * 10 de `trial_lifecycle_events` y 5 de `legal_acceptances`. En Storage era
 * peor: sólo se limpiaba `bre-raw`, así que comprobantes de pago, PDF de
 * factura y adjuntos de soporte de un negocio borrado quedaban en el bucket
 * para siempre.
 *
 * Nada lo detectaba: `typecheck`/`typecheck:functions` no leen SQL, y el
 * camino sólo corre cuando un platform_admin borra un negocio de verdad.
 *
 * La invariante que se protege: toda tabla que referencia `organizations` con
 * `set null` está, o bien borrada explícitamente por el purge, o bien en la
 * lista de conservadas a propósito CON su motivo. Añadir una tabla nueva de ese
 * tipo sin decidir qué pasa al borrar el negocio rompe este test.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");
const apiSourcePath = path.join(root, "supabase", "functions", "organization-integrations-api", "index.ts");
const cleanupSourcePath = path.join(root, "supabase", "functions", "cleanup-expired-trials", "index.ts");
const sharedHelperPath = path.join(root, "supabase", "functions", "_shared", "organization-purge.ts");

/**
 * Tablas de `public` que referencian `organizations` con `on delete set null`
 * (más `trial_cleanup_events`, que ni siquiera tiene FK y por eso filtra igual).
 * Es la lista que el purge tiene que resolver de una forma u otra.
 */
const SET_NULL_TENANT_TABLES = [
    "audit_events",
    "checkout_intents",
    "legal_acceptances",
    "payment_intents",
    "payment_proofs",
    "tax_documents",
    "terms_acceptances",
    "trial_cleanup_events",
    "trial_identity_registry",
    "trial_lifecycle_events",
    "trial_registration_requests",
    // 2026-12-14: era `on delete restrict` y bloqueaba el borrado entero (migración 20261214130000).
    "partner_referrals",
];

/**
 * Conservadas a propósito. No es olvido: es la decisión, y el motivo viaja con
 * ella para que la próxima persona no las "arregle" borrándolas.
 *
 * `user_profiles` no está en la lista de arriba porque su
 * `current_organization_id` se resuelve solo: el usuario exclusivo del negocio
 * lo borra el propio purge de `auth.users`, y uno con más organizaciones debe
 * conservar su perfil.
 */
const DELIBERATELY_PRESERVED = {
    trial_identity_registry:
        "memoria antiabuso (SL-PMO-012): borrarla convertiría el purge en un reset gratuito de la prueba",
    trial_lifecycle_events:
        "rastro de auditoría indexado por huella, no por organización",
    partner_referrals:
        "evidencia de pago a un partner (programa de referidos): datos del partner, cuenta bancaria, monto, "
        + "comprobante y decisión. Las dos filas vivas están en `paid`. Al borrar el negocio pierde el vínculo "
        + "(`on delete set null`) pero conserva `organization_name`, congelado por disparador, para seguir "
        + "diciendo a qué cliente correspondió ese pago. Hasta el 2026-12-14 la llave era `on delete restrict`: "
        + "no dejaba huérfanos, impedía el borrado entero, y el dueño se topó con eso en producción al eliminar "
        + "Prodeseg Test.",
    audit_events:
        "auditoría INMUTABLE de acciones de staff (RBAC interno, Fase A) — debe sobrevivir al borrado del "
        + "negocio igual que trial_lifecycle_events; encontrado en vivo el 2026-08-28 al verificar la "
        + "extensión de Fase D (admin_delete_organization vía maker/checker): sin `on delete set null` "
        + "(migración 20260828120000), cualquier fila de auditoría que referenciara la organización — "
        + "incluida la propia solicitud de aprobación de su borrado — rompía purge_organization_data.",
};

/**
 * 20260820130000 renombró la función completa a
 * `purge_organization_data_legacy_20260820` y dejó `public.purge_organization_data`
 * como contenedor (protección de cuentas de Chatwoot compartidas; desde
 * 20261120120000 además recoge las imágenes de Campañas por correo). El cuerpo
 * con todos los deletes es la última versión ANTERIOR a ese rename.
 */
const LEGACY_RENAME_MIGRATION = "20260820130000_chatwoot_tenant_safe_v2.sql";

const declaringMigrations = () => readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
    .filter(({ sql }) => /create\s+(or\s+replace\s+)?function\s+public\.purge_organization_data\s*\(/i.test(sql));

const readPurgeMigration = () => {
    const declaring = declaringMigrations().filter(({ file }) => file < LEGACY_RENAME_MIGRATION);
    assert.ok(declaring.length > 0, "Ninguna migración declara public.purge_organization_data.");
    return declaring[declaring.length - 1];
};

const readPurgeWrapper = () => {
    const declaring = declaringMigrations().filter(({ file }) => file >= LEGACY_RENAME_MIGRATION);
    assert.ok(declaring.length > 0, "Falta el contenedor public.purge_organization_data.");
    const { file, sql } = declaring[declaring.length - 1];
    const start = sql.search(/create\s+(or\s+replace\s+)?function\s+public\.purge_organization_data\s*\(/i);
    return { file, body: sql.slice(start, sql.indexOf("$$;", sql.indexOf("as $$", start)) + 3) };
};

test("el contenedor sigue llamando a la lógica completa y recoge las imágenes de Campañas por correo", () => {
    const { file, body } = readPurgeWrapper();
    const legacyCall = body.indexOf("purge_organization_data_legacy_20260820(p_organization_id)");
    assert.ok(legacyCall > 0, `${file}: el contenedor ya no llama a purge_organization_data_legacy_20260820.`);
    // Hay que leer las rutas ANTES: la cascada del negocio borra campaign_email_assets.
    const assetRead = body.search(/from\s+public\.campaign_email_assets/i);
    assert.ok(assetRead > 0 && assetRead < legacyCall, `${file}: lee campaign_email_assets después de borrar el negocio.`);
    assert.ok(body.includes("'campaign-email-assets'"), `${file}: no devuelve las rutas del bucket campaign-email-assets.`);
    assert.match(body, /account_owner_count\s*>\s*1/, `${file}: perdió la protección de cuentas de Chatwoot compartidas.`);
});

test("el purge resuelve toda tabla que referencia organizations con set null", () => {
    const { file, sql } = readPurgeMigration();

    const unresolved = SET_NULL_TENANT_TABLES.filter((table) => {
        if (table in DELIBERATELY_PRESERVED) return false;
        return !new RegExp(`delete\\s+from\\s+public\\.${table}\\b`, "i").test(sql);
    });

    assert.deepEqual(
        unresolved,
        [],
        `${file} no borra estas tablas, que quedarían huérfanas con organization_id = null:\n`
        + `${unresolved.map((table) => `  - public.${table}`).join("\n")}\n`
        + "Añade el delete al purge, o decláralas en DELIBERATELY_PRESERVED con su motivo.",
    );
});

/**
 * La otra mitad del problema, que nadie miraba (2026-12-14).
 *
 * El test de arriba vigila las llaves `on delete set null`, que dejan filas huérfanas. Una llave `on delete
 * restrict` hace algo peor y más silencioso: **impide el borrado entero**. `partner_referrals` la tenía, el purge
 * no borraba esa tabla, y por eso ningún negocio con un referido de partner se podía eliminar. Se descubrió en
 * producción, con el dueño delante, aprobando el borrado de Prodeseg Test.
 *
 * Regla: ninguna tabla puede referenciar `organizations` con `restrict`, salvo que el purge borre sus filas antes.
 */
const BLOCKING_FK_ALLOWED = {
    // Ninguna hoy. Una tabla aquí necesita que el purge la borre ANTES de tocar organizations, y el motivo escrito.
};

test("ninguna llave hacia organizations bloquea el borrado del negocio", () => {
    const { sql: purgeSql } = readPurgeMigration();
    // La última declaración manda: una migración posterior puede haber cambiado la regla de borrado.
    const ruleByTable = new Map();
    // La tabla que declara la llave es la del `create table` o `alter table` más cercano HACIA ATRÁS: la
    // referencia puede venir pegada a la columna (`organization_id uuid references organizations(id) ...`),
    // que es justamente como estaba declarada partner_referrals, o en un `alter table ... add constraint`.
    const owner = (sql, index) => {
        const statements = [...sql.slice(0, index)
            .matchAll(/(?:create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+only)?)\s+(?:public\.)?"?(\w+)"?/gi)];
        return statements.at(-1)?.[1] ?? null;
    };
    for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
        const sql = readFileSync(path.join(migrationsDir, file), "utf8");
        const pattern = /references\s+(?:public\.)?organizations\s*\(\s*id\s*\)(\s+on\s+delete\s+(cascade|set\s+null|set\s+default|restrict|no\s+action))?/gi;
        for (const match of sql.matchAll(pattern)) {
            const table = owner(sql, match.index);
            if (!table || table === "organizations") continue;
            ruleByTable.set(table, { rule: (match[2] ?? "no action").replace(/\s+/g, " ").toLowerCase(), file });
        }
    }

    const blocking = [...ruleByTable.entries()]
        .filter(([table, { rule }]) => rule === "restrict" && !(table in BLOCKING_FK_ALLOWED)
            && !new RegExp(`delete\\s+from\\s+public\\.${table}\\b`, "i").test(purgeSql));

    assert.deepEqual(
        blocking.map(([table, { file }]) => `${table} (${file})`),
        [],
        "Estas llaves hacia organizations son `on delete restrict` y el purge no borra sus filas, así que "
        + "eliminar un negocio con datos ahí falla con un error de clave foránea y no se puede borrar:\n"
        + `${blocking.map(([table]) => `  - public.${table}`).join("\n")}\n`
        + "Cámbialas a `on delete set null` (y congela lo que haga falta), haz que el purge las borre antes, "
        + "o decláralas en BLOCKING_FK_ALLOWED con su motivo.",
    );
});

test("el purge recoge las rutas de Storage de los cinco buckets", () => {
    const { file, sql } = readPurgeMigration();

    // Guarda anti-vacío: si desaparece el bloque que arma el jsonb, los asserts
    // de abajo podrían pasar por casualidad contra un comentario.
    assert.match(
        sql,
        /jsonb_object_agg\s*\(\s*bucket\s*,\s*paths\s*\)/i,
        `${file} ya no agrupa las rutas de Storage por bucket; revisa el anclaje de este test.`,
    );

    for (const bucket of ["bre-raw", "bre-catalog", "payment-proofs", "tax-documents", "support-attachments"]) {
        assert.ok(
            sql.includes(`'${bucket}'`),
            `${file} no recoge rutas del bucket "${bucket}". Los objetos de un negocio borrado `
            + "se quedarían en Storage para siempre.",
        );
    }
});

test("el purge NO borra la memoria antiabuso, la marca", () => {
    // Regresión explícita de SL-PMO-012. Si alguien "completa" el purge
    // borrando el registry, cualquiera podría quemar su prueba gratuita, pedir
    // que le borren el negocio y volver a registrarse gratis indefinidamente.
    const { file, sql } = readPurgeMigration();

    assert.doesNotMatch(
        sql,
        /delete\s+from\s+public\.trial_identity_registry\b/i,
        `${file} borra trial_identity_registry: eso convierte el borrado de negocio en un reset `
        + `gratuito del trial (${DELIBERATELY_PRESERVED.trial_identity_registry}).`,
    );
    assert.match(
        sql,
        /update\s+public\.trial_identity_registry[\s\S]{0,400}organization_purged/i,
        `${file} debe marcar la fila con last_outcome = 'organization_purged' para que deje de ser `
        + "un huérfano mudo y /admin pueda explicar por qué perdió su organización.",
    );
});

test("el purge alcanza legal_acceptances por referencia, no sólo por organización", () => {
    // `legal_acceptances.organization_id` NO se rellena nunca: la aceptación se
    // captura antes de que exista la organización. El vínculo real es
    // (source, source_reference). Se descubrió porque la fila de un negocio
    // borrado sobrevivió al purge que acababa de arreglarse.
    const { file, sql } = readPurgeMigration();

    assert.match(
        sql,
        /delete\s+from\s+public\.legal_acceptances[\s\S]{0,300}source_reference\s*=\s*any\(acceptance_refs\)/i,
        `${file} debe borrar legal_acceptances también por source_reference; con organization_id `
        + "solo no alcanza ninguna fila, porque esa columna siempre está en null.",
    );
});

test("los DOS llamadores del purge comparten el parseo del contrato", () => {
    // El fallo que esto previene ya ocurrió: al cambiar el contrato de text[] a
    // jsonb se actualizó organization-integrations-api y se olvidó
    // cleanup-expired-trials, que es el cron que purga pruebas abandonadas y
    // corre solo. Habría purgado la base y fallado al limpiar Storage.
    const shared = readFileSync(sharedHelperPath, "utf8");

    assert.match(
        shared,
        /export const parsePurgeStorageTargets/,
        "_shared/organization-purge.ts debe exportar el normalizador del contrato.",
    );
    // Aceptar ambas formas es lo que evita que un desfase entre la migración y
    // el despliegue de las funciones deje el borrado roto.
    assert.match(
        shared,
        /Array\.isArray\(value\)/,
        "parsePurgeStorageTargets debe seguir aceptando el text[] legacy de bre-raw.",
    );

    for (const [label, sourcePath] of [
        ["organization-integrations-api", apiSourcePath],
        ["cleanup-expired-trials", cleanupSourcePath],
    ]) {
        const source = readFileSync(sourcePath, "utf8");
        assert.match(
            source,
            /import \{ parsePurgeStorageTargets \} from "\.\.\/_shared\/organization-purge\.ts";/,
            `${label} debe usar el parseo compartido en vez de interpretar el contrato por su cuenta.`,
        );
        assert.match(
            source,
            /Object\.entries\(\s*(?:parsePurgeStorageTargets\([^)]*\)|storageTargets)\s*\)/,
            `${label} debe recorrer todos los buckets devueltos, no sólo bre-raw.`,
        );
        assert.doesNotMatch(
            source,
            /rpc\(\s*\n?\s*"purge_organization_data"[\s\S]{0,400}?"bre-raw"/,
            `${label} volvió a cablear el resultado del purge a bre-raw: los otros buckets se filtrarían.`,
        );
    }
});

/**
 * Estado FINAL de cada FK declarada en las migraciones, resolviendo
 * redeclaraciones: gana la última `add constraint` en orden de versión, que es
 * como las aplica Postgres.
 */
const readForeignKeyDeclarations = () => {
    const finalByName = new Map();

    for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
        const sql = readFileSync(path.join(migrationsDir, file), "utf8");
        // Comentarios fuera: la migración del arreglo cita el texto del error
        // original, que contiene el nombre de la constraint.
        const stripped = sql.replace(/--[^\n]*/g, "");

        for (const statement of stripped.split(";")) {
            const declaration = /add\s+constraint\s+([a-z0-9_]+)\s+foreign\s+key\b/i.exec(statement);
            if (!declaration) continue;
            const referenced = /references\s+([a-z0-9_.]+)/i.exec(statement);
            finalByName.set(declaration[1], {
                file,
                referencedTable: referenced ? referenced[1].toLowerCase() : "",
                blocksDelete: /on\s+delete\s+(no\s+action|restrict)/i.test(statement),
                deferrable: /\bdeferrable\b/i.test(statement),
            });
        }
    }

    return finalByName;
};

test("ninguna FK hacia una tabla cw.*_v2 bloquea el CASCADE de borrar el negocio", () => {
    // El fallo que esto previene YA ocurrió, en producción, el 2026-09-02:
    // `conversations_current_v2_contact_fk` se declaró `on delete no action`
    // (la única de las seis de la familia v2 que no era cascade). Todas las
    // tablas cw.*_v2 cuelgan de `organizations` con `on delete cascade`, así
    // que al borrar un negocio Postgres vacía contactos y conversaciones en un
    // orden que NO garantiza; si tocaba contactos primero, la FK inmediata
    // saltaba y abortaba la transacción entera.
    //
    // Resultado: era IMPOSIBLE borrar cualquier negocio con al menos una
    // conversación. Afectaba a los dos llamadores del purge — /admin y el cron
    // `cleanup-expired-trials`, que corre desatendido. Nada lo detectaba: el
    // borrado de un negocio sin conversaciones sí funcionaba, así que parecía
    // intermitente.
    //
    // `deferrable initially deferred` es la salida correcta y por eso se
    // permite aquí: NO relaja qué está prohibido (dejar una conversación sin
    // contacto sigue fallando), sólo mueve la comprobación al COMMIT, cuando
    // el cascade ya vació ambos lados.
    const offenders = [...readForeignKeyDeclarations().entries()]
        .filter(([, fk]) => /^cw\.[a-z0-9_]+_v2$/.test(fk.referencedTable))
        .filter(([, fk]) => fk.blocksDelete && !fk.deferrable)
        .map(([name, fk]) => `  - ${name} → ${fk.referencedTable} (${fk.file})`);

    assert.deepEqual(
        offenders,
        [],
        "Estas FK apuntan a una tabla cw.*_v2 con ON DELETE NO ACTION/RESTRICT sin ser diferibles,\n"
        + "así que rompen el borrado de todo negocio que tenga esas filas:\n"
        + `${offenders.join("\n")}\n`
        + "Usa `on delete cascade`, o `deferrable initially deferred` si quieres conservar la\n"
        + "invariante pero comprobarla en el COMMIT (ver 20260902130000).",
    );
});

test("la FK de conversación → contacto en v2 sigue siendo diferible", () => {
    // Ancla explícita del arreglo: si alguien la redeclara inmediata "para
    // endurecerla", el test de arriba ya lo cazaría, pero este nombra el caso
    // concreto para que el mensaje de fallo lleve directo al post-mortem.
    const fk = readForeignKeyDeclarations().get("conversations_current_v2_contact_fk");

    assert.ok(fk, "Desapareció la declaración de conversations_current_v2_contact_fk.");
    assert.ok(
        fk.deferrable,
        `${fk.file} volvió a declarar conversations_current_v2_contact_fk sin DEFERRABLE: eso deja `
        + "otra vez imposible borrar un negocio con conversaciones (docs/operacion/BORRADO_DE_NEGOCIO.md §7).",
    );
});
