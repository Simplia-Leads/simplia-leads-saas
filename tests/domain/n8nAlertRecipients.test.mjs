import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    ALERT_CHANNEL_LABELS,
    channelsWithoutRecipients,
    isValidAlertDestination,
    normalizeAlertDestination,
    validateAlertDestination,
} = jiti("../../src/domain/alerts/n8nAlertRecipients.ts");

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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("acepta correos con formato válido y rechaza los que no", () => {
    assert.equal(isValidAlertDestination("email", "soporte@simpliaconsulting.com"), true);
    assert.equal(isValidAlertDestination("email", "soporte@simplia"), false);
    assert.equal(isValidAlertDestination("email", "sin-arroba.com"), false);
    assert.equal(isValidAlertDestination("email", "con espacio@simplia.com"), false);
});

test("el teléfono exige formato internacional (E.164), como pide la API de WhatsApp", () => {
    assert.equal(isValidAlertDestination("whatsapp", "+593980267544"), true);
    // Sin '+' no es E.164.
    assert.equal(isValidAlertDestination("whatsapp", "593980267544"), false);
    // Un numero local no sirve: WhatsApp no sabe de que pais es.
    assert.equal(isValidAlertDestination("whatsapp", "+0980267544"), false);
    assert.equal(isValidAlertDestination("whatsapp", "+123"), false);
    assert.equal(isValidAlertDestination("whatsapp", "+1234567890123456"), false);
});

test("normaliza lo que se escribe a mano sin inventar código de país", () => {
    assert.equal(normalizeAlertDestination("whatsapp", " +593 98 026 7544 "), "+593980267544");
    assert.equal(normalizeAlertDestination("whatsapp", "(593) 980-267544"), "+593980267544");
    assert.equal(normalizeAlertDestination("email", "  Soporte@Simplia.COM "), "soporte@simplia.com");
    // Un numero local se queda local: normalizar no debe convertirlo en valido.
    assert.equal(isValidAlertDestination("whatsapp", normalizeAlertDestination("whatsapp", "0980267544")), false);
});

test("el mensaje de error explica el formato del teléfono, no solo que está mal", () => {
    assert.match(validateAlertDestination("whatsapp", "0980267544"), /\+593980267544/);
    assert.match(validateAlertDestination("email", ""), /correo/i);
    assert.equal(validateAlertDestination("email", "soporte@simplia.com"), null);
});

test("avisa de los canales que se quedaron sin nadie activo", () => {
    const base = (over) => ({ id: "1", channel: "email", destination: "a@b.com", label: null, enabled: true, ...over });
    assert.deepEqual(channelsWithoutRecipients([]), ["email", "whatsapp"]);
    assert.deepEqual(channelsWithoutRecipients([base({})]), ["whatsapp"]);
    // Pausado cuenta como sin nadie: no recibe.
    assert.deepEqual(channelsWithoutRecipients([base({ enabled: false })]), ["email", "whatsapp"]);
    assert.deepEqual(
        channelsWithoutRecipients([base({}), base({ id: "2", channel: "whatsapp", destination: "+593980267544" })]),
        [],
    );
});

test("los dos canales tienen etiqueta para la interfaz", () => {
    assert.equal(ALERT_CHANNEL_LABELS.email, "Correo");
    assert.equal(ALERT_CHANNEL_LABELS.whatsapp, "WhatsApp");
});

test("las RPC internas revocan PostgREST y conservan solo conexión directa/service_role", () => {
    const sql = readFileSync(
        path.join(root, "supabase/migrations/20260812120000_secure_internal_rpc_boundaries.sql"),
        "utf8",
    );
    for (const signature of [
        "expire_stale_payphone_intents()",
        "service_hours_open_at(uuid, timestamptz)",
        "n8n_alert_targets()",
        "claim_due_followups(integer)",
        "release_followup_claim(uuid, text, text)",
    ]) {
        const escaped = signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        assert.match(sql, new RegExp(`revoke all on function public\\.${escaped} from public, anon, authenticated`, "i"));
        assert.match(sql, new RegExp(`grant execute on function public\\.${escaped} to service_role`, "i"));
    }
    assert.equal((sql.match(/auth\.role\(\) is null or auth\.role\(\) = 'service_role'/g) || []).length, 3);
});
