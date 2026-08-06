import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const layout = read("src/components/DashboardLayout.tsx");

const files = ["src/components/DashboardLayout.tsx"];
for (const folder of [
  "src/features/dashboard",
  "src/features/followup",
  "src/features/scoring",
  "src/features/reporting",
  "src/features/conversations",
  "src/features/import",
  "src/features/meta-ads",
  "src/features/manual-sale",
  "src/shared/ui/dashboard",
  "src/shared/ui/conversation",
]) {
  const walk = (path) => {
    for (const entry of readdirSync(new URL(path, root))) {
      const next = join(path, entry).replaceAll("\\", "/");
      const stats = statSync(new URL(next, root));
      if (stats.isDirectory()) walk(next);
      else if (/\.(ts|tsx)$/.test(entry)) files.push(next);
    }
  };
  walk(folder);
}

test("el centro operativo conserva las nueve vistas y presenta contexto dinámico", () => {
  for (const id of ["overview", "funnel", "operational", "followup", "performance", "trends", "scoring", "chats", "reporting"]) {
    assert.match(layout, new RegExp(`id: '${id}'`));
  }
  assert.match(layout, /PageHeader/);
  assert.match(layout, /title=\{activeMeta\.label\}/);
  assert.match(layout, /description=\{activeMeta\.description\}/);
});

test("la navegación densa y el heatmap declaran contención horizontal", () => {
  assert.match(layout, /overflow-x-auto/);
  assert.match(read("src/features/dashboard/components/OperationalEfficiency.tsx"), /overflow-x-auto[\s\S]*min-w-\[900px\]/);
});

test("las vistas operativas eliminan la paleta de marca y series anterior", () => {
  const legacy = /#152252|#203885|#243d90|#8b5cf6|#6366f1|#7c3aed|#db2777|#64748b|#475569|#334155/i;
  for (const path of files) {
    assert.doesNotMatch(read(path), legacy, `${path} conserva un color anterior no semántico`);
  }
});

test("la paleta comparativa de tendencias usa navy, azul, violeta y lavanda", () => {
  const trends = read("src/features/dashboard/components/TrendLayer.tsx");
  for (const color of ["#071D4F", "#1D4ED8", "#773AFB", "#8F64F4", "#A78BFA", "#C4B5FD"]) {
    assert.match(trends, new RegExp(color));
  }
});

test("KPIs y secciones compartidas usan superficies Brand V2", () => {
  assert.match(read("src/shared/ui/dashboard/KPICard.tsx"), /rounded-2xl/);
  assert.match(read("src/shared/ui/dashboard/SectionCard.tsx"), /rounded-2xl/);
  assert.match(read("src/shared/ui/dashboard/SectionCard.tsx"), /shadow-card/);
});
