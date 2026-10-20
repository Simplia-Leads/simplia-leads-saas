import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AUTH_EMAIL_TEMPLATES as SOURCE } from "../../supabase/templates/email/auth-email-templates.mjs";

// El hook de Auth (Deno) no puede importar el .mjs con garantías: el
// empaquetador de `supabase functions deploy` resuelve rutas fuera de
// supabase/functions/ de forma no documentada, y esto es el correo de
// registro. Por eso hay un espejo TypeScript generado, y esta prueba falla si
// alguien edita uno de los dos a mano sin regenerar el otro.
const MIRROR_PATH = "supabase/functions/_shared/auth-email-content.ts";
const mirrorSource = readFileSync(new URL(`../../${MIRROR_PATH}`, import.meta.url), "utf8");

const readMirror = () => {
    const match = mirrorSource.match(/AUTH_EMAIL_TEMPLATES: AuthEmailTemplateContent\[\] = (\[[\s\S]*?\n\]);/);
    assert.ok(match, `No se pudo extraer el arreglo de ${MIRROR_PATH}`);
    return JSON.parse(match[1]);
};

test("el espejo Deno de las plantillas de Auth coincide con la fuente .mjs", () => {
    const mirror = readMirror();
    const expected = SOURCE.map((t) => ({
        templateId: t.templateId,
        subjectKey: t.subjectKey,
        contentKey: t.contentKey,
        subject: t.subject,
        title: t.title,
        preheader: t.preheader,
        paragraphs: t.paragraphs,
        cta: t.cta ?? null,
        operationalNote: t.operationalNote,
    }));
    assert.equal(mirror.length, expected.length, "distinto número de plantillas: regenera con node scripts/build-auth-email-content.mjs");
    assert.deepEqual(mirror, expected, "el espejo quedó desfasado: regenera con node scripts/build-auth-email-content.mjs");
});

test("el espejo avisa de que es generado y no se edita a mano", () => {
    assert.match(mirrorSource, /GENERADO POR scripts\/build-auth-email-content\.mjs/);
    assert.match(mirrorSource, /NO EDITAR A MANO/);
});

test("el hook cubre las acciones reales de GoTrue y ninguna apunta a una plantilla inexistente", () => {
    const hook = readFileSync(new URL("../../supabase/functions/auth-email-hook/index.ts", import.meta.url), "utf8");
    const ids = new Set(SOURCE.map((t) => t.templateId));
    // Las 6 acciones que GoTrue puede mandar por el hook, más las dos mitades
    // del cambio de correo.
    for (const action of ["signup", "invite", "magiclink", "recovery", "email_change", "email_change_current", "email_change_new", "reauthentication"]) {
        assert.ok(hook.includes(`${action}: "AUTH-`), `falta el mapeo de ${action}`);
    }
    for (const [, templateId] of hook.matchAll(/:\s*"(AUTH-[A-Z-]+)"/g)) {
        assert.ok(ids.has(templateId), `el hook apunta a una plantilla que no existe: ${templateId}`);
    }
});

test("el hook nunca deja escapar un marcador sin resolver al cliente", () => {
    const hook = readFileSync(new URL("../../supabase/functions/auth-email-hook/index.ts", import.meta.url), "utf8");
    // Tras sustituir, borra cualquier {{ .Lo que sea }} que haya quedado.
    assert.ok(hook.includes('[A-Za-z0-9_]+'), "falta el barrido de marcadores sin resolver");
    assert.ok(hook.includes('fillPlaceholders'), "no usa el sustituidor de marcadores");
    // El enlace se arma con la URL del PROYECTO, no con el site_url.
    assert.match(hook, /Deno\.env\.get\("SUPABASE_URL"\)/);
    assert.doesNotMatch(hook, /new URL\(`\$\{.*site_url/);
});

test("la firma del webhook se verifica antes de leer el cuerpo como JSON", () => {
    const hook = readFileSync(new URL("../../supabase/functions/auth-email-hook/index.ts", import.meta.url), "utf8");
    const verifyAt = hook.indexOf("verifyStandardWebhook(");
    const parseAt = hook.indexOf("JSON.parse(rawBody)");
    assert.ok(verifyAt > 0 && parseAt > 0, "faltan la verificación o el parseo");
    assert.ok(verifyAt < parseAt, "el cuerpo se parsea antes de verificar la firma");
});
