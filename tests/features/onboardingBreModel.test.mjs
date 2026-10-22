import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    buildDynamicQuestions,
    buildSuggestedLocationsFromContext,
    canFinalizeBaseContext,
    areProvidedSourcesReady,
    buildConnectStepRequirements,
    connectStepProgress,
    buildGoogleCalendarAuthUrl,
    buildMicrosoftAuthUrl,
    CONTEXT_FIELD_LABELS,
    DEFAULT_LEAD_FIELDS,
    DYNAMIC_FIELD_PLACEHOLDERS,
    emptyAgendaConfig,
    emptyLocation,
    enforceMeetingRequiredLeadFields,
    isMeetingRequiredLeadField,
    normalizeLeadCaptureFieldsForUi,
    validateAgendaConfig,
    validateInternalBusinessData,
    validateLeadCaptureFields,
    validateLocations,
    validateStylePreference,
} = jiti("../../src/features/onboarding-bre/model/onboardingBreModel.ts");
const { canCreateBreProject } = jiti("../../supabase/functions/_shared/onboarding-access.ts");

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

const field = (overrides = {}) => ({
    key: "industry",
    category: "classification",
    value: "Tecnología",
    origin: "extracted",
    confidence: "high",
    status: "extracted",
    evidence: [],
    ...overrides,
});

const validInternal = {
    averageTicket: { currency: "USD", mode: "single", value: 100 },
    ltv: { currency: "USD", mode: "range", min: 500, max: 1000 },
    cac: { currency: "USD", mode: "single", value: 25 },
    businessModels: ["Suscripción"],
};

test("high-confidence extracted values do not create confirmation questions", () => {
    assert.equal(buildDynamicQuestions([field()]).length, 0);
});

test("inferred values always require confirmation even with high confidence", () => {
    const questions = buildDynamicQuestions([field({ origin: "inferred", status: "inferred" })]);
    assert.equal(questions.length, 1);
    assert.equal(questions[0].reason, "confirmation");
});

test("questions are only generated for the eleven permitted context fields", () => {
    const questions = buildDynamicQuestions([
        field({ key: "mission", status: "not_found", value: null }),
        field({ key: "commercial_name", status: "not_found", value: null }),
    ]);
    assert.deepEqual(questions.map((question) => question.fieldKey), ["commercial_name"]);
});

test("context field labels and writing examples are Spanish user-facing text", () => {
    assert.equal(CONTEXT_FIELD_LABELS.communication_tone, "Tono de comunicación");
    assert.equal(CONTEXT_FIELD_LABELS.faqs, "FAQs (preguntas frecuentes) candidatas");
    assert.match(DYNAMIC_FIELD_PLACEHOLDERS.faqs, /¿Qué servicios ofrecen\?/);
});

test("contradictions generate a resolution question and keep alternatives", () => {
    const alternatives = [{ value: "Ecuador" }, { value: "Colombia" }];
    const [question] = buildDynamicQuestions([
        field({ key: "country", contradiction: true, alternatives }),
    ]);
    assert.equal(question.reason, "contradiction");
    assert.deepEqual(question.alternatives, alternatives);
});

test("all internal metrics and a business model are mandatory", () => {
    const errors = validateInternalBusinessData({
        ...validInternal,
        cac: { currency: "USD", mode: "single", value: 0 },
        businessModels: [],
    });
    assert.ok(errors.cac);
    assert.ok(errors.businessModels);
});

test("base context only finalizes with resolved questions and valid internal data", () => {
    assert.equal(canFinalizeBaseContext([field()], validInternal), true);
    assert.equal(canFinalizeBaseContext([field({ origin: "inferred", status: "inferred" })], validInternal), false);
    assert.equal(canFinalizeBaseContext([], validInternal), false);
});

test("provided sources must produce evidence while discovered failures stay complementary", () => {
    const website = { type: "website", origin: "user", status: "completed", url: "https://example.com" };
    const facebook = { type: "facebook", origin: "user", status: "partial", url: "https://facebook.com/example" };
    const discovered = { type: "linkedin", origin: "discovered", status: "platform_blocked", url: "https://linkedin.com/company/example" };

    assert.equal(areProvidedSourcesReady([website, facebook, discovered]), true);
    assert.equal(areProvidedSourcesReady([website, { ...facebook, status: "failed" }]), false);
    assert.equal(areProvidedSourcesReady([website, { ...facebook, status: "failed", retryLimitReached: true }]), true);
});

test("appointments require at least one confirmed location with address and hours", () => {
    assert.deepEqual(validateLocations([]), ["Agrega al menos una sede real."]);

    const location = {
        ...emptyLocation(),
        name: "Matriz",
        address: "Av. Amazonas y Naciones Unidas, Quito",
        hours: "Lunes a viernes de 09:00 a 17:00",
    };
    assert.deepEqual(validateLocations([location]), []);
});

test("location suggestions prioritize scraping context and use Google Maps only as fallback", () => {
    const locations = buildSuggestedLocationsFromContext([
        field({
            key: "possible_agencies",
            category: "locations",
            value: "Agencia Matriz",
        }),
        field({
            key: "visible_addresses",
            category: "locations",
            value: "Agencia Matriz: Av. Contexto 123, Quito",
        }),
        field({
            key: "hours_by_location",
            category: "hours",
            value: "Agencia Matriz: Lunes a viernes 09:00 a 17:00",
        }),
        field({
            key: "google_maps_links",
            category: "locations",
            value: "Agencia Matriz - Av. Google 999 - Horario: Lunes a viernes 10:00 a 18:00 - https://www.google.com/maps/place/Agencia+Matriz",
        }),
        field({
            key: "google_maps_links",
            category: "locations",
            value: "https://maps.app.goo.gl/example",
        }),
    ]);

    const matriz = locations.find((location) => location.name === "Matriz");
    assert.ok(matriz);
    assert.match(matriz.address, /Contexto 123/);
    assert.match(matriz.hours, /09:00/);
    assert.doesNotMatch(matriz.hours, /10:00/);
    assert.equal(matriz.googleMapsUrl, "https://www.google.com/maps/place/Agencia+Matriz");

    const mapsOnly = locations.find((location) => location.name === "Ubicación sugerida 2");
    assert.ok(mapsOnly);
    assert.equal(mapsOnly.googleMapsUrl, "https://maps.app.goo.gl/example");
});

test("agenda validation enforces intervals, duration, capacity and enabled days", () => {
    const agenda = emptyAgendaConfig("America/Guayaquil");
    assert.deepEqual(validateAgendaConfig(agenda), []);

    const invalidAgenda = {
        ...agenda,
        startIntervalMinutes: 10,
        durationMinutes: 0,
        capacityPerSlot: 0,
        weeklyHours: agenda.weeklyHours.map((day) => ({ ...day, enabled: false })),
    };
    const errors = validateAgendaConfig(invalidAgenda);
    assert.ok(errors.some((error) => error.includes("intervalo")));
    assert.ok(errors.some((error) => error.includes("duración")));
    assert.ok(errors.some((error) => error.includes("cupos")));
    assert.ok(errors.some((error) => error.includes("día")));
});

test("lead fields let the user decide which enabled fields are mandatory", () => {
    const configurableFields = DEFAULT_LEAD_FIELDS.map((field) => ({ ...field, required: false }));
    assert.deepEqual(validateLeadCaptureFields(configurableFields, "meetings"), []);
    assert.deepEqual(validateLeadCaptureFields(configurableFields, "appointments"), []);
});

test("only name and identification can be requested at conversation start", () => {
    const rows = normalizeLeadCaptureFieldsForUi([
        { ...DEFAULT_LEAD_FIELDS[0], captureTiming: "conversation_start", required: true, blocksEarlyFlow: true },
        { ...DEFAULT_LEAD_FIELDS[2], captureTiming: "conversation_start", required: true, blocksEarlyFlow: true },
        { ...DEFAULT_LEAD_FIELDS[3], enabled: true, captureTiming: "conversation_start" },
        { fieldKey: "custom", customKey: "dato_1", label: "profesión", enabled: true,
            required: true, captureTiming: "conversation_start", blocksEarlyFlow: true,
            valueType: "choice", choiceOptions: ["A", "B"] },
    ]);
    assert.equal(rows[0].captureTiming, "conversation_start");
    assert.equal(rows[2].captureTiming, "conversation_start");
    assert.equal(rows[1].captureTiming, "when_scheduling");
    assert.equal(rows[1].blocksEarlyFlow, false);
    assert.equal(rows[3].captureTiming, "when_scheduling");
    assert.equal(rows[3].valueType, "text");
    assert.deepEqual(rows[3].choiceOptions, []);
});

test("only email and city are locked required for meetings", () => {
    assert.equal(isMeetingRequiredLeadField("email", "meetings"), true);
    assert.equal(isMeetingRequiredLeadField("city", "meetings"), true);
    assert.equal(isMeetingRequiredLeadField("phone", "meetings"), false);
    assert.equal(isMeetingRequiredLeadField("full_name", "meetings"), false);
    assert.equal(isMeetingRequiredLeadField("email", "appointments"), false);
    assert.equal(isMeetingRequiredLeadField("city", null), false);
});

test("enforceMeetingRequiredLeadFields forces email and city active+required only for meetings", () => {
    const disabledFields = DEFAULT_LEAD_FIELDS.map((field) => ({ ...field, enabled: false, required: false }));

    const forMeetings = enforceMeetingRequiredLeadFields(disabledFields, "meetings");
    const email = forMeetings.find((field) => field.fieldKey === "email");
    const city = forMeetings.find((field) => field.fieldKey === "city");
    const phone = forMeetings.find((field) => field.fieldKey === "phone");
    assert.deepEqual([email.enabled, email.required], [true, true]);
    assert.deepEqual([city.enabled, city.required], [true, true]);
    assert.deepEqual([phone.enabled, phone.required], [false, false]);

    const forAppointments = enforceMeetingRequiredLeadFields(disabledFields, "appointments");
    assert.ok(forAppointments.every((field) => field.enabled === false && field.required === false));
});

test("style preference accepts only configured emoji modes", () => {
    assert.deepEqual(validateStylePreference({ emojiMode: "moderate" }), []);
    assert.ok(validateStylePreference({ emojiMode: "loud" }).length > 0);
});

const connectStatus = (overrides = {}) => ({
    metaAdsConfigured: false,
    metaCapiConfigured: false,
    googleCalendarConfigured: true,
    microsoftConfigured: false,
    emailProvider: "google",
    calendarProvider: "google",
    notificationsConfigured: true,
    openaiBotConfigured: true,
    ...overrides,
});

test("connect step requirements include business email and calendar for appointments", () => {
    const incomplete = buildConnectStepRequirements(
        connectStatus({ googleCalendarConfigured: false }),
        "appointments",
    );
    const emailCalendar = incomplete.find((i) => i.key === "emailCalendar");
    assert.equal(emailCalendar.label, "Correo y calendario del negocio");
    assert.equal(emailCalendar.done, false);
    assert.equal(emailCalendar.optional, false);

    const complete = buildConnectStepRequirements(connectStatus(), "appointments");
    assert.ok(complete.filter((item) => !item.optional).every((item) => item.done));
});

test("connect step requirements accept Microsoft as the active provider", () => {
    const complete = buildConnectStepRequirements(
        connectStatus({
            googleCalendarConfigured: false,
            microsoftConfigured: true,
            emailProvider: "microsoft",
            calendarProvider: "microsoft",
        }),
        "meetings",
    );
    assert.equal(complete.find((i) => i.key === "emailCalendar").done, true);
});

test("connect step requirements require the active calendar provider for meetings", () => {
    const incomplete = buildConnectStepRequirements(
        connectStatus({
            googleCalendarConfigured: true,
            microsoftConfigured: false,
            emailProvider: "google",
            calendarProvider: "microsoft",
            notificationsConfigured: false,
        }),
        "meetings",
    );
    assert.equal(incomplete.find((i) => i.key === "emailCalendar").done, false);
    assert.equal(incomplete.find((i) => i.key === "notifications").done, false);

    const complete = buildConnectStepRequirements(connectStatus(), "meetings");
    assert.ok(complete.filter((item) => !item.optional).every((item) => item.done));
});

// El negocio trae su propia API key de OpenAI para el bot de n8n (SL-PMO-010).
// Es un requisito bloqueante más del paso de integraciones: sin ella no se
// solicita la activación, porque el asistente no podría responder.
test("connect step requires the business's own OpenAI API key for the bot", () => {
    const missingKey = buildConnectStepRequirements(connectStatus({ openaiBotConfigured: false }), "appointments");
    const openai = missingKey.find((i) => i.key === "openaiBot");
    assert.equal(openai.label, "API key de OpenAI");
    assert.equal(openai.done, false);
    assert.equal(openai.optional, false);
    assert.equal(connectStepProgress(missingKey).done, 2, "faltando la key del bot quedan 2 de 3");

    const withKey = buildConnectStepRequirements(connectStatus(), "appointments");
    assert.ok(connectStepProgress(withKey).complete);
});

test("Telegram and website are optional onboarding requirements", () => {
    const requirements = buildConnectStepRequirements(connectStatus(), "appointments");
    const optionalKeys = requirements.filter((item) => item.optional).map((item) => item.key);
    assert.deepEqual(optionalKeys, ["telegram", "website"]);

    // Las obligatorias van primero: el acordeón abre por la primera pendiente y
    // no debe mandar al negocio a una tarjeta que puede saltarse.
    const requiredKeys = requirements.filter((item) => !item.optional).map((item) => item.key);
    assert.deepEqual(requiredKeys, ["emailCalendar", "notifications", "openaiBot"]);
    assert.equal(requirements.some((item) => item.key === "metaAds" || item.key === "metaCapi"), false);
});

test("trial onboarding does not ask the customer for an OpenAI key", () => {
    const requirements = buildConnectStepRequirements(
        connectStatus({ openaiBotConfigured: false }),
        "appointments",
        { requireOpenAiBot: false },
    );
    assert.equal(requirements.some((item) => item.key === "openaiBot"), false);
    assert.equal(connectStepProgress(requirements).complete, true);
    assert.equal(connectStepProgress(requirements).total, 2);
});

test("connect step progress counts only the required integrations", () => {
    const withoutMeta = connectStepProgress(buildConnectStepRequirements(connectStatus(), "appointments"));
    assert.equal(withoutMeta.total, 3);
    assert.equal(withoutMeta.done, 3);
    assert.equal(withoutMeta.complete, true, "sin Meta el paso se completa igual");
    assert.deepEqual(withoutMeta.missingLabels, []);

    // Meta a medias (solo Ads) tampoco bloquea: CAPI puede quedarse pendiente.
    const halfMeta = connectStepProgress(
        buildConnectStepRequirements(connectStatus({ metaAdsConfigured: true }), "appointments"),
    );
    assert.equal(halfMeta.complete, true);
    assert.equal(halfMeta.total, 3);

    const missingRequired = connectStepProgress(
        buildConnectStepRequirements(connectStatus({ notificationsConfigured: false }), "meetings"),
    );
    assert.equal(missingRequired.complete, false);
    assert.equal(missingRequired.done, 2);
    assert.deepEqual(missingRequired.missingLabels, ["Correos de notificación"]);
});

test("buildGoogleCalendarAuthUrl requests Gmail and Calendar for appointments", () => {
    const url = buildGoogleCalendarAuthUrl("client-abc", "https://example.com/callback", "state-xyz", "appointments");
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(parsed.searchParams.get("client_id"), "client-abc");
    assert.equal(parsed.searchParams.get("redirect_uri"), "https://example.com/callback");
    assert.ok(parsed.searchParams.get("scope").includes("https://www.googleapis.com/auth/gmail.send"));
    assert.ok(parsed.searchParams.get("scope").includes("https://www.googleapis.com/auth/calendar"));
    assert.equal(parsed.searchParams.get("state"), "state-xyz");
    assert.equal(parsed.searchParams.get("access_type"), "offline");
    // `consent` garantiza el refresh_token; `select_account` fuerza el selector
    // de cuenta. Sin este último, Google usa la sesión activa del navegador y un
    // dueño con varias cuentas abiertas conecta la equivocada sin darse cuenta,
    // dejando al bot enviando correos desde su Gmail personal.
    const prompt = parsed.searchParams.get("prompt").split(" ");
    assert.ok(prompt.includes("consent"), "prompt debe pedir consent para obtener refresh_token");
    assert.ok(prompt.includes("select_account"), "prompt debe forzar la elección de cuenta");
    assert.equal(parsed.searchParams.get("response_type"), "code");
});

test("buildGoogleCalendarAuthUrl requests gmail.send + calendar for meetings", () => {
    const url = buildGoogleCalendarAuthUrl("client-abc", "https://example.com/callback", "state-xyz", "meetings");
    const scope = new URL(url).searchParams.get("scope");
    assert.ok(scope.includes("https://www.googleapis.com/auth/gmail.send"));
    assert.ok(scope.includes("https://www.googleapis.com/auth/calendar"));
});

test("buildMicrosoftAuthUrl requests Graph mail calendar meetings and offline_access", () => {
    const url = buildMicrosoftAuthUrl("tenant.example.com", "client-abc", "https://example.com/ms", "state-ms");
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, "https://login.microsoftonline.com/tenant.example.com/oauth2/v2.0/authorize");
    assert.equal(parsed.searchParams.get("client_id"), "client-abc");
    assert.equal(parsed.searchParams.get("redirect_uri"), "https://example.com/ms");
    assert.equal(parsed.searchParams.get("state"), "state-ms");
    const scope = parsed.searchParams.get("scope");
    assert.ok(scope.includes("offline_access"));
    assert.ok(scope.includes("https://graph.microsoft.com/Mail.Send"));
    assert.ok(scope.includes("https://graph.microsoft.com/Calendars.ReadWrite"));
    assert.ok(scope.includes("https://graph.microsoft.com/OnlineMeetings.ReadWrite"));
    assert.ok(scope.includes("https://graph.microsoft.com/User.Read"));
    assert.equal(parsed.searchParams.get("response_type"), "code");
    assert.equal(parsed.searchParams.get("response_mode"), "query");
});

test("BRE project creation accepts a trial inside its onboarding window", () => {
    const nowMs = Date.parse("2026-07-27T14:25:00.000Z");
    assert.equal(canCreateBreProject({
        paymentApproved: false,
        nowMs,
        trial: {
            status: "onboarding",
            onboarding_due_at: "2026-08-03T14:24:55.000Z",
            activation_requested_at: null,
            trial_started_at: null,
        },
    }), true);
});

test("BRE project creation rejects an expired or already activated trial", () => {
    const nowMs = Date.parse("2026-08-03T14:24:55.000Z");
    const trial = {
        status: "onboarding",
        onboarding_due_at: "2026-08-03T14:24:55.000Z",
        activation_requested_at: null,
        trial_started_at: null,
    };
    assert.equal(canCreateBreProject({ paymentApproved: false, trial, nowMs }), false);
    assert.equal(canCreateBreProject({
        paymentApproved: false,
        nowMs: nowMs - 1,
        trial: { ...trial, activation_requested_at: "2026-08-01T00:00:00.000Z" },
    }), false);
});

test("BRE project creation preserves the approved-payment legacy path", () => {
    assert.equal(canCreateBreProject({
        paymentApproved: true,
        trial: null,
    }), true);
});
