/**
 * Los permisos que Simplia Leads le pide al token de Meta: 1, 3 y 6 según hasta dónde quiera
 * llegar el negocio, iguales en el navegador y en el validador del servidor.
 *
 * Por qué existe: hasta el 2026-12-14 la lista estaba escrita a mano en cuatro sitios y ninguno
 * coincidía. Lo grave no era el desorden: era que ninguna guía mencionaba `business_management`,
 * que el validador SÍ exige. El negocio marcaba exactamente lo que decía su guía y el guardado le
 * fallaba, sin manera de adivinar qué faltaba.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/meta/metaPermissions.ts");
const backend = jiti("../../supabase/functions/_shared/meta-token-check.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

test("los tres paquetes son idénticos en el navegador y en el servidor", () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(frontend.META_PERMISSION_PACKAGES)),
        JSON.parse(JSON.stringify(backend.META_PERMISSION_PACKAGES)),
    );
});

test("son 1, 3 y 6 permisos", () => {
    const [ads, capi, full] = frontend.META_PERMISSION_PACKAGES;
    assert.equal(ads.scopes.length, 1);
    assert.equal(capi.scopes.length, 3);
    // El paquete completo: 5 obligatorios + 1 recomendado = los 6 de la guía.
    assert.equal(full.scopes.length, 5);
    assert.equal(full.scopes.length + full.recommended.length, 6);
});

test("cada paquete contiene los permisos del anterior", () => {
    const [ads, capi, full] = frontend.META_PERMISSION_PACKAGES;
    for (const scope of ads.scopes) assert.ok(capi.scopes.includes(scope), scope);
    for (const scope of capi.scopes) assert.ok(full.scopes.includes(scope), scope);
});

test("business_management está en los paquetes que lo necesitan", () => {
    // El fallo real de 2026: la guía no lo pedía y el validador sí.
    assert.ok(frontend.metaPermissionPackage("capi").scopes.includes("business_management"));
    assert.ok(frontend.metaPermissionPackage("full").scopes.includes("business_management"));
    assert.equal(frontend.metaPermissionPackage("ads").scopes.includes("business_management"), false);
});

test("whatsapp_business_messaging es recomendado, nunca obligatorio", () => {
    const full = frontend.metaPermissionPackage("full");
    assert.deepEqual(full.recommended, ["whatsapp_business_messaging"]);
    assert.equal(full.scopes.includes("whatsapp_business_messaging"), false);
    assert.equal(backend.RECOMMENDED_WHATSAPP_SCOPE, "whatsapp_business_messaging");
});

test("ningún paquete pide los permisos que no usamos", () => {
    for (const entry of frontend.META_PERMISSION_PACKAGES) {
        for (const unneeded of frontend.META_UNNEEDED_SCOPES) {
            assert.equal(entry.scopes.includes(unneeded), false, `${entry.key} pide ${unneeded}`);
            assert.equal(entry.recommended.includes(unneeded), false, `${entry.key} recomienda ${unneeded}`);
        }
    }
});

test("cada paquete dice qué activos hay que asignarle al usuario del sistema", () => {
    for (const entry of frontend.META_PERMISSION_PACKAGES) {
        assert.ok(entry.assets.length > 0, entry.key);
        assert.ok(entry.title.trim().length > 0, entry.key);
    }
    // Solo el paquete completo necesita la cuenta de WhatsApp.
    const mentionsWhatsapp = (entry) => entry.assets.some((asset) => /whatsapp/i.test(asset));
    assert.equal(mentionsWhatsapp(frontend.metaPermissionPackage("ads")), false);
    assert.equal(mentionsWhatsapp(frontend.metaPermissionPackage("capi")), false);
    assert.ok(mentionsWhatsapp(frontend.metaPermissionPackage("full")));
});

test("el validador avisa, sin bloquear, cuando falta el permiso recomendado", () => {
    const evaluation = backend.evaluateMetaToken({
        facts: {
            scopes: [
                "ads_read",
                "ads_management",
                "business_management",
                "whatsapp_business_management",
                "whatsapp_business_manage_events",
            ],
            tokenValid: true,
            tokenError: "",
            expiresAt: 0,
            scopeTargets: {},
            datasetReadable: true,
            wabaReadable: true,
        },
        datasetId: "1284299760404128",
        wabaId: "1373881631540826",
    });
    assert.equal(evaluation.ok, true, "falta un recomendado: avisa, no bloquea");
    assert.ok((evaluation.notices || []).some((notice) => /whatsapp_business_messaging/.test(notice)));
});
