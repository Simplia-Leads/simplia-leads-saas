#!/usr/bin/env node
/**
 * Configura de punta a punta los negocios de demostración del entorno de PRUEBAS (2026-12-26, pedido del dueño):
 * Test 100 (citas, tres sedes con su propio horario) y Prodeseg Test (reuniones, cinco asesores por producto).
 *
 * Cada negocio vive en `scripts/pruebas/negocios-demo/<clave>.json`: catálogo, «Qué preguntar antes», datos del lead,
 * agenda, horario del asistente y productos de cada asesor. El script lo guarda con las MISMAS acciones que usa la
 * pantalla, como el propietario del negocio (`onboarding-bre-api` → `update_bot_settings_module`, `publish_prompt_version`,
 * `update_service_hours`; `invite-organization-member` → `set_member_products`, `set_member_lead_settings`), así que
 * pasa por las mismas validaciones y queda en Actividad.
 *
 * - Sin `--apply` es un ensayo: valida cada especificación en local con los validadores del servidor y no usa la red.
 * - Con `--apply` escribe. Solo existe en pruebas (estos negocios no están en producción), y exige la rama `staging`.
 * - **El catálogo calcula embeddings (OpenAI).** Solo se guarda si cambió: repetir la corrida no vuelve a cobrarlos.
 *   Cualquier corrida que lo cambie necesita antes la aprobación de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`.
 * - Nada más llama a un modelo: el borrador y su publicación se compilan sin IA.
 *
 * Uso:
 *   node scripts/pruebas/configurar-negocios-demo.mjs                                   # ensayo de los dos
 *   node scripts/pruebas/configurar-negocios-demo.mjs --env=pruebas --negocio=test100 --apply
 *
 * Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §«Negocios de prueba y escenarios».
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";
import { REPO_ROOT, resolveScriptEnvironment, supabaseKeyHeaders } from "../lib/environment.mjs";

export const SPEC_DIR = path.join(REPO_ROOT, "scripts", "pruebas", "negocios-demo");

const jiti = createJiti(import.meta.url);
const shared = (file) => jiti(path.join(REPO_ROOT, "supabase", "functions", "_shared", file));

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ADVISOR_WEIGHTS = [0.5, 1, 2, 3];
const MEETING_REQUIRED = ["email", "city"];
/** The only fields whose label the server fills in by itself (`normalizeLeadFieldLabel`, onboarding-bre-api). */
const DEFAULT_LABEL_FIELDS = ["full_name", "phone", "email", "national_id"];

export const loadSpecs = (dir = SPEC_DIR) => readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8")));

/** Same fold as product names everywhere else (`foldProductName`). */
const fold = (value) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const fieldStorageKey = (field) => (field.fieldKey === "custom" ? field.customKey : field.fieldKey);

/** Every product a handoff exit relates to: options, «Después de su respuesta» and «Si no responde…». */
export const relatedProducts = (tree) => tree.questions.flatMap((question) => [
    ...question.options.map((option) => option.relatedProductName),
    question.completionRelatedProductName,
    question.fallbackRelatedProductName,
]).filter(Boolean);

/** Every field list an exit asks before handing off. */
const handoffFieldLists = (tree) => tree.questions.flatMap((question) => [
    ...question.options.map((option) => option.handoffFieldKeys),
    question.fallbackHandoffFieldKeys,
    question.completionHandoffFieldKeys,
]).filter(Array.isArray);

const validateWeek = (label, week, { startKey, endKey }) => {
    const errors = [];
    const enabled = WEEKDAYS.filter((day) => week?.[day]?.enabled === true);
    if (!enabled.length) errors.push(`${label}: activa al menos un día.`);
    for (const day of enabled) {
        const start = week[day][startKey];
        const end = week[day][endKey];
        if (!HHMM.test(start ?? "") || !HHMM.test(end ?? "")) errors.push(`${label}, ${day}: horas inválidas.`);
        else if (start >= end) errors.push(`${label}, ${day}: debe terminar después de iniciar.`);
    }
    return errors;
};

const isIanaTimezone = (zone) => {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return typeof zone === "string" && zone.includes("/");
    } catch {
        return false;
    }
};

/**
 * Validates one spec with the server's own rules (catalog, tree, sedes, route data) plus what the save would reject
 * (agenda, hours, advisors). Pure: no network.
 */
export const validateSpec = (spec) => {
    const { validateQualifyingTreeForSave } = shared("qualifying-tree.ts");
    const { validateCatalogItems } = shared("catalog-summary.ts");
    const { pruneLeadFieldExitRefs } = shared("lead-field-conditions.ts");
    const { CONTACT_OFFER_TEXT_MAX } = shared("contact-offer.ts");
    const errors = [];
    const where = (text) => `${spec.key ?? "(sin clave)"}: ${text}`;

    if (!/^[a-z0-9-]{3,40}$/.test(spec.key ?? "")) errors.push(where("clave inválida."));
    if (!UUID.test(spec.organizationId ?? "") || !UUID.test(spec.projectId ?? "")) errors.push(where("ids inválidos."));
    if (!["appointments", "meetings"].includes(spec.objective)) errors.push(where("objetivo inválido."));
    if (JSON.stringify(spec).includes("@")) errors.push(where("no versiones correos ni datos personales en la especificación."));

    const catalogNames = (spec.catalog ?? []).map((item) => item.name);
    errors.push(...validateCatalogItems(spec.catalog ?? []).map(where));
    errors.push(...validateQualifyingTreeForSave(spec.qualifying, {
        objective: spec.objective,
        catalogProductNames: catalogNames,
    }).map(where));

    const fields = spec.leadFields ?? [];
    const enabledKeys = new Set(fields.filter((field) => field.enabled).map(fieldStorageKey));
    if (!enabledKeys.size) errors.push(where("activa al menos un dato del lead."));
    if (enabledKeys.size !== fields.filter((field) => field.enabled).length) errors.push(where("hay dos datos con la misma clave."));
    for (const field of fields) {
        // Mirrors validateLeadFieldsPayload (onboarding-bre-api), which lives inside the function and can't be imported.
        const forced = spec.objective === "meetings" && MEETING_REQUIRED.includes(field.fieldKey);
        if ((field.enabled || forced) && !DEFAULT_LABEL_FIELDS.includes(field.fieldKey) && !String(field.label ?? "").trim()) {
            errors.push(where(`el dato «${fieldStorageKey(field)}» necesita etiqueta.`));
        }
        if (field.enabled && field.valueType === "file") errors.push(where("la recepción de archivos está deshabilitada."));
        if (field.fieldKey === "custom" && field.enabled && !/^[a-z][a-z0-9_]{1,39}$/.test(field.customKey ?? "")) {
            errors.push(where(`la clave «${field.customKey}» no es válida.`));
        }
        const refs = field.conditionExitRefs ?? [];
        if (refs.length && pruneLeadFieldExitRefs(refs, spec.qualifying).length !== refs.length) {
            errors.push(where(`«${field.label ?? field.fieldKey}» se pide en una respuesta que no existe.`));
        }
    }
    if (spec.objective === "meetings") {
        for (const key of MEETING_REQUIRED) {
            const field = fields.find((item) => item.fieldKey === key);
            if (!field?.enabled || !field.required) errors.push(where(`en reuniones, «${key}» es obligatorio.`));
        }
    }
    for (const list of handoffFieldLists(spec.qualifying)) {
        for (const key of list) if (!enabledKeys.has(key)) errors.push(where(`una salida pide «${key}», que no es un dato activo.`));
    }

    const offer = spec.contactOffer ?? {};
    const offerText = String(offer.offerContactText ?? "").replace(/\s+/g, " ").trim();
    if (!["booking", "data"].includes(offer.offerContactMoment ?? "booking")) errors.push(where("momento de la oferta de contacto inválido."));
    if (offerText.length > CONTACT_OFFER_TEXT_MAX || offerText.includes("{{")) errors.push(where("texto de la oferta de contacto inválido."));

    const agenda = spec.agenda ?? {};
    if (!isIanaTimezone(agenda.timezone)) errors.push(where("la agenda necesita una zona horaria IANA."));
    if (!isIanaTimezone(spec.serviceHours?.timezone)) errors.push(where("el horario del asistente necesita una zona horaria IANA."));
    if (![15, 30, 60].includes(agenda.startIntervalMinutes)) errors.push(where("el intervalo de la agenda debe ser 15, 30 o 60."));
    if (spec.objective === "meetings" && ![15, 30, 60, 120].includes(agenda.durationMinutes)) errors.push(where("duración de reunión inválida."));
    if (spec.objective === "appointments" && !(agenda.durationMinutes >= 0 && agenda.durationMinutes <= 480)) errors.push(where("duración de cita inválida."));
    if (!(agenda.capacityPerSlot > 0)) errors.push(where("los cupos por bloque deben ser mayores que cero."));
    const agendaWeek = Object.fromEntries((agenda.weeklyHours ?? []).map((item) => [item.day, item]));
    errors.push(...validateWeek(where("agenda"), agendaWeek, { startKey: "startTime", endKey: "endTime" }));
    errors.push(...validateWeek(where("horario del asistente"), spec.serviceHours, { startKey: "start", endKey: "end" }));

    const advisors = spec.advisors ?? [];
    const catalogFolded = new Set(catalogNames.map(fold));
    if (new Set(advisors.map((advisor) => advisor.group)).size !== advisors.length) errors.push(where("hay dos asesores con el mismo grupo."));
    for (const advisor of advisors) {
        if (!ADVISOR_WEIGHTS.includes(advisor.weight)) errors.push(where(`${advisor.group}: peso inválido.`));
        for (const product of advisor.products) {
            if (!catalogFolded.has(fold(product))) errors.push(where(`${advisor.group}: «${product}» no está en el catálogo.`));
        }
        if (advisor.schedule) errors.push(...validateWeek(where(`turno de ${advisor.group}`), advisor.schedule, { startKey: "start", endKey: "end" }));
    }
    if (advisors.length) {
        const covered = new Set(advisors.flatMap((advisor) => advisor.products.map(fold)));
        for (const product of relatedProducts(spec.qualifying)) {
            if (!covered.has(fold(product))) errors.push(where(`ningún asesor atiende «${product}».`));
        }
    }
    return errors;
};

/** The catalog fields the save compares, with the same defaults: equal ⇒ no new embeddings. */
const catalogShape = (items) => JSON.stringify((items ?? []).map((item) => ({
    name: String(item.name ?? "").trim(),
    kind: item.kind === "servicio" ? "servicio" : "producto",
    category: item.category ?? null,
    description: item.description ?? null,
    priceAmount: typeof item.priceAmount === "number" ? item.priceAmount : null,
    priceAmountMax: typeof item.priceAmountMax === "number" ? item.priceAmountMax : null,
    priceCurrency: item.priceCurrency ?? null,
    priceNote: item.priceNote ?? null,
    isActive: item.isActive !== false,
})));

const signInOwner = async (env, organizationId) => {
    const base = env.requireSupabaseUrl();
    const service = supabaseKeyHeaders(env.serviceRoleKey());
    const owners = await (await fetch(
        `${base}/rest/v1/organization_members?organization_id=eq.${organizationId}&role=eq.company_owner&status=eq.active&select=user_id`,
        { headers: service },
    )).json();
    if (!Array.isArray(owners) || owners.length !== 1) throw new Error(`se esperaba un propietario activo (hay ${owners?.length ?? 0}).`);
    const user = await (await fetch(`${base}/auth/v1/admin/users/${owners[0].user_id}`, { headers: service })).json();
    if (!user?.email) throw new Error("el propietario no tiene correo.");
    // A magic link redeemed here: no email is sent and the owner's password and sessions stay as they are.
    const link = await (await fetch(`${base}/auth/v1/admin/generate_link`, {
        method: "POST",
        headers: { ...service, "Content-Type": "application/json" },
        body: JSON.stringify({ type: "magiclink", email: user.email }),
    })).json();
    const verify = await fetch(`${base}/auth/v1/verify?token=${link.hashed_token}&type=magiclink&redirect_to=http://localhost`, {
        redirect: "manual",
        headers: { apikey: env.publicKey() },
    });
    const token = (String(verify.headers.get("location") || "").match(/access_token=([^&]+)/) || [])[1];
    if (!token) throw new Error(`no se pudo iniciar sesión como el propietario (HTTP ${verify.status}).`);
    return token;
};

const makeCaller = (env, token) => async (functionName, body) => {
    const response = await fetch(`${env.requireSupabaseUrl()}/functions/v1/${functionName}`, {
        method: "POST",
        headers: { apikey: env.publicKey(), Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
    if (!response.ok || parsed?.ok === false) {
        throw new Error(`${functionName} ${body.action}${body.module ? `/${body.module}` : ""} → HTTP ${response.status}: ${text.slice(0, 400)}`);
    }
    return parsed;
};

const advisorUserIds = async (env, organizationId) => {
    const base = env.requireSupabaseUrl();
    const service = supabaseKeyHeaders(env.serviceRoleKey());
    const [members, groups] = await Promise.all([
        fetch(`${base}/rest/v1/organization_members?organization_id=eq.${organizationId}&status=eq.active&select=user_id,group_id`, { headers: service }).then((r) => r.json()),
        fetch(`${base}/rest/v1/organization_member_groups?organization_id=eq.${organizationId}&select=id,name`, { headers: service }).then((r) => r.json()),
    ]);
    const groupName = new Map(groups.map((group) => [group.id, group.name]));
    return new Map(members.filter((member) => member.group_id).map((member) => [groupName.get(member.group_id), member.user_id]));
};

const applySpec = async (env, spec) => {
    const log = (text) => console.log(`  ${text}`);
    const call = makeCaller(env, await signInOwner(env, spec.organizationId));
    // Every save returns the business's standing warnings again: each one is printed once.
    const warned = new Set();
    const module = async (name, payload) => {
        const result = await call("onboarding-bre-api", { action: "update_bot_settings_module", module: name, payload });
        for (const warning of result.warnings ?? []) {
            const text = typeof warning === "string" ? warning : JSON.stringify(warning);
            if (!warned.has(text)) log(`aviso: ${text}`);
            warned.add(text);
        }
        return result;
    };

    const before = (await call("onboarding-bre-api", { action: "get_bot_settings" })).settings;
    if (before.projectId !== spec.projectId) throw new Error(`el proyecto del propietario no es ${spec.projectId}.`);
    if (before.objective?.objective !== spec.objective) throw new Error(`el objetivo es ${before.objective?.objective}, no ${spec.objective}.`);

    let last = null;
    if (catalogShape(before.catalog?.items) === catalogShape(spec.catalog)) {
        log("catálogo: sin cambios (no se recalculan embeddings)");
    } else {
        last = await module("catalog", { items: spec.catalog });
        log(`catálogo: ${spec.catalog.length} productos guardados, con embeddings`);
    }
    last = await module("qualifying_flow", { qualifying: spec.qualifying, fields: spec.leadFields });
    log(`preguntas: ${spec.qualifying.questions.length}; datos del lead: ${spec.leadFields.filter((field) => field.enabled).length} activos`);
    last = await module("lead_messages", { splitLeadRequest: spec.splitLeadRequest === true });
    last = await module("contact_offer", spec.contactOffer);
    last = await module("agenda", { agenda: spec.agenda });
    log(`agenda: cada ${spec.agenda.startIntervalMinutes} min, ${spec.agenda.capacityPerSlot} cupo(s) por bloque`);

    const candidate = last?.settings?.pendingCandidate;
    if (candidate?.id) {
        const published = await call("onboarding-bre-api", { action: "publish_prompt_version", promptVersionId: candidate.id });
        log(`publicada la versión ${published.settings?.publishedVersion?.versionNumber ?? candidate.versionNumber}`);
    } else {
        log("sin borrador pendiente: no hay nada que publicar");
    }

    await call("onboarding-bre-api", { action: "update_service_hours", payload: spec.serviceHours });
    log("horario del asistente guardado");

    if (spec.advisors.length) {
        const userIds = await advisorUserIds(env, spec.organizationId);
        for (const advisor of spec.advisors) {
            const userId = userIds.get(advisor.group);
            if (!userId) {
                log(`${advisor.group}: no hay una persona activa en ese grupo; se omite`);
                continue;
            }
            await call("invite-organization-member", { action: "set_member_products", userId, products: advisor.products });
            await call("invite-organization-member", {
                action: "set_member_lead_settings", userId,
                weight: advisor.weight, available: advisor.available, schedule: advisor.schedule,
            });
            log(`${advisor.group}: ${advisor.products.length ? advisor.products.join(", ") : "generalista"}${advisor.schedule ? ", con turno" : ""}`);
        }
    }
};

const main = async () => {
    const argv = process.argv.slice(2);
    const apply = argv.includes("--apply");
    const only = (argv.find((arg) => arg.startsWith("--negocio=")) ?? "").slice("--negocio=".length);
    const specs = loadSpecs().filter((spec) => !only || spec.key === only);
    if (!specs.length) throw new Error(only ? `No hay una especificación «${only}».` : "No hay especificaciones.");

    let failed = false;
    for (const spec of specs) {
        const errors = validateSpec(spec);
        console.log(`${spec.name} (${spec.objective}): ${errors.length ? `${errors.length} problema(s)` : "especificación válida"}`);
        for (const error of errors) console.log(`  - ${error}`);
        failed ||= errors.length > 0;
    }
    if (failed) process.exit(1);
    if (!apply) {
        console.log("\nEnsayo: no se escribió nada. Con --env=pruebas --apply se guarda (el catálogo, si cambia, calcula embeddings).");
        return;
    }

    // These businesses only exist in pruebas: refuse production before touching anything.
    if (!argv.includes("--env=pruebas")) throw new Error("Estos negocios solo existen en pruebas: usa --env=pruebas.");
    const env = resolveScriptEnvironment({ argv, writes: true });
    if (env.isProduction) throw new Error("Estos negocios solo existen en pruebas.");
    for (const spec of specs) {
        console.log(`\n${spec.name}:`);
        await applySpec(env, spec);
    }
    console.log("\nListo.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error?.message ?? error);
        process.exit(1);
    });
}
