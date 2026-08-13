-- Dos `purpose` nuevos para la ingesta del catálogo (RAG).
--
-- Mismo patrón drop/add que 20260808130000: el CHECK es la única definición
-- vigente, y escribir un purpose no admitido revienta con 23514. La paridad
-- entre esta lista y los literales del código la guarda
-- tests/features/aiRunPurposeParity.test.mjs.
--
-- Se separan por superficie porque el coste de IA se atribuye por superficie y
-- cada una la paga un dueño distinto (docs/architecture/Uso_de_IA_y_Modelo_de_Costos):
--   catalog_ingestion             -> ingesta desde el onboarding, OPENAI_API_KEY global de Simplia
--   catalog_reingestion_settings  -> reingesta desde Ajustes → Bot, openai_api_key_app de la organización
--
-- El embedding de CONSULTA en runtime NO escribe aquí a propósito: sería una
-- fila por cada mensaje entrante de cada negocio, un camino de escritura sin
-- techo y sin valor analítico. Ese coste se atribuye en el OpenAI Project propio
-- del negocio, que es lo que ya identifica `openai_api_key_bot`.

alter table bre.ai_runs drop constraint if exists ai_runs_purpose_check;

alter table bre.ai_runs add constraint ai_runs_purpose_check check (purpose in (
    'normalize_context',
    'validate_answer',
    'geo_enricher',
    'geo_enricher_refresh_on_generate',
    'geo_enricher_settings_update',
    'ai_brain',
    'matcher_config_builder',
    'catalog_ingestion',
    'catalog_reingestion_settings'
));
