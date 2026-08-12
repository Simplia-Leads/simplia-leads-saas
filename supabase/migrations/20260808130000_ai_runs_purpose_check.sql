-- Fix: `bre.ai_runs_purpose_check` rechazaba dos purpose que el código ya escribía.
--
-- La constraint se definió una sola vez, en 20260616174635_onboarding_bre_operational_mvp.sql,
-- con 5 valores. `onboarding-bre-api` fue creciendo hasta escribir 7, y los dos que faltaban
-- reventaban el INSERT con 23514 en dos caminos reales de producción:
--
--   * `geo_enricher_refresh_on_generate` — configuración inicial, paso "Generar". El insert
--     va después de reescribir las referencias geográficas, así que abortaba la generación
--     del bot ANTES de compilar el prompt. Si la IA respondía bien, un reintento pasaba de
--     casualidad (las referencias enriquecidas ya estaban escritas y el bloque dejaba de
--     entrar); si la IA fallaba y se usaba el fallback determinista, el negocio quedaba
--     bloqueado en el paso 10 de forma permanente.
--   * `geo_enricher_settings_update` — Ajustes → Bot → Sedes. Abortaba después de guardar
--     sedes y referencias pero antes de crear la versión candidata del prompt: las sedes
--     cambiaban y el bot seguía con las viejas, sin señal de que algo faltó.
--
-- Los tres `geo_enricher*` son deliberadamente distintos, no redundantes: identifican en qué
-- superficie corrió el enriquecedor (alta de sedes en onboarding / refresco al generar /
-- edición desde Ajustes), que es lo que permite atribuir el consumo de IA por superficie
-- según docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md. No colapsarlos.
--
-- Protegido a futuro por tests/features/aiRunPurposeParity.test.mjs, que compara esta lista
-- contra los literales `purpose:` del código y falla si vuelven a divergir.

alter table bre.ai_runs drop constraint if exists ai_runs_purpose_check;
alter table bre.ai_runs add constraint ai_runs_purpose_check check (purpose in (
    'normalize_context',
    'validate_answer',
    'geo_enricher',
    'geo_enricher_refresh_on_generate',
    'geo_enricher_settings_update',
    'ai_brain',
    'matcher_config_builder'
));
