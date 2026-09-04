/**
 * Paridad entre src/domain/support/helpVideoUrl.ts (frontend) y
 * supabase/functions/_shared/help-video-url.ts (Deno).
 *
 * Por qué importa más que un test cosmético: support-api valida en el
 * backend qué URLs se pueden publicar como help_videos.video_url y cuáles
 * cuentan hacia el mínimo de 12 para activar el interruptor de Videos guía.
 * Si el backend acepta un host que el frontend no sabe reproducir (o al
 * revés), un video publicado queda en pantalla negra o el interruptor nunca
 * llega al mínimo real.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/support/helpVideoUrl.ts");
const backend = jiti("../../supabase/functions/_shared/help-video-url.ts");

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

const URL_FIXTURES = [
    "https://www.loom.com/share/abc123def4567890",
    "https://loom.com/share/abc123",
    "https://loom.com/embed/abc123",
    "https://videos.simpliaconsulting.com/help/bienvenida-simplia-leads.mp4",
    "https://videos.simpliaconsulting.com/help/nested/path/video.mp4?x=1",
    // Rejected: wrong scheme, wrong host, wrong Loom path, malformed, empty.
    "http://loom.com/share/abc123",
    "https://loom.com.evil.example/share/abc123",
    "https://loom.com/watch/abc123",
    "https://vimeo.com/123456",
    "not a url",
    "",
    null,
    undefined,
];

for (const url of URL_FIXTURES) {
    test(`helpVideoPlayerKind paridad: ${JSON.stringify(url)}`, () => {
        assert.equal(frontend.helpVideoPlayerKind(url), backend.helpVideoPlayerKind(url));
    });

    test(`isAllowedHelpVideoUrl paridad: ${JSON.stringify(url)}`, () => {
        assert.equal(frontend.isAllowedHelpVideoUrl(url), backend.isAllowedHelpVideoUrl(url));
    });
}

test("HELP_VIDEO_OWN_HOST paridad", () => {
    assert.equal(frontend.HELP_VIDEO_OWN_HOST, backend.HELP_VIDEO_OWN_HOST);
});

test("HELP_VIDEO_URL_ERROR_MESSAGE paridad", () => {
    assert.equal(frontend.HELP_VIDEO_URL_ERROR_MESSAGE, backend.HELP_VIDEO_URL_ERROR_MESSAGE);
});

// Behavioral assertions (not just parity) — pin down the actual contract.
test("Loom /share/ is accepted and classified as loom", () => {
    assert.equal(frontend.helpVideoPlayerKind("https://www.loom.com/share/abc123"), "loom");
});

test("Loom /watch/ (not share or embed) is rejected", () => {
    assert.equal(frontend.helpVideoPlayerKind("https://loom.com/watch/abc123"), null);
});

test("Own R2 host is classified as file", () => {
    assert.equal(frontend.helpVideoPlayerKind("https://videos.simpliaconsulting.com/help/v1.mp4"), "file");
});

test("An unrelated host (e.g. attacker-controlled) is rejected", () => {
    assert.equal(frontend.isAllowedHelpVideoUrl("https://example.com/video.mp4"), false);
});

test("toEmbeddableHelpVideoUrl rewrites Loom /share/ to /embed/", () => {
    assert.equal(
        frontend.toEmbeddableHelpVideoUrl("https://www.loom.com/share/abc123"),
        "https://www.loom.com/embed/abc123",
    );
});

test("toEmbeddableHelpVideoUrl leaves our own host untouched", () => {
    const url = "https://videos.simpliaconsulting.com/help/v1.mp4";
    assert.equal(frontend.toEmbeddableHelpVideoUrl(url), url);
});
