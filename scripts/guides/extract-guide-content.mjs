#!/usr/bin/env node
/**
 * Extracts the 9 approved integration guides (docs/onboarding-cliente/
 * guias-simples-integraciones/GUIA_*.html) into typed JSON the app renders
 * natively (src/shared/integration-guides/data/<id>.ts — typed against
 * ../types, so typecheck rejects a broken extraction).
 *
 * Why a DOM extraction instead of re-typing the copy: those decks were
 * reviewed slide by slide (censorship, wording, real links — see that
 * folder's README v1-v19). Reading them through a real browser keeps the
 * app's text identical to what was approved; any deliberate change lives in
 * CONTENT_FIXES below, where it is reviewable in one place.
 *
 * Inline formatting is reduced to a tiny, safe subset the app renders
 * without dangerouslySetInnerHTML: **bold**, `code` and [text](url).
 *
 * Usage: node scripts/guides/extract-guide-content.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const guidesDir = path.join(repo, "docs/onboarding-cliente/guias-simples-integraciones");
const outDir = path.join(repo, "src/shared/integration-guides/data");

export const GUIDE_FILES = {
  whatsapp: "GUIA_WHATSAPP.html",
  telegram: "GUIA_TELEGRAM.html",
  facebook: "GUIA_FACEBOOK.html",
  instagram: "GUIA_INSTAGRAM.html",
  tiktok: "GUIA_TIKTOK.html",
  gmail: "GUIA_GMAIL.html",
  outlook: "GUIA_OUTLOOK.html",
  "whatsapp-nombre-foto": "GUIA_WHATSAPP_NOMBRE_FOTO.html",
  "meta-ads": "GUIA_META_ADS.html",
  "meta-crear-app": "GUIA_META_CREAR_APP.html",
  "meta-crear-token": "GUIA_META_CREAR_TOKEN.html",
  "meta-cuenta-publicitaria": "GUIA_META_CUENTA_PUBLICITARIA.html",
  "meta-ads-manager": "GUIA_META_ADS_MANAGER.html",
  "meta-capi": "GUIA_META_CAPI.html",
  "meta-asociar-dataset": "GUIA_META_ASOCIAR_DATASET.html",
  "meta-whatsapp-anuncio": "GUIA_META_WHATSAPP_ANUNCIO.html",
  "openai-key": "GUIA_OPENAI_KEY.html",
};

/**
 * Guides whose captures are not produced yet: they ship with written steps and their videoguides,
 * and no per-step clip. Listed on purpose so adding a guide without captures is a decision, not an
 * accident — a deck that silently lost its `.gif-step` slides would also pass.
 */
const GUIDES_WITHOUT_CAPTURES = new Set([
  "meta-ads-manager",
  "meta-crear-app",
  "meta-crear-token",
  "meta-cuenta-publicitaria",
  "meta-capi",
  "meta-asociar-dataset",
  "whatsapp-nombre-foto",
]);

/**
 * Guides that ship with images and written steps but no videoguide: the owner asked for it on
 * purpose (2026-12-14), because their steps are screenshots of Meta that were censored by hand.
 */
const GUIDES_WITHOUT_VIDEO = new Set(["meta-whatsapp-anuncio"]);

/**
 * Content drift between the approved decks and today's product.
 * Each entry: [guideId, exact text found, replacement, reason]. The script
 * fails if a fix stops matching, so a re-edited deck never silently loses it.
 */
const CONTENT_FIXES = [
  [
    "whatsapp",
    "Es el único canal de redes sociales que conectas tú mismo, en minutos, sin esperar a nadie.",
    "Lo conectas tú mismo, en minutos, sin esperar a nadie.",
    "Since 2026-10-07 all six channels are self-service (CANALES_DE_CHATWOOT.md v4.0).",
  ],
  [
    "whatsapp",
    "Es el único canal de redes sociales que conectas tú mismo, sin esperar a que Simplia lo haga por ti.",
    "Lo conectas tú mismo, sin esperar a que Simplia lo haga por ti.",
    "Same drift, benefits slide.",
  ],
];

/**
 * Covers that must not be published. `meta-ad-accounts.png` shows the real
 * portfolio name and a personal profile photo — the same reason README v18
 * replaced it in the social-channel decks. The cover becomes the first step's
 * censored clip (the app shows its poster frame).
 */
const COVER_FROM_FIRST_STEP = new Set(["meta-ads"]);

const extractInPage = () => {
  const inline = (node) => {
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.textContent;
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      if (tag === "svg") continue;
      if (tag === "br") { out += "\n"; continue; }
      const text = inline(child);
      if (tag === "strong" || tag === "b") out += text.trim() ? `**${text.trim()}**` : text;
      else if (tag === "code") out += `\`${text}\``;
      else if (tag === "a") out += `[${text.replace(/\s+/g, " ").trim()}](${child.getAttribute("href")})`;
      else out += text;
    }
    return out;
  };
  const clean = (value) => value.replace(/[ \t\r\n]+/g, " ").trim();
  const rich = (el) => (el ? clean(inline(el)) : "");
  const img = (el) => (el ? { src: el.getAttribute("src"), alt: el.getAttribute("alt") || "" } : null);

  const guide = {
    title: "", kicker: "", lede: "", pills: [], cover: null,
    flow: [], story: null, howItWorksArt: null,
    benefitsTitle: "", benefits: [], benefitsArt: null,
    requirementsTitle: "", requirements: [], dataChips: [], requirementWarnings: [], requirementsArt: null,
    steps: [], textSteps: null,
    videos: [], faq: [], faqArt: null, closing: "",
  };

  for (const slide of document.querySelectorAll("section.slide")) {
    const title = slide.dataset.title || "";
    const art = slide.querySelector(".slide-split:not(.gif-step) .slide-split-art img");
    if (title === "Portada") {
      guide.title = clean(slide.querySelector("h1")?.textContent || "");
      guide.kicker = clean(slide.querySelector(".kicker")?.textContent || "");
      guide.lede = rich(slide.querySelector(".lede"));
      guide.pills = [...slide.querySelectorAll(".pill")].map((p) => clean(p.textContent));
      guide.cover = img(slide.querySelector(".cover-shot img"));
    } else if (title === "Cómo funciona") {
      guide.flow = [...slide.querySelectorAll(".flow-label")].map((l) => clean(l.textContent));
      const story = slide.querySelector(".story");
      if (story) {
        // The full sentence is kept as written: the name is not always its
        // first word ("Cuando Carlos confirma…"); the app bolds it in place.
        guide.story = { who: clean(story.querySelector(".who")?.textContent || ""), text: rich(story.querySelector("p")) };
      }
      guide.howItWorksArt = img(art);
    } else if (title === "Beneficios") {
      guide.benefitsTitle = clean(slide.querySelector("h2")?.textContent || "");
      guide.benefits = [...slide.querySelectorAll(".benefit p")].map(rich);
      guide.benefitsArt = img(art);
    } else if (title === "Requisitos") {
      guide.requirementsTitle = clean(slide.querySelector("h2")?.textContent || "");
      guide.requirements = [...slide.querySelectorAll(".check-item")].map((item) => ({
        text: [...item.querySelectorAll("p")].map(rich).join("\n\n"),
        links: [...item.querySelectorAll("a.link-chip")].map((a) => ({ label: clean(a.textContent), href: a.getAttribute("href") })),
      }));
      guide.dataChips = [...slide.querySelectorAll(".data-chip")].map((c) => ({
        label: clean(c.querySelector("span")?.textContent || ""),
        value: clean(c.querySelector("strong")?.textContent || ""),
      }));
      guide.requirementWarnings = [...slide.querySelectorAll(".warn")].map(rich);
      guide.requirementsArt = img(art);
    } else if (slide.querySelector(".gif-step")) {
      const block = slide.querySelector(".slide-split-text");
      const paragraphs = [...block.querySelectorAll("p")];
      guide.steps.push({
        title: clean(block.querySelector("h2")?.textContent || ""),
        body: paragraphs.filter((p) => !p.classList.contains("note")).map(rich),
        notes: paragraphs.filter((p) => p.classList.contains("note")).map(rich),
        media: img(slide.querySelector(".gif-step .slide-split-art img")),
      });
    } else if (title === "Pasos" && slide.querySelector(".steps")) {
      guide.textSteps = {
        title: clean(slide.querySelector("h2")?.textContent || ""),
        items: [...slide.querySelectorAll(".step")].map((s) => [...s.querySelectorAll("p")].map(rich).join("\n\n")),
      };
    } else if (title === "Video completo" || title.startsWith("Video")) {
      // Varias videoguías por guía: una por diapositiva cuyo título empiece por "Video". Un video
      // alojado fuera (Loom) se marca con `data-loom`, que guarda la URL canónica `/share/`; el
      // `src` del iframe es la forma `/embed/`, que es solo cómo se reproduce.
      const hosted = slide.querySelector("[data-loom]");
      const file = slide.querySelector("video[src]");
      const src = hosted ? hosted.getAttribute("data-loom") : file?.getAttribute("src");
      if (src) {
        guide.videos.push({
          src,
          title: clean(slide.querySelector("h2")?.textContent || ""),
          description: [...slide.querySelectorAll(".block p")].map(rich).join("\n\n"),
        });
      }
    }
    if (slide.querySelector(".faq-item")) {
      guide.faq = [...slide.querySelectorAll(".faq-item")].map((f) => ({
        q: clean(f.querySelector(".faq-q").textContent),
        a: rich(f.querySelector(".faq-a")),
      }));
      guide.faqArt = img(art);
    }
    const closing = slide.querySelector(".closing p");
    if (closing) guide.closing = rich(closing);
  }
  return guide;
};

const applyFixes = (id, guide) => {
  let json = JSON.stringify(guide);
  for (const [guideId, from, to] of CONTENT_FIXES) {
    if (guideId !== id) continue;
    const needle = JSON.stringify(from).slice(1, -1);
    if (!json.includes(needle)) throw new Error(`[${id}] content fix no longer matches: "${from}"`);
    json = json.split(needle).join(JSON.stringify(to).slice(1, -1));
  }
  return JSON.parse(json);
};

const stripAssetPrefix = (value) => {
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      // Una URL completa (un Loom) se deja intacta: solo se recorta la carpeta local del deck.
      if (key === "src" && typeof value[key] === "string") value[key] = value[key].replace(/^assets\//, "");
      else stripAssetPrefix(value[key]);
    }
  }
  return value;
};

const main = async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [id, file] of Object.entries(GUIDE_FILES)) {
      await page.goto(pathToFileURL(path.join(guidesDir, file)).href, { waitUntil: "domcontentloaded" });
      const raw = await page.evaluate(extractInPage);
      const guide = stripAssetPrefix(applyFixes(id, { id, ...raw }));
      if (COVER_FROM_FIRST_STEP.has(id)) guide.cover = { ...guide.steps[0].media };
      const hasInstructions = GUIDES_WITHOUT_CAPTURES.has(id)
        ? Boolean(guide.textSteps?.items.length)
        : guide.steps.length > 0;
      if (!guide.title || !hasInstructions || (guide.videos.length === 0 && !GUIDES_WITHOUT_VIDEO.has(id))) {
        throw new Error(`[${id}] incomplete extraction`);
      }
      const module = [
        "// Generated by scripts/guides/extract-guide-content.mjs from",
        `// docs/onboarding-cliente/guias-simples-integraciones/${file} — do not edit by hand.`,
        'import type { IntegrationGuide } from "../types";',
        "",
        `const guide: IntegrationGuide = ${JSON.stringify(guide, null, 4)};`,
        "",
        "export default guide;",
        "",
      ].join("\n");
      fs.writeFileSync(path.join(outDir, `${id}.ts`), module);
      console.log(`${id}: ${guide.steps.length} steps, ${guide.faq.length} faq, ${guide.videos.length} video(s)`);
    }
  } finally {
    await browser.close();
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
