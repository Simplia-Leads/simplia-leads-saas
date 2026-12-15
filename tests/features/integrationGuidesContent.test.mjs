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
import path, { join } from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
// media.ts reaches the Help Centre's video allow-list through the "@/" alias.
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { INTEGRATION_GUIDE_IDS } = jiti("../../src/shared/integration-guides/types.ts");
const { GUIDE_MEDIA_MANIFEST } = jiti("../../src/shared/integration-guides/mediaManifest.ts");
const { resolveGuideMedia, resolveGuideVideo, GUIDE_MEDIA_HOST, LOCAL_GUIDE_IMAGE_PREFIX, LOCAL_GUIDE_IMAGES } = jiti("../../src/shared/integration-guides/media.ts");
const { buildGuideSlides } = jiti("../../src/shared/integration-guides/slides.ts");
const { guideIdForChannel } = jiti("../../src/shared/integration-guides/channelGuides.ts");

const root = new URL("../../", import.meta.url);
const guides = INTEGRATION_GUIDE_IDS.map((id) => jiti(`../../src/shared/integration-guides/data/${id}.ts`).default);

assert.equal(guides.length, 17, "there are exactly 17 approved guides");

/**
 * Guides whose captures are not produced yet carry written steps instead of
 * per-step clips. Mirrors GUIDES_WITHOUT_CAPTURES in the generator: a deck that
 * silently lost its `.gif-step` slides must still fail here.
 */
const WITHOUT_CAPTURES = new Set([
    "meta-ads-manager",
    "meta-crear-app",
    "meta-crear-token",
    "meta-cuenta-publicitaria",
    "meta-capi",
    "meta-asociar-dataset",
    "whatsapp-nombre-foto",
]);

/** Guides made of censored screenshots and no video, on purpose (mirrors the generator). */
const WITHOUT_VIDEO = new Set(["meta-whatsapp-anuncio"]);

const mediaRefs = (guide) => [
    guide.cover, guide.howItWorksArt, guide.benefitsArt, guide.requirementsArt, guide.faqArt,
    ...guide.steps.map((step) => step.media),
].filter(Boolean);

for (const guide of guides) {
    assert.ok(guide.title && guide.lede, `${guide.id}: has title and lede`);
    if (WITHOUT_CAPTURES.has(guide.id)) {
        assert.equal(guide.steps.length, 0, `${guide.id}: has no captures yet`);
        assert.ok(guide.textSteps?.items.length, `${guide.id}: has written steps instead`);
    } else {
        assert.ok(guide.steps.length > 0, `${guide.id}: has steps`);
    }
    if (!WITHOUT_VIDEO.has(guide.id)) assert.ok(guide.videos.length > 0, `${guide.id}: has at least one videoguide`);
    for (const video of guide.videos) {
        assert.ok(video.title && video.description, `${guide.id}: every video is labelled`);
        const resolved = resolveGuideVideo(GUIDE_MEDIA_MANIFEST, video);
        assert.ok(resolved, `${guide.id}: video "${video.src}" resolves (allowed host or manifest entry)`);
        if (resolved.kind === "embed") assert.match(resolved.src, /^https:\/\//, `${guide.id}: an embedded video is served over https`);
        else assert.ok(resolved.src.startsWith(`${GUIDE_MEDIA_HOST}/guias/`), `${guide.id}: ${resolved.src} served from R2 guias/ prefix`);
    }
    for (const ref of mediaRefs(guide)) {
        const resolved = resolveGuideMedia(GUIDE_MEDIA_MANIFEST, ref);
        assert.ok(resolved, `${guide.id}: media "${ref.src}" is in the manifest`);
        if (ref.src.startsWith(LOCAL_GUIDE_IMAGE_PREFIX)) {
            // Captura censurada servida desde el propio sitio: el archivo tiene que existir.
            assert.equal(resolved.kind, "image", `${guide.id}: ${ref.src} is a still image`);
            assert.ok(statSync(new URL(`public${ref.src}`, root)).isFile(), `${guide.id}: ${ref.src} exists in public/`);
            continue;
        }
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

// Toda captura local declarada tiene su archivo, y nada más vive en public/guias-imagenes/ sin declarar.
const declared = Object.keys(LOCAL_GUIDE_IMAGES);
for (const src of declared) assert.ok(statSync(new URL(`public${src}`, root)).isFile(), `${src} is declared and exists`);
const onDisk = readdirSync(new URL("public/guias-imagenes/", root)).map((f) => `${LOCAL_GUIDE_IMAGE_PREFIX}${f}`);
assert.deepEqual([...onDisk].sort(), [...declared].sort(), "public/guias-imagenes/ only holds declared captures");

// Channel -> guide mapping: the website widget has no guide on purpose.
assert.equal(guideIdForChannel("whatsapp"), "whatsapp");
assert.equal(guideIdForChannel("tiktok"), "tiktok");
assert.equal(guideIdForChannel("web_widget"), null);

// No raw Loom recording pasted into a component. The guide data files are the
// one place where a Loom URL is legitimate, and every URL in them was already
// checked above with resolveGuideVideo (which runs isAllowedHelpVideoUrl), so a
// link that does not pass the allow-list still fails this test.
const LOOM_ALLOWED = (file) =>
    file === "src/domain/support/helpVideoUrl.ts" || file.startsWith("src/shared/integration-guides/data/");
const walk = (dir, out = []) => {
    for (const entry of readdirSync(new URL(dir, root))) {
        const next = join(dir, entry).replaceAll("\\", "/");
        if (statSync(new URL(next, root)).isDirectory()) walk(next, out);
        else if (/\.(ts|tsx)$/.test(entry)) out.push(next);
    }
    return out;
};
for (const file of walk("src")) {
    if (LOOM_ALLOWED(file)) continue;
    assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /loom\.com\/share/, `${file} links a raw Loom recording`);
}

// El host del Supabase se pone al pintar ({{SUPABASE_HOST}}): un build de pruebas no puede llevar el de producción.
for (const file of walk("src/shared/integration-guides")) {
    assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /imfgvtcqisknzuyzhsur/, `${file} lleva el host de produccion; usa {{SUPABASE_HOST}}`);
}
assert.match(readFileSync(new URL("src/shared/ui/integration-guide/GuideRichText.tsx", root), "utf8"), /\{\{SUPABASE_HOST\}\}/, "GuideRichText debe sustituir {{SUPABASE_HOST}}");

console.log(`integrationGuidesContent: ${guides.length} guides, ${allSrcs.length} media references OK`);
