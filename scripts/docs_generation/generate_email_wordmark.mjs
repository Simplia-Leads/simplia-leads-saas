import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourcePath = path.join(repoRoot, "assets/brand/simplia_logo_transparente_1024x1024.png");
const outputPath = path.join(repoRoot, "public/brand/simplia-email-wordmark.png");
const sourceDataUrl = `data:image/png;base64,${(await readFile(sourcePath)).toString("base64")}`;

await mkdir(path.dirname(outputPath), { recursive: true });
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH
  || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const page = await browser.newPage();
  const croppedDataUrl = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();

    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = image.naturalWidth;
    sourceCanvas.height = image.naturalHeight;
    const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
    if (!sourceContext) throw new Error("No se pudo crear el canvas del logo.");
    sourceContext.drawImage(image, 0, 0);
    const pixels = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;

    let minX = sourceCanvas.width;
    let minY = sourceCanvas.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < sourceCanvas.height; y += 1) {
      for (let x = 0; x < sourceCanvas.width; x += 1) {
        const offset = (y * sourceCanvas.width + x) * 4;
        const alpha = pixels[offset + 3];
        const differsFromWhite = Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]) < 245;
        if (alpha > 0 && differsFromWhite) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    if (maxX < minX || maxY < minY) throw new Error("El logo fuente no contiene píxeles visibles.");

    const padding = 16;
    const cropX = Math.max(0, minX - padding);
    const cropY = Math.max(0, minY - padding);
    const cropWidth = Math.min(sourceCanvas.width, maxX + padding + 1) - cropX;
    const cropHeight = Math.min(sourceCanvas.height, maxY + padding + 1) - cropY;
    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = cropWidth;
    outputCanvas.height = cropHeight;
    const outputContext = outputCanvas.getContext("2d");
    if (!outputContext) throw new Error("No se pudo crear el canvas de salida.");
    outputContext.drawImage(sourceCanvas, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    return outputCanvas.toDataURL("image/png");
  }, sourceDataUrl);
  await writeFile(outputPath, Buffer.from(croppedDataUrl.split(",")[1], "base64"));
} finally {
  await browser.close();
}

console.log(`Logo Simplia para correos generado en ${outputPath}`);
