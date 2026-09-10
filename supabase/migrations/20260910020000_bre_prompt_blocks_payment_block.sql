-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 5: registra el bloque de
-- prompt "payment_block" (SL-PMO-016 §5.5/§13). Lleva la lista de trece
-- bloques a catorce.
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
    'payment_block',
    'compiled_prompt'
));
