import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    telegramChannels,
    websiteChannels,
    isTelegramQuotaReached,
    isWebsiteChannelLocked,
    buildWebsiteWidgetSnippet,
} = jiti("../../src/features/integrations/model/integrationsModel.ts");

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

const channel = (overrides) => ({
    id: 1,
    name: "Canal",
    channelType: "telegram",
    websiteUrl: null,
    createdBySimpliaLeads: true,
    ...overrides,
});

test("telegramChannels/websiteChannels filter by type", () => {
    const channels = [
        channel({ id: 1, channelType: "telegram" }),
        channel({ id: 2, channelType: "web_widget" }),
        channel({ id: 3, channelType: "telegram" }),
    ];
    assert.deepEqual(telegramChannels(channels).map((c) => c.id), [1, 3]);
    assert.deepEqual(websiteChannels(channels).map((c) => c.id), [2]);
});

test("isTelegramQuotaReached caps trial at 1, paid never caps", () => {
    const none = [];
    const one = [channel({ id: 1, channelType: "telegram" })];
    assert.equal(isTelegramQuotaReached("trial", none), false);
    assert.equal(isTelegramQuotaReached("trial", one), true);
    assert.equal(isTelegramQuotaReached("paid", one), false);
});

test("isWebsiteChannelLocked locks only trial", () => {
    assert.equal(isWebsiteChannelLocked("trial"), true);
    assert.equal(isWebsiteChannelLocked("paid"), false);
});

test("buildWebsiteWidgetSnippet embeds the organization's real base URL and token, never a hardcoded Cloud URL", () => {
    const snippet = buildWebsiteWidgetSnippet("https://simplia-leads-testings.up.railway.app", "abc123");
    assert.ok(snippet.includes("https://simplia-leads-testings.up.railway.app"));
    assert.ok(snippet.includes("abc123"));
    assert.ok(!snippet.includes("app.chatwoot.com"));
});
