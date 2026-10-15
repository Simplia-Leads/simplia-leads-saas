#!/usr/bin/env node
/**
 * Builds the two fictitious business websites (demo-businesses.mjs) and
 * publishes them on R2 so the onboarding's scraper has a real page to read
 * while recording the clips:
 *
 *   https://videos.simpliaconsulting.com/guias/demo/<slug>/index.html
 *
 * Three pages per site (inicio, servicios, contacto) linked relatively, so the
 * crawler stays inside the demo folder; schema.org JSON-LD carries the hours,
 * address and offers the normalizer looks for. No link to any other page of
 * simpliaconsulting.com: the spider follows the whole registrable domain.
 *
 * Dry run by default (writes scripts/onboarding-demo/out/ only); `--apply`
 * uploads. Same credentials as scripts/guides/upload-guide-media.mjs:
 *   node --env-file=.env.guides scripts/onboarding-demo/publish-demo-sites.mjs --apply
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { DEMO_BUSINESSES, DEMO_SITE_PREFIX, demoSiteUrl } from "./demo-businesses.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outRoot = path.join(here, "out");
const apply = process.argv.includes("--apply");

const esc = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PAGES = [
    { file: "index.html", label: "Inicio" },
    { file: "servicios.html", label: "Servicios y precios" },
    { file: "contacto.html", label: "Sedes y contacto" },
];

const jsonLd = (b) => ({
    "@context": "https://schema.org",
    "@type": b.objective === "appointments" ? "MedicalClinic" : "AccountingService",
    name: b.name,
    description: b.tagline,
    telephone: b.phone,
    email: b.email,
    paymentAccepted: b.payments,
    openingHours: b.hours,
    address: b.locations.length
        ? b.locations.map((l) => ({ "@type": "PostalAddress", streetAddress: l.address, addressCountry: "EC", name: l.name }))
        : { "@type": "PostalAddress", addressLocality: "Guayaquil", addressCountry: "EC" },
    makesOffer: b.services.map((s) => ({
        "@type": "Offer",
        name: s.name,
        description: s.description,
        price: s.price,
        category: s.category,
    })),
});

const layout = (b, page, body) => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(page.label)} · ${esc(b.name)}</title>
<meta name="description" content="${esc(b.tagline)}">
<meta property="og:title" content="${esc(b.name)}">
<meta property="og:description" content="${esc(b.tagline)}">
<script type="application/ld+json">${JSON.stringify(jsonLd(b))}</script>
<style>
  :root { --p:${b.colors.primary}; --a:${b.colors.accent}; --s:${b.colors.soft}; }
  * { box-sizing:border-box; }
  body { margin:0; font-family: Arial, Helvetica, sans-serif; color:#1f2937; background:#fff; line-height:1.55; }
  header { background:var(--p); color:#fff; padding:18px 24px; display:flex; flex-wrap:wrap; gap:16px; align-items:center; justify-content:space-between; }
  header strong { font-size:22px; }
  nav a { color:#fff; margin-left:18px; text-decoration:none; font-weight:600; }
  main { max-width:960px; margin:0 auto; padding:32px 24px 48px; }
  h1 { color:var(--p); font-size:32px; margin:0 0 8px; }
  h2 { color:var(--p); margin-top:36px; }
  .hero { background:var(--s); border-radius:16px; padding:28px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; }
  .card { border:1px solid #e5e7eb; border-radius:14px; padding:18px; }
  .price { color:var(--p); font-weight:700; }
  .tag { display:inline-block; background:var(--a); color:#111; border-radius:999px; padding:2px 10px; font-size:12px; font-weight:700; }
  footer { border-top:1px solid #e5e7eb; padding:20px 24px; font-size:13px; color:#6b7280; text-align:center; }
</style>
</head>
<body>
<header><strong>${esc(b.name)}</strong><nav>${PAGES.map((p) => `<a href="${p.file}">${esc(p.label)}</a>`).join("")}</nav></header>
<main>
${body}
</main>
<footer>${esc(b.name)} · ${esc(b.phone)} · ${esc(b.email)}<br>Sitio ficticio creado para demostraciones de SimpliaLeads.</footer>
</body>
</html>
`;

const home = (b) => `
<section class="hero">
  <h1>${esc(b.name)}</h1>
  <p><strong>${esc(b.tagline)}</strong></p>
  ${b.about.map((p) => `<p>${esc(p)}</p>`).join("\n  ")}
</section>
<h2>¿A quién atendemos?</h2>
<p>${esc(b.audience)}</p>
<h2>¿Por qué elegirnos?</h2>
<ul>${b.differentiators.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
<h2>Horario de atención</h2>
<p>${esc(b.hours)}</p>
<h2>Preguntas frecuentes</h2>
${b.faqs.map((f) => `<p><strong>${esc(f.q)}</strong><br>${esc(f.a)}</p>`).join("\n")}
<p><a href="servicios.html">Ver servicios y precios</a> · <a href="contacto.html">${b.locations.length ? "Ver sedes y contacto" : "Contacto"}</a></p>`;

const services = (b) => `
<h1>Servicios y precios</h1>
<p>Precios vigentes, IVA incluido cuando aplica.</p>
<div class="grid">
${b.services.map((s) => `  <article class="card">
    <span class="tag">${esc(s.category)}</span>
    <h3>${esc(s.name)}</h3>
    <p>${esc(s.description)}</p>
    <p class="price">${esc(s.price)}</p>
    <p>Duración: ${esc(s.duration)}</p>
  </article>`).join("\n")}
</div>
<h2>Formas de pago</h2>
<p>${esc(b.payments)}</p>
<h2>Políticas</h2>
<ul>${b.policies.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`;

const contact = (b) => `
<h1>${b.locations.length ? "Sedes y contacto" : "Contacto"}</h1>
${b.locations.length
        ? `<div class="grid">${b.locations.map((l) => `
  <article class="card">
    <h3>${esc(l.name)}</h3>
    <p>${esc(l.address)}</p>
    <p>Referencia: ${esc(l.reference)}</p>
    <p>Horario: ${esc(l.hours)}</p>
  </article>`).join("")}
</div>`
        : `<p>No tenemos oficina física: atendemos por videollamada a todo el Ecuador. Nuestro equipo trabaja desde Guayaquil.</p>`}
<h2>Escríbanos</h2>
<p>Teléfono: ${esc(b.phone)}<br>WhatsApp: ${esc(b.whatsapp)}<br>Correo: ${esc(b.email)}</p>
<p>Horario: ${esc(b.hours)}</p>`;

const build = () => {
    const files = [];
    for (const b of DEMO_BUSINESSES) {
        const dir = path.join(outRoot, DEMO_SITE_PREFIX, b.slug);
        fs.mkdirSync(dir, { recursive: true });
        const bodies = { "index.html": home(b), "servicios.html": services(b), "contacto.html": contact(b) };
        for (const page of PAGES) {
            const html = layout(b, page, bodies[page.file]);
            fs.writeFileSync(path.join(dir, page.file), html);
            files.push({ key: `${DEMO_SITE_PREFIX}/${b.slug}/${page.file}`, body: html });
        }
        console.log(`${b.name}: ${demoSiteUrl(b)}`);
    }
    return files;
};

const main = async () => {
    const files = build();
    console.log(`${files.length} pages written to ${path.relative(process.cwd(), outRoot)}`);
    if (!apply) {
        console.log("Dry run. Re-run with --apply to upload.");
        return;
    }
    const { CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET = "simplialeads-help-videos" } = process.env;
    if (!CLOUDFLARE_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
        throw new Error("Missing CLOUDFLARE_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY.");
    }
    const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
    for (const file of files) {
        await s3.send(new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key: file.key,
            Body: file.body,
            ContentType: "text/html; charset=utf-8",
            // Not versioned (a typo fix should show up), so a short cache.
            CacheControl: "public, max-age=300",
        }));
        console.log(`uploaded ${file.key}`);
    }
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
