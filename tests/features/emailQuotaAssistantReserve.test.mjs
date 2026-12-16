/**
 * Cupo del buzón compartido entre el asistente y las campañas por correo.
 * Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §2.
 *
 * Por qué existe: el mismo Gmail/Outlook manda las confirmaciones del asistente y las campañas, pero el
 * cupo solo contaba las campañas. La aritmética vive en SQL (`email_campaign_quota_split`, una sola fuente
 * que lee el claim del worker y la pantalla) y tiene un espejo en TS (`splitEmailQuota`). Aquí se corre el
 * SQL de verdad en PGlite y se compara con el espejo en una rejilla de casos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url);
const quota = jiti("../../src/domain/campaigns/emailCampaignQuota.ts");

const results = [];
const test = (name, fn) => results.push(Promise.resolve().then(fn).then(
    () => console.log(`ok - ${name}`),
    (error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    },
));

const read = (file) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const MIGRATION = "supabase/migrations/20261215150000_email_quota_assistant_reserve.sql";
const migration = read(MIGRATION);
const original = read("supabase/migrations/20261120120000_email_campaigns.sql");

const functionSql = (sql, name) => {
    const start = sql.indexOf(`create or replace function public.${name}(`);
    assert.ok(start >= 0, `no se encontró public.${name}`);
    return sql.slice(start, sql.indexOf("$$;", start) + 3);
};

test("splitEmailQuota: reserva del 20 % con mínimo 10 y reparto entre asistente y campañas", () => {
    // Sin reservas del asistente: se aparta la reserva completa.
    assert.deepEqual(
        quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 0, bookings: 0, emailsPerBooking: 2 }),
        { assistantUsed: 0, assistantReserve: 60, assistantHeld: 60, campaignsRemaining: 240 },
    );
    // Calentamiento (cupo 50): 20 % = 10, igual al mínimo.
    assert.equal(quota.splitEmailQuota({ dailyCap: 50, campaignUsed: 0, bookings: 0, emailsPerBooking: 2 }).assistantReserve, 10);
    // Cupo diminuto: el mínimo nunca pasa del cupo.
    assert.equal(quota.splitEmailQuota({ dailyCap: 6, campaignUsed: 0, bookings: 0, emailsPerBooking: 2 }).assistantReserve, 6);
    // El asistente gasta dentro de su reserva: las campañas no pierden nada más.
    assert.deepEqual(
        quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 100, bookings: 10, emailsPerBooking: 2 }),
        { assistantUsed: 20, assistantReserve: 60, assistantHeld: 60, campaignsRemaining: 140 },
    );
    // El asistente pasa su reserva: lo de más le resta a las campañas.
    assert.deepEqual(
        quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 100, bookings: 50, emailsPerBooking: 2 }),
        { assistantUsed: 100, assistantReserve: 60, assistantHeld: 100, campaignsRemaining: 100 },
    );
    // Todo el cupo gastado: campañas en cero, nunca negativo.
    assert.equal(quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 400, bookings: 500, emailsPerBooking: 2 }).campaignsRemaining, 0);
    // La reserva sale de los datos.
    assert.equal(quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 0, bookings: 0, emailsPerBooking: 2, reserve: { percent: 50, min: 5 } }).assistantReserve, 150);
    assert.equal(quota.splitEmailQuota({ dailyCap: 300, campaignUsed: 0, bookings: 0, emailsPerBooking: 2, reserve: { percent: "x", min: -1 } }).assistantReserve, 60, "un dato roto cae al valor por defecto");
});

test("PGlite: email_campaign_quota_split da lo mismo que splitEmailQuota", async () => {
    const db = new PGlite();
    try {
        await db.exec(functionSql(original, "email_campaign_cfg_int"));
        await db.exec(functionSql(migration, "email_campaign_quota_split"));
        const reserves = [null, { percent: 20, min: 10 }, { percent: 50, min: 5 }, { percent: 0, min: 0 }, { percent: 150, min: 3 }, { percent: "x", min: -1 }, {}];
        let checked = 0;
        for (const dailyCap of [0, 6, 50, 300, 1500]) {
            for (const campaignUsed of [0, 70, 400]) {
                for (const bookings of [0, 3, 40, 400]) {
                    for (const reserve of reserves) {
                        const { rows } = await db.query(
                            "select public.email_campaign_quota_split($1, $2, $3, $4, $5::jsonb) as r",
                            [dailyCap, campaignUsed, bookings, 2, reserve === null ? null : JSON.stringify(reserve)],
                        );
                        const expected = quota.splitEmailQuota({ dailyCap, campaignUsed, bookings, emailsPerBooking: 2, reserve });
                        assert.deepEqual(rows[0].r, expected, `cupo=${dailyCap} usado=${campaignUsed} reservas=${bookings} reserva=${JSON.stringify(reserve)}`);
                        checked += 1;
                    }
                }
            }
        }
        assert.ok(checked > 300);
    } finally {
        await db.close();
    }
});

test("la migración conserva la firma viva de email_campaign_readiness y no toca el claim", () => {
    // `create or replace` con la misma firma: un borrado condicional con otra firma no avisa (CLAUDE.md, «Antes de borrar una función SQL»).
    assert.match(migration, /create or replace function public\.email_campaign_readiness\(p_organization_id uuid\)\s+returns jsonb/);
    assert.doesNotMatch(migration, /drop function/i);
    assert.doesNotMatch(migration, /function public\.claim_email_campaign_recipients/, "el claim lee remainingToday: no se redefine");
    // Lo que el claim y la estimación leen es el cupo de las CAMPAÑAS.
    assert.match(migration, /'remainingToday', \(v_split ->> 'campaignsRemaining'\)::integer/);
    assert.match(migration, /email_campaign_quota_split\(v_daily_cap, v_sent \+ v_tests, v_bookings, v_per_booking, v_cfg -> 'assistantReserve'\)/);
    assert.match(migration, /from public\.scheduled_appointments a\s+where a\.organization_id = p_organization_id and a\.created_at > now\(\) - interval '24 hours'/);
});

test("la migración se puede aplicar sobre una base vacía", () => {
    // El dato nuevo solo se escribe si ya existe la sección `email` y todavía no tiene la reserva.
    assert.match(migration, /jsonb_typeof\(value -> 'email'\) = 'object'/);
    assert.match(migration, /not \(\(value -> 'email'\) \? 'assistantReserve'\)/);
    assert.match(migration, /'assistantReserve', jsonb_build_object\('percent', 20, 'min', 10\)/);
    assert.match(migration, /create index if not exists scheduled_appointments_org_created_idx/);
});

test("parseEmailCampaignReadiness lee los campos del asistente y estimateEmailDelivery usa el cupo de campañas", () => {
    const readiness = quota.parseEmailCampaignReadiness({
        planTier: "paid", connected: true, tierDailyCap: 1500, warmupDay: 9, warmupSchedule: [50, 100, 200, 400, 800],
        dailyCap: 300, sentLast24h: 40, remainingToday: 140,
        assistantBookings24h: 10, assistantEmailsPerBooking: 2, assistantUsed: 20, assistantReserve: 60, assistantHeld: 60,
    });
    assert.equal(readiness.assistantBookings24h, 10);
    assert.equal(readiness.assistantReserve, 60);
    assert.equal(readiness.assistantHeld, 60);
    assert.deepEqual(quota.estimateEmailDelivery(200, readiness).perDay, [140, 60]);
    // Un servidor viejo (sin los campos) no rompe la pantalla.
    const old = quota.parseEmailCampaignReadiness({ dailyCap: 300, remainingToday: 300 });
    assert.equal(old.assistantReserve, 0);
    assert.equal(old.assistantEmailsPerBooking, 2);
});

test("la tarjeta «Límites de tu correo» explica citas, reuniones, el reparto del cupo y qué pasa al agotarse", () => {
    const ui = read("src/features/campaigns/ui/EmailCampaignsTab.tsx");
    assert.match(ui, /Si tu negocio agenda citas/);
    assert.match(ui, /Si tu negocio agenda reuniones/);
    assert.match(ui, /Cómo se reparte el cupo de hoy/);
    assert.match(ui, /Si el cupo de hoy se acaba/);
    assert.match(ui, /Las campañas se pausan solas/);
    assert.match(ui, /Tu asistente no se detiene/);
    assert.match(ui, /reservados/);
    assert.doesNotMatch(ui, /\bbot\b/i, "la UX dice «asistente», nunca «bot»");
});

await Promise.all(results);
