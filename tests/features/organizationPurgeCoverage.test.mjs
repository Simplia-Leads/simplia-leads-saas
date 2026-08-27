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
    audit_events:
        "auditoría INMUTABLE de acciones de staff (RBAC interno, Fase A) — debe sobrevivir al borrado del "
        + "negocio igual que trial_lifecycle_events; encontrado en vivo el 2026-08-28 al verificar la "
        + "extensión de Fase D (admin_delete_organization vía maker/checker): sin `on delete set null` "
        + "(migración 20260828120000), cualquier fila de auditoría que referenciara la organización — "
        + "incluida la propia solicitud de aprobación de su borrado — rompía purge_organization_data.",
};

const readPurgeMigration = () => {
    const declaring = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
        .filter(({ sql }) => /create\s+or\s+replace\s+function\s+public\.purge_organization_data/i.test(sql));

    assert.ok(declaring.length > 0, "Ninguna migración declara public.purge_organization_data.");
    return declaring[declaring.length - 1];
};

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
