-- Dos bloques nuevos de prompt: el índice del catálogo y el árbol de preguntas
-- filtro.
--
-- El CHECK se declaró una sola vez, en 20260616174635, con 11 valores. Añadir un
-- bloque desde el código sin tocar esta constraint hace que el INSERT de
-- `bre.prompt_blocks` reviente con 23514 al generar el bot — el mismo tipo de
-- fallo que ya ocurrió con `bre.ai_runs.purpose` (ver 20260808130000).
--
-- Posición de cada bloque en el prompt (ver onboarding-bre-api):
--   catalog_block        -> entre lead_fields_block y filters_block: el bot debe
--                           saber QUÉ vende antes de ponerse a filtrar.
--   qualifying_tree_block -> justo después de filters_block: el árbol se recorre
--                           dentro del marco de gates que ya existe.
--
-- Ojo a la deriva a cuatro bandas: esta lista tiene espejo en
-- src/features/onboarding-bre/domain/types.ts (BrePromptBlockKey) y en
-- src/features/sales-assistant/domain/botSettings.ts (PROMPT_BLOCK_LABELS).
-- La cubre tests/features/promptBlockKeysParity.test.mjs.

alter table bre.prompt_blocks drop constraint if exists prompt_blocks_block_key_check;

alter table bre.prompt_blocks add constraint prompt_blocks_block_key_check check (block_key in (
    'business_context',
    'objective_config',
    'locations_block',
    'agenda_block',
    'lead_fields_block',
    'catalog_block',
    'filters_block',
    'qualifying_tree_block',
    'lopdp_block',
    'templates_block',
    'variables_block',
    'faq_products_block',
    'compiled_prompt'
));
