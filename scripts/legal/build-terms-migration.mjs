// Genera supabase/migrations/20260820120000_terms_document_v1_0.sql a partir del
// documento controlado docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md.
//
//   node scripts/legal/build-terms-migration.mjs
//
// Se genera en vez de escribirse a mano porque son ~58 KB de texto legal: copiarlo
// manualmente a un literal SQL es exactamente el tipo de transcripción donde se
// pierde un párrafo sin que nadie lo note. tests/features/termsDocumentParity.test.mjs
// vuelve a comparar los dos archivos en cada `npm run check`.

import { readFileSync, writeFileSync } from "node:fs";
import {
    TERMS_CODE,
    TERMS_MIGRATION_PATH,
    TERMS_TITLE,
    TERMS_VERSION,
    readTermsContent,
} from "./terms-source.mjs";

const content = readTermsContent();
if (content.includes("$terms$")) {
    throw new Error("El documento contiene el delimitador $terms$ y rompería el literal SQL.");
}

const header = `-- SL-LEGAL-001 v${TERMS_VERSION} — Términos y Condiciones de Uso y Contratación de SimpliaLeads.
--
-- Reemplaza la versión 2026-07-p2 (un documento corto pensado sólo para el gate de
-- pago inicial del MVP) por el contrato completo aprobado por Dirección: 49 secciones
-- que cubren naturaleza y alcance del servicio, aceptación electrónica, onboarding,
-- pago inicial y activación, planes, facturación y mora, SQLs y objeciones, uso de IA,
-- soporte, servicios externos, protección de datos (LOPDP), seguridad, propiedad
-- intelectual, suspensión, terminación, limitación de responsabilidad y jurisdicción.
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
-- Fuente: docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md
--
-- Las versiones anteriores NO se modifican: quedan archivadas para auditoría, porque
-- hay clientes que ya las aceptaron y esa aceptación se conserva apuntando al
-- terms_document_id exacto que leyeron (legal_acceptances / terms_acceptances no
-- guardan una copia del contenido).

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = '${TERMS_CODE}'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    '${TERMS_CODE}',
    '${TERMS_VERSION}',
    '${TERMS_TITLE.replace(/'/g, "''")}',
    $terms$
`;

const footer = `$terms$,
    'active',
    now(),
    '{"document_code":"SL-LEGAL-001","requires_legal_approval":true,"supersedes":"2026-07-p2","source_file":"docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md","change_reason":"Contrato completo de uso y contratacion (49 secciones) en reemplazo del texto corto del MVP"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
`;

writeFileSync(TERMS_MIGRATION_PATH, `${header}${content}${footer}`, "utf8");
console.log(`Migración generada (${content.length} caracteres de contenido legal): ${TERMS_MIGRATION_PATH}`);
