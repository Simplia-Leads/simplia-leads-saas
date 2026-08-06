import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const styles = read("src/index.css");
const tailwind = read("tailwind.config.ts");
const publicShell = read("src/shared/ui/public-access/PublicAccessShell.tsx");
const customerShell = read("src/components/CustomerAppShell.tsx");
const router = read("src/app/AppRouter.tsx");
const wordmark = read("src/shared/ui/brand/BrandWordmark.tsx");

test("Brand V2 define los tokens cromáticos canónicos", () => {
  for (const value of ["#f5f5f8", "#ffffff", "#071d4f", "#000b3a", "#773afb", "#8f64f4", "#dfdded", "#5f6f8c"]) {
    assert.match(styles.toLowerCase(), new RegExp(value));
  }
});

test("Brand V2 usa fuentes locales por rol tipográfico", () => {
  assert.match(styles, /@fontsource-variable\/inter/);
  assert.match(styles, /@fontsource-variable\/montserrat/);
  assert.match(styles, /@fontsource\/barlow-condensed\/700\.css/);
  assert.doesNotMatch(styles, /fonts\.googleapis\.com/);
  assert.match(tailwind, /display:\s*\["Montserrat"/);
  assert.match(tailwind, /wordmark:\s*\["Barlow Condensed"/);
});

test("los shells y el estado de carga reutilizan la marca compartida", () => {
  assert.match(wordmark, /Simplia<span className="text-\[#773AFB\]">Leads<\/span>/);
  assert.doesNotMatch(wordmark, /\$/);
  assert.match(publicShell, /BrandWordmark/);
  assert.match(customerShell, /BrandWordmark/);
  assert.match(customerShell, /BrandMonogram/);
  assert.match(router, /BrandMonogram/);
});

test("las primitivas críticas conservan objetivo táctil y foco visible", () => {
  assert.match(read("src/components/ui/buttonVariants.ts"), /min-h-11/);
  assert.match(read("src/components/ui/input.tsx"), /h-11/);
  assert.match(read("src/components/ui/select.tsx"), /h-11/);
  assert.match(read("src/components/ui/buttonVariants.ts"), /focus-visible:ring-2/);
});
