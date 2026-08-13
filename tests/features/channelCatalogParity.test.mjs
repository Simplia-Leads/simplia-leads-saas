/**
 * Paridad entre src/domain/channels/channelCatalog.ts (frontend) y
 * supabase/functions/_shared/channel-catalog.ts (Deno).
 *
 * Por qué importa más que un test cosmético: el gate de plan REAL vive en el
 * backend (SL-PMO-011 §4 — el candado de la UI nunca es el control). Si el
 * catálogo del backend se desalinea del frontend, o se bloquea algo que
 * debería estar abierto, o se abre un canal de pago a una prueba gratuita.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/channels/channelCatalog.ts");
const backend = jiti("../../supabase/functions/_shared/channel-catalog.ts");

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

test("el catálogo completo es idéntico en ambos lados", () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(frontend.CHANNEL_CATALOG)),
        JSON.parse(JSON.stringify(backend.CHANNEL_CATALOG)),
    );
});

test("la entrada genérica de canal desconocido es idéntica", () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(frontend.UNKNOWN_CHANNEL_ENTRY)),
        JSON.parse(JSON.stringify(backend.UNKNOWN_CHANNEL_ENTRY)),
    );
});

const CHANNEL_TYPE_FIXTURES = [
    "Channel::Whatsapp",
    "Channel::Telegram",
    "Channel::WebWidget",
    "Channel::FacebookPage",
    "Channel::Instagram",
    "Channel::Tiktok",
    "Channel::Line",
    "Channel::Api",
    "  channel::telegram  ",
    "",
    null,
    undefined,
];

for (const channelType of CHANNEL_TYPE_FIXTURES) {
    test(`resolveChannelSlug paridad: ${JSON.stringify(channelType)}`, () => {
        assert.equal(frontend.resolveChannelSlug(channelType), backend.resolveChannelSlug(channelType));
    });

    test(`describeUnknownChannel paridad: ${JSON.stringify(channelType)}`, () => {
        assert.equal(frontend.describeUnknownChannel(channelType), backend.describeUnknownChannel(channelType));
    });
}

const SLUGS = ["whatsapp", "telegram", "web_widget", "facebook", "instagram", "tiktok", "otro"];

for (const slug of SLUGS) {
    for (const tier of ["trial", "paid"]) {
        test(`isChannelLockedForTier paridad: ${tier}/${slug}`, () => {
            assert.equal(
                frontend.isChannelLockedForTier(tier, slug),
                backend.isChannelLockedForTier(tier, slug),
            );
        });

        for (const count of [0, 1, 3]) {
            test(`isChannelQuotaReached paridad: ${tier}/${slug}/${count}`, () => {
                assert.equal(
                    frontend.isChannelQuotaReached(tier, slug, count),
                    backend.isChannelQuotaReached(tier, slug, count),
                );
            });
        }
    }

    test(`isSelfServiceChannel paridad: ${slug}`, () => {
        assert.equal(frontend.isSelfServiceChannel(slug), backend.isSelfServiceChannel(slug));
    });
}

// Nombres reales de provider_status_components (Chatwoot, 2026-08-12).
const COMPONENT_FIXTURES = [
    "Live-Chat Widget",
    "WhatsApp",
    "Facebook Messenger",
    "Instagram",
    "Email",
    "SMS (Twilio)",
    "Telegram",
    "LINE",
    "Website",
    "Application (Dashboard & API)",
    "",
];

for (const slug of SLUGS) {
    for (const component of COMPONENT_FIXTURES) {
        test(`matchesChannelComponent paridad: ${slug}/${JSON.stringify(component)}`, () => {
            assert.equal(
                frontend.matchesChannelComponent(slug, component),
                backend.matchesChannelComponent(slug, component),
            );
        });
    }
}
