/**
 * In-app integration guides (src/shared/integration-guides/).
 *
 * Guards the things that fail silently in the browser: a step whose media
 * is missing from the R2 manifest renders as an empty box, a raw Loom link
 * re-introduced next to the censored guides undoes all the censoring (README
 * v15 of docs/onboarding-cliente/guias-simples-integraciones), and the
 * superseded uncensored captures must never be referenced again (README v18).
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { INTEGRATION_GUIDE_IDS } = jiti("../../src/shared/integration-guides/types.ts");
const { GUIDE_MEDIA_MANIFEST } = jiti("../../src/shared/integration-guides/mediaManifest.ts");
const { resolveGuideMedia, GUIDE_MEDIA_HOST } = jiti("../../src/shared/integration-guides/media.ts");
const { buildGuideSlides } = jiti("../../src/shared/integration-guides/slides.ts");
const { guideIdForChannel } = jiti("../../src/shared/integration-guides/channelGuides.ts");

const root = new URL("../../", import.meta.url);
const guides = INTEGRATION_GUIDE_IDS.map((id) => jiti(`../../src/shared/integration-guides/data/${id}.ts`).default);

assert.equal(guides.length, 10, "there are exactly 10 approved guides");

const mediaRefs = (guide) => [
    guide.cover, guide.howItWorksArt, guide.benefitsArt, guide.requirementsArt, guide.faqArt,
    ...guide.steps.map((step) => step.media),
    guide.video ? { src: guide.video.src, alt: "video" } : null,
].filter(Boolean);

for (const guide of guides) {
    assert.ok(guide.title && guide.lede, `${guide.id}: has title and lede`);
    assert.ok(guide.steps.length > 0, `${guide.id}: has steps`);
    assert.ok(guide.video, `${guide.id}: has the full video`);
    for (const ref of mediaRefs(guide)) {
        const resolved = resolveGuideMedia(GUIDE_MEDIA_MANIFEST, ref);
        assert.ok(resolved, `${guide.id}: media "${ref.src}" is in the manifest`);
        const urls = resolved.kind === "clip" ? [...resolved.sources.map((s) => s.src), resolved.poster] : [resolved.src];
        for (const url of urls) assert.ok(url.startsWith(`${GUIDE_MEDIA_HOST}/guias/`), `${guide.id}: ${url} served from R2 guias/ prefix`);
    }
    for (const step of guide.steps) {
        if (step.media) assert.notEqual(resolveGuideMedia(GUIDE_MEDIA_MANIFEST, step.media).kind, "video", `${guide.id}: a step never embeds a full video`);
    }
    const slides = buildGuideSlides(guide);
    assert.equal(slides[0].kind, "intro", `${guide.id}: starts with the overview`);
    assert.equal(slides.filter((s) => s.kind === "step").length, guide.steps.length, `${guide.id}: one slide per step`);
}

// Superseded captures with real portfolio names / personal photos (README v18).
const FORBIDDEN_MEDIA = ["meta-ad-accounts.png", "facebook-login.png", "tiktok-login.png"];
const allSrcs = guides.flatMap(mediaRefs).map((ref) => ref.src);
for (const name of FORBIDDEN_MEDIA) {
    assert.ok(!allSrcs.includes(name), `${name} must never be shown in the app`);
    assert.ok(!GUIDE_MEDIA_MANIFEST.items[name], `${name} must never be uploaded`);
}

// Channel -> guide mapping: the website widget has no guide on purpose.
assert.equal(guideIdForChannel("whatsapp"), "whatsapp");
assert.equal(guideIdForChannel("tiktok"), "tiktok");
assert.equal(guideIdForChannel("web_widget"), null);

// No raw Loom recording next to the censored guides. The OpenAI key card used
// to be exempt because no censored guide existed for it; one does now, so the
// exemption is gone and a raw link there would fail this test again.
const LOOM_ALLOWED = new Set(["src/domain/support/helpVideoUrl.ts"]);
const walk = (dir, out = []) => {
    for (const entry of readdirSync(new URL(dir, root))) {
        const next = join(dir, entry).replaceAll("\\", "/");
        if (statSync(new URL(next, root)).isDirectory()) walk(next, out);
        else if (/\.(ts|tsx)$/.test(entry)) out.push(next);
    }
    return out;
};
for (const file of walk("src")) {
    if (LOOM_ALLOWED.has(file)) continue;
    assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /loom\.com\/share/, `${file} links a raw Loom recording`);
}

console.log(`integrationGuidesContent: ${guides.length} guides, ${allSrcs.length} media references OK`);
