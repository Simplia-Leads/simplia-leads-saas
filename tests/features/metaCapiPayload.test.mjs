import assert from "node:assert/strict";
import path from "node:path";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, {
    cache: false,
    alias: { "@": path.resolve("src") },
});
const {
    buildCapiPayload,
    buildEventId,
    normalizeEventName,
    parseAmount,
    resolveActionSource,
    AD_ATTRIBUTION_CHANNELS,
    resolveEventName,
    resolveEventTime,
} = jiti("../../supabase/functions/_shared/meta-capi-payload.ts");
const { normalizeMetaEventSourceUrl: normalizeFrontendUrl } = jiti("../../src/domain/meta/metaEventSourceUrl.ts");
const { normalizeMetaEventSourceUrl: normalizeBackendUrl } = jiti("../../supabase/functions/_shared/meta-event-source-url.ts");
const { resolveMetaToken } = jiti("../../supabase/functions/_shared/meta-token-resolution.ts");
const { describeMetaCapiError } = jiti("../../supabase/functions/_shared/meta-capi-errors.ts");
const { resolveMetaDatasetId, sendPayloadToMeta } = jiti("../../supabase/functions/_shared/meta-capi-transport.ts");
const { resolveTestScenario, normalizeTestScenario } = jiti("../../supabase/functions/_shared/meta-capi-test-scenario.ts");
const { META_CAPI_TEST_SCENARIOS, META_CAPI_NO_AD_CHANNELS } = jiti("../../src/domain/meta/metaCapiConfig.ts");
const {
    evaluateMetaToken,
    readMetaTokenFacts,
    describeTokenProblems,
    MetaTokenCheckError,
} = jiti("../../supabase/functions/_shared/meta-token-check.ts");

const pending = [];

const test = (name, fn) => {
    pending.push((async () => {
        try {
            await fn();
            console.log(`ok - ${name}`);
        } catch (error) {
            console.error(`not ok - ${name}`);
            console.error(error);
            process.exitCode = 1;
        }
    })());
};

for (const [input, expected] of [
    ["www.simpliaconsulting.com", "https://www.simpliaconsulting.com/"],
    [" simpliaconsulting.com/servicios ", "https://simpliaconsulting.com/servicios"],
    ["https://www.simpliaconsulting.com/landing?x=1#detalle", "https://www.simpliaconsulting.com/landing?x=1"],
    ["http://ejemplo.com", "http://ejemplo.com/"],
    ["ejemplo.com:8080", "https://ejemplo.com:8080/"],
    ["ftp://ejemplo.com", null],
    ["javascript:alert(1)", null],
    ["https://usuario:clave@ejemplo.com", null],
    ["sitio sin dominio", null],
] ) {
    test(`Meta CAPI normaliza el sitio en frontend y servidor: ${input}`, () => {
        assert.equal(normalizeFrontendUrl(input), expected);
        assert.equal(normalizeBackendUrl(input), expected);
    });
}

test("Meta CAPI usa el token recién guardado aunque Vault conserve uno anterior", () => {
    assert.deepEqual(resolveMetaToken("token-nuevo", "token-anterior"), {
        token: "token-nuevo", needsVaultSync: true,
    });
    assert.deepEqual(resolveMetaToken("", "token-del-vault"), {
        token: "token-del-vault", needsVaultSync: false,
    });
});

// Hasta el 2026-12-14 este mensaje ESCONDÍA el texto de Meta y su referencia de rastreo, y por eso
// un rechazo real (subcódigo 2804087) era indiagnosticable: el negocio leía una explicación
// genérica nuestra y nadie podía saber qué había dicho Meta. Ahora el texto de Meta manda y la
// referencia se muestra; lo único que nunca puede salir es el token.
test("Meta CAPI muestra lo que dijo Meta y su referencia, sin filtrar el token", () => {
    const message = describeMetaCapiError(400, JSON.stringify({
        error: { message: "Bad signature", type: "OAuthException", code: 190, fbtrace_id: "A1b2C3" },
    }));
    assert.match(message, /token de acceso/);
    assert.match(message, /código de evento de prueba no causa/);
    assert.match(message, /Bad signature/);
    assert.match(message, /A1b2C3/);
    assert.doesNotMatch(message, /EAAB|access_token/);
});

test("el envío web conserva el dataset principal y WhatsApp vinculado usa su dataset propio", () => {
    assert.equal(resolveMetaDatasetId("1284299760404128", ""), "1284299760404128");
    assert.equal(resolveMetaDatasetId("1284299760404128", "9988776655"), "9988776655");
    assert.equal(resolveMetaDatasetId("", ""), "");
});

test("un error Graph genérico no se presenta como problema de permisos", () => {
    const message = describeMetaCapiError(400, JSON.stringify({
        error: { code: 100, message: "Unsupported post request. Object does not exist or permissions are missing." },
    }));
    assert.doesNotMatch(message, /rechazó el acceso/);
});

test("Meta CAPI explica los rechazos observados de clic ausente y restricción regional", () => {
    const missingClick = describeMetaCapiError(400, JSON.stringify({
        error: { code: 100, error_subcode: 2804069, message: "Invalid parameter" },
    }));
    assert.match(missingClick, /clic real/);
    assert.doesNotMatch(missingClick, /token y el ID/);

    const restricted = describeMetaCapiError(400, JSON.stringify({
        error: { code: 100, error_subcode: 2804110, message: "Invalid parameter" },
    }));
    assert.match(restricted, /restricción regional/);
});

const HEX64 = /^[0-9a-f]{64}$/;

const baseConfig = {
    systemName: "Quski Oro",
    source: "chatwoot",
    appointmentStatus: "scheduled",
    eventSourceUrl: "https://app.chatwoot.com",
    eventName: "purchase",
    actionSource: "business_messaging",
    defaultChannel: "whatsapp",
    testEventCode: "TEST123",
    whatsappBusinessAccountId: "1534181464370181",
    pageId: "614789555053092",
};

// Con dataset de mensajeria configurado, los eventos de WhatsApp viajan como
// `business_messaging`. Sin el, Meta los rechaza (subcodigo 2804132) y se envian como `chat`.
const messagingConfig = { ...baseConfig, messagingDatasetId: "9988776655" };

// Cada canal de mensajeria tiene su propio dataset, colgado de un activo distinto. Un evento
// solo sale como `business_messaging` si existen el dataset de SU canal y sus identificadores.
const messengerConfig = { ...baseConfig, messengerDatasetId: "7766554433" };
const instagramConfig = {
    ...baseConfig,
    instagramAccountId: "17841400000000000",
    instagramDatasetId: "5544332211",
};

const NOW = new Date("2026-10-05T15:00:00-05:00");

test("normalizeEventName corrige la capitalizacion de los eventos estandar", () => {
    assert.equal(normalizeEventName("purchase"), "Purchase");
    assert.equal(normalizeEventName("SCHEDULE"), "Schedule");
    assert.equal(normalizeEventName("lead"), "Lead");
    assert.equal(normalizeEventName("MiEventoPropio"), "MiEventoPropio");
});

test("resolveEventName mapea cada tipo a su evento estandar", () => {
    assert.equal(resolveEventName({ kind: "sale", configured: "purchase" }), "Purchase");
    assert.equal(resolveEventName({ kind: "appointment", configured: "purchase" }), "Schedule");
    assert.equal(resolveEventName({ kind: "lead", configured: "purchase" }), "Lead");
    assert.equal(resolveEventName({ kind: "test", configured: "purchase" }), "Purchase");
    assert.equal(
        resolveEventName({ kind: "sale", explicit: "Contact", configured: "purchase" }),
        "Contact",
    );
});

// Meta rechaza `Schedule` en eventos de mensajeria con el subcodigo 2804066.
test("resolveEventName usa los nombres que Meta acepta en mensajeria", () => {
    assert.equal(resolveEventName({ kind: "sale", messaging: true }), "Purchase");
    assert.equal(resolveEventName({ kind: "appointment", messaging: true }), "QualifiedLead");
    assert.equal(resolveEventName({ kind: "lead", messaging: true }), "LeadSubmitted");
    assert.equal(resolveEventName({ kind: "test", configured: "Schedule", messaging: true }), "QualifiedLead");
});

test("parseAmount interpreta los formatos de monto del dashboard", () => {
    assert.equal(parseAmount("10"), 10);
    assert.equal(parseAmount("10000"), 10000);
    assert.equal(parseAmount("10.000"), 10000);
    assert.equal(parseAmount("10,000"), 10000);
    assert.equal(parseAmount("10.00"), 10);
    assert.equal(parseAmount("10,00"), 10);
    assert.equal(parseAmount("$ 2.379,99"), 2379.99);
    assert.equal(parseAmount("2,379.99"), 2379.99);
    assert.equal(parseAmount(""), 0);
});

test("resolveEventTime usa la fecha real del negocio, no la hora de envio", () => {
    const sale = resolveEventTime({ kind: "sale", saleDate: "2026-10-01T05:00:00+00:00", now: NOW });
    assert.equal(sale.source, "sale");
    assert.equal(sale.unixSeconds, Math.floor(Date.parse("2026-10-01T05:00:00+00:00") / 1000));
    assert.equal(sale.tooOld, false);

    const appointment = resolveEventTime({
        kind: "appointment",
        appointmentDate: "2026-10-03",
        appointmentTime: "15:30",
        now: NOW,
    });
    assert.equal(appointment.source, "appointment");
    assert.equal(appointment.dateKey, "2026-10-03");
    assert.equal(
        appointment.unixSeconds,
        Math.floor(Date.parse("2026-10-03T15:30:00-05:00") / 1000),
    );
});

test("una reserva usa la hora de confirmación y no la fecha futura de la cita", () => {
    const result = resolveEventTime({
        kind: "appointment", appointmentDate: "2026-11-20", appointmentTime: "15:00",
        occurredAt: "2026-10-03T10:00:00-05:00", now: NOW,
    });
    assert.equal(result.source, "occurred_at");
    assert.equal(result.dateKey, "2026-10-03");
});

// `fecha_visita` es texto libre: en Ecuador se escribe dia primero, asi que `01/10/2026` es
// el 1 de octubre y no el 10 de enero (que es como lo leia Date.parse).
test("resolveEventTime lee las fechas con el dia primero y descarta las imposibles", () => {
    const diaPrimero = resolveEventTime({
        kind: "appointment",
        appointmentDate: "01/10/2026",
        now: NOW,
    });
    assert.equal(diaPrimero.dateKey, "2026-10-01");
    assert.equal(diaPrimero.tooOld, false);

    const rango = resolveEventTime({
        kind: "appointment",
        appointmentDate: "01/10/2026 - 03/10/2026",
        now: NOW,
    });
    assert.equal(rango.dateKey, "2026-10-01");

    const anoCorrupto = resolveEventTime({
        kind: "appointment",
        appointmentDate: "01/10/206",
        occurredAt: "2026-10-04T10:00:00-05:00",
        now: NOW,
    });
    assert.equal(anoCorrupto.source, "occurred_at", "una fecha imposible cae al evento de etiqueta");
    assert.equal(anoCorrupto.dateKey, "2026-10-04");
});

test("resolveEventTime marca como viejo lo que Meta rechazaria y recorta el futuro", () => {
    const old = resolveEventTime({ kind: "sale", saleDate: "2026-08-01T05:00:00+00:00", now: NOW });
    assert.equal(old.tooOld, true);

    const future = resolveEventTime({ kind: "sale", saleDate: "2026-12-01T05:00:00+00:00", now: NOW });
    assert.equal(future.unixSeconds, Math.floor(NOW.getTime() / 1000));
    assert.equal(future.tooOld, false);
});

test("resolveEventTime cae a la fecha del evento de etiqueta cuando no hay fecha de negocio", () => {
    const result = resolveEventTime({
        kind: "lead",
        occurredAt: "2026-10-04T10:00:00-05:00",
        now: NOW,
    });
    assert.equal(result.source, "occurred_at");
    assert.equal(result.dateKey, "2026-10-04");
});

test("buildEventId es determinista y vacio sin conversacion", () => {
    assert.equal(
        buildEventId({ kind: "sale", conversationId: "123", dateKey: "2026-10-01" }),
        "sale_123_2026-10-01",
    );
    assert.equal(
        buildEventId({ kind: "sale", conversationId: "123", dateKey: "2026-10-01" }),
        buildEventId({ kind: "sale", conversationId: 123, dateKey: "2026-10-01" }),
    );
    assert.equal(buildEventId({ kind: "lead", conversationId: "" }), "");
});

test("resolveActionSource usa mensajeria solo si hay dataset y clic real de WhatsApp", () => {
    assert.deepEqual(resolveActionSource({ channel: "whatsapp", messagingEnabled: true, hasAdClickId: true }), {
        actionSource: "business_messaging",
        messagingChannel: "whatsapp",
    });
    assert.deepEqual(resolveActionSource({ channel: "whatsapp", messagingEnabled: true }), {
        actionSource: "chat",
        messagingChannel: "",
    });
    // El dataset de mensajeria es de la cuenta de WhatsApp: Instagram y Messenger no caben ahi.
    assert.deepEqual(resolveActionSource({ channel: "Instagram", messagingEnabled: true }), {
        actionSource: "chat",
        messagingChannel: "",
    });

    // Sin dataset de mensajeria Meta rechaza el evento, asi que viaja como conversacion.
    assert.deepEqual(resolveActionSource({ channel: "whatsapp" }), {
        actionSource: "chat",
        messagingChannel: "",
    });
    // Regla del 11-nov-2026: una conversacion nunca es un evento web, por mas que la config
    // vieja diga `website`. El action_source dice donde actuo el cliente, y el cliente escribio
    // por WhatsApp.
    assert.deepEqual(resolveActionSource({ channel: "whatsapp", configured: "website" }), {
        actionSource: "chat",
        messagingChannel: "",
    });
    assert.deepEqual(
        resolveActionSource({ channel: "whatsapp", configured: "business_messaging" }),
        { actionSource: "chat", messagingChannel: "" },
        "una config vieja con business_messaging no debe forzar el camino que Meta rechaza",
    );

    assert.deepEqual(resolveActionSource({ channel: "Ingreso Manual" }), {
        actionSource: "system_generated",
        messagingChannel: "",
    });
});

test("buildCapiPayload envia WhatsApp como chat con nombre estandar si no hay dataset de mensajeria", async () => {
    const built = await buildCapiPayload({
        kind: "appointment",
        config: baseConfig,
        lead: { conversationId: "90", fullName: "Ana Rios", phone: "0991112227", channel: "whatsapp" },
        appointment: { date: "2026-10-04" },
        attribution: { ctwaClid: "ARclid999" },
        now: NOW,
    });

    const event = built.payload.data[0];
    assert.equal(built.eventName, "Schedule", "fuera de mensajeria vale el nombre estandar");
    assert.equal(event.action_source, "chat");
    assert.equal(event.messaging_channel, undefined);
    assert.equal(built.datasetId, "", "usa el dataset de la config, no uno de mensajeria");
    assert.equal(
        event.user_data.ctwa_clid,
        undefined,
        "sin mensajeria el ctwa_clid no aplica y Meta podria rechazarlo",
    );
    assert.equal(event.user_data.whatsapp_business_account_id, undefined);
});

test("buildCapiPayload arma una venta de WhatsApp con monto, ctwa_clid y hashes", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: messagingConfig,
        lead: {
            conversationId: "4321",
            identityKey: "cedula:0102030405",
            fullName: "María Pérez Gómez",
            phone: "0991234567",
            city: "Cuenca",
            channel: "whatsapp",
        },
        sale: { amountRaw: "$ 1.250,50", date: "2026-10-01T05:00:00+00:00" },
        attribution: { ctwaClid: "ARAxYz9KvL2abc", adSourceId: "120", adHeadline: "Empeña tu oro" },
        now: NOW,
    });

    assert.equal(built.shouldSend, true);
    assert.equal(built.eventName, "Purchase");
    assert.equal(built.eventId, "sale_4321_2026-10-01");
    assert.equal(built.testMode, false, "el test_event_code de la config no debe afectar eventos reales");

    const event = built.payload.data[0];
    assert.equal(event.action_source, "business_messaging");
    assert.equal(event.messaging_channel, "whatsapp");
    assert.equal(event.event_source_url, undefined, "los eventos de mensajeria no llevan event_source_url");
    assert.equal(event.event_time, Math.floor(Date.parse("2026-10-01T05:00:00+00:00") / 1000));
    assert.equal(event.custom_data.value, 1250.5);
    assert.equal(event.custom_data.currency, "USD");
    assert.equal(event.custom_data.ad_headline, "Empeña tu oro");
    assert.equal(event.user_data.ctwa_clid, "ARAxYz9KvL2abc", "ctwa_clid viaja sin hashear");
    assert.match(event.user_data.ph[0], HEX64);
    assert.match(event.user_data.fn[0], HEX64);
    assert.match(event.user_data.ct[0], HEX64);
    assert.match(event.user_data.external_id[0], HEX64);
    assert.equal(event.user_data.em, undefined, "sin correo no se envia em");
    assert.equal(
        event.user_data.client_user_agent,
        undefined,
        "no se inventa un user agent cuando no hay uno real",
    );
    assert.equal(built.payload.test_event_code, undefined);
});

test("buildCapiPayload manda la cita de WhatsApp como QualifiedLead con el WABA", async () => {
    const built = await buildCapiPayload({
        kind: "appointment",
        config: messagingConfig,
        lead: { conversationId: "77", fullName: "Juan Lopez", phone: "0987654321", channel: "whatsapp" },
        appointment: { date: "2026-10-04", time: "09:15" },
        attribution: { ctwaClid: "ARClicRealDePrueba" },
        now: NOW,
    });

    assert.equal(built.eventName, "QualifiedLead");
    assert.equal(built.eventId, "appointment_77_2026-10-04");

    const event = built.payload.data[0];
    assert.equal(event.user_data.whatsapp_business_account_id, "1534181464370181");
    assert.equal(event.user_data.page_id, undefined);
    assert.equal(event.custom_data.value, undefined, "una cita no lleva valor");
});

test("buildCapiPayload deja Instagram como chat y Schedule fuera de mensajeria", async () => {
    const instagram = await buildCapiPayload({
        kind: "appointment",
        config: messagingConfig,
        lead: { conversationId: "78", fullName: "Rosa Diaz", phone: "0987654322", channel: "Instagram" },
        appointment: { date: "2026-10-04" },
        now: NOW,
    });
    const instagramEvent = instagram.payload.data[0];
    assert.equal(instagramEvent.action_source, "chat");
    assert.equal(instagramEvent.messaging_channel, undefined);
    assert.equal(
        instagram.datasetId,
        "",
        "un evento de Instagram no puede ir al dataset de la cuenta de WhatsApp",
    );
    assert.equal(instagramEvent.user_data.whatsapp_business_account_id, undefined);

    const manual = await buildCapiPayload({
        kind: "appointment",
        config: messagingConfig,
        lead: { conversationId: "79", fullName: "Rosa Diaz", phone: "0987654322", channel: "Ingreso Manual" },
        appointment: { date: "2026-10-04" },
        now: NOW,
    });
    assert.equal(manual.eventName, "Schedule");
    assert.equal(manual.payload.data[0].action_source, "system_generated");
});

test("buildCapiPayload no manda un Purchase de mensajeria sin monto", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: messagingConfig,
        lead: { conversationId: "80", fullName: "Luis Mora", phone: "0991112226", channel: "whatsapp" },
        sale: { amountRaw: "", date: "2026-10-02" },
        attribution: { ctwaClid: "ARClicRealDePrueba" },
        now: NOW,
    });

    assert.equal(built.shouldSend, false);
    assert.equal(built.skipCode, "no_value");
});

// El modulo es compartido por los cuatro despliegues, asi que el origen no puede estar fijo.
test("buildCapiPayload etiqueta el despliegue con el origin_system de la config", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: { ...baseConfig, originSystem: "crm_monte_midas" },
        lead: { conversationId: "91", fullName: "Ana Rios", phone: "0991112228", channel: "whatsapp" },
        sale: { amountNumber: 120, date: "2026-10-02" },
        now: NOW,
    });

    assert.equal(built.payload.data[0].custom_data.origin_system, "crm_monte_midas");
});

test("buildCapiPayload usa system_generated para la venta manual", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: baseConfig,
        lead: { conversationId: "-99", fullName: "Ana Torres", phone: "0991112223", channel: "Ingreso Manual" },
        sale: { amountNumber: 500, date: "2026-10-02" },
        now: NOW,
    });

    const event = built.payload.data[0];
    assert.equal(event.action_source, "system_generated");
    assert.equal(event.messaging_channel, undefined);
    assert.equal(event.custom_data.value, 500);
});

test("buildCapiPayload no envia sin datos de match ni sin conversacion", async () => {
    const sinMatch = await buildCapiPayload({
        kind: "sale",
        config: baseConfig,
        lead: { conversationId: "5", channel: "whatsapp" },
        sale: { amountNumber: 100, date: "2026-10-02" },
        now: NOW,
    });
    assert.equal(sinMatch.shouldSend, false);
    assert.equal(sinMatch.skipCode, "no_match_data");

    const sinConversacion = await buildCapiPayload({
        kind: "sale",
        config: baseConfig,
        lead: { fullName: "Ana Torres", phone: "0991112223", channel: "whatsapp" },
        now: NOW,
    });
    assert.equal(sinConversacion.shouldSend, false);
    assert.equal(sinConversacion.skipCode, "no_conversation");
});

test("buildCapiPayload envia solo con ctwa_clid, aunque falte telefono y nombre", async () => {
    const built = await buildCapiPayload({
        kind: "appointment",
        config: messagingConfig,
        lead: { conversationId: "8", channel: "whatsapp" },
        appointment: { date: "2026-10-04" },
        attribution: { ctwaClid: "ARclid123" },
        now: NOW,
    });

    assert.equal(built.shouldSend, true);
    assert.equal(built.payload.data[0].user_data.ctwa_clid, "ARclid123");
});

test("buildCapiPayload descarta eventos de mas de 7 dias", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: baseConfig,
        lead: { conversationId: "9", fullName: "Luis Mora", phone: "0991112224", channel: "whatsapp" },
        sale: { amountNumber: 300, date: "2026-08-15T05:00:00+00:00" },
        now: NOW,
    });

    assert.equal(built.shouldSend, false);
    assert.equal(built.skipCode, "too_old");
});

test("buildCapiPayload aplica el test_event_code solo en pruebas", async () => {
    const prueba = await buildCapiPayload({
        kind: "test",
        config: { ...baseConfig, eventName: "Schedule" },
        lead: { conversationId: "1", fullName: "Prueba Meta", phone: "0991112225", channel: "whatsapp" },
        now: NOW,
    });

    assert.equal(prueba.testMode, true);
    assert.equal(prueba.payload.test_event_code, "TEST123");
    assert.equal(prueba.datasetId, "", "sin vínculo WABA la prueba usa el conjunto web principal");
    assert.equal(prueba.payload.data[0].action_source, "chat");
    assert.equal(prueba.payload.data[0].event_name, "Schedule");
    const otroEnsayo = await buildCapiPayload({
        kind: "test",
        config: { ...baseConfig, eventName: "Schedule" },
        lead: { conversationId: "1", fullName: "Prueba Meta", phone: "0991112225", channel: "whatsapp" },
        now: NOW,
    });
    assert.notEqual(prueba.eventId, otroEnsayo.eventId, "cada clic de prueba debe ser visible como evento nuevo");
    assert.equal(prueba.payload.data[0].event_id, prueba.eventId);
});

test("la prueba ficticia de WhatsApp usa el conjunto principal aunque exista vínculo WABA", async () => {
    const prueba = await buildCapiPayload({
        kind: "test",
        config: messagingConfig,
        lead: { conversationId: "2", fullName: "Prueba Meta", phone: "0991112225", channel: "whatsapp" },
        now: NOW,
    });

    assert.equal(prueba.shouldSend, true);
    assert.equal(prueba.datasetId, "");
    assert.equal(prueba.payload.test_event_code, "TEST123");
    assert.equal(prueba.payload.data[0].action_source, "chat");
    assert.equal(prueba.payload.data[0].messaging_channel, undefined);
    assert.equal(prueba.payload.data[0].user_data.whatsapp_business_account_id, undefined);
});

// "Enviar evento de prueba" ofrece dos pruebas. Desde el 2026-12-14 el conjunto principal va
// PRIMERO: es el que todo negocio tiene, y "WhatsApp con anuncio" solo existe con WABA guardado.
test("las dos pruebas de la pantalla coinciden con las que entiende la función", () => {
    assert.deepEqual(META_CAPI_TEST_SCENARIOS.map((option) => option.value), ["no_ad", "whatsapp_ad"]);
    assert.equal(normalizeTestScenario("whatsapp_ad"), "whatsapp_ad");
    assert.equal(normalizeTestScenario("cualquier-cosa"), "no_ad");
    assert.equal(normalizeTestScenario(undefined), "no_ad");
    assert.ok(META_CAPI_NO_AD_CHANNELS.some((channel) => channel.value === "instagram"));
});

test("la prueba sin anuncio nunca lleva clic aunque el formulario traiga uno", () => {
    const result = resolveTestScenario({ scenario: "no_ad", channel: "messenger", ctwaClid: "ARAkLiAZ-falso" });
    assert.deepEqual(result, { ok: true, scenario: "no_ad", channel: "messenger", ctwaClid: "", adClick: null });
    assert.equal(resolveTestScenario({ scenario: "no_ad" }).channel, "instagram");
});

test("la prueba de WhatsApp con anuncio exige el conjunto de WhatsApp y un clic real", () => {
    const sinConjunto = resolveTestScenario({ scenario: "whatsapp_ad", ctwaClid: "ARAkLiAZ" });
    assert.equal(sinConjunto.ok, false);
    assert.match(sinConjunto.error, /cuenta de WhatsApp/);

    const sinClic = resolveTestScenario({ scenario: "whatsapp_ad", messagingDatasetId: "9988776655", latestClick: null });
    assert.equal(sinClic.ok, false);
    assert.match(sinClic.error, /ctwa_clid/);

    const pegado = resolveTestScenario({
        scenario: "whatsapp_ad",
        messagingDatasetId: "9988776655",
        ctwaClid: " ARAkLiAZ-pegado ",
        latestClick: { ctwaClid: "ARAkLiAZ-conversacion", conversationId: 318 },
    });
    assert.deepEqual(pegado, { ok: true, scenario: "whatsapp_ad", channel: "whatsapp", ctwaClid: "ARAkLiAZ-pegado", adClick: { source: "manual" } });

    const ultimo = resolveTestScenario({
        scenario: "whatsapp_ad",
        messagingDatasetId: "9988776655",
        latestClick: { ctwaClid: "ARAkLiAZ-conversacion", conversationId: 318, date: "2026-11-21T14:03:00Z" },
    });
    assert.equal(ultimo.ctwaClid, "ARAkLiAZ-conversacion");
    assert.deepEqual(ultimo.adClick, { source: "conversation", conversationId: "318", date: "2026-11-21" });
});

test("la prueba de WhatsApp con anuncio sale como business_messaging al conjunto de WhatsApp", async () => {
    const prueba = await buildCapiPayload({
        kind: "test",
        config: messagingConfig,
        lead: { conversationId: "test-capi-conversation", fullName: "Prueba Meta", phone: "0991112225", channel: "whatsapp" },
        attribution: { ctwaClid: "ARAkLiAZ-real" },
        testEventCode: "TEST_WA",
        now: NOW,
    });

    assert.equal(prueba.shouldSend, true);
    assert.equal(prueba.datasetId, "9988776655");
    assert.equal(prueba.payload.test_event_code, "TEST_WA");
    const evento = prueba.payload.data[0];
    assert.equal(evento.event_name, "QualifiedLead");
    assert.equal(evento.action_source, "business_messaging");
    assert.equal(evento.messaging_channel, "whatsapp");
    assert.equal(evento.user_data.ctwa_clid, "ARAkLiAZ-real");
    assert.equal(evento.user_data.whatsapp_business_account_id, "1534181464370181");
});

test("la prueba sin anuncio por Instagram sale como chat al conjunto principal", async () => {
    const prueba = await buildCapiPayload({
        kind: "test",
        // Los negocios del SaaS guardan "Schedule" como evento de la cita.
        config: { ...messagingConfig, eventName: "Schedule" },
        lead: { conversationId: "test-capi-conversation", fullName: "Prueba Meta", phone: "0991112225", channel: "instagram" },
        now: NOW,
    });

    assert.equal(prueba.shouldSend, true);
    assert.equal(prueba.datasetId, "");
    assert.equal(prueba.payload.test_event_code, "TEST123");
    assert.equal(prueba.payload.data[0].event_name, "Schedule");
    assert.equal(prueba.payload.data[0].action_source, "chat");
    assert.equal(prueba.payload.data[0].user_data.ctwa_clid, undefined);
});

// Antes de guardar encendido se comprueba el token con Meta. Los casos salen de los tokens
// reales auditados el 30-nov-2026 (solo lectura).
const FULL_SCOPES = [
    "read_insights", "ads_management", "ads_read", "business_management",
    "whatsapp_business_management", "whatsapp_business_messaging", "whatsapp_business_manage_events",
];
const tokenFacts = (overrides = {}) => ({
    tokenValid: true,
    tokenError: "",
    expiresAt: 0,
    scopes: FULL_SCOPES,
    scopeTargets: Object.fromEntries(FULL_SCOPES.map((scope) => [scope, []])),
    datasetReadable: true,
    wabaReadable: true,
    ...overrides,
});

test("el token de Events Manager sirve para el conjunto al que está atado aunque no pueda leerlo", () => {
    const result = evaluateMetaToken({
        facts: tokenFacts({
            scopes: ["read_ads_dataset_quality"],
            scopeTargets: { read_ads_dataset_quality: ["1284299760404128"] },
            datasetReadable: false,
            wabaReadable: null,
        }),
        datasetId: "1284299760404128",
    });
    assert.equal(result.ok, true);
    assert.ok(result.passed.some((line) => line.includes("1284299760404128")));
});

test("un token sin acceso al conjunto no se guarda", () => {
    const result = evaluateMetaToken({
        facts: tokenFacts({
            scopes: ["read_ads_dataset_quality"],
            scopeTargets: { read_ads_dataset_quality: ["999"] },
            datasetReadable: false,
            wabaReadable: null,
        }),
        datasetId: "1284299760404128",
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.problems.map((item) => item.code), ["dataset_access"]);
    assert.match(describeTokenProblems(result), /No se guardó[\s\S]*Events Manager/);
});

test("con cuenta de WhatsApp, el token de Events Manager no alcanza y dice qué permisos faltan", () => {
    const result = evaluateMetaToken({
        facts: tokenFacts({
            scopes: ["read_ads_dataset_quality"],
            scopeTargets: { read_ads_dataset_quality: ["1284299760404128"] },
            datasetReadable: false,
            wabaReadable: false,
        }),
        datasetId: "1284299760404128",
        wabaId: "24405609695725761",
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.problems.map((item) => item.code), ["whatsapp_scopes", "ad_account_scopes"]);
    assert.match(result.problems[0].problem, /whatsapp_business_management y whatsapp_business_manage_events/);
    assert.match(result.problems[1].problem, /ads_management y business_management/);
});

test("un token completo de usuario de sistema pasa con cuenta de WhatsApp", () => {
    const result = evaluateMetaToken({ facts: tokenFacts(), datasetId: "1284299760404128", wabaId: "24405609695725761" });
    assert.equal(result.ok, true);
    assert.equal(result.passed.length, 4);
});

test("con los permisos pero sin ver la cuenta de WhatsApp, pide asignarla", () => {
    const result = evaluateMetaToken({ facts: tokenFacts({ wabaReadable: false }), datasetId: "1", wabaId: "1373881631540826" });
    assert.deepEqual(result.problems.map((item) => item.code), ["waba_access"]);
});

test("un token que vence, inválido o sin respuesta de Meta no se guarda", () => {
    const vence = evaluateMetaToken({ facts: tokenFacts({ expiresAt: 1798761600 }), datasetId: "1" });
    assert.deepEqual(vence.problems.map((item) => item.code), ["token_expires"]);
    assert.match(vence.problems[0].problem, /2027-01-01/);
    const invalido = evaluateMetaToken({ facts: tokenFacts({ tokenValid: false, tokenError: "Session has expired" }), datasetId: "1" });
    assert.deepEqual(invalido.problems.map((item) => item.code), ["token_invalid"]);
    const caido = evaluateMetaToken({ facts: tokenFacts({ tokenValid: null }), datasetId: "1" });
    assert.deepEqual(caido.problems.map((item) => item.code), ["check_failed"]);
    const error = new MetaTokenCheckError(invalido);
    assert.match(error.message, /no es válido/);
    assert.equal(error.evaluation, invalido);
});

test("readMetaTokenFacts solo lee de Meta y entiende sus respuestas", async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
        calls.push({ path: new URL(url).pathname, method: init?.method || "GET", auth: init?.headers?.Authorization });
        const path = new URL(url).pathname;
        const body = path.endsWith("/debug_token")
            ? { data: { is_valid: true, expires_at: 0, scopes: ["read_ads_dataset_quality"], granular_scopes: [{ scope: "read_ads_dataset_quality", target_ids: ["1284299760404128"] }] } }
            : path.endsWith("/1284299760404128")
                ? { error: { code: 100, message: "(#100) Missing Permission" } }
                : { id: "24405609695725761" };
        return new Response(JSON.stringify(body), { status: 200 });
    };
    const facts = await readMetaTokenFacts({
        graphVersion: "v23.0",
        accessToken: "token-ficticio",
        datasetId: "1284299760404128",
        wabaId: "24405609695725761",
        fetchImpl: fakeFetch,
    });
    assert.ok(calls.every((call) => call.method === "GET" && call.auth === "Bearer token-ficticio"));
    assert.equal(facts.tokenValid, true);
    assert.equal(facts.datasetReadable, false);
    assert.equal(facts.wabaReadable, true);
    assert.deepEqual(facts.scopeTargets, { read_ads_dataset_quality: ["1284299760404128"] });

    const invalid = await readMetaTokenFacts({
        graphVersion: "v23.0",
        accessToken: "mal-copiado",
        datasetId: "1",
        fetchImpl: async () => new Response(JSON.stringify({ error: { code: 190, message: "Invalid OAuth access token" } }), { status: 400 }),
    });
    assert.equal(invalid.tokenValid, false);
    assert.equal(invalid.wabaReadable, null);

    const down = await readMetaTokenFacts({
        graphVersion: "v23.0",
        accessToken: "x",
        datasetId: "1",
        fetchImpl: async () => { throw new Error("network down"); },
    });
    assert.equal(down.tokenValid, null);
});

await Promise.all(pending);

// Esta prueba usa un fetch falso y se ejecuta después de las demás para no
// alterar el transporte global mientras corren los casos de payload.
const originalFetch = globalThis.fetch;
try {
    const destinations = [];
    globalThis.fetch = async (url) => {
        destinations.push(new URL(String(url)).pathname);
        return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
    };
    // `v20.0` la retiró Meta el 24/09/2026: una fila vieja que la conserve NO puede seguir
    // llamando a una API muerta, así que el transporte la sube a la recomendada.
    const config = { graph_version: "v20.0", dataset_id: "1284299760404128", access_token: "token-ficticio" };
    await sendPayloadToMeta(config, { data: [] }, "");
    await sendPayloadToMeta(config, { data: [] }, "9988776655");
    assert.deepEqual(destinations, ["/v25.0/1284299760404128/events", "/v25.0/9988776655/events"]);
    // Una versión vigente de la lista sí se respeta tal cual.
    destinations.length = 0;
    await sendPayloadToMeta({ ...config, graph_version: "v26.0" }, { data: [] }, "");
    assert.deepEqual(destinations, ["/v26.0/1284299760404128/events"]);
    globalThis.fetch = async () => new Response(JSON.stringify({ events_received: 0 }), { status: 200 });
    await assert.rejects(sendPayloadToMeta(config, { data: [] }), /sin registrar el evento/);
    console.log("ok - el transporte envía web al dataset de Postman y mensajería al conjunto vinculado");
} catch (error) {
    console.error("not ok - el transporte elige el conjunto de datos correcto");
    console.error(error);
    process.exitCode = 1;
} finally {
    globalThis.fetch = originalFetch;
}

// ALCANCE (24-nov-2026): Messenger, Instagram y TikTok Ads estan FUERA DE ALCANCE. Sus
// conversiones se le avisan a Meta igual, como `chat` al conjunto principal, pero sin intentar
// saber si vinieron de un anuncio. Aunque existiera el conjunto de la pagina o de Instagram y
// el PSID / IGSID, no se usan hasta que esos canales entren en alcance.
test("solo WhatsApp esta en alcance para atribuir el anuncio", () => {
    assert.deepEqual([...AD_ATTRIBUTION_CHANNELS], ["whatsapp"]);
});

test("resolveActionSource deja Messenger e Instagram como chat aunque tengan su conjunto", () => {
    assert.deepEqual(
        resolveActionSource({ channel: "messenger", messengerEnabled: true, hasChannelUserId: true }),
        { actionSource: "chat", messagingChannel: "" },
    );
    assert.deepEqual(
        resolveActionSource({ channel: "facebook", messengerEnabled: true, hasChannelUserId: true }),
        { actionSource: "chat", messagingChannel: "" },
        "el canal 'facebook' de Chatwoot es Messenger",
    );
    assert.deepEqual(
        resolveActionSource({ channel: "instagram", instagramEnabled: true, hasChannelUserId: true }),
        { actionSource: "chat", messagingChannel: "" },
    );
    // WhatsApp con anuncio sigue intacto.
    assert.deepEqual(
        resolveActionSource({ channel: "whatsapp", messagingEnabled: true, hasAdClickId: true }),
        { actionSource: "business_messaging", messagingChannel: "whatsapp" },
    );
});

test("buildCapiPayload manda Messenger como Schedule + chat al conjunto principal", async () => {
    const built = await buildCapiPayload({
        kind: "appointment",
        config: messengerConfig,
        lead: { conversationId: "900", fullName: "Ana Perez", channel: "messenger", channelUserId: "psid-123456" },
        appointment: { date: "2026-10-06", time: "10:00" },
        now: NOW,
    });

    assert.equal(built.shouldSend, true);
    assert.equal(built.datasetId, "", "va al conjunto principal, no al de la pagina");
    const event = built.payload.data[0];
    assert.equal(event.action_source, "chat");
    assert.equal(event.event_name, "Schedule");
    assert.equal(event.messaging_channel, undefined);
    assert.equal(event.user_data.page_id, undefined);
    assert.equal(event.user_data.page_scoped_user_id, undefined);
});

test("buildCapiPayload manda una venta de Instagram como Purchase + chat", async () => {
    const built = await buildCapiPayload({
        kind: "sale",
        config: instagramConfig,
        lead: { conversationId: "901", fullName: "Luis Mora", channel: "instagram", channelUserId: "igsid-987" },
        sale: { amountNumber: 250, date: "2026-10-05" },
        now: NOW,
    });

    assert.equal(built.shouldSend, true);
    assert.equal(built.datasetId, "");
    const event = built.payload.data[0];
    assert.equal(event.action_source, "chat");
    assert.equal(event.event_name, "Purchase");
    assert.equal(event.user_data.ig_sid, undefined);
    assert.equal(event.user_data.instagram_business_account_id, undefined);
    assert.equal(event.custom_data.value, 250);
});
