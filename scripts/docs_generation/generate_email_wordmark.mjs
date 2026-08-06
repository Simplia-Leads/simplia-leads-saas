import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fontPath = path.join(repoRoot, "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2");
const outputPath = path.join(repoRoot, "public/brand/simplialeads-email-wordmark.png");
const fontBase64 = (await readFile(fontPath)).toString("base64");

await mkdir(path.dirname(outputPath), { recursive: true });
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH
  || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 120 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:'Barlow Condensed';font-style:normal;font-weight:800;src:url(data:font/woff2;base64,${fontBase64}) format('woff2')}
    html,body{margin:0;background:transparent}#wordmark{display:inline-flex;align-items:center;height:76px;padding:0 2px;font-family:'Barlow Condensed',Arial Narrow,Arial,sans-serif;font-size:52px;line-height:1;font-weight:800;letter-spacing:-1.25px;text-transform:uppercase;white-space:nowrap}.simplia{color:#071D4F}.leads{color:#773AFB}
  </style></head><body><div id="wordmark" role="img" aria-label="SimpliaLeads"><span class="simplia">Simplia</span><span class="leads">Leads</span></div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#wordmark").screenshot({ path: outputPath, omitBackground: true });
} finally {
  await browser.close();
}

console.log(`Wordmark Brand V2 generado en ${outputPath}`);
