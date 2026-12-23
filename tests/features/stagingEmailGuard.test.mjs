/**
 * Entorno de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md): nada de pruebas
 * llega a gente real.
 *
 * Los negocios copiados a pruebas traen correos de clientes y leads reales, y
 * píxeles de Meta reales. Por eso, con APP_ENV=staging:
 *   - el correo solo sale a EMAIL_ALLOWED_RECIPIENTS y con «[PRUEBAS] » en el
 *     asunto, por los tres caminos que entregan correo desde las funciones;
 *   - Meta CAPI funciona como en producción (decisión del dueño, 2026-12-13), salvo
 *     que META_TEST_EVENT_CODE esté definido: entonces todo evento sale como prueba.
 * Y producción no cambia.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import createJiti from "jiti";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");

const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : walk(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
});

const functionSources = walk(FUNCTIONS_DIR)
    .map((path) => ({ file: relative(FUNCTIONS_DIR, path).split(sep).join("/"), text: readFileSync(path, "utf8") }));

// Cada forma de entregar un correo desde una función. `sendSesSmtpEmail(` sin
// `function` delante es una llamada, no su definición en ses-smtp.ts.
const EMAIL_SEND = /gmail\/v1\/users\/me\/messages\/send|graph\.microsoft\.com\/v1\.0\/me\/sendMail|(?<!function )\bsendSesSmtpEmail\(/;
const META_EVENTS_SEND = /graph\.facebook\.com\/[^"'`\s]*\/events\b/;

const filesMatching = (pattern) => functionSources.filter(({ text }) => pattern.test(text)).map(({ file }) => file).sort();

test("los tres caminos que entregan correo pasan por guardOutgoingEmail antes de enviar", () => {
    assert.deepEqual(filesMatching(EMAIL_SEND), [
        "_shared/business-mailbox.ts",
        "_shared/ses-email.ts",
        "lead-payments-api/index.ts",
    ], "un camino nuevo de envío de correo debe pasar por guardOutgoingEmail y sumarse aquí");
    for (const file of filesMatching(EMAIL_SEND)) {
        const { text } = functionSources.find((source) => source.file === file);
        const guard = text.indexOf("guardOutgoingEmail(");
        assert.ok(guard > 0, `${file} no llama a guardOutgoingEmail`);
        assert.ok(guard < text.search(EMAIL_SEND), `${file} envía antes de pasar por guardOutgoingEmail`);
    }
    const ses = functionSources.find((source) => source.file === "_shared/ses-email.ts").text;
    assert.match(ses, /to: guarded\.allowed,/, "SES solo recibe los destinatarios permitidos");
    assert.match(ses, /subject: guarded\.subject,/, "SES recibe el asunto con [PRUEBAS]");
});

test("el único envío de eventos a Meta pasa por el código de prueba de pruebas", () => {
    assert.deepEqual(filesMatching(META_EVENTS_SEND), ["_shared/meta-capi-transport.ts"]);
    const transport = functionSources.find((source) => source.file === "_shared/meta-capi-transport.ts").text;
    assert.match(transport, /withStagingTestEventCode\(payload, resolveStagingMetaTestEventCode\(\)\)/);
    assert.match(transport, /body: JSON\.stringify\(outgoing\)/);
});

const jiti = createJiti(import.meta.url);
const guard = jiti("../../supabase/functions/_shared/staging-email-guard.ts");
const { EnvironmentConfigError } = jiti("../../supabase/functions/_shared/environment.ts");
const { sendSimpliaEmail } = jiti("../../supabase/functions/_shared/ses-email.ts");
const { sendBusinessEmail } = jiti("../../supabase/functions/_shared/business-mailbox.ts");
const { sendPayloadToMeta, withStagingTestEventCode } = jiti("../../supabase/functions/_shared/meta-capi-transport.ts");

const withFakeDenoEnv = async (vars, fn) => {
    const previous = globalThis.Deno;
    globalThis.Deno = { env: { get: (name) => vars[name] } };
    try {
        return await fn();
    } finally {
        if (previous === undefined) delete globalThis.Deno;
        else globalThis.Deno = previous;
    }
};

const withCapturedWarnings = async (fn) => {
    const original = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
        await fn();
    } finally {
        console.warn = original;
    }
    return warnings;
};

const withFetch = async (handler, fn) => {
    const original = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), init });
        return handler(url, init);
    };
    try {
        await fn();
    } finally {
        globalThis.fetch = original;
    }
    return calls;
};

const STAGING = { APP_ENV: "staging", EMAIL_ALLOWED_RECIPIENTS: "dueno.pruebas@ejemplo.com, @simpliaconsulting.com" };

test("la lista acepta correos completos y dominios propios, y rechaza lo que dejaría pasar a cualquiera", () => {
    const list = guard.parseEmailAllowList(" Dueno.Pruebas@Ejemplo.com; @SimpliaConsulting.com\n");
    assert.deepEqual([...list.addresses], ["dueno.pruebas@ejemplo.com"]);
    assert.deepEqual([...list.domains], ["simpliaconsulting.com"]);
    assert.deepEqual(guard.parseEmailAllowList(""), { addresses: new Set(), domains: new Set() });
    assert.throws(() => guard.parseEmailAllowList("@gmail.com"), /no puede permitir @gmail\.com entero/);
    assert.throws(() => guard.parseEmailAllowList("@hotmail.com"), EnvironmentConfigError);
    assert.throws(() => guard.parseEmailAllowList("simpliaconsulting.com"), /no es un correo completo/);
    assert.throws(() => guard.parseEmailAllowList("@sin-punto"), /no es un dominio válido/);
});

test("solo pasa la dirección exacta o el dominio exacto", () => {
    const list = guard.parseEmailAllowList(STAGING.EMAIL_ALLOWED_RECIPIENTS);
    assert.equal(guard.isAllowedRecipient("dueno.pruebas@ejemplo.com", list), true);
    assert.equal(guard.isAllowedRecipient("DUENO.PRUEBAS@ejemplo.com", list), true);
    assert.equal(guard.isAllowedRecipient("Dueño <dueno.pruebas@ejemplo.com>", list), true);
    assert.equal(guard.isAllowedRecipient("soporte@simpliaconsulting.com", list), true);
    assert.equal(guard.isAllowedRecipient("otra.persona@ejemplo.com", list), false, "el dominio de una dirección permitida no queda permitido");
    assert.equal(guard.isAllowedRecipient("x@correo.simpliaconsulting.com", list), false, "un subdominio no es el dominio");
    assert.equal(guard.isAllowedRecipient("x@simpliaconsulting.com.otro.com", list), false);
    assert.equal(guard.isAllowedRecipient("no-es-correo", list), false);
});

test("producción: pasan todos y el asunto no cambia", async () => {
    assert.deepEqual(guard.planStagingEmail(["a@b.com", "c@d.com"], "Hola", null), { allowed: ["a@b.com", "c@d.com"], blocked: [], subject: "Hola" });
    for (const vars of [{}, { APP_ENV: "production", EMAIL_ALLOWED_RECIPIENTS: "solo@ejemplo.com" }]) {
        const warnings = await withCapturedWarnings(() => withFakeDenoEnv(vars, () => {
            assert.deepEqual(guard.guardOutgoingEmail(["cliente@gmail.com"], "Factura", "prueba"), {
                allowed: ["cliente@gmail.com"],
                blocked: [],
                subject: "Factura",
            });
        }));
        assert.deepEqual(warnings, []);
    }
});

test("pruebas: retiene lo que no está en la lista, pone [PRUEBAS] y registra la dirección enmascarada", async () => {
    let plan;
    const warnings = await withCapturedWarnings(() => withFakeDenoEnv(STAGING, () => {
        plan = guard.guardOutgoingEmail(["cliente.real@gmail.com", "soporte@simpliaconsulting.com"], "Tu cita", "prueba");
    }));
    assert.deepEqual(plan, { allowed: ["soporte@simpliaconsulting.com"], blocked: ["cliente.real@gmail.com"], subject: "[PRUEBAS] Tu cita" });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /cl\*+@gmail\.com/);
    assert.doesNotMatch(warnings[0], /cliente\.real/, "el registro nunca guarda la dirección completa");
    assert.equal(guard.withStagingSubjectPrefix("[PRUEBAS] Tu cita"), "[PRUEBAS] Tu cita", "el prefijo no se duplica");
});

test("pruebas: con la lista vacía no sale ningún correo; con una lista mal escrita, la acción falla", async () => {
    await withFakeDenoEnv({ APP_ENV: "staging" }, () => withCapturedWarnings(() => {
        assert.deepEqual(guard.guardOutgoingEmail(["soporte@simpliaconsulting.com"], "Hola", "prueba").allowed, []);
    }));
    await withFakeDenoEnv({ APP_ENV: "staging", EMAIL_ALLOWED_RECIPIENTS: "@gmail.com" }, () => {
        assert.throws(() => guard.guardOutgoingEmail(["a@gmail.com"], "Hola", "prueba"), EnvironmentConfigError);
    });
});

test("SES: en pruebas, sin destinatarios permitidos devuelve el id de retenido y no abre SMTP; en producción, igual que antes", async () => {
    const email = { role: "support", to: ["cliente.real@gmail.com"], subject: "Ticket", html: "<p>Hola</p>" };
    await withCapturedWarnings(() => withFakeDenoEnv(STAGING, async () => {
        const result = await sendSimpliaEmail(email);
        assert.match(result.id, /^bloqueado-en-pruebas:[0-9a-f-]{36}$/);
    }));
    // Con un destinatario permitido sí intenta enviar: aquí falla por no tener SMTP, que es lo esperado.
    await withFakeDenoEnv(STAGING, () => assert.rejects(
        sendSimpliaEmail({ ...email, to: ["soporte@simpliaconsulting.com"] }),
        /Faltan credenciales SMTP/,
    ));
    await withFakeDenoEnv({}, () => assert.rejects(sendSimpliaEmail(email), /Faltan credenciales SMTP/));
});

const ACCESS = { provider: "google", accessToken: "token-ficticio", mailbox: "negocio@ejemplo.com" };
const MESSAGE = { fromName: "Negocio", to: "lead.real@gmail.com", subject: "Promo de diciembre", html: "<p>Hola</p>", text: "Hola" };
const decodeRaw = (init) => Buffer.from(JSON.parse(init.body).raw, "base64url").toString("utf8");

test("buzón del negocio: en pruebas no llama al proveedor si el destinatario no está permitido", async () => {
    let result;
    const calls = await withFetch(() => new Response("{}", { status: 200 }), () => withCapturedWarnings(() =>
        withFakeDenoEnv(STAGING, async () => {
            result = await sendBusinessEmail(ACCESS, MESSAGE);
        })));
    assert.deepEqual(calls, []);
    assert.match(result.providerMessageId, /^bloqueado-en-pruebas:/);
});

test("buzón del negocio: en pruebas, a un permitido sale con [PRUEBAS]; en producción, igual que antes", async () => {
    const reply = () => new Response(JSON.stringify({ id: "gmail-1" }), { status: 200 });
    const staging = await withFetch(reply, () => withFakeDenoEnv(STAGING, () =>
        sendBusinessEmail(ACCESS, { ...MESSAGE, to: "soporte@simpliaconsulting.com" })));
    assert.equal(staging.length, 1);
    assert.match(decodeRaw(staging[0].init), /^Subject: \[PRUEBAS\] Promo de diciembre\r$/m);

    const production = await withFetch(reply, () => withFakeDenoEnv({}, () => sendBusinessEmail(ACCESS, MESSAGE)));
    assert.equal(production.length, 1);
    const raw = decodeRaw(production[0].init);
    assert.match(raw, /^Subject: Promo de diciembre\r$/m);
    assert.match(raw, /^To: <lead\.real@gmail\.com>\r$/m);
});

test("Meta CAPI: en pruebas, con META_TEST_EVENT_CODE todo evento sale como prueba y sin él como en producción; en producción, igual que antes", async () => {
    assert.deepEqual(withStagingTestEventCode({ data: [] }, null), { data: [] });
    assert.deepEqual(withStagingTestEventCode({ data: [] }, "TEST123"), { data: [], test_event_code: "TEST123" });
    assert.deepEqual(withStagingTestEventCode({ data: [], test_event_code: "BOTON" }, "TEST123"), { data: [], test_event_code: "BOTON" });

    const config = { graph_version: "v20.0", dataset_id: "1284299760404128", access_token: "token-ficticio" };
    const reply = () => new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
    const bodyOf = (calls) => JSON.parse(calls[0].init.body);

    // Decisión del dueño (2026-12-13): Meta CAPI en pruebas funciona igual que en producción.
    const withoutCode = await withFetch(reply, () => withFakeDenoEnv({ APP_ENV: "staging" }, () =>
        sendPayloadToMeta(config, { data: [{ event_name: "Purchase" }] })));
    assert.equal(withoutCode.length, 1, "sin código, pruebas envía como producción");
    assert.equal("test_event_code" in bodyOf(withoutCode), false);

    const buttonCode = await withFetch(reply, () => withFakeDenoEnv({ APP_ENV: "staging" }, () =>
        sendPayloadToMeta(config, { data: [{ event_name: "Purchase" }], test_event_code: "BOTON" })));
    assert.equal(bodyOf(buttonCode).test_event_code, "BOTON", "el botón «Probar» conserva su código");

    const staging = await withFetch(reply, () => withFakeDenoEnv({ APP_ENV: "staging", META_TEST_EVENT_CODE: "TEST123" }, () =>
        sendPayloadToMeta(config, { data: [{ event_name: "Purchase" }] })));
    assert.equal(bodyOf(staging).test_event_code, "TEST123");

    const production = await withFetch(reply, () => withFakeDenoEnv({ META_TEST_EVENT_CODE: "TEST123" }, () =>
        sendPayloadToMeta(config, { data: [{ event_name: "Purchase" }] })));
    assert.equal("test_event_code" in bodyOf(production), false, "en producción un evento real nunca lleva código de prueba");
});

// Las invitaciones las manda Auth por `auth-email-hook`, que responde «enviado» aunque la guarda las retenga. Sin
// este aviso, la pantalla de Equipo decía «Invitación enviada» y el correo nunca llegaba (2026-12-13, Prodeseg Test).
test("pruebas: la invitación a un correo que no está en la lista se avisa en pantalla; en producción nunca", async () => {
    await withFakeDenoEnv(STAGING, () => {
        assert.equal(guard.isRetainedInStaging("nuevo.asesor@gmail.com"), true);
        assert.equal(guard.isRetainedInStaging("Dueno.Pruebas@ejemplo.com"), false);
        assert.equal(guard.isRetainedInStaging("asesor@simpliaconsulting.com"), false);
    });
    for (const vars of [{}, { APP_ENV: "production", EMAIL_ALLOWED_RECIPIENTS: "solo@ejemplo.com" }]) {
        await withFakeDenoEnv(vars, () => assert.equal(guard.isRetainedInStaging("nuevo.asesor@gmail.com"), false));
    }

    const invite = functionSources.find((source) => source.file === "invite-organization-member/index.ts").text;
    // Cada camino que manda una invitación (invitar, «Actualizar contacto», «Reenviar invitación» y el cambio de correo
    // de quien nunca entró) dice si el correo queda retenido, y la pantalla lo avisa. No se cuenta un número fijo: se
    // exige que cada `inviteUserByEmail` tenga su aviso de punta a punta.
    const invitePaths = (invite.match(/inviteUserByEmail\(/g) ?? []).length;
    assert.ok(invitePaths >= 3, "invitar, «Actualizar contacto» y «Reenviar invitación»");
    const flags = invite.match(/emailRetainedInStaging: isRetainedInStaging\([a-zA-Z.]+\)/g) ?? [];
    assert.equal(flags.length, invitePaths, "cada camino de invitación dice si el correo queda retenido");

    const client = readFileSync(join(ROOT, "src", "infrastructure", "supabase", "TeamClient.ts"), "utf8");
    assert.equal((client.match(/emailRetainedInStaging: result\.emailRetainedInStaging === true/g) ?? []).length, invitePaths);
    const page = readFileSync(join(ROOT, "src", "pages", "Team.tsx"), "utf8");
    assert.equal((page.match(/\.emailRetainedInStaging\)/g) ?? []).length, invitePaths, "Equipo avisa en cada camino");
    assert.match(page, /no le llegará/);
});
