import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    canViewHelpContent,
    filterHelpFaqs,
    filterHelpVideos,
    formatVideoDuration,
    getSlaBusinessHours,
    supportTicketRequiresInitialAttachment,
} = jiti("../../src/domain/support/supportRules.ts");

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

const video = (overrides = {}) => ({
    id: "video-1",
    slug: "leer-estrategia",
    title: "Cómo leer Estrategia",
    description: "KPIs comerciales y conversión",
    category: "dashboard",
    priority: "critical",
    durationSeconds: 300,
    videoUrl: null,
    thumbnailUrl: null,
    transcript: null,
    audienceRoles: ["company_owner", "viewer"],
    displayOrder: 1,
    isStartHere: true,
    status: "published",
    contentVersion: 1,
    lastReviewedAt: null,
    publishedAt: null,
    ...overrides,
});

const faq = (overrides = {}) => ({
    id: "faq-1",
    slug: "datos-cero",
    category: "dashboard",
    question: "¿Por qué veo datos en cero?",
    answer: "Revisa el periodo y el canal.",
    relatedVideoId: null,
    audienceRoles: ["company_owner", "viewer"],
    displayOrder: 1,
    status: "published",
    contentVersion: 1,
    lastReviewedAt: null,
    publishedAt: null,
    ...overrides,
});

test("help content respects audience roles", () => {
    assert.equal(canViewHelpContent(video().audienceRoles, "viewer"), true);
    assert.equal(canViewHelpContent(video().audienceRoles, "operator"), false);
    assert.equal(canViewHelpContent(video().audienceRoles, null), false);
});

test("video search is accent-insensitive and category-aware", () => {
    const videos = [video(), video({ id: "video-2", title: "Integración Meta", category: "integrations" })];
    assert.deepEqual(filterHelpVideos(videos, "como", "all").map((item) => item.id), ["video-1"]);
    assert.deepEqual(filterHelpVideos(videos, "meta", "dashboard"), []);
    assert.deepEqual(filterHelpVideos(videos, "meta", "integrations").map((item) => item.id), ["video-2"]);
});

test("faq search includes answers", () => {
    assert.deepEqual(filterHelpFaqs([faq()], "periodo", "all").map((item) => item.id), ["faq-1"]);
    assert.deepEqual(filterHelpFaqs([faq()], "periodo", "billing"), []);
});

test("durations and SLA resolution targets are deterministic", () => {
    assert.equal(formatVideoDuration(300), "5 min");
    assert.equal(formatVideoDuration(185), "3:05 min");
    assert.equal(formatVideoDuration(null), "Duración por confirmar");
    // p0 = 4h, no 0 — con 0, addBusinessHours interpretaba "hoy a las 18:00",
    // dejando a la prioridad crítica con el plazo más laxo de las cuatro.
    assert.equal(getSlaBusinessHours("p0"), 4);
    assert.equal(getSlaBusinessHours("p1"), 9);
    assert.equal(getSlaBusinessHours("p2"), 27);
    assert.equal(getSlaBusinessHours("p3"), 45);
});

test("technical error tickets require an initial attachment", () => {
    assert.equal(supportTicketRequiresInitialAttachment("technical_error"), true);
    assert.equal(supportTicketRequiresInitialAttachment("platform_usage"), false);
    assert.equal(supportTicketRequiresInitialAttachment("billing"), false);
});
