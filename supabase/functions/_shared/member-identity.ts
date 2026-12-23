/**
 * El nombre y el correo que tenía una persona del equipo en un momento dado (2026-12-23).
 *
 * Decisión del dueño (2026-12-22): lo fechado (Actividad, Aprobaciones, Historial de leads) conserva el nombre de su
 * momento; lo de hoy (Equipo, desplegables, Rendimiento) usa el actual. La historia la guarda
 * `public.user_identity_history` y la lee `public.organization_member_identity_history` (migración 20261223120000).
 *
 * COPIA EXACTA de supabase/functions/_shared/member-identity.ts (tests/features/memberIdentity.test.mjs): sin imports,
 * para que el archivo sea el mismo en el navegador y en Deno.
 */

export interface MemberIdentityVersion {
    userId: string;
    displayName: string | null;
    email: string | null;
    /** Desde cuándo vale (ISO). `null` = desde siempre: la primera versión de quien ya existía. */
    validFrom: string | null;
    /** Hasta cuándo valió (ISO, sin incluir). `null` = la de hoy. */
    validTo: string | null;
}

export interface MemberIdentity {
    displayName: string | null;
    email: string | null;
}

export type MemberIdentityIndex = ReadonlyMap<string, readonly MemberIdentityVersion[]>;

const toTime = (value: string | null | undefined, fallback: number): number => {
    if (!value) return fallback;
    const time = Date.parse(value);
    return Number.isNaN(time) ? fallback : time;
};

/** Agrupa las versiones por persona, de la más vieja a la de hoy. */
export const indexMemberIdentityHistory = (versions: readonly MemberIdentityVersion[]): Map<string, MemberIdentityVersion[]> => {
    const index = new Map<string, MemberIdentityVersion[]>();
    for (const version of versions) {
        if (!version.userId) continue;
        const list = index.get(version.userId) ?? [];
        list.push(version);
        index.set(version.userId, list);
    }
    for (const list of index.values()) {
        list.sort((a, b) => toTime(a.validFrom, -Infinity) - toTime(b.validFrom, -Infinity));
    }
    return index;
};

const pick = (version: MemberIdentityVersion): MemberIdentity => ({ displayName: version.displayName, email: version.email });

/**
 * Quién era `userId` en el momento `at`. Sin historia, `null` (quien llama usa el nombre de hoy). Un momento ilegible
 * devuelve la versión de hoy; uno anterior a la primera versión (alguien que entró después), la primera.
 */
export const resolveMemberIdentityAt = (
    index: MemberIdentityIndex,
    userId: string | null | undefined,
    at: string | null | undefined,
): MemberIdentity | null => {
    if (!userId) return null;
    const versions = index.get(userId);
    if (!versions || versions.length === 0) return null;
    const moment = toTime(at, Number.NaN);
    const latest = versions[versions.length - 1];
    if (Number.isNaN(moment)) return pick(latest);
    const match = versions.find((version) =>
        toTime(version.validFrom, -Infinity) <= moment && moment < toTime(version.validTo, Infinity));
    if (match) return pick(match);
    return moment < toTime(versions[0].validFrom, -Infinity) ? pick(versions[0]) : pick(latest);
};

/** Cómo se nombra: el nombre; sin nombre, lo que va antes de la @; nunca el correo entero. */
export const memberIdentityLabel = (identity: MemberIdentity | null | undefined): string | null => {
    const name = identity?.displayName?.trim();
    if (name) return name;
    const local = identity?.email?.split("@")[0]?.trim();
    return local || null;
};

/** `resolveMemberIdentityAt` + `memberIdentityLabel`, con el nombre de hoy si no hay historia. */
export const memberNameAt = (
    index: MemberIdentityIndex,
    userId: string | null | undefined,
    at: string | null | undefined,
    currentName: string | null = null,
): string | null => memberIdentityLabel(resolveMemberIdentityAt(index, userId, at)) ?? currentName;
