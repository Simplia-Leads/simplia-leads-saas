/**
 * What each onboarding clip shows, in wizard order (consumed by
 * record-onboarding-clips.mjs). Each entry:
 *   key        manifest key `<stage>/<sub>` (+ `@appointments|@meetings` when
 *              the screen differs by objective — see onboardingMediaManifest.ts)
 *   stage/sub  what to open (`?paso=&sub=`)
 *   before     optional, unrecorded: state the clip needs
 *   script     the filmed choreography (async, receives the recorder's director)
 *   after      optional, unrecorded: real saves the clip only showed
 *
 * Shared screens are recorded once, with the citas business; the reuniones
 * business only records what is different.
 */

/** Same order as WIZARD_STAGE_ORDER in src/features/onboarding-bre/model/onboardingParts.ts. */
const WIZARD_ORDER = ["before_start", "sources", "processing", "gaps", "internal", "catalog", "qualifying", "objective", "locations", "agenda", "lead_fields", "style", "generate", "review", "connect"];

/** Fictitious answers for the "Revisa lo que encontramos" questions, by context field key. */
const gapAnswers = (business) => {
    const locations = business.locations.map((l) => `${l.name}: ${l.address}`).join(String.fromCharCode(10));
    return {
        phones: `${business.phone} · WhatsApp ${business.whatsapp}`,
        whatsapp: business.whatsapp,
        emails: business.email,
        visible_addresses: locations || "Atendemos solo en línea, por videollamada.",
        possible_branches: locations || "No tenemos sedes físicas.",
        possible_agencies: locations || "No tenemos sedes físicas.",
        hours_by_location: business.locations.map((l) => `${l.name}: ${l.hours}`).join(String.fromCharCode(10)) || business.hours,
        location_hours: business.locations.map((l) => `${l.name}: ${l.hours}`).join(String.fromCharCode(10)) || business.hours,
        primary_city_zone: business.locations.length ? "Norte de Quito y Cumbayá" : "Guayaquil, atendemos todo el Ecuador en línea",
        applicable_legal_country: "Ecuador",
        country: "Ecuador",
        legal_name: `${business.name} S.A.S.`,
        payment_methods: business.payments,
        requirements: business.policies.join(String.fromCharCode(10)),
        offer_categories: [...new Set(business.services.map((s) => s.category))].join(", "),
        products: business.services.map((s) => `${s.name} (${s.price})`).join(String.fromCharCode(10)),
        primary_conversion_channel: "WhatsApp",
    };
};

/** Answers the current question: confirms a suggestion when there is one, otherwise types a fictitious answer. */
const answerCurrentGap = async (d, business, { filmed }) => {
    const page = d.page;
    const area = page.locator("textarea[id^='gap-']").first();
    if (!(await area.isVisible().catch(() => false))) return false;
    const fieldKey = ((await area.getAttribute("id")) || "").replace(/^gap-/, "");
    const confirm = page.getByRole("button", { name: /Confirmar sugerencia/ });
    const before = await page.getByText(/Pregunta \d+ de \d+/).first().textContent().catch(() => "");
    if (await confirm.isEnabled().catch(() => false)) {
        if (filmed) await d.click(confirm, { after: 400 });
        else await confirm.click();
    } else {
        const answer = gapAnswers(business)[fieldKey] || "Por ahora no aplica a nuestro negocio.";
        if (filmed) await d.type(area, answer, { delay: 22 });
        else await area.fill(answer);
        const save = page.getByRole("button", { name: /Guardar y continuar/ });
        if (filmed) await d.click(save, { after: 400 });
        else await save.click();
    }
    // Wait for the next question (or the closing screen) to replace this one.
    await page.waitForFunction((prev) => {
        const node = [...document.querySelectorAll("p")].find((p) => /Pregunta \d+ de \d+/.test(p.textContent || ""));
        return !node || node.textContent !== prev;
    }, before, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(filmed ? 1200 : 600);
    return true;
};

/**
 * Adds and fills catalog item `index` of the "Qué vendes" editor. Its labels
 * are not linked to their inputs, so fields are found by placeholder and by
 * order inside the items section (two selects per card: Tipo, Moneda; two
 * number inputs: Precio desde, Precio hasta).
 */
const fillCatalogItem = async (d, service, index, { filmed }) => {
    const page = d.page;
    const section = page.locator("section").filter({ has: page.getByRole("button", { name: /Agregar producto o servicio/ }) }).first();
    const add = section.getByRole("button", { name: /Agregar producto o servicio/ });
    if (filmed) await d.click(add, { after: 700 });
    else await add.click();
    const type = (locator, text, delay) => (filmed ? d.type(locator, text, { delay }) : locator.fill(String(text)));
    await type(section.getByPlaceholder("Ej. Crédito automotriz").nth(index), service.name, 45);
    const kind = section.getByRole("combobox").nth(index * 2);
    if (filmed) await d.select(kind, "Servicio");
    else {
        await kind.click();
        await page.getByRole("option", { name: "Servicio", exact: true }).click();
    }
    await type(section.getByPlaceholder("Ej. Créditos").nth(index), service.category, 45);
    await type(section.locator("input[type='number']").nth(index * 2), service.amount, 110);
    await type(section.getByPlaceholder("Ej. desde, por sesión").nth(index), service.note, 45);
    await type(section.getByPlaceholder(/Requisitos, condiciones/).nth(index), service.description, 18);
    if (filmed) await d.pause(500);
};

export const clipsFor = (business, { siteUrl }) => {
    const isAppointments = business.objective === "appointments";
    const clips = [
        {
            key: "before_start/main",
            stage: "before_start",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.pause(900);
                await d.click(page.getByRole("button", { name: /Qué tener a mano/ }), { after: 1600 });
                await d.scrollTo(page.getByText("Las claves se pegan solo en la plataforma"), { after: 1200 });
                await d.click(page.getByRole("button", { name: /Empezar con mi negocio/ }), { after: 1500 });
            },
        },
        {
            key: "sources/main",
            stage: "sources",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("Pega el enlace de tu página web");
                await d.type(page.locator("#source-website"), `https://${business.displayUrl}`, { delay: 60 });
                await d.caption("Si tienes redes, agrégalas (opcional)");
                await d.click(page.getByRole("button", { name: /Agregar redes sociales/ }), { after: 900 });
                await d.type(page.locator("#source-instagram"), `https://instagram.com/${business.slug.replace(/-/g, "")}`, { delay: 40 });
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Guardar y leer mi información/ }));
                await d.pause(1400);
            },
            // Re-recording after the real save: start from an empty field and
            // drop the draft afterwards — never save or scrape again.
            async rerecordPrepare(d) {
                await d.page.locator("#source-website").fill("");
                await d.page.waitForTimeout(400);
            },
            async rerecordAfter(d) {
                const discard = d.page.getByRole("button", { name: /Descartar cambios/ });
                if (await discard.isVisible().catch(() => false)) await discard.click();
                await d.page.waitForTimeout(500);
            },
            // The clip showed the display URL; the real save scrapes the R2 copy.
            async after(d) {
                const page = d.page;
                await page.locator("#source-website").fill(siteUrl);
                const instagram = page.locator("#source-instagram");
                if (await instagram.isVisible().catch(() => false)) await instagram.fill("");
                await page.getByRole("button", { name: /Guardar y leer mi información/ }).click();
                await page.waitForURL(/paso=processing/, { timeout: 60000 }).catch(() => {});
                await page.waitForTimeout(2500);
            },
        },
        {
            key: "processing/main",
            stage: "processing",
            shared: true,
            // Setup mode (the business that does not film this): wait for the
            // analysis to finish, reloading, before the next screens need it.
            async setupScript(d) {
                const page = d.page;
                // Once the analysis ends the wizard leaves "processing" by itself
                // (to ?paso=gaps), so the button below may never be shown.
                const ready = page.getByRole("button", { name: /Revisar lo que encontramos/ });
                for (let i = 0; i < 40; i += 1) {
                    if (!page.url().includes("paso=processing")) return;
                    if (await ready.isVisible().catch(() => false)) return;
                    await page.waitForTimeout(15000);
                    await page.reload({ waitUntil: "domcontentloaded" });
                    await page.waitForTimeout(4000);
                }
                throw new Error("El análisis no terminó en 10 minutos.");
            },
            async script(d) {
                const page = d.page;
                await d.caption("Leemos tu web: tarda unos minutos");
                await d.pause(2200);
                await d.point(page.locator("section[aria-labelledby='onboarding-step-title'] .shadow-card").first());
                await d.pause(2000);
                await d.caption("Mientras tanto puedes seguir con los demás pasos");
                await d.pause(2600);
                await d.caption("");
            },
        },
        {
            key: "gaps/main",
            stage: "gaps",
            shared: true,
            // Same screen for both objectives. The clinic answered its questions
            // before the framing was fixed, and a finished Gaps can't be reopened,
            // so this one is filmed with the accounting firm.
            recordWith: "meetings",
            async script(d) {
                await d.caption("Revisa y completa lo que faltó");
                await d.alignTop(d.page.getByText(/Pregunta \d+ de \d+/).first());
                await answerCurrentGap(d, business, { filmed: true });
                await d.alignTop(d.page.getByText(/Pregunta \d+ de \d+/).first()).catch(() => {});
                await d.pause(1500);
                await d.caption("");
            },
            async after(d) {
                for (let i = 0; i < 25; i += 1) {
                    if (!(await answerCurrentGap(d, business, { filmed: false }))) break;
                }
            },
        },
        // --- Tus números de venta: four sub-modules, one draft, saved in the last clip.
        {
            key: "internal/modelo",
            stage: "internal",
            sub: "modelo",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("Marca cómo gana dinero tu negocio");
                for (const model of business.businessModels) {
                    await d.click(page.locator("label").filter({ hasText: new RegExp(`^${model}$`) }).first(), { after: 500 });
                }
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Siguiente: Ticket promedio/ }));
                await d.pause(900);
            },
        },
        {
            key: "internal/ticket",
            stage: "internal",
            sub: "ticket",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("Escribe tu ticket promedio");
                await d.type(page.locator("#averageTicket"), String(business.metrics.ticket), { delay: 120 });
                await d.caption("¿No lo sabes? Calcúlalo");
                await d.click(page.getByRole("button", { name: /Calcúlalo conmigo/ }), { after: 900 });
                await d.type(page.locator("#calc-ticket-sales"), String(business.metrics.ticketSales), { delay: 90 });
                await d.type(page.locator("#calc-ticket-count"), String(business.metrics.ticketCount), { delay: 120 });
                await d.pause(900);
                await d.click(page.getByRole("button", { name: "Usar este valor" }), { after: 1000 });
                await d.caption("");
            },
        },
        {
            key: "internal/ltv",
            stage: "internal",
            sub: "ltv",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("LTV: lo que te deja un cliente en total");
                await d.click(page.getByRole("button", { name: /Calcúlalo conmigo/ }), { after: 900 });
                await d.type(page.locator("#calc-ltv-frequency"), String(business.metrics.purchasesPerYear), { delay: 120 });
                await d.type(page.locator("#calc-ltv-years"), String(business.metrics.years), { delay: 120 });
                await d.pause(900);
                await d.click(page.getByRole("button", { name: "Usar este valor" }), { after: 1100 });
                await d.caption("");
            },
        },
        {
            key: "internal/cac",
            stage: "internal",
            sub: "cac",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("CAC: lo que te cuesta un cliente nuevo");
                await d.click(page.getByRole("button", { name: /Calcúlalo conmigo/ }), { after: 900 });
                await d.type(page.locator("#calc-cac-ads"), String(business.metrics.adSpend), { delay: 100 });
                await d.type(page.locator("#calc-cac-other"), String(business.metrics.otherSpend), { delay: 100 });
                await d.type(page.locator("#calc-cac-customers"), String(business.metrics.newCustomers), { delay: 120 });
                await d.pause(800);
                await d.click(page.getByRole("button", { name: "Usar este valor" }), { after: 900 });
                await d.caption("");
                await d.click(page.getByRole("button", { name: /Guardar mis números/ }), { after: 2500 });
            },
        },
        // --- Qué vendes
        {
            key: "catalog/fichas",
            stage: "catalog",
            sub: "fichas",
            shared: true,
            // One service on camera (~20 s; two made a 42 s loop). It is typed
            // after whatever the business already saved, so a re-record works too.
            async script(d) {
                const existing = await d.page.getByPlaceholder("Ej. Crédito automotriz").count();
                await d.caption("Agrega lo que vendes, uno por uno");
                await fillCatalogItem(d, business.services[existing % business.services.length], existing, { filmed: true });
                await d.caption("");
                await d.point(d.page.getByRole("button", { name: /Subir documentos \(opcional\)/ }));
                await d.pause(900);
            },
            // The rest of the services, typed off-camera, so the business has its full catalog.
            async after(d) {
                for (let i = 1; i < business.services.length; i += 1) await fillCatalogItem(d, business.services[i], i, { filmed: false });
            },
            // A re-record must not leave a duplicated sixth service behind.
            async rerecordAfter(d) {
                const discard = d.page.getByRole("button", { name: /Descartar cambios/ });
                if (await discard.isVisible().catch(() => false)) await discard.click();
                await d.page.waitForTimeout(500);
            },
        },
        {
            key: "catalog/documentos",
            stage: "catalog",
            sub: "documentos",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("¿Tienes un catálogo o lista de precios? Súbelo");
                await d.point(page.getByText("Descarga la plantilla de Excel"));
                await d.pause(1200);
                await d.uploadVia(page.getByRole("button", { name: /Subir documento/ }), business.catalogFile, { after: 1500 });
                await page.getByText(new RegExp(business.catalogFileName.replace(/\./g, "\\."))).first().waitFor({ timeout: 60000 }).catch(() => {});
                await d.pause(1500);
                await d.caption("");
                await d.click(page.getByRole("button", { name: /Guardar lo que vendo/ }), { after: 2500 });
            },
        },
        // --- Tu asistente
        {
            key: "qualifying/main",
            stage: "qualifying",
            shared: true,
            // Comboboxes inside the question card, in DOM order: answer type,
            // then per option its destination and its "guardar en la ficha".
            async script(d) {
                const page = d.page;
                const q = business.qualifying;
                await d.caption("Activa las preguntas filtro");
                await d.click(page.getByRole("switch").first(), { after: 700 });
                await d.click(page.getByRole("button", { name: /Agregar pregunta/ }), { after: 900 });
                await d.caption("Escribe la pregunta y sus opciones");
                await d.type(page.getByPlaceholder("Ej. ¿Qué tipo de seguro estás buscando?"), q.question, { delay: 45 });
                for (let i = 0; i < q.options.length; i += 1) {
                    if (i >= 2) await d.click(page.getByRole("button", { name: /Agregar opción/ }), { after: 600 });
                    await d.type(page.getByPlaceholder(`Ej. opción ${i + 1}`), q.options[i], { delay: 45 });
                    await d.select(page.getByRole("combobox").nth(1 + i * 2), "Puede continuar hacia la agenda");
                }
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Guardar mis preguntas/ }));
                await d.pause(900);
            },
            // Re-recording once saved: delete the question and switch off before
            // filming, then drop that draft so the saved tree stays untouched.
            async rerecordPrepare(d) {
                const page = d.page;
                const remove = page.getByRole("button", { name: /^Eliminar / });
                while (await remove.first().isVisible().catch(() => false)) {
                    await remove.first().click();
                    await page.waitForTimeout(300);
                }
                const toggle = page.getByRole("switch").first();
                if ((await toggle.getAttribute("aria-checked")) === "true") await toggle.click();
                await page.waitForTimeout(400);
            },
            async rerecordAfter(d) {
                const discard = d.page.getByRole("button", { name: /Descartar cambios/ });
                if (await discard.isVisible().catch(() => false)) await discard.click();
                await d.page.waitForTimeout(500);
            },
            // Off-camera: keep each answer as "Producto de interés" and save.
            async after(d) {
                const page = d.page;
                const q = business.qualifying;
                // Cards come back collapsed after a reload: open it first.
                const open = page.getByRole("button", { name: /^Abrir / }).first();
                if (await open.isVisible().catch(() => false)) await open.click();
                await page.waitForTimeout(500);
                // Choosing a capture adds a value picker to that option, which
                // shifts every later combobox: find the next untouched one by text.
                for (let i = 0; i < q.options.length; i += 1) {
                    await page.getByRole("combobox").filter({ hasText: "No guardar en la ficha" }).first().click();
                    await page.getByRole("option", { name: "Producto de interés", exact: true }).click();
                    await page.waitForTimeout(300);
                    const value = page.getByPlaceholder("Valor exacto a guardar").nth(i);
                    if (await value.isVisible().catch(() => false)) await value.fill(q.options[i]);
                }
                await page.getByRole("button", { name: /Guardar mis preguntas/ }).click();
                await page.waitForURL(/paso=objective/, { timeout: 60000 }).catch(() => {});
                await page.waitForTimeout(1500);
            },
        },
        {
            // Each business films its own choice.
            key: `objective/main@${business.objective}`,
            stage: "objective",
            async script(d) {
                const page = d.page;
                const label = isAppointments ? "Citas presenciales" : "Reuniones online";
                await d.caption(isAppointments ? "¿Tus clientes vienen a tu local?" : "¿Atiendes por videollamada?");
                await d.pause(1200);
                await d.click(page.getByRole("radiogroup", { name: "Qué quieres lograr" }).getByText(label, { exact: true }), { after: 1400 });
                await d.caption("");
                await d.click(page.getByRole("button", { name: new RegExp(`Elegir ${label.toLowerCase()}`) }), { after: 2500 });
            },
        },
        {
            key: "locations/main",
            stage: "locations",
            // Only citas has sedes.
            objectiveOnly: "appointments",
            async script(d) {
                const page = d.page;
                const [first] = business.locations;
                // A time input takes typed digits differently per locale: point at it, then set it.
                const setTime = async (locator, value) => {
                    await d.point(locator);
                    await locator.fill(value);
                    await d.pause(350);
                };
                await d.caption("Una sede a la vez: nombre y dirección");
                await d.type(page.getByPlaceholder("Ej. Sede Norte").first(), first.name, { delay: 55 });
                await d.type(page.getByPlaceholder("Dirección completa, ciudad y referencia").first(), `${first.address}. ${first.reference}`, { delay: 18 });
                await d.caption("Su horario: el primer día y cópialo");
                const times = page.locator("input[type='time']");
                await setTime(times.nth(0), "08:00");
                await setTime(times.nth(1), "18:00");
                await d.click(page.getByRole("button", { name: /Usar el horario del primer día/ }), { after: 900 });
                await d.click(page.getByRole("checkbox", { name: "Sábado" }), { after: 500 });
                await setTime(times.nth(10), "08:00");
                await setTime(times.nth(11), "13:00");
                await d.type(page.getByPlaceholder(/Notas opcionales por sede/).first(), "Atención solo con cita previa. Parqueadero gratuito.", { delay: 25 });
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Agregar sede/ }));
                await d.pause(900);
            },
            // Off-camera: the second sede, then the real save.
            async after(d) {
                const page = d.page;
                for (const location of business.locations.slice(1)) {
                    await page.getByRole("button", { name: /Agregar sede/ }).click();
                    await page.waitForTimeout(600);
                    await page.getByPlaceholder("Ej. Sede Norte").first().fill(location.name);
                    await page.getByPlaceholder("Dirección completa, ciudad y referencia").first().fill(`${location.address}. ${location.reference}`);
                    await page.getByPlaceholder(/Notas opcionales por sede/).first().fill("Atención solo con cita previa.");
                }
                await page.getByRole("button", { name: /Guardar mis sedes/ }).click();
                await page.waitForURL(/paso=agenda/, { timeout: 90000 }).catch(() => {});
                await page.waitForTimeout(1500);
            },
        },
        {
            key: "agenda/main@appointments",
            stage: "agenda",
            objectiveOnly: "appointments",
            async script(d) {
                const page = d.page;
                await d.caption("Cada cuánto empieza una cita");
                await d.select(page.locator("#agenda-interval"), "Cada 30 minutos");
                await d.caption("Cuántos pacientes a la misma hora");
                await d.select(page.locator("#agenda-capacity"), "2 clientes");
                await d.type(page.locator("#agenda-notes"), "No agendamos feriados nacionales.", { delay: 30 });
                await d.caption("Así se verán tus horas disponibles");
                await d.pause(2000);
                await d.caption("");
                await d.click(page.getByRole("button", { name: /Guardar mis reglas/ }), { after: 2500 });
            },
        },
        // --- Datos que pedirá. Each standard row = a locked input named after
        // the data + "Pedirlo"/"Obligatorio" checkboxes inside <label>s.
        {
            key: `lead_fields/estandar@${business.objective}`,
            stage: "lead_fields",
            sub: "estandar",
            async script(d) {
                const page = d.page;
                const row = (label) => page.getByRole("textbox", { name: label, exact: true })
                    .locator("xpath=ancestor::div[.//label[contains(., 'Obligatorio')]][1]");
                await d.caption("Marca qué datos pedir y cuáles son obligatorios");
                for (const label of business.leadFields.required) {
                    const box = row(label).getByRole("checkbox", { name: "Obligatorio" });
                    // Some data is locked as required for meetings (disabled, already checked).
                    if (!(await box.isEnabled().catch(() => false)) || (await box.getAttribute("aria-checked")) === "true") continue;
                    await d.click(box, { after: 700 });
                }
                if (business.leadFields.atStart) {
                    await d.caption("Elige cuándo pedirlo");
                    await d.select(row(business.leadFields.atStart).getByRole("combobox"), "Al inicio de la conversación");
                }
                await d.caption("A la derecha ves cómo los pedirá");
                await d.point(page.getByText("Así los pedirá tu asistente"));
                await d.pause(1800);
                await d.caption("");
            },
            // Re-recording once saved: uncheck what the clip will check, then
            // drop that draft so the saved fields stay as they are.
            async rerecordPrepare(d) {
                const page = d.page;
                for (const label of business.leadFields.required) {
                    const box = page.getByRole("textbox", { name: label, exact: true })
                        .locator("xpath=ancestor::div[.//label[contains(., 'Obligatorio')]][1]")
                        .getByRole("checkbox", { name: "Obligatorio" });
                    if ((await box.isEnabled().catch(() => false)) && (await box.getAttribute("aria-checked")) === "true") await box.click();
                }
                await page.waitForTimeout(400);
            },
            async rerecordAfter(d) {
                const discard = d.page.getByRole("button", { name: /Descartar cambios/ });
                if (await discard.isVisible().catch(() => false)) await discard.click();
                await d.page.waitForTimeout(500);
            },
        },
        {
            key: "lead_fields/propios",
            stage: "lead_fields",
            sub: "propios",
            shared: true,
            async script(d) {
                const page = d.page;
                await d.caption("¿Necesitas otro dato? Agrégalo");
                await d.click(page.getByRole("button", { name: /Agregar un dato propio/ }), { after: 800 });
                await d.type(page.getByPlaceholder("Ej. profesión o cantidad de vehículos").last(), business.leadFields.custom, { delay: 50 });
                await d.caption("");
                await d.pause(1200);
                await d.click(page.getByRole("button", { name: /Pedir estos datos/ }), { after: 2500 });
            },
        },
        {
            key: "style/main",
            stage: "style",
            shared: true,
            async script(d) {
                const page = d.page;
                const group = page.getByRole("radiogroup", { name: "Uso de emojis" });
                await d.caption("Mira cómo escribiría con cada opción");
                await d.click(group.getByText("No usar emojis", { exact: true }), { after: 1600 });
                await d.click(group.getByText("Solo en bienvenida o mensajes comerciales", { exact: true }), { after: 1600 });
                await d.click(group.getByText("Usar emojis de forma moderada", { exact: true }), { after: 1800 });
                await d.caption("");
                await d.click(page.getByRole("button", { name: /Así debe escribir/ }), { after: 2500 });
            },
        },
        {
            // The summary differs by objective (sedes vs. reunión).
            key: `generate/main@${business.objective}`,
            stage: "generate",
            async script(d) {
                const page = d.page;
                await d.caption("Revisa todo lo que configuraste");
                await d.pause(1500);
                await d.point(page.getByRole("button", { name: /^Editar / }).first());
                await d.caption("¿Algo cambió? «Editar» te lleva a ese paso");
                await d.pause(1600);
                const legal = page.getByRole("textbox", { name: "Aviso de protección de datos" });
                if (await legal.isVisible().catch(() => false)) {
                    await d.caption("Revisa el aviso de protección de datos");
                    await d.scrollTo(legal, { after: 1800 });
                }
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Crear mi asistente/ }));
                await d.pause(1500);
            },
            // Creating the assistant is the long AI call: off-camera, waiting for it to finish.
            async after(d) {
                const page = d.page;
                const legal = page.getByRole("textbox", { name: "Aviso de protección de datos" });
                if (await legal.isVisible().catch(() => false) && !(await legal.inputValue()).trim()) {
                    await legal.fill("Al compartir sus datos, autoriza su tratamiento para contacto comercial, seguimiento y agendamiento conforme a la Ley Orgánica de Protección de Datos Personales del Ecuador.");
                }
                await page.getByRole("button", { name: /Crear mi asistente/ }).click();
                // The wizard may jump straight to the next step, so wait for either.
                await page.waitForFunction(() => /paso=(connect|review)/.test(location.search)
                    || /Continuar a conectar mis cuentas|Ver revisión técnica/.test(document.body.innerText), null, { timeout: 300000 });
                await page.waitForTimeout(1000);
            },
        },
        // --- Reglas de tiempo de reuniones: two sub-modules, one draft, saved in the second.
        {
            key: "agenda/horario",
            stage: "agenda",
            sub: "horario",
            objectiveOnly: "meetings",
            async script(d) {
                const page = d.page;
                await d.caption("Marca los días y horas que atiendes");
                for (const day of ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"]) {
                    for (const [edge, value] of [["abre", "09:00"], ["cierra", "17:30"]]) {
                        const input = page.getByRole("textbox", { name: `${day}: ${edge}` }).or(page.getByLabel(`${day}: ${edge}`)).first();
                        await d.point(input);
                        await input.fill(value);
                        await d.pause(250);
                    }
                }
                await d.caption("");
                await d.point(page.getByRole("button", { name: /Siguiente: duración y zona horaria/ }));
                await d.pause(1200);
            },
        },
        {
            key: "agenda/reglas",
            stage: "agenda",
            sub: "reglas",
            objectiveOnly: "meetings",
            async script(d) {
                const page = d.page;
                await d.caption("Cuánto dura cada reunión");
                await d.select(page.locator("#agenda-duration"), "30 minutos");
                await d.select(page.locator("#agenda-interval"), "Cada 30 minutos");
                await d.select(page.locator("#agenda-capacity"), "1 cliente");
                await d.caption("Revisa tu zona horaria");
                await d.type(page.locator("#agenda-timezone"), "America/Guayaquil", { delay: 45 });
                await d.type(page.locator("#agenda-notes"), "Sin reuniones en feriados nacionales.", { delay: 30 });
                await d.caption("Así se verán tus horas disponibles");
                await d.pause(1800);
                await d.caption("");
                await d.click(page.getByRole("button", { name: /Guardar mis reglas/ }), { after: 2500 });
            },
        },
        {
            key: `connect/main@${business.objective}`,
            stage: "connect",
            fullWidth: true,
            async script(d) {
                const page = d.page;
                await d.caption("Conecta tu correo: elige el proveedor");
                await d.point(page.getByText("Enviar correos por").first());
                await d.pause(1400);
                await d.caption("Cada conexión trae su guía paso a paso");
                await d.click(page.getByRole("button", { name: /Ver guía paso a paso/ }).first(), { after: 2200 });
                for (let i = 0; i < 3; i += 1) {
                    await page.keyboard.press("ArrowRight");
                    await d.pause(2800);
                }
                await page.keyboard.press("Escape");
                await d.pause(900);
                await d.caption("");
            },
        },
    ];
    // Shared clips are filmed by one business only (the citas one unless the
    // clip says otherwise). For the other business they still run, unfilmed,
    // so its data is filled and saved like a real onboarding.
    // Run in the wizard's real order (a step can only be saved once the
    // previous ones are); stable sort keeps the sub-module order.
    const stageIndex = (clip) => WIZARD_ORDER.indexOf(clip.stage);
    return clips
        .map((clip, position) => ({ clip, position }))
        .sort((a, b) => stageIndex(a.clip) - stageIndex(b.clip) || a.position - b.position)
        .map(({ clip }) => clip)
        .filter((clip) => !(clip.objectiveOnly && clip.objectiveOnly !== business.objective))
        .map((clip) => {
            if (!clip.shared) return clip;
            const recordedBy = clip.recordWith ?? "appointments";
            return recordedBy === (isAppointments ? "appointments" : "meetings") ? clip : { ...clip, setupOnly: true };
        });
};
