import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type UnknownRow = Record<string, unknown>;

type UpsertOptions = {
    legacyConflict: string;
    v2Conflict: string;
    ignoreDuplicates?: boolean;
    writeLegacy?: boolean;
};
const rowsArray = (rows: UnknownRow | UnknownRow[]) => Array.isArray(rows) ? rows : [rows];

const withoutOrganization = (row: UnknownRow) => {
    const { organization_id: _organizationId, ...legacyRow } = row;
    return legacyRow;
};

const throwIfError = (result: { error?: { message?: string } | null }, operation: string) => {
    if (result.error) {
        throw new Error(`${operation}: ${result.error.message || "unknown Supabase error"}`);
    }
};

export const tenantTableName = (legacyTable: string) => `${legacyTable}_v2`;

export const stampOrganization = <T extends UnknownRow>(
    rows: T | T[],
    organizationId: string,
    chatwootAccountId?: number,
) => rowsArray(rows).map((row) => ({
    ...row,
    organization_id: organizationId,
    ...(chatwootAccountId && row.chatwoot_account_id == null
        ? { chatwoot_account_id: chatwootAccountId }
        : {}),
}));

/**
 * Writes the tenant-safe model first and mirrors the legacy model for the
 * bounded rollback window. Legacy collisions are tolerated only after the v2
 * write has succeeded; callers never read legacy rows for tenant decisions.
 */
export const dualUpsertCw = async (
    supabase: SupabaseClient,
    legacyTable: string,
    rows: UnknownRow | UnknownRow[],
    organizationId: string,
    options: UpsertOptions,
) => {
    const tenantRows = stampOrganization(rows, organizationId);
    const cw = supabase.schema("cw") as unknown as {
        from: (table: string) => {
            upsert: (values: UnknownRow[], options: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
        };
    };

    const v2Result = await cw.from(tenantTableName(legacyTable)).upsert(tenantRows, {
        onConflict: options.v2Conflict,
        ignoreDuplicates: options.ignoreDuplicates ?? false,
    });
    throwIfError(v2Result, `upsert cw.${tenantTableName(legacyTable)}`);

    if (options.writeLegacy !== false) {
        const legacyResult = await cw.from(legacyTable).upsert(tenantRows.map(withoutOrganization), {
            onConflict: options.legacyConflict,
            ignoreDuplicates: options.ignoreDuplicates ?? false,
        });
        throwIfError(legacyResult, `upsert cw.${legacyTable}`);
    }
};

export const insertTenantCw = async (
    supabase: SupabaseClient,
    legacyTable: string,
    rows: UnknownRow | UnknownRow[],
    organizationId: string,
    writeLegacy = true,
) => {
    const tenantRows = stampOrganization(rows, organizationId);
    const cw = supabase.schema("cw") as unknown as {
        from: (table: string) => {
            insert: (values: UnknownRow[]) => Promise<{ error: { message?: string } | null }>;
        };
    };

    const v2Result = await cw.from(tenantTableName(legacyTable)).insert(tenantRows);
    throwIfError(v2Result, `insert cw.${tenantTableName(legacyTable)}`);

    if (writeLegacy) {
        const legacyResult = await cw.from(legacyTable).insert(tenantRows.map(withoutOrganization));
        throwIfError(legacyResult, `insert cw.${legacyTable}`);
    }
};
