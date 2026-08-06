import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const sources = [];

const walk = (path) => {
  for (const entry of readdirSync(new URL(path, root))) {
    const next = join(path, entry).replaceAll("\\", "/");
    const stats = statSync(new URL(next, root));
    if (stats.isDirectory()) walk(next);
    else if (/\.(ts|tsx|css)$/.test(entry)) sources.push(next);
  }
};

walk("src");

test("la UI completa no conserva colores ni fuentes de Brand V1", () => {
  const legacy = /#152252|#203885|#0E1940|#6D35F2|#8B5CF6|#FBFAFF|hsl\(45,\s*93%|fonts\.googleapis\.com|DM Sans|(?:text|bg|border|ring)-(?:slate|indigo)-/i;
  for (const path of sources) {
    assert.doesNotMatch(read(path), legacy, `${path} conserva identidad visual anterior`);
  }
});

test("todos los shells principales reutilizan el wordmark compartido", () => {
  for (const path of [
    "src/shared/ui/public-access/PublicAccessShell.tsx",
    "src/components/CustomerAppShell.tsx",
    "src/features/onboarding-bre/ui/OnboardingBreRoute.tsx",
    "src/features/admin/ui/AdminPortalPage.tsx",
  ]) {
    assert.match(read(path), /BrandWordmark/, `${path} debe usar BrandWordmark`);
  }
});

test("onboarding y portal interno aplican la jerarquía Brand V2", () => {
  const onboarding = read("src/features/onboarding-bre/ui/OnboardingBreRoute.tsx");
  const admin = read("src/features/admin/ui/AdminPortalPage.tsx");
  assert.match(onboarding, /BrandPattern/);
  assert.match(onboarding, /bg-background/);
  assert.doesNotMatch(onboarding, /bg-slate-50|text-slate-/);
  assert.match(admin, /PageHeader/);
  assert.match(admin, /max-w-\[1600px\]/);
  assert.match(admin, /overflow-x-auto/);
});

test("la guía viva documenta tokens, responsive y el contrato Brand V2 de correos", () => {
  const guide = read("docs/brand/BRAND_UI_V2.md");
  for (const token of ["#F5F5F8", "#071D4F", "#773AFB", "#8F64F4", "#DFDDED", "#5F6F8C"]) {
    assert.match(guide, new RegExp(token));
  }
  assert.match(guide, /390×844/);
  assert.match(guide, /Brand UI V2/i);
  assert.match(guide, /correos Resend, facturación, Supabase Auth y n8n\/Gmail/i);
  assert.match(guide, /docs\/email\/Manual_Integral_Correos_SimpliaLeads_Brand_V2\.md/);
  assert.match(guide, /renderBrandEmail/);
});
