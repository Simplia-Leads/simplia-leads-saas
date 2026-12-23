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
    // Y cada uno anota antes de enviar el correo que escribió el administrador (pruebas, 2026-12-23): Auth manda la
    // invitación dentro de `inviteUserByEmail`, así que anotarlo después no serviría.
    const invitePositions = [...invite.matchAll(/inviteUserByEmail\(/g)].map((match) => match.index);
    const trustPositions = [...invite.matchAll(/const emailRetainedInStaging = await trustStagingTeamEmail\(\{/g)].map((match) => match.index);
    assert.equal(trustPositions.length, invitePaths, "cada camino de invitación anota el correo");
    invitePositions.forEach((position, index) => {
        const previous = index ? invitePositions[index - 1] : -1;
        assert.ok(trustPositions.some((trust) => trust > previous && trust < position), `la invitación n.º ${index + 1} anota el correo ANTES de enviar`);
    });
    const flags = invite.match(/\bemailRetainedInStaging(?=\s*[,}])/g) ?? [];
    assert.equal(flags.length, invitePaths, "cada camino de invitación dice si el correo queda retenido");
    assert.doesNotMatch(invite, /isRetainedInStaging\(/, "la pantalla no puede decir «retenido» sin mirar la lista del equipo");

    const client = readFileSync(join(ROOT, "src", "infrastructure", "supabase", "TeamClient.ts"), "utf8");
    assert.equal((client.match(/emailRetainedInStaging: result\.emailRetainedInStaging === true/g) ?? []).length, invitePaths);
    const page = readFileSync(join(ROOT, "src", "pages", "Team.tsx"), "utf8");
    assert.equal((page.match(/\.emailRetainedInStaging\)/g) ?? []).length, invitePaths, "Equipo avisa en cada camino");
    assert.match(page, /no le llegará/);
});

// ── Pruebas: los correos del equipo salen sin tocar EMAIL_ALLOWED_RECIPIENTS (2026-12-23) ──────────────────────────
// Antes había que sumar a mano cada correo nuevo del equipo; si se olvidaba, la invitación no llegaba. Ahora el
// correo que un administrador escribe queda anotado en `staging_team_email_recipients` y SES lo deja salir. El buzón
// del negocio y los cobros, que le escriben a leads y clientes, siguen solo con la lista.

const team = jiti("../../supabase/functions/_shared/staging-team-recipients.ts");
const STAGING_WITH_DB = {
    ...STAGING,
    SUPABASE_URL: "https://pruebas-ficticio.supabase.co",
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_ficticia" }),
};
const jsonReply = (body, status = 200) => () => new Response(JSON.stringify(body), { status });

test("la guarda deja pasar a quien está en la lista del equipo, aunque no esté en EMAIL_ALLOWED_RECIPIENTS", () => {
    const list = guard.parseEmailAllowList(STAGING.EMAIL_ALLOWED_RECIPIENTS);
    const plan = guard.planStagingEmail(["Operador 3 <operador.tres@gmail.com>", "lead.real@gmail.com"], "Invitación", list, new Set(["operador.tres@gmail.com"]));
    assert.deepEqual(plan.allowed, ["Operador 3 <operador.tres@gmail.com>"]);
    assert.deepEqual(plan.blocked, ["lead.real@gmail.com"], "un lead sigue retenido");
    assert.deepEqual(guard.planStagingEmail(["x@gmail.com"], "Hola", null, new Set()).allowed, ["x@gmail.com"], "producción no cambia");
});

test("leer la lista del equipo: en producción nunca toca la red; en pruebas pregunta solo por esos destinatarios", async () => {
    const production = await withFetch(jsonReply([{ email: "a@gmail.com" }]), () => withFakeDenoEnv({ SUPABASE_URL: "https://x.supabase.co" }, async () => {
        assert.deepEqual([...(await team.loadStagingTeamRecipients(["a@gmail.com"]))], []);
    }));
    assert.deepEqual(production, [], "producción no lee la tabla");

    const withoutDb = await withFetch(jsonReply([]), () => withFakeDenoEnv(STAGING, async () => {
        assert.deepEqual([...(await team.loadStagingTeamRecipients(["a@gmail.com"]))], []);
    }));
    assert.deepEqual(withoutDb, [], "sin URL ni llave no hay a quién preguntar");

    let found;
    const calls = await withFetch(jsonReply([{ email: "operador.tres@gmail.com" }]), () => withFakeDenoEnv(STAGING_WITH_DB, async () => {
        found = await team.loadStagingTeamRecipients(["Operador 3 <Operador.Tres@gmail.com>", "no-es-correo"]);
    }));
    assert.deepEqual([...found], ["operador.tres@gmail.com"]);
    assert.equal(calls.length, 1);
    const url = decodeURIComponent(calls[0].url);
    assert.match(url, /\/rest\/v1\/staging_team_email_recipients\?select=email&email=in\.\("operador\.tres@gmail\.com"\)$/);
    assert.equal(calls[0].init.headers.apikey, "sb_secret_ficticia");
    assert.equal("Authorization" in calls[0].init.headers, false, "una llave nueva no va como Bearer");

    let afterFailure;
    const warnings = await withCapturedWarnings(() => withFetch(jsonReply({ message: "caída" }, 503), () => withFakeDenoEnv(STAGING_WITH_DB, async () => {
        afterFailure = await team.loadStagingTeamRecipients(["operador.tres@gmail.com"]);
    })));
    assert.deepEqual([...afterFailure], [], "si la lectura falla, decide solo la lista");
    assert.equal(warnings.length, 1);
});

test("anotar un correo del equipo: en pruebas se guarda en minúsculas y sin duplicar; en producción no se escribe nada", async () => {
    const input = { email: " Operador.Tres@Gmail.com ", organizationId: "org-1", addedBy: "user-1", source: "invite" };
    const production = await withFetch(jsonReply(null, 201), () => withFakeDenoEnv({ SUPABASE_URL: "https://x.supabase.co" }, async () => {
        assert.equal(await team.trustStagingTeamRecipient(input), false);
        assert.equal(await team.trustStagingTeamEmail(input), false, "producción nunca dice «retenido»");
    }));
    assert.deepEqual(production, []);

    const calls = await withFetch(() => new Response(null, { status: 201 }), () => withFakeDenoEnv(STAGING_WITH_DB, async () => {
        assert.equal(await team.trustStagingTeamRecipient(input), true);
        assert.equal(await team.trustStagingTeamEmail(input), false, "anotado: no queda retenido");
    }));
    assert.equal(calls.length, 2);
    assert.equal(calls[0].init.method, "POST");
    assert.match(calls[0].init.headers.Prefer, /resolution=merge-duplicates/);
    assert.deepEqual(JSON.parse(calls[0].init.body), { email: "operador.tres@gmail.com", organization_id: "org-1", added_by: "user-1", source: "invite" });

    await withCapturedWarnings(() => withFetch(jsonReply({ message: "caída" }, 500), () => withFakeDenoEnv(STAGING_WITH_DB, async () => {
        assert.equal(await team.trustStagingTeamEmail(input), true, "si no se pudo anotar y no está en la lista, la pantalla avisa");
        assert.equal(await team.trustStagingTeamEmail({ ...input, email: "dueno.pruebas@ejemplo.com" }), false, "en la lista sale igual");
    })));
});

test("SES en pruebas: a alguien del equipo pasa la guarda; a un lead, no", async () => {
    const email = { role: "account", to: ["operador.tres@gmail.com"], subject: "Invitación", html: "<p>Hola</p>" };
    // Sin credenciales SMTP, pasar la guarda se ve como «Faltan credenciales SMTP» (ya iba a abrir la conexión).
    await withFetch(jsonReply([{ email: "operador.tres@gmail.com" }]), () => withFakeDenoEnv(STAGING_WITH_DB, () =>
        assert.rejects(sendSimpliaEmail(email), /Faltan credenciales SMTP/)));
    await withFetch(jsonReply([]), () => withFakeDenoEnv(STAGING_WITH_DB, async () => {
        const result = await sendSimpliaEmail({ ...email, to: ["lead.real@gmail.com"] });
        assert.match(result.id, /^bloqueado-en-pruebas:/);
    }));
});

test("el buzón del negocio no mira la lista del equipo: le escribe a leads y clientes", () => {
    const mailbox = functionSources.find((source) => source.file === "_shared/business-mailbox.ts").text;
    const payments = functionSources.find((source) => source.file === "lead-payments-api/index.ts").text;
    assert.doesNotMatch(mailbox, /staging-team-recipients|loadStagingTeamRecipients/);
    assert.doesNotMatch(payments, /staging-team-recipients|loadStagingTeamRecipients/);
    const ses = functionSources.find((source) => source.file === "_shared/ses-email.ts").text;
    assert.ok(ses.indexOf("loadStagingTeamRecipients(params.to)") < ses.indexOf("guardOutgoingEmail("), "SES lee la lista antes de la guarda");
});
