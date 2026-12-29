import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const uiFiles = [];
for (const folder of [
  "src/features/settings",
  "src/features/sales-assistant",
  "src/features/integrations",
  "src/features/campaigns",
  "src/features/help-center",
  "src/features/billing",
  "src/features/provider-status",
  // Las piezas compartidas de Ajustes por módulos y del editor de plantillas (2026-12-28).
  "src/shared/ui/navigation",
  "src/shared/ui/forms",
]) {
  const walk = (path) => {
    for (const entry of readdirSync(new URL(path, root))) {
      const next = join(path, entry).replaceAll("\\", "/");
      const stats = statSync(new URL(next, root));
      if (stats.isDirectory()) walk(next);
      else if (/\.(ts|tsx)$/.test(entry)) uiFiles.push(next);
    }
  };
  walk(folder);
}

test("los módulos del cliente eliminan la identidad navy antigua", () => {
  for (const path of uiFiles) {
    const source = read(path);
    assert.doesNotMatch(source, /#152252|#203885|#0E1940/i, `${path} conserva un color Brand V1`);
  }
});

test("las rutas principales del cliente comparten PageHeader", () => {
  for (const path of [
    "src/features/settings/ui/SettingsPage.tsx",
    "src/features/sales-assistant/ui/SalesAssistantPage.tsx",
    "src/features/integrations/ui/IntegrationsPage.tsx",
    "src/features/campaigns/ui/CampaignsPage.tsx",
    "src/features/help-center/ui/HelpCenterPage.tsx",
    "src/pages/FacturacionPage.tsx",
    "src/pages/Team.tsx",
  ]) {
    assert.match(read(path), /PageHeader/, `${path} debe usar PageHeader`);
  }
});

test("los bloqueos de acceso usan wordmark y decoración Brand V2", () => {
  for (const path of [
    "src/pages/TeamAccessBlocked.tsx",
    "src/pages/SubscriptionSuspended.tsx",
    "src/pages/TrialPaymentRequired.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /BrandWordmark/, `${path} debe mostrar la marca compartida`);
    assert.match(source, /BrandPattern/, `${path} debe usar decoración compartida`);
    assert.doesNotMatch(source, /hsl\(45,\s*93%/, `${path} no debe conservar el amarillo de marca`);
  }
});

test("los módulos de Ajustes usan la marca V2 y caben en móvil", () => {
  const modules = read("src/shared/ui/navigation/SectionModules.tsx");
  assert.match(modules, /text-\[#071D4F\]/, "el título de la sección en navy V2");
  assert.match(modules, /bg-\[#773AFB\]/, "el número de pendientes en violeta V2");
  assert.match(modules, /flex-wrap/, "las pestañas bajan de línea en vez de cortarse");
  assert.match(modules, /min-h-11/, "pestañas de al menos 44 px de alto en móvil");
});

test("tabs principales se adaptan a móvil sin anchos rígidos", () => {
  assert.match(read("src/features/sales-assistant/ui/SalesAssistantPage.tsx"), /grid-cols-1[\s\S]*sm:grid-cols-2/);
  assert.match(read("src/features/campaigns/ui/CampaignsPage.tsx"), /grid-cols-1[\s\S]*sm:grid-cols-2/);
  assert.match(read("src/features/settings/ui/SettingsPage.tsx"), /overflow-x-auto/);
});
