// Lectura del catálogo y escritura de la copia en la base de PRUEBAS (docs/operacion/ENTORNO_DE_PRUEBAS.md §15).
//
// Recibe cualquier cliente con `query(sql, params) → { rows }`: node-postgres contra pruebas y PGlite en
// tests/features/cloneOrganizationsPlan.test.mjs. Nunca recibe una conexión a producción: la única
// cadena de conexión que existe es la de pruebas (scripts/lib/environment.mjs → databaseUrl()).
import {
    AUTH_USERS,
    buildInsertSql,
    buildSequenceSyncSql,
    CATALOG_SCHEMAS,
    chunkRows,
    insertColumns,
    integrityKey,
    qualifiedName,
    quoteIdent,
} from "./clone-plan.mjs";

/** Tablas, columnas (con generadas, identidad y secuencia), llaves foráneas y primaria, de los esquemas dados. */
export const CATALOG_SQL = `
select n.nspname || '.' || c.relname as table,
  (select json_agg(json_build_object(
      'name', a.attname,
      'notNull', a.attnotnull,
      'generated', a.attgenerated::text <> '',
      'identity', a.attidentity::text,
      'integer', a.atttypid = any (array['int2', 'int4', 'int8']::regtype[]),
      -- La propia (serial o identidad) o, si la tabla se clonó con LIKE ... INCLUDING DEFAULTS, la que su
      -- valor por defecto usa sin ser dueña: los ids copiados tienen que quedar detrás de las dos.
      'sequence', coalesce(
        pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname),
        (select substring(pg_get_expr(d.adbin, d.adrelid) from 'nextval\\(''([^'']+)''::regclass\\)')
         from pg_attrdef d where d.adrelid = a.attrelid and d.adnum = a.attnum)
      )
    ) order by a.attnum)
   from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns,
  coalesce((select json_agg(json_build_object(
      'columns', (select json_agg(a.attname order by k.ord)
                  from unnest(con.conkey) with ordinality k(attnum, ord)
                  join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum),
      'parent', pn.nspname || '.' || pc.relname,
      'parentColumns', (select json_agg(a.attname order by k.ord)
                        from unnest(con.confkey) with ordinality k(attnum, ord)
                        join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum)
    ) order by con.conname)
   from pg_constraint con
   join pg_class pc on pc.oid = con.confrelid
   join pg_namespace pn on pn.oid = pc.relnamespace
   where con.conrelid = c.oid and con.contype = 'f'), '[]'::json) as foreign_keys,
  coalesce((select json_agg(a.attname order by k.ord)
   from pg_constraint con
   cross join lateral unnest(con.conkey) with ordinality k(attnum, ord)
   join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
   where con.conrelid = c.oid and con.contype = 'p'), '[]'::json) as primary_key
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and not c.relispartition and n.nspname = any($1::text[])
order by 1`;

const parseJson = (value) => (typeof value === "string" ? JSON.parse(value) : value);

/** Catálogo: [{ table, columns, foreignKeys, primaryKey }]. */
export const readCatalog = async (client, schemas = CATALOG_SCHEMAS) => {
    const { rows } = await client.query(CATALOG_SQL, [schemas]);
    return rows.map((row) => ({
        table: row.table,
        columns: parseJson(row.columns) ?? [],
        foreignKeys: parseJson(row.foreign_keys) ?? [],
        primaryKey: parseJson(row.primary_key) ?? [],
    }));
};

/** Columnas de auth.users y auth.identities que se pueden escribir (sin generadas). */
export const readAuthColumns = async (client) => {
    const catalog = await readCatalog(client, ["auth"]);
    const writable = (table) => (catalog.find((entry) => entry.table === table)?.columns ?? [])
        .filter((column) => !column.generated)
        .map((column) => column.name);
    return { users: writable(AUTH_USERS), identities: writable("auth.identities"), catalog };
};

/** Llaves que ya existen en pruebas para una tabla que no se copia (integrityKey). */
export const existingKeys = async (client, table, columns) => {
    const list = columns.map(quoteIdent).join(", ");
    const notNull = columns.map((column) => `${quoteIdent(column)} is not null`).join(" and ");
    const { rows } = await client.query(`select distinct ${list} from ${qualifiedName(table)} where ${notNull}`);
    return new Set(rows.map((row) => integrityKey(columns.map((column) => row[column]))));
};

/** Filas de una tabla global (para traducir ids por llave natural). */
export const readGlobalRows = async (client, table, columns) => {
    const { rows } = await client.query(`select ${["id", ...columns].map(quoteIdent).join(", ")} from ${qualifiedName(table)}`);
    return rows;
};

/** Negocios de la lista que ya están en pruebas. */
export const existingOrganizations = async (client, ids) => {
    const { rows } = await client.query("select id::text as id from public.organizations where id = any($1::uuid[])", [ids]);
    return rows.map((row) => row.id);
};

/** Usuarios ya presentes en pruebas: por id, y los correos tomados por OTRO id (conflicto). */
export const existingUsers = async (client, users) => {
    const ids = users.map((user) => user.id);
    const emails = users.map((user) => String(user.email ?? "").toLowerCase()).filter(Boolean);
    const { rows } = await client.query(
        "select id::text as id, lower(email) as email from auth.users where id = any($1::uuid[]) or lower(email) = any($2::text[])",
        [ids, emails],
    );
    const present = new Set(rows.filter((row) => ids.includes(row.id)).map((row) => row.id));
    const conflicts = users.filter((user) => rows.some(
        (row) => row.email === String(user.email ?? "").toLowerCase() && row.id !== user.id,
    ));
    return { present, conflicts };
};

const insertRows = async (client, table, rows, catalog, options) => {
    const columns = insertColumns(rows, catalog);
    const sql = buildInsertSql(table, catalog, columns, options);
    for (const chunk of chunkRows(rows)) await client.query(sql, [JSON.stringify(chunk)]);
};

/**
 * Escribe la copia en UNA transacción con session_replication_role = replica: sin disparadores (ni
 * handle_new_user, ni auditoría, ni marcas de tiempo) y sin llaves foráneas, que enforceIntegrity ya
 * garantizó. Si algo falla, no queda nada escrito.
 *
 * Con `dryRun` hace lo mismo y termina con rollback: es el ensayo de escritura. Ve lo que solo Postgres
 * comprueba al escribir (CHECK, únicos, NOT NULL), que enforceIntegrity no conoce. Las secuencias no se
 * mueven, porque setval no se deshace con rollback, pero su consulta corre igual: calcula el valor al que
 * quedarían (la primera copia real falló justo ahí, con un folio de texto que el ensayo no probaba).
 *
 * `tables`: [{ table, rows, catalog, onConflictDoNothing }] en orden; `authUsers`/`authIdentities`: filas.
 * Devuelve cuántas filas escribió (o probó) cada tabla.
 */
export const writeClone = async (client, { tables, authUsers = [], authIdentities = [], authColumns, dryRun = false }) => {
    const written = [];
    await client.query("begin");
    try {
        await client.query("set local session_replication_role = replica");
        for (const [table, rows] of [[AUTH_USERS, authUsers], ["auth.identities", authIdentities]]) {
            if (!rows.length) continue;
            const catalog = authColumns.catalog.find((entry) => entry.table === table);
            await insertRows(client, table, rows, catalog, { onConflictDoNothing: true });
            written.push({ table, rows: rows.length });
        }
        for (const { table, rows, catalog, onConflictDoNothing } of tables) {
            if (!rows.length) continue;
            await insertRows(client, table, rows, catalog, { onConflictDoNothing });
            for (const column of catalog.columns) {
                if (!column.sequence) continue;
                const sql = buildSequenceSyncSql(table, column.name, { integer: column.integer !== false, dryRun });
                await client.query(sql, [column.sequence]);
            }
            written.push({ table, rows: rows.length });
        }
        await client.query(dryRun ? "rollback" : "commit");
    } catch (error) {
        await client.query("rollback");
        throw error;
    }
    return written;
};
