/**
 * Catálogo de canales de /integraciones. Lo importante que se protege aquí:
 * un channel_type desconocido NUNCA se descarta (se degrada a "otro"), y el
 * gating de prueba gratuita sale del catálogo, no de constantes sueltas.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    CHANNEL_CATALOG,
    UNKNOWN_CHANNEL_ENTRY,
    resolveChannelSlug,
    findChannelEntry,
    describeUnknownChannel,
    isChannelLockedForTier,
    isChannelQuotaReached,
    isSelfServiceChannel,
    matchesChannelComponent,
} = jiti("../../src/domain/channels/channelCatalog.ts");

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

test("el catálogo cubre los 6 canales acordados, sin slugs repetidos", () => {
    const slugs = CHANNEL_CATALOG.map((entry) => entry.slug);
    // El orden es el de la pantalla, de lo más simple a lo que depende de más cosas
    // (decisión del dueño, 2026-12-14): formulario, luego handoff OAuth, y WhatsApp al final.
    assert.deepEqual(slugs, ["web_widget", "telegram", "tiktok", "instagram", "facebook", "whatsapp"]);
    assert.equal(new Set(slugs).size, slugs.length);
});

test("ningún canal del catálogo usa el slug reservado 'otro'", () => {
    assert.equal(CHANNEL_CATALOG.some((entry) => entry.slug === "otro"), false);
    assert.equal(UNKNOWN_CHANNEL_ENTRY.slug, "otro");
});

test("cada channel_type de Chatwoot mapea a un único canal", () => {
    const seen = new Map();
    for (const entry of CHANNEL_CATALOG) {
        for (const type of entry.chatwootChannelTypes) {
            assert.equal(seen.has(type), false, `${type} está declarado dos veces`);
            seen.set(type, entry.slug);
        }
    }
});

const RESOLUTION_CASES = [
    ["Channel::Whatsapp", "whatsapp"],
    ["Channel::Telegram", "telegram"],
    ["Channel::WebWidget", "web_widget"],
    ["Channel::FacebookPage", "facebook"],
    ["Channel::Instagram", "instagram"],
    ["Channel::Tiktok", "tiktok"],
    // Tolerante a mayúsculas/espacios, que es como llegan algunos payloads.
    ["  channel::telegram  ", "telegram"],
];

for (const [channelType, expected] of RESOLUTION_CASES) {
    test(`resolveChannelSlug(${JSON.stringify(channelType)}) -> ${expected}`, () => {
        assert.equal(resolveChannelSlug(channelType), expected);
    });
}

const UNKNOWN_CASES = ["Channel::Line", "Channel::Sms", "Channel::Api", "Channel::LoQueSeaNuevo", "", null, undefined];

for (const channelType of UNKNOWN_CASES) {
    test(`un tipo desconocido no se descarta: ${JSON.stringify(channelType)} -> otro`, () => {
        assert.equal(resolveChannelSlug(channelType), "otro");
        // findChannelEntry nunca devuelve null: la UI siempre puede pintar algo.
        assert.equal(findChannelEntry(resolveChannelSlug(channelType)).slug, "otro");
    });
}

test("describeUnknownChannel deja un nombre legible", () => {
    assert.equal(describeUnknownChannel("Channel::Line"), "Line");
    assert.equal(describeUnknownChannel("Channel::FacebookPage"), "Facebook Page");
    assert.equal(describeUnknownChannel("Channel::TwilioSms"), "Twilio Sms");
    assert.equal(describeUnknownChannel(""), "Canal sin identificar");
    assert.equal(describeUnknownChannel(null), "Canal sin identificar");
});

test("en prueba gratuita Telegram y sitio web quedan abiertos", () => {
    assert.equal(isChannelLockedForTier("trial", "telegram"), false);
    assert.equal(isChannelLockedForTier("trial", "web_widget"), false);
    for (const slug of ["whatsapp", "facebook", "instagram", "tiktok", "otro"]) {
        assert.equal(isChannelLockedForTier("trial", slug), true, `${slug} debería estar bloqueado en trial`);
    }
});

test("un plan de pago no bloquea ningún canal", () => {
    for (const entry of CHANNEL_CATALOG) {
        assert.equal(isChannelLockedForTier("paid", entry.slug), false);
    }
    assert.equal(isChannelLockedForTier("paid", "otro"), false);
});

test("el cupo de Telegram en trial es 1 y el plan de pago no tiene tope", () => {
    assert.equal(isChannelQuotaReached("trial", "telegram", 0), false);
    assert.equal(isChannelQuotaReached("trial", "telegram", 1), true);
    assert.equal(isChannelQuotaReached("trial", "telegram", 5), true);
    assert.equal(isChannelQuotaReached("paid", "telegram", 99), false);
});

test("el cupo del sitio web en trial también es 1", () => {
    assert.equal(isChannelQuotaReached("trial", "web_widget", 0), false);
    assert.equal(isChannelQuotaReached("trial", "web_widget", 1), true);
    assert.equal(isChannelQuotaReached("paid", "web_widget", 99), false);
});

test("un canal bloqueado en trial tiene el cupo agotado desde cero", () => {
    // Es la segunda barrera: aunque alguien saltara el candado de la UI, el
    // cupo ya dice que no puede crear ninguno.
    assert.equal(isChannelQuotaReached("trial", "whatsapp", 0), true);
    assert.equal(isChannelQuotaReached("trial", "facebook", 0), true);
});

test("solo WhatsApp, Telegram y Sitio web son autoservicio", () => {
    assert.equal(isSelfServiceChannel("whatsapp"), true);
    assert.equal(isSelfServiceChannel("telegram"), true);
    assert.equal(isSelfServiceChannel("web_widget"), true);
    // Chatwoot no permite crearlos por API: los conecta Simplia.
    assert.equal(isSelfServiceChannel("facebook"), false);
    assert.equal(isSelfServiceChannel("instagram"), false);
    assert.equal(isSelfServiceChannel("tiktok"), false);
    assert.equal(isSelfServiceChannel("otro"), false);
});

// Nombres REALES de los componentes que publica Chatwoot, leídos de
// provider_status_components en producción el 2026-08-12. Si se inventan, el
// emparejamiento pasa el test y falla en vivo.
const REAL_CHANNEL_COMPONENTS = [
    "Live-Chat Widget",
    "WhatsApp",
    "Facebook Messenger",
    "Instagram",
    "Email",
    "SMS (Twilio)",
    "Telegram",
    "LINE",
];
const REAL_CORE_PLATFORM_COMPONENTS = [
    "Application (Dashboard & API)",
    "Website",
    "Mobile Apps",
    "Message Delivery & Automations",
    "Captain (AI)",
];

test("los componentes reales del proveedor se emparejan con su canal", () => {
    assert.equal(matchesChannelComponent("whatsapp", "WhatsApp"), true);
    assert.equal(matchesChannelComponent("facebook", "Facebook Messenger"), true);
    assert.equal(matchesChannelComponent("instagram", "Instagram"), true);
    assert.equal(matchesChannelComponent("telegram", "Telegram"), true);
    assert.equal(matchesChannelComponent("web_widget", "Live-Chat Widget"), true);
});

test("el 'Website' de Core Platform NO cuenta como el canal de Sitio web", () => {
    // Es la web corporativa de Chatwoot. Emparejarla haría que una incidencia
    // en su página web se mostrara como una caída del chat del negocio.
    assert.equal(matchesChannelComponent("web_widget", "Website"), false);
    for (const component of REAL_CORE_PLATFORM_COMPONENTS) {
        for (const slug of ["whatsapp", "telegram", "web_widget", "facebook", "instagram", "tiktok"]) {
            assert.equal(
                matchesChannelComponent(slug, component),
                false,
                `"${component}" no debería emparejar con ${slug}`,
            );
        }
    }
});

test("cada componente real empareja como mucho con un canal", () => {
    for (const component of REAL_CHANNEL_COMPONENTS) {
        const matched = CHANNEL_CATALOG.filter((entry) => matchesChannelComponent(entry.slug, component));
        assert.ok(matched.length <= 1, `"${component}" empareja con ${matched.map((e) => e.slug).join(", ")}`);
    }
});

test("los canales no se contagian entre sí", () => {
    assert.equal(matchesChannelComponent("whatsapp", "Instagram"), false);
    assert.equal(matchesChannelComponent("telegram", "Facebook Messenger"), false);
    assert.equal(matchesChannelComponent("otro", "WhatsApp"), false);
    assert.equal(matchesChannelComponent("whatsapp", ""), false);
});

test("TikTok no tiene componente propio en Chatwoot: sin dato, no 'operativo'", () => {
    // Chatwoot no publica un componente de TikTok hoy. Es correcto que no
    // empareje con ninguno: la salud dirá "sin verificar", nunca "operativo".
    assert.equal(REAL_CHANNEL_COMPONENTS.some((c) => matchesChannelComponent("tiktok", c)), false);
});
