import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/features/onboarding-bre/model/sourceInput.ts");
const backend = jiti("../../supabase/functions/_shared/onboarding-source-input.ts");

const fixtures = [
    ["instagram", "@mi.empresa"],
    ["instagram", "mi_empresa"],
    ["instagram", "https://instagram.com/miempresa"],
    ["instagram", "instagram.com/miempresa"],
    ["instagram", "www.instagram.com"],
    ["website", "empresa.com"],
    ["facebook", "facebook.com/empresa"],
    ["instagram", ""],
];

for (const [sourceType, input] of fixtures) {
    const frontendValue = frontend.normalizeOnboardingSourceInput(sourceType, input);
    const backendValue = backend.normalizeOnboardingSourceInput(sourceType, input);
    assert.equal(frontendValue, backendValue, `paridad para ${sourceType}: ${input}`);
}

assert.equal(
    frontend.normalizeOnboardingSourceInput("instagram", "@mi.empresa"),
    "https://www.instagram.com/mi.empresa/",
);
assert.equal(
    frontend.normalizeOnboardingSourceInput("instagram", "mi_empresa"),
    "https://www.instagram.com/mi_empresa/",
);
assert.equal(
    frontend.normalizeOnboardingSourceInput("instagram", "https://instagram.com/miempresa"),
    "https://instagram.com/miempresa",
);
assert.equal(
    frontend.normalizeOnboardingSourceInput("instagram", "instagram.com/miempresa"),
    "instagram.com/miempresa",
);

console.log("ok - usuario o enlace de Instagram se normaliza igual en frontend y backend");
