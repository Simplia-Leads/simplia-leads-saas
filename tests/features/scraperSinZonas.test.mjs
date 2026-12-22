/**
 * El scraper ya no extrae zonas ni referencias geográficas por sede (bloque 8, 2026-12-21).
 *
 * Las sedes se declaran marcando una respuesta de «Qué preguntar antes» como sede. Lo que el scraper encontró se
 * OFRECE como sugerencia en ese momento (nunca se guarda solo), y las «zonas y referencias» que generaba una IA por
 * sede desaparecieron: esta prueba vigila que no vuelvan por una puerta lateral y que lo que sí se conserva siga
 * teniendo lector (un campo que el scraper deja de extraer sin avisar apaga la sugerencia sin ningún error).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const jiti = createJiti(import.meta.url);
const { buildSuggestedLocationsFromContext, CONTEXT_FIELD_LABELS } = jiti("../../src/features/onboarding-bre/model/onboardingBreModel.ts");

const api = read("supabase/functions/onboarding-bre-api/index.ts");
const catalogPy = read("workers/onboarding-bre/app/field_catalog.py");
const catalogKeys = new Set([...catalogPy.matchAll(/^\s+"([a-z_]+)": FieldSpec\(/gm)].map((match) => match[1]));

const field = (key, value, category = "locations") => ({ key, category, value, origin: "extracted", confidence: "high", status: "extracted", evidence: [] });

test("el catálogo del scraper ya no pide zonas ni referencias por sede", () => {
    for (const key of ["visible_sectors", "location_references"]) {
        assert.ok(!catalogKeys.has(key), `${key} volvió al catálogo del scraper`);
        assert.ok(!(key in CONTEXT_FIELD_LABELS), `${key} volvió a las etiquetas del onboarding`);
    }
});

test("lo que la sugerencia de sedes y la detección del país legal leen sigue en el catálogo del scraper", () => {
    // Si el scraper deja de extraer uno de estos, la sugerencia se queda vacía sin ningún error.
    const model = read("src/features/onboarding-bre/model/onboardingBreModel.ts");
    const readers = [
        ...[...model.matchAll(/LOCATION_[A-Z]+_SOURCE_KEYS = \[([^\]]*)\]/g)].flatMap((match) => [...match[1].matchAll(/"([a-z_]+)"/g)].map((item) => item[1])),
        "hours_by_location", "special_hours",
        "visible_cities", "possible_locations", "applicable_legal_country", "country",
    ];
    assert.ok(readers.length >= 8, "no se encontraron las listas de campos de sedes");
    for (const key of readers) assert.ok(catalogKeys.has(key), `${key} tiene lector pero el scraper ya no lo extrae`);
});

test("la función no lee ni escribe zonas o referencias generadas por sede", () => {
    assert.doesNotMatch(api, /from\("location_references"\)/, "onboarding-bre-api volvió a leer bre.location_references");
    assert.doesNotMatch(api, /mergeLocationReferencesIntoRows|buildLocationReferencePromptLines|extractLocationCityTerms|locationReferenceValuesByType/);
    assert.doesNotMatch(api, /locationReferenceLines/, "el prompt volvió a llevar las referencias por sede");
    assert.doesNotMatch(api, /REFERENCIAS GEOGRÁFICAS PARA MATCH INTERNO/);
    assert.doesNotMatch(api, /referencias enriquecidas|Sin referencias enriquecidas|ficha geográfica enriquecida|Ficha geográfica enriquecida/i);
    assert.doesNotMatch(api, /Ciudades o zonas de match|Sectores, alias o referencias/);
    assert.doesNotMatch(api, /ask_city_first|shouldAskCity/, "el modo «preguntar ciudad primero» dependía de las ciudades de la IA eliminada");
});

test("el mapa de sede más cercana sobrevive, sin encabezado vacío cuando no hay mapa", () => {
    // Era un subapartado de «REFERENCIAS GEOGRÁFICAS»: se conserva (usa nombre, dirección y zona horaria de la sede).
    const flow = api.indexOf("REGLA DURA DEL HORARIO DE SEDE");
    const next = api.indexOf('renderCase(t("PLANTILLA_CLIENTE_INTERESADO")', flow);
    assert.ok(flow > 0 && next > flow);
    const between = api.slice(flow, next);
    assert.match(between, /\.\.\.\(input\.nearestLocationMapLines \? \[\s*"MAPA INTERNO DE COBERTURA Y SEDE MÁS CERCANA"/,
        "el encabezado del mapa debe salir solo cuando hay mapa (y con su línea en blanco)");
    const block = api.indexOf('blockKey: "locations_block"');
    assert.ok(block > 0, "no se encontró el bloque de sedes");
    assert.match(api.slice(block, block + 3500), /isAppointments && nearestLocationMapLines\s*\? \[\s*"MAPA INTERNO DE COBERTURA Y SEDE MÁS CERCANA"/);
});

test("las filas viejas de los campos retirados no se muestran ni llegan al compilador ni al AI Brain", () => {
    assert.match(api, /RETIRED_CONTEXT_FIELD_KEYS[^;]*"visible_sectors"[^;]*"location_references"/);
    // Las tres lecturas completas de `context_fields` que alimentan pantalla, compilador y AI Brain.
    const applications = api.match(/fieldsResult\.data = withoutRetiredContextFields\(fieldsResult\.data\);/g) ?? [];
    assert.equal(applications.length, 3, "proyecto, generar y recompilar desde Ajustes deben filtrar los campos retirados");
});

test("el cliente del navegador ya no conoce las referencias por sede ni «save_locations»", () => {
    const types = read("src/features/onboarding-bre/domain/types.ts");
    assert.doesNotMatch(types, /BreLocationReferenceV1|SaveBreLocationsV1/);
    assert.doesNotMatch(read("src/features/onboarding-bre/infrastructure/OnboardingBreApiClient.ts"), /saveLocations|save_locations/);
    assert.doesNotMatch(read("src/features/onboarding-bre/ui/admin/aiBrainReview.tsx"), /locationReferences|Referencias generadas por sede/);
});

test("sin lo que el scraper encontró, no se ofrece nada; con zonas o referencias sueltas, tampoco", () => {
    assert.deepEqual(buildSuggestedLocationsFromContext([]), []);
    // Las filas viejas con zonas no inventan sedes.
    assert.deepEqual(buildSuggestedLocationsFromContext([
        field("visible_sectors", "La Carolina, Cumbayá"),
        field("location_references", "Frente al parque"),
        field("visible_cities", "Quito"),
        field("possible_locations", "Quito"),
    ]), []);
});

test("una sede encontrada se ofrece con nombre, ubicación, horario y Maps, sin referencias inventadas", () => {
    const suggestions = buildSuggestedLocationsFromContext([
        field("possible_agencies", "Agencia Centro"),
        field("visible_addresses", "Agencia Centro: Av. Principal 123, Quito"),
        field("hours_by_location", "Agencia Centro: Lunes a viernes 09:00 a 17:00", "hours"),
        field("google_maps_links", "Agencia Centro - https://www.google.com/maps/place/Agencia+Centro"),
        field("visible_sectors", "La Carolina"),
        field("location_references", "Junto al banco"),
    ]);
    assert.equal(suggestions.length, 1);
    const [centro] = suggestions;
    assert.equal(centro.name, "Centro");
    assert.match(centro.address, /Principal 123/);
    assert.equal(centro.googleMapsUrl, "https://www.google.com/maps/place/Agencia+Centro");
    assert.ok(centro.weeklyHours.some((day) => day.enabled), "el horario encontrado llega como horario semanal");
    assert.equal("references" in centro, false, "el scraper ya no trae referencias por sede");
});

test("la sugerencia se ofrece solo en el onboarding y nunca se guarda sola", () => {
    const step = read("src/features/onboarding-bre/ui/steps/QualifyingStep.tsx");
    assert.match(step, /buildSuggestedLocationsFromContext\(project\.contextFields\)/);
    const block = read("src/shared/ui/qualifying-flow/AnswerLocationBlock.tsx");
    // Es un botón: el negocio decide; `applyLocationSuggestion` solo corre en su clic.
    assert.match(block, /onClick=\{\(\) => \{ setTouched\(false\); onChange\(applyLocationSuggestion\(option, suggestion\)\); \}\}/);
    assert.match(block, /\{suggestions\.length > 0 && \(/, "sin sugerencias no se pinta ni un encabezado");
});
