// Copia los negocios que se mudan de producción a pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §15).
//
// Uso:
//   node scripts/pruebas/clonar-negocios.mjs --env=pruebas              ensayo: lee todo, no escribe nada
//   node scripts/pruebas/clonar-negocios.mjs --env=pruebas --apply      copia (exige la rama staging, §4)
//     --negocios=<id>,<id>        solo esos (de los 4 de CLONE_ORGANIZATIONS); sin él, los 4
//     --solo-archivos             solo Storage, para negocios que ya están en pruebas
//     --copiar-aunque-haya-credenciales   después de revisar lo que el ensayo marcó como credencial
//
// Producción solo se LEE y solo con GET (PostgREST, Admin API de Auth y Storage): createProductionReader no
// sabe enviar otro método. Pruebas se escribe por Postgres (SUPABASE_DB_URL de .env.pruebas.local) en una
// sola transacción, y sus archivos por la API de Storage. Qué se copia y qué no, y por qué:
// scripts/pruebas/clone-plan.mjs.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

import { loadEnvironment, PRODUCTION, resolveScriptEnvironment, supabaseKeyHeaders } from "../lib/environment.mjs";
import {
    existingKeys,
    existingOrganizations,
    existingUsers,
    readAuthColumns,
    readCatalog,
    readGlobalRows,
    writeClone,
} from "./clone-db.mjs";
import {
    applyTransform,
    assertStagingDestination,
    AUTH_USERS,
    authIdentityRow,
    authUserRow,
    CLONE_ORGANIZATIONS,
    enforceIntegrity,
    GLOBAL_REMAPS,
    maskEmail,
    planProblems,
    readOrder,
    referencedIds,
    remapGlobalReferences,
    requiredUsers,
    resolveCloneTargets,
    scanForSecrets,
    storageTargets,
    TABLE_PLAN,
    unknownColumns,
} from "./clone-plan.mjs";

const PAGE_SIZE = 1000;
const IN_CHUNK = 100;

const quoteFilterValue = (value) => `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
const encodeStoragePath = (value) => value.split("/").map(encodeURIComponent).join("/");

/**
 * Lector de producción. Todas sus llamadas son GET: no hay forma de escribir con él
 * (tests/features/cloneOrganizationsPlan.test.mjs lo comprueba con un fetch falso).
 */
export const createProductionReader = ({ baseUrl, key, fetchImpl = fetch }) => {
    const get = (pathAndQuery, headers = {}) => fetchImpl(`${baseUrl}${pathAndQuery}`, {
        method: "GET",
        headers: { ...supabaseKeyHeaders(key), ...headers },
    });
    const fail = async (what, response) => {
        const body = (await response.text()).slice(0, 300);
        throw new Error(`Producción, ${what}: HTTP ${response.status} ${body}`);
    };

    /** Filas de `table` con `column` en `values` (todas si column es null), paginadas por la llave primaria. */
    const rows = async (table, { column = null, values = [], order = [], select = "*" } = {}) => {
        const [schema, name] = table.split(".");
        const groups = column ? [] : [null];
        for (let index = 0; column && index < values.length; index += IN_CHUNK) {
            groups.push(values.slice(index, index + IN_CHUNK));
        }
        const result = [];
        for (const group of groups) {
            for (let offset = 0; ; offset += PAGE_SIZE) {
                const params = new URLSearchParams({ select, limit: String(PAGE_SIZE), offset: String(offset) });
                if (group) params.set(column, `in.(${group.map(quoteFilterValue).join(",")})`);
                if (order.length) params.set("order", order.map((item) => `${item}.asc`).join(","));
                const response = await get(`/rest/v1/${name}?${params}`, { "Accept-Profile": schema });
                if (!response.ok) await fail(table, response);
                const page = await response.json();
                result.push(...page);
                if (page.length < PAGE_SIZE) break;
                if (!order.length) throw new Error(`Producción, ${table}: más de ${PAGE_SIZE} filas y sin llave primaria para paginar.`);
            }
        }
        return result;
    };

    const authUser = async (id) => {
        const response = await get(`/auth/v1/admin/users/${encodeURIComponent(id)}`);
        if (response.status === 404) return null;
        if (!response.ok) await fail(`usuario ${id}`, response);
        return response.json();
    };

    const download = async (bucket, objectPath) => {
        const response = await get(`/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(objectPath)}`);
        if (!response.ok) await fail(`archivo ${bucket}/${objectPath}`, response);
        return {
            body: Buffer.from(await response.arrayBuffer()),
            contentType: response.headers.get("content-type") ?? "application/octet-stream",
        };
    };

    return { rows, authUser, download };
};

const uploadToStaging = async ({ baseUrl, key, bucket, objectPath, file, fetchImpl = fetch }) => {
    const response = await fetchImpl(`${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(objectPath)}`, {
        method: "POST",
        headers: { ...supabaseKeyHeaders(key), "content-type": file.contentType, "x-upsert": "true" },
        body: file.body,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
};

/** La cadena sin parámetros TLS: el TLS lo fija `sslOptions`, no la URL (pg los mezclaría). */
export const withoutSslParams = (connectionString) => {
    const url = new URL(connectionString);
    for (const param of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) url.searchParams.delete(param);
    return url.toString();
};

/** TLS de Postgres: verificado con el certificado de Supabase si hay, si no cifrado sin verificar. */
export const sslOptions = (caFile) => (caFile
    ? { ca: readFileSync(caFile, "utf8"), rejectUnauthorized: true }
    : { rejectUnauthorized: false });

const listArgument = (argv, name) => {
    const value = argv.find((item) => item.startsWith(`${name}=`));
    return value ? value.slice(name.length + 1).split(",").map((item) => item.trim()).filter(Boolean) : [];
};

const pad = (text, width) => (text.length >= width ? `${text} ` : `${text} ${".".repeat(width - text.length)} `);

export const main = async (argv = process.argv.slice(2)) => {
    const apply = argv.includes("--apply");
    const filesOnly = argv.includes("--solo-archivos");
    const acceptCredentials = argv.includes("--copiar-aunque-haya-credenciales");

    const environment = resolveScriptEnvironment({ argv, writes: apply });
    assertStagingDestination(environment);
    const targets = resolveCloneTargets(listArgument(argv, "--negocios"));
    const production = loadEnvironment(PRODUCTION);
    const reader = createProductionReader({ baseUrl: production.requireSupabaseUrl(), key: production.serviceRoleKey() });
    const stagingUrl = environment.requireSupabaseUrl();
    const stagingKey = apply ? environment.serviceRoleKey() : null;
    const caFile = environment.databaseCaFile();
    if (!caFile) {
        console.warn("Aviso: TLS a Postgres sin verificar el certificado (pon SUPABASE_DB_CA_FILE en .env.pruebas.local).");
    }

    const client = new pg.Client({ connectionString: withoutSslParams(environment.databaseUrl()), ssl: sslOptions(caFile) });
    await client.connect();
    try {
        // 1. El plan contra el esquema real de pruebas.
        const catalog = await readCatalog(client);
        const catalogByTable = new Map(catalog.map((entry) => [entry.table, entry]));
        const problems = planProblems(catalog);
        if (problems.length) {
            console.error(`El plan no cuadra con pruebas:\n- ${problems.join("\n- ")}`);
            return 1;
        }

        // 2. Nada se pisa: un negocio ya copiado se borra antes desde /admin de pruebas.
        const already = await existingOrganizations(client, targets);
        if (!filesOnly && already.length) {
            console.error(
                `Ya están en pruebas: ${already.map((id) => CLONE_ORGANIZATIONS[id]).join(", ")}. `
                + "Para copiarlos otra vez, bórralos antes desde /admin de pruebas (o usa --solo-archivos).",
            );
            return 1;
        }
        if (filesOnly && already.length !== targets.length) {
            console.error("--solo-archivos es para negocios que ya están en pruebas.");
            return 1;
        }

        // 3. Lectura de producción, en el orden del plan.
        const rowsByTable = new Map();
        let projectIds = [];
        const scopeValues = (scope) => {
            if (scope.by === "organization" || scope.by === "self") return targets;
            if (scope.by === "project") return projectIds;
            if (scope.by === "parent") {
                return [...new Set((rowsByTable.get(scope.parent) ?? []).map((row) => row[scope.parentColumn]).filter(Boolean))];
            }
            return [];
        };
        const readTable = async (table, values) => (values.length
            ? reader.rows(table, { column: TABLE_PLAN[table].scope.column, values, order: catalogByTable.get(table).primaryKey })
            : []);
        const order = readOrder();
        for (const table of order) {
            const { scope } = TABLE_PLAN[table];
            if (scope.by === "user") continue;
            const rows = [...await readTable(table, scopeValues(scope))];
            // Lo que apuntan las tablas ya leídas aunque no tenga negocio (checkouts hechos antes de crearlo).
            const extra = referencedIds(scope, rowsByTable, rows);
            if (extra.length) rows.push(...await reader.rows(table, { column: "id", values: extra, order: catalogByTable.get(table).primaryKey }));
            rowsByTable.set(table, rows);
            if (table === "bre.projects") projectIds = rowsByTable.get(table).map((row) => row.id);
        }

        const now = new Date().toISOString();
        const planDropped = [];
        for (const [table, rows] of rowsByTable) {
            const kept = applyTransform(table, rows, now);
            if (kept.length < rows.length) planDropped.push({ table, dropped: rows.length - kept.length, why: TABLE_PLAN[table].transform.why });
            rowsByTable.set(table, kept);
        }

        // 4. Usuarios: miembros, el equipo de Simplia y quien una columna obligatoria nombre.
        const members = (rowsByTable.get("public.organization_members") ?? []).map((row) => row.user_id);
        const staff = (await reader.rows("public.user_profiles", { column: "role", values: ["platform_admin"], select: "id" }))
            .map((row) => row.id);
        let users = { userIds: [], extra: new Map() };
        for (let round = 0; round < 3; round += 1) {
            const next = requiredUsers({ rowsByTable, catalogByTable, baseUserIds: [...members, ...staff] });
            if (next.userIds.join() === users.userIds.join()) break;
            users = next;
            for (const table of order.filter((name) => TABLE_PLAN[name].scope.by === "user")) {
                rowsByTable.set(table, await readTable(table, users.userIds));
            }
        }

        // 5. Ids de tablas globales, y nada colgando.
        const productionGlobals = new Map();
        const stagingGlobals = new Map();
        for (const [table, natural] of Object.entries(GLOBAL_REMAPS)) {
            productionGlobals.set(table, await reader.rows(table, { select: ["id", ...natural].join(","), order: ["id"] }));
            stagingGlobals.set(table, await readGlobalRows(client, table, natural));
        }
        const remaps = remapGlobalReferences({ rowsByTable, catalogByTable, productionGlobals, stagingGlobals });

        const outside = new Map();
        for (const table of rowsByTable.keys()) {
            for (const fk of catalogByTable.get(table).foreignKeys) {
                if (fk.parent === AUTH_USERS || rowsByTable.has(fk.parent)) continue;
                const id = `${fk.parent}|${fk.parentColumns.join(",")}`;
                if (outside.has(id)) continue;
                outside.set(id, catalogByTable.has(fk.parent) ? await existingKeys(client, fk.parent, fk.parentColumns) : new Set());
            }
        }
        const integrity = enforceIntegrity({
            rowsByTable,
            catalogByTable,
            outsideKeys: (parent, columns) => outside.get(`${parent}|${columns.join(",")}`) ?? new Set(),
            userIds: users.userIds,
        });

        const drift = [...rowsByTable].flatMap(([table, rows]) => unknownColumns(rows, catalogByTable.get(table))
            .map((column) => `${table}.${column}`));
        if (drift.length) {
            console.error(`Producción tiene columnas que pruebas no: ${drift.join(", ")}. Aplica las migraciones a pruebas.`);
            return 1;
        }
        const credentials = scanForSecrets(rowsByTable);

        // 6. Cuentas de Auth: mismo id y correo, sin contraseña.
        const productionUsers = [];
        const missingUsers = [];
        for (const id of users.userIds) {
            const user = await reader.authUser(id);
            if (user) productionUsers.push(user);
            else missingUsers.push(id);
        }
        if (missingUsers.length) {
            console.error(`Hay filas que nombran usuarios que no existen en producción: ${missingUsers.join(", ")}.`);
            return 1;
        }
        const { present, conflicts } = await existingUsers(client, productionUsers);
        if (conflicts.length) {
            console.error(`En pruebas ya hay otra cuenta con el correo de: ${conflicts.map((u) => maskEmail(u.email)).join(", ")}.`);
            return 1;
        }
        const authColumns = await readAuthColumns(client);
        const newUsers = productionUsers.filter((user) => !present.has(user.id));
        const files = storageTargets(rowsByTable);

        // 7. Informe.
        const memberSet = new Set(members);
        const staffSet = new Set(staff);
        console.log(`\nCopia de negocios → ${environment.describe()}  [${apply ? (filesOnly ? "SOLO ARCHIVOS" : "COPIA") : "ENSAYO"}]`);
        console.log(`Negocios: ${targets.map((id) => CLONE_ORGANIZATIONS[id]).join(", ")}`);
        console.log("\nFilas por tabla:");
        for (const table of order) console.log(`  ${pad(table, 52)}${(rowsByTable.get(table) ?? []).length}`);
        if (planDropped.length) {
            console.log("\nFilas que el plan no copia:");
            for (const item of planDropped) console.log(`  ${pad(item.table, 52)}${item.dropped} (${item.why})`);
        }
        if (remaps.length) {
            console.log("\nIds de tablas globales traducidos por su llave natural:");
            for (const item of remaps) {
                console.log(`  ${item.table}.${item.column} → ${item.parent}: ${item.remapped} traducidos, ${item.missing} sin equivalente en pruebas`);
            }
        }
        if (integrity.length) {
            console.log("\nReferencias a lo que no se copia:");
            for (const item of integrity) {
                console.log(`  ${item.table}.${item.columns.join("+")} → ${item.parent}: ${item.nulled} en null, ${item.dropped} filas no se copian`);
            }
        }
        console.log(`\nUsuarios: ${users.userIds.length} (${present.size} ya estaban en pruebas, ${newUsers.length} nuevos, sin contraseña ni MFA)`);
        for (const user of productionUsers) {
            const kind = staffSet.has(user.id)
                ? "Simplia"
                : memberSet.has(user.id) ? "miembro" : `lo exige ${users.extra.get(user.id) ?? "?"}`;
            console.log(`  ${pad(maskEmail(user.email), 34)}${kind}${present.has(user.id) ? " (ya estaba)" : ""}`);
        }
        const perBucket = files.reduce((acc, file) => acc.set(file.bucket, (acc.get(file.bucket) ?? 0) + 1), new Map());
        const bucketSummary = [...perBucket].map(([bucket, count]) => `${bucket}: ${count}`).join(", ");
        console.log(`\nArchivos de Storage: ${files.length}${files.length ? ` (${bucketSummary})` : ""}`);
        // Los archivos suben recién con --apply: el ensayo ya comprueba que sus buckets existan en pruebas.
        const buckets = [...perBucket.keys()];
        const presentBuckets = new Set((await client.query("select id from storage.buckets where id = any($1::text[])", [buckets]))
            .rows.map((row) => row.id));
        const missingBuckets = buckets.filter((bucket) => !presentBuckets.has(bucket));
        if (missingBuckets.length) {
            console.error(`\nFaltan buckets en pruebas (los crea su migración): ${missingBuckets.join(", ")}. No se escribió nada.`);
            return 1;
        }
        if (credentials.length) {
            console.log("\nCon forma de credencial (no se muestra el valor; revísalo en producción antes de copiar):");
            for (const item of credentials) console.log(`  ${item.table}.${item.column}: ${item.kind} en ${item.rows} filas`);
        }

        const writePlan = {
            tables: order.map((table) => ({
                table,
                rows: rowsByTable.get(table) ?? [],
                catalog: catalogByTable.get(table),
                onConflictDoNothing: TABLE_PLAN[table].scope.by === "user",
            })),
            authUsers: newUsers.map((user) => authUserRow(user, authColumns.users)),
            authIdentities: newUsers.map((user) => authIdentityRow(user, authColumns.identities)),
            authColumns,
        };
        if (!apply) {
            if (!filesOnly) {
                // El ensayo escribe de verdad en pruebas, dentro de una transacción que deshace: así ve lo que solo
                // Postgres comprueba al escribir (CHECK, únicos, NOT NULL). Hasta el 2026-12-12 no escribía, y un
                // CHECK de payment_intents falló recién con --apply.
                try {
                    const tried = await writeClone(client, { ...writePlan, dryRun: true });
                    const total = tried.reduce((sum, item) => sum + item.rows, 0);
                    console.log(`\nEnsayo de escritura: ${total} filas en ${tried.length} tablas entraron en pruebas dentro de una transacción, que se deshizo.`);
                } catch (error) {
                    console.error(`\nEl ensayo de escritura falló y no quedó nada escrito: ${error.message}`);
                    return 1;
                }
            }
            console.log("\nEnsayo: no se escribió nada. Para copiar: --apply, desde la rama staging.");
            return 0;
        }
        if (credentials.length && !acceptCredentials) {
            console.error("\nNo se copia: hay valores con forma de credencial. Revísalos y, si no lo son, usa --copiar-aunque-haya-credenciales.");
            return 1;
        }

        // 8. Escritura.
        if (!filesOnly) {
            const written = await writeClone(client, writePlan);
            console.log(`\nEscrito en pruebas: ${written.reduce((sum, item) => sum + item.rows, 0)} filas en ${written.length} tablas.`);
        }
        const failedFiles = [];
        for (const file of files) {
            try {
                const content = await reader.download(file.bucket, file.path);
                await uploadToStaging({ baseUrl: stagingUrl, key: stagingKey, bucket: file.bucket, objectPath: file.path, file: content });
            } catch (error) {
                failedFiles.push(`${file.bucket}/${file.path}: ${error.message}`);
            }
        }
        console.log(`Archivos copiados: ${files.length - failedFiles.length} de ${files.length}.`);
        for (const failure of failedFiles) console.error(`  falló ${failure}`);

        // 9. Lo que sigue lo hace el dueño: los secretos no viajan.
        const secretNames = await reader.rows("public.organization_integration_secrets", {
            column: "organization_id",
            values: targets,
            select: "organization_id,secret_key",
            order: ["organization_id", "secret_key"],
        });
        console.log("\nLo que falta en pruebas (lo carga el dueño; docs/operacion/ENTORNO_DE_PRUEBAS.md §15):");
        for (const id of targets) {
            const names = secretNames.filter((row) => row.organization_id === id).map((row) => row.secret_key);
            console.log(`  ${CLONE_ORGANIZATIONS[id]}: ${names.length ? names.join(", ") : "sin secretos en producción"}`);
        }
        console.log("  Después: conectar su Chatwoot desde /admin de pruebas; chatwoot-sync crea el webhook hacia pruebas.");
        return failedFiles.length ? 1 : 0;
    } finally {
        await client.end();
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().then((code) => process.exit(code), (error) => {
        console.error(error.message);
        process.exit(2);
    });
}
