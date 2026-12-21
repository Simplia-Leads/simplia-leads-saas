/**
 * Las pantallas de «Qué preguntar antes» (2026-12-21), iguales en el onboarding y en Ajustes: qué ofrecen y qué ya no.
 * No hay jsdom ni testing-library en el repo, así que las pantallas se comprueban leyendo su código (como el resto de
 * `tests/features`) y la lógica que esconden vive en `tests/domain/qualifyingEditor.test.mjs`. Aquí también: la
 * migración del texto de varias líneas corrida de verdad en PGlite y los dos cambios del servidor.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });

const results = [];
const test = (name, fn) => results.push(Promise.resolve().then(fn).then(
    () => console.log(`ok - ${name}`),
    (error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    },
));

const wizard = read("src/shared/ui/qualifying-flow/QuestionWizard.tsx");
const locationBlock = read("src/shared/ui/qualifying-flow/AnswerLocationBlock.tsx");
const productRelation = read("src/shared/ui/qualifying-flow/ProductRelation.tsx");
const destination = read("src/shared/ui/qualifying-flow/DestinationSelect.tsx");
const exitPanel = read("src/shared/ui/qualifying-flow/ExitLeadFieldsPanel.tsx");
const overview = read("src/shared/ui/qualifying-flow/QualifyingFlowOverview.tsx");
const preview = read("src/shared/ui/qualifying-flow/QualifyingConversationPreview.tsx");
const workspace = read("src/shared/ui/qualifying-flow/QualifyingWorkspace.tsx");
const onboardingStep = read("src/features/onboarding-bre/ui/steps/QualifyingStep.tsx");
const appForm = read("src/features/sales-assistant/ui/BotCatalogForms.tsx");
const appSection = read("src/features/sales-assistant/ui/BotAssistantConfigSection.tsx");

// ---------------------------------------------------------------------------
// 1-2. Tipos de respuesta y «Guardar en la ficha del lead»
// ---------------------------------------------------------------------------
test("solo se ofrecen «Opciones» y «Respuesta libre»; «Varias opciones» ya no se puede elegir", () => {
    assert.match(wizard, /\["single_choice", ListChecks, "Opciones", "El cliente elige una"\]/);
    assert.match(wizard, /\["free_text", MessageSquareText, "Respuesta libre", "Escribe lo que quiera"\]/);
    assert.doesNotMatch(wizard, /Varias opciones|Puede elegir varias/);
    assert.match(wizard, /LEGACY_MULTI_CHOICE_NOTICE/, "la pregunta vieja avisa que cambia al guardar");
    assert.match(wizard, /displayedAnswerKind\(question\)/);
});

test("«Guardar en la ficha del lead (avanzado)» sale de la pantalla sin borrar lo guardado", () => {
    assert.doesNotMatch(wizard, /Guardar en la ficha del lead|Guardar esta respuesta en la ficha|QUALIFYING_PERSISTED_CAPTURES|Valor exacto a guardar/);
    // Los valores viajan con la opción tal cual: las ediciones usan `...option`.
    assert.match(wizard, /option\.optionKey === optionKey \? \{ \.\.\.option, \.\.\.patch \}/);
    assert.match(read("src/domain/bre/qualifyingEditor.ts"), /\.\.\.option, relatedProductName: blankToNull/, "guardar conserva el resto de la opción");
});

// ---------------------------------------------------------------------------
// 3. Sede
// ---------------------------------------------------------------------------
test("la respuesta puede marcarse como sede, solo en citas, con sus campos y su vista previa", () => {
    assert.match(wizard, /isAppointments && \(\s*<AnswerLocationBlock/);
    assert.match(wizard, /const isAppointments = objective === "appointments"/);
    for (const text of ["Esta respuesta es una sede o agencia", "Nombre de la sede *", "Ubicación *", "Horario de atención *",
        "Google Maps (opcional)", "Referencias (opcional)", "Así lo verá el cliente"]) {
        assert.ok(locationBlock.includes(text), text);
    }
    assert.match(locationBlock, /<WeeklyScheduleEditor/, "un horario por día");
    assert.match(locationBlock, /formatLocationForCustomer\(location\)/, "la vista previa usa la misma función que el envío");
    assert.match(locationBlock, /Usar «\{suggestion\.name\}» que encontramos en tu información/);
    assert.match(locationBlock, /otros nombres[^]*«Sinónimos»/, "explica dónde van los otros nombres de la sede");
});

test("desmarcar una sede con datos pide confirmación", () => {
    assert.match(locationBlock, /locationHasUserData\(location, option\.label\)/);
    assert.match(locationBlock, /<AlertDialog open=\{confirming\}/);
    assert.match(locationBlock, /Conservar la sede/);
});

test("cada campo de la sede tiene su etiqueta asociada", () => {
    for (const suffix of ["name", "address", "maps", "refs"]) {
        assert.match(locationBlock, new RegExp(`htmlFor=\\{\`\\$\\{idBase\\}-${suffix}\`\\}`), suffix);
        assert.match(locationBlock, new RegExp(`id=\\{\`\\$\\{idBase\\}-${suffix}\`\\}`), suffix);
    }
    assert.match(locationBlock, /<legend[^>]*>Horario de atención \*<\/legend>/);
    assert.match(locationBlock, /htmlFor=\{`\$\{idBase\}-check`\}/);
});

test("las sedes del scraper solo se ofrecen en el onboarding, que es quien las tiene", () => {
    assert.match(onboardingStep, /buildSuggestedLocationsFromContext\(project\.contextFields\)/);
    assert.match(onboardingStep, /objective === "appointments"/);
    assert.doesNotMatch(appForm, /buildSuggestedLocationsFromContext/);
});

// ---------------------------------------------------------------------------
// 4. «Puede continuar hacia la cita»
// ---------------------------------------------------------------------------
test("«Puede continuar hacia la cita» se desactiva con su explicación, también en «Después de» y «Sin respuesta clara»", () => {
    assert.match(destination, /disabled=\{Boolean\(qualifyBlocked\) && value\.kind !== "qualify"\}/);
    assert.match(destination, /aria-describedby=\{describedBy\}/);
    assert.match(wizard, /qualifyBlocked=\{blocked\}/);
    assert.match(wizard, /describedBy=\{blocked \? blockedHelpId : undefined\}/);
    assert.match(wizard, /id=\{blockedHelpId\}/);
    assert.match(wizard, /QUALIFY_BLOCKED_MESSAGE/);
    assert.match(wizard, /Camino sin sede: \{qualifyState\.path\}/);
    // Las tres clases de salida pasan por el mismo `exitsOfQuestion.map`.
    assert.match(wizard, /exit\.ref\.exit === "fallback" \? "Si no responde ninguna opción clara"/);
    assert.match(wizard, /"Después de su respuesta"/);
    const editor = read("src/domain/bre/qualifyingEditor.ts");
    assert.match(editor, /Marca esta respuesta como sede y completa sus datos, o haz que el cliente pase antes por una sede\./);
});

test("al desmarcar una sede, la salida que ya no vale se avisa en esa respuesta y no se cambia sola", () => {
    assert.match(wizard, /wrongQualify/);
    assert.match(overview, /invalidQualifyExits\(tree, objective\)/);
    assert.match(overview, /No puede continuar hacia la cita/);
    assert.doesNotMatch(read("src/domain/bre/qualifyingEditor.ts").split("export const invalidQualifyExits")[1].split("\n// ----")[0], /setExitDestination|outcome:/);
});

// ---------------------------------------------------------------------------
// 5. Producto
// ---------------------------------------------------------------------------
test("«¿Relacionar este flujo con un producto?» va bajo «Pedir datos» y solo en salidas que pasan al equipo", () => {
    const handoffBlock = wizard.slice(wizard.indexOf('exit.destination.kind === "handoff" && ('));
    assert.ok(handoffBlock.indexOf("Pedir datos antes de pasar al equipo") < handoffBlock.indexOf("<ProductRelation"));
    assert.match(productRelation, /PRODUCT_RELATION_LABEL/);
    assert.match(productRelation, /PRODUCT_NO_CATALOG_MESSAGE/);
    assert.match(productRelation, /Ir a Productos/);
    assert.match(productRelation, /missingProductMessage\(state\.name\)/);
    assert.match(productRelation, /checked \? PRODUCT_HELP_RELATED : PRODUCT_HELP_UNRELATED/);
    assert.match(wizard, /onOpenProducts=\{onOpenProducts\}/);
});

test("no se sugiere activar «Pedir datos» al relacionar un producto (decisión del dueño)", () => {
    assert.doesNotMatch(productRelation, /Pedir datos/);
    assert.doesNotMatch(read("src/domain/bre/qualifyingEditor.ts"), /collectDataBeforeHandoff: true|setExitCollectsData/);
});

test("el onboarding lleva a «Productos» y vuelve; Ajustes cambia de pestaña", () => {
    assert.match(onboardingStep, /next\.set\("paso", "business\.catalog"\)/);
    assert.match(onboardingStep, /next\.set\("volver", "funnel\.qualifying"\)/);
    assert.match(appSection, /<Tabs value=\{tab\} onValueChange=\{setTab\}>/);
    assert.match(appSection, /onOpenProducts=\{\(\) => setTab\('catalog'\)\}/);
});

// ---------------------------------------------------------------------------
// 6-7. Datos por salida y «No aplica»
// ---------------------------------------------------------------------------
test("hacia la reunión, correo y ciudad aparecen obligatorios y fijos con su razón; hacia el equipo, opcionales", () => {
    assert.match(exitPanel, /Se piden siempre hacia la reunión/);
    assert.match(exitPanel, /MEETING_REQUIRED_REASON/);
    assert.match(exitPanel, /optionalToTeam\(field\)/);
    assert.match(exitPanel, />Opcional<\/span>/);
    assert.match(exitPanel, /TEAM_OPTIONAL_NOTE/);
    assert.doesNotMatch(exitPanel, /Si lo pides, es obligatorio/, "hacia el equipo nunca frenan el paso");
});

test("«No aplica» aclara que el lead queda como desinteresado", () => {
    assert.match(destination, /DISQUALIFY_LABEL/);
    assert.match(wizard, /DISQUALIFY_NOTE/);
    const editor = jiti("../../src/domain/bre/qualifyingEditor.ts");
    assert.match(editor.DISQUALIFY_LABEL, /desinteresado/);
    assert.match(editor.DISQUALIFY_NOTE, /desinteresado/);
});

// ---------------------------------------------------------------------------
// 8. Texto de varias líneas
// ---------------------------------------------------------------------------
test("la respuesta es un campo de varias líneas con su ayuda", () => {
    assert.match(wizard, /<Textarea[^]*aria-label=\{`Respuesta \$\{index \+ 1\}`\}/);
    assert.match(wizard, /maxLength=\{QUALIFYING_ANSWER_MAX_LENGTH\}/);
    assert.match(wizard, /aria-describedby=\{`answer-help-\$\{question\.nodeKey\}`\}/);
    assert.match(wizard, /\{ANSWER_TEXT_HELP\}/);
    assert.equal(jiti("../../src/domain/bre/qualifyingEditor.ts").ANSWER_TEXT_HELP,
        "La primera línea es el nombre de la respuesta. Las demás son detalles que también lee el cliente.");
});

test("el servidor conserva los saltos de línea de la respuesta y solo normaliza CRLF", () => {
    const api = read("supabase/functions/onboarding-bre-api/index.ts");
    assert.match(api, /label: String\(option\?\.label \|\| ""\)\.replace\(\/\\r\\n\?\/g, "\\n"\)\.trim\(\)/);
    const normalize = (value) => String(value || "").replace(/\r\n?/g, "\n").trim();
    assert.equal(normalize("  Sede Norte\r\nAv. 1\rPiso 2 "), "Sede Norte\nAv. 1\nPiso 2");
    // El texto completo llega al compilador y al cliente por la misma función.
    const tree = jiti("../../src/domain/bre/qualifyingTree.ts");
    const mirror = jiti("../../supabase/functions/_shared/qualifying-tree.ts");
    for (const lib of [tree, mirror]) {
        assert.equal(lib.QUALIFYING_ANSWER_NAME_MAX_LENGTH, 120);
        assert.equal(lib.QUALIFYING_ANSWER_MAX_LENGTH, 600);
    }
});

// ---------------------------------------------------------------------------
// 9. Obligatorias: sin interruptores; estado vacío
// ---------------------------------------------------------------------------
test("ya no hay interruptor para activar o saltar las preguntas, ni en el onboarding ni en Ajustes", () => {
    assert.doesNotMatch(onboardingStep, /"activar"|Activar o continuar sin preguntas|No, continuar sin preguntas|setDecision|choose\(/);
    assert.match(onboardingStep, /const SUB_STEPS = \["como_funciona", "que_configuraras", "destinos", "para_que_sirven", "como_se_numeran", "recomendacion", "configurar", "como_conversa"\] as const;/);
    assert.doesNotMatch(appForm, /qualifying-enabled|<Switch|setEnabled|¿Quieres que el asistente haga preguntas/);
    assert.match(onboardingStep, /onSaved: \(\) => void/);
});

test("el estado vacío explica para qué sirven las preguntas y ofrece el ejemplo del objetivo", () => {
    assert.match(overview, /QUALIFYING_PURPOSE/);
    assert.match(overview, /qualifyingExampleFor\(objective\)/);
    assert.match(overview, /Empezar con este ejemplo/);
    assert.match(read("src/shared/ui/qualifying-flow/QualifyingFlowEditor.tsx"), /onUseExample=\{\(\) => apply\(addQualifyingExample\(tree, objective\)\)\}/);
});

// ---------------------------------------------------------------------------
// 10. Aviso de la 4.ª pregunta
// ---------------------------------------------------------------------------
test("el aviso de la 4.ª pregunta se ve en la pregunta, en su editor y encima de la lista, sin bloquear", () => {
    assert.match(overview, /deepQuestion\?\.nodeKey === question\.nodeKey/);
    assert.match(overview, /DEEP_QUESTION_WARNING_MESSAGE/);
    assert.match(wizard, /isDeep && \(/);
    assert.match(workspace, /collectQualifyingWarnings\(tree, fields\)/);
    assert.doesNotMatch(read("src/domain/bre/qualifyingEditor.ts"), /DEEP_QUESTION/, "el aviso no entra a los errores que bloquean guardar");
});

// ---------------------------------------------------------------------------
// 11. Vista previa
// ---------------------------------------------------------------------------
test("la vista previa usa los pasos del dominio (viñetas, sede completa y saltos de línea) en onboarding y Ajustes", () => {
    assert.match(preview, /previewStepsForRoute\(tree, route\.steps\)/);
    assert.match(preview, /`• \$\{option\}`/);
    assert.match(workspace, /<QualifyingConversationPreview/);
    assert.match(workspace, /xl:grid-cols-\[minmax\(0,1\.35fr\)_minmax\(340px,0\.65fr\)\]/, "a la derecha si cabe; si no, debajo");
    assert.match(read("src/shared/ui/onboarding/examples/WhatsAppChatPreview.tsx"), /whitespace-pre-line/);
});

// ---------------------------------------------------------------------------
// 13. «Tus sedes» y «Datos que pedirá» desaparecen
// ---------------------------------------------------------------------------
test("los dos pasos viejos no tienen pantalla, ni etiqueta, ni ayuda, ni texto", () => {
    for (const file of ["src/features/onboarding-bre/ui/steps/LocationsStep.tsx", "src/features/onboarding-bre/ui/steps/LeadFieldsStep.tsx",
        "src/shared/ui/qualifying/QualifyingTreeEditor.tsx", "src/features/onboarding-bre/ui/shared/WeeklyScheduleEditor.tsx"]) {
        assert.equal(existsSync(path.join(root, file)), false, `${file} debía borrarse o moverse`);
    }
    const parts = jiti("../../src/features/onboarding-bre/model/onboardingParts.ts");
    const copy = jiti("../../src/features/onboarding-bre/model/onboardingStepCopy.ts").ONBOARDING_STEP_COPY;
    const help = jiti("../../src/features/onboarding-bre/model/onboardingHelpKnowledge.ts");
    for (const legacy of ["locations", "lead_fields"]) {
        assert.equal(parts.WIZARD_STAGE_ORDER.includes(legacy), false, legacy);
        assert.equal(parts.ONBOARDING_PARTS.flatMap((part) => part.stages).includes(legacy), false, legacy);
        assert.equal(copy[legacy], undefined, legacy);
        assert.equal(parts.STAGE_SHORT_LABELS[legacy], undefined, legacy);
        assert.equal(parts.isWizardStage(legacy), false, legacy);
        assert.equal(parts.isLegacyWizardStage(legacy), true, "el enlace viejo se reconoce");
    }
    assert.equal(parts.resolveLegacyStage("locations"), "agenda");
    assert.equal(parts.resolveLegacyStage("lead_fields"), "qualifying");
    const journey = jiti("../../src/features/onboarding-bre/model/onboardingJourney.ts");
    assert.equal(journey.normalizeOnboardingRouteId("locations"), "funnel.schedule", "?paso=locations aterriza en la agenda");
    assert.equal(journey.normalizeOnboardingRouteId("lead_fields"), "funnel.qualifying");
    assert.equal(journey.normalizeOnboardingRouteId("funnel.locations"), "funnel.locations", "la ruta v2 vieja no da error");
    assert.equal(journey.stageForRouteId("funnel.locations"), "agenda");
    assert.equal(journey.stageForRouteId("funnel.lead-data"), "qualifying");
    const texts = JSON.stringify([parts.STAGE_SHORT_LABELS, copy, parts.ONBOARDING_PARTS]);
    assert.doesNotMatch(texts, /Tus sedes|Datos que pedirá/);
    for (const entry of help.ONBOARDING_HELP_KNOWLEDGE) assert.doesNotMatch(JSON.stringify(entry), /Tus sedes|Datos que pedirá/);
    for (const file of ["GenerateStep", "ObjectiveStep", "ProjectWizard"]) {
        const source = read(`src/features/onboarding-bre/ui/${file === "ProjectWizard" ? "" : "steps/"}${file}.tsx`);
        assert.doesNotMatch(source, /Tus sedes|Datos que pedirá|LocationsStep|LeadFieldsStep/, file);
    }
});

test("el mensaje de error de la API de sedes no puede aparecer en pantalla", () => {
    for (const file of ["src/features/onboarding-bre/ui/steps/QualifyingStep.tsx", "src/features/onboarding-bre/ui/ProjectWizard.tsx"]) {
        assert.doesNotMatch(read(file), /saveLocations/, file);
    }
    assert.doesNotMatch(read("src/features/sales-assistant/ui/BotStructuredForms.tsx"), /LocationsForm/);
    assert.doesNotMatch(appSection, /Sedes y horarios|LocationsForm/);
});

test("en Ajustes la pestaña se llama «Qué preguntar antes» y ya no hay pestaña de sedes", () => {
    assert.match(appSection, /<TabsTrigger value="qualifying">Qué preguntar antes<\/TabsTrigger>/);
    assert.doesNotMatch(appSection, /value="locations"/);
});

// ---------------------------------------------------------------------------
// 15. Móvil y accesibilidad
// ---------------------------------------------------------------------------
test("sin anchos fijos que desborden a 375 px y con el foco y las etiquetas cuidados", () => {
    for (const [name, source] of Object.entries({ locationBlock, productRelation, workspace, preview })) {
        assert.doesNotMatch(source, /\bw-\[(?:[4-9]\d\d|\d{4,})px\]|\bmin-w-\[(?:[4-9]\d\d)px\]/, `${name} no fija anchos grandes`);
    }
    assert.match(wizard, /sm:grid-cols-\[minmax\(0,1fr\)_minmax\(240px,320px\)\]/, "en móvil la salida apila el texto y el selector");
    // Medido en un navegador a 375 px: estos cuatro desbordaban la pantalla.
    assert.match(locationBlock, /<fieldset className="grid min-w-0 grid-cols-\[minmax\(0,1fr\)\]/);
    assert.match(read("src/shared/ui/forms/WeeklyScheduleEditor.tsx"), /grid-cols-\[minmax\(0,1fr\)_minmax\(0,1fr\)\]/);
    assert.match(read("src/shared/ui/forms/WeeklyScheduleEditor.tsx"), /whitespace-normal[^"]*text-primary" onClick=\{copyFirstOpenDay\}/);
    assert.match(read("src/shared/ui/qualifying/QualifyingMapDiagram.tsx"), /flex flex-wrap items-center gap-1" aria-label="Controles del mapa"/);
    assert.match(productRelation, /<Label htmlFor=\{selectId\}/);
    assert.match(productRelation, /htmlFor=\{`\$\{idBase\}-check`\}/);
    assert.match(productRelation, /aria-describedby=\{helpId\}/);
    assert.match(wizard, /aria-label=\{`Respuesta \$\{index \+ 1\}`\}/);
});

// ---------------------------------------------------------------------------
// Migración y servidor
// ---------------------------------------------------------------------------
const migration = read("supabase/migrations/20261221120000_qualifying_option_label_lines.sql");
const freshDb = async () => {
    const db = new PGlite();
    await db.exec(`
        create schema bre;
        create table bre.qualifying_options (
            id serial primary key,
            option_key text not null,
            label text not null check (char_length(trim(label)) between 1 and 120)
        );
        insert into bre.qualifying_options (option_key, label) values ('opcion_1', 'Antes'), ('opcion_2', 'x');
    `);
    return db;
};
const fails = async (db, sql) => {
    try {
        await db.exec(sql);
    } catch (error) {
        assert.equal(error.code, "23514", error.message);
        return;
    }
    assert.fail(`debía fallar: ${sql}`);
};
const insert = (label) => `insert into bre.qualifying_options (option_key, label) values ('k', $$${label}$$)`;

test("migración: el texto de varias líneas entra y el tope sigue protegiendo al nombre", async () => {
    const db = await freshDb();
    await fails(db, insert("a".repeat(121)));
    await db.exec(migration);
    await db.exec(insert("Sede Norte\nAv. Principal 123\nJunto al parque"));
    await db.exec(insert(`${"n".repeat(120)}\n${"d".repeat(400)}`));
    await fails(db, insert("a".repeat(121)));
    await fails(db, insert(`${"n".repeat(121)}\ndetalle`));
    await fails(db, insert(`Nombre\n${"d".repeat(700)}`));
    await fails(db, insert("   "));
    await fails(db, insert("\nSolo detalle sin nombre".replace(/^\n/, "\n\n")));
    const old = await db.query("select label from bre.qualifying_options order by id limit 2");
    assert.deepEqual(old.rows.map((row) => row.label), ["Antes", "x"], "las filas que ya existían no cambian");
});

test("migración: se aplica dos veces seguidas y no deja el tope viejo de 120", async () => {
    const db = await freshDb();
    await db.exec(migration);
    await db.exec(migration);
    const { rows } = await db.query("select conname from pg_constraint where conrelid = 'bre.qualifying_options'::regclass and contype = 'c'");
    assert.deepEqual(rows.map((row) => row.conname), ["qualifying_options_label_lines_check"]);
});

test("migración: sirve sobre una base vacía sin la tabla vieja de nombre distinto", async () => {
    const db = new PGlite();
    await db.exec("create schema bre; create table bre.qualifying_options (id serial primary key, label text not null);");
    await db.exec(migration);
    await db.exec("insert into bre.qualifying_options (label) values ('Uno\nDos')");
});

test("«volver a una versión anterior» no juzga la versión vieja con las reglas nuevas", () => {
    const api = read("supabase/functions/onboarding-bre-api/index.ts");
    const rollback = api.slice(api.indexOf('if (action === "rollback_prompt_version") {'));
    const body = rollback.slice(0, rollback.indexOf("\n            }\n", 200));
    assert.doesNotMatch(body, /validateQualifyingTreeForSave|validateQualifyingLocations/);
    assert.match(body, /hasQuestions\(currentlyPublished\?\.qualifying_tree_snapshot\)/);
    assert.match(body, /QUALIFYING_REQUIRED_MESSAGE, 400/);
});

await Promise.all(results);
